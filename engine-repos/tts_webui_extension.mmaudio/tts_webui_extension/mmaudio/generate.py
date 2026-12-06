"""MMAudio text-to-audio, with no Gradio and no tts_webui imports, so it can be run and timed on its own.

Weights: MMAudio's checkpoints are CC BY-NC 4.0 (non-commercial use only); the code is MIT.
Files are kept under MMAUDIO_MODELS_DIR (default data/models/mmaudio): weights/ and ext_weights/,
the same two folders the upstream demo uses, so a download is shared with a plain MMAudio checkout.
"""

from __future__ import annotations

import dataclasses
import logging
import os
import threading
import time
from pathlib import Path
from typing import Optional

log = logging.getLogger(__name__)

# The sizes the page offers. large_44k (the first large checkpoint) is left out on purpose: v2 is the recommended one.
VARIANTS = ["small_16k", "small_44k", "medium_44k", "large_44k_v2"]
PRECISIONS = ["float32", "bfloat16", "float16"]

LICENSE_NOTICE = (
    "MMAudio's weights are licensed CC BY-NC 4.0: non-commercial use only. The code is MIT. "
    "The model also downloads an Apple CLIP model, BigVGAN and Synchformer under their own terms."
)

_lock = threading.Lock()
_cache: dict = {}  # one loaded model at a time: {"key": (variant, precision), "net": ..., "feature_utils": ..., "cfg": ...}


def models_dir() -> Path:
    return Path(os.environ.get("MMAUDIO_MODELS_DIR", os.path.join("data", "models", "mmaudio"))).resolve()


def default_precision() -> str:
    """bfloat16 is the upstream default, but it needs an Ampere (8.0) or newer card; older cards (a GTX 10xx is 6.1) get float32."""
    import torch

    if torch.cuda.is_available() and torch.cuda.get_device_capability()[0] >= 8:
        return "bfloat16"
    return "float32"


def _config(variant: str):
    from mmaudio.eval_utils import all_model_cfg

    if variant not in VARIANTS:
        raise ValueError(f"Unknown MMAudio variant {variant!r}; choose one of {VARIANTS}")
    base = all_model_cfg[variant]
    root = models_dir()
    return dataclasses.replace(
        base,
        model_path=root / "weights" / base.model_path.name,
        vae_path=root / "ext_weights" / base.vae_path.name,
        bigvgan_16k_path=(root / "ext_weights" / base.bigvgan_16k_path.name) if base.bigvgan_16k_path else None,
        synchformer_ckpt=root / "ext_weights" / base.synchformer_ckpt.name,
    )


def download_if_needed(variant: str) -> None:
    """Fetches only the files of this variant (checkpoint, VAE, vocoder, Synchformer; the CLIP model comes from Hugging Face later)."""
    cfg = _config(variant)
    (models_dir() / "weights").mkdir(parents=True, exist_ok=True)
    (models_dir() / "ext_weights").mkdir(parents=True, exist_ok=True)
    cfg.download_if_needed()


def unload() -> None:
    import gc

    with _lock:
        _cache.clear()
    gc.collect()
    try:
        import torch

        if torch.cuda.is_available():
            torch.cuda.empty_cache()
    except Exception:  # noqa: BLE001
        pass


def _load(variant: str, precision: str):
    import torch
    from mmaudio.model.networks import get_my_mmaudio
    from mmaudio.model.utils.features_utils import FeaturesUtils

    key = (variant, precision)
    if _cache.get("key") == key:
        return _cache
    _cache.clear()
    cfg = _config(variant)
    cfg.download_if_needed()
    device = "cuda" if torch.cuda.is_available() else "cpu"
    dtype = getattr(torch, precision)
    t0 = time.perf_counter()
    net = get_my_mmaudio(cfg.model_name).to(device, dtype).eval()
    net.load_weights(torch.load(cfg.model_path, map_location=device, weights_only=True))
    feature_utils = FeaturesUtils(
        tod_vae_ckpt=cfg.vae_path,
        synchformer_ckpt=cfg.synchformer_ckpt,
        enable_conditions=True,
        mode=cfg.mode,
        bigvgan_vocoder_ckpt=cfg.bigvgan_16k_path,
        need_vae_encoder=False,
    )
    feature_utils = feature_utils.to(device, dtype).eval()
    _cache.update(key=key, net=net, feature_utils=feature_utils, cfg=cfg, device=device, dtype=dtype, load_seconds=time.perf_counter() - t0)
    return _cache


def generate(
    prompt: str,
    negative_prompt: str = "",
    variant: str = "small_16k",
    duration: float = 8.0,
    seed: int = 42,
    num_steps: int = 25,
    cfg_strength: float = 4.5,
    precision: Optional[str] = None,
) -> dict:
    """Text to audio. Returns {"audio": float32 mono numpy array, "sample_rate": int, "seconds": ..., "load_seconds": ...,
    "generate_seconds": ..., "rtf": generate_seconds / duration, "precision": ...}. A video input is a later step."""
    import numpy as np
    import torch
    from mmaudio.eval_utils import generate as mm_generate
    from mmaudio.model.flow_matching import FlowMatching

    prompt = (prompt or "").strip()
    if not prompt:
        raise ValueError("The prompt is empty")
    if not (0.5 <= float(duration) <= 30):
        raise ValueError("duration must be between 0.5 and 30 seconds (the model was trained on 8 s clips)")
    precision = precision or default_precision()
    if precision not in PRECISIONS:
        raise ValueError(f"Unknown precision {precision!r}; choose one of {PRECISIONS}")
    num_steps = int(num_steps)
    if not (1 <= num_steps <= 100):
        raise ValueError("num_steps must be between 1 and 100")

    with _lock:
        m = _load(variant, precision)
        net, feature_utils, cfg, device = m["net"], m["feature_utils"], m["cfg"], m["device"]
        seq_cfg = cfg.seq_cfg
        seq_cfg.duration = float(duration)
        net.update_seq_lengths(seq_cfg.latent_seq_len, seq_cfg.clip_seq_len, seq_cfg.sync_seq_len)
        rng = torch.Generator(device=device)
        rng.manual_seed(int(seed))
        fm = FlowMatching(min_sigma=0, inference_mode="euler", num_steps=num_steps)
        if device == "cuda":
            torch.cuda.synchronize()
        t0 = time.perf_counter()
        with torch.inference_mode():
            audios = mm_generate(
                None,
                None,
                [prompt],
                negative_text=[negative_prompt or ""],
                feature_utils=feature_utils,
                net=net,
                fm=fm,
                rng=rng,
                cfg_strength=float(cfg_strength),
            )
        if device == "cuda":
            torch.cuda.synchronize()
        elapsed = time.perf_counter() - t0
        audio = audios.float().cpu()[0].numpy()
        if audio.ndim > 1:
            audio = audio.mean(axis=0)
        peak = float(np.max(np.abs(audio))) if audio.size else 0.0
        if peak > 1.0:
            audio = audio / peak
        return {
            "audio": audio.astype(np.float32),
            "sample_rate": int(seq_cfg.sampling_rate),
            "seconds": float(audio.shape[-1]) / seq_cfg.sampling_rate,
            "load_seconds": m["load_seconds"],
            "generate_seconds": elapsed,
            "rtf": elapsed / float(duration),
            "precision": precision,
            "variant": variant,
        }
