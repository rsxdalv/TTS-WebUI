"""Kitten-ASR behind a small, host-independent API.

Nothing here imports `tts_webui`, so the module runs (and is tested) in a clean venv.
`main.py` puts the Gradio tab on top of it.
"""

from __future__ import annotations

import os
from typing import Any

# A model name arrives straight from the client (the Gradio endpoint is public API), and
# from_pretrained() loads whatever repository it is given: only these are accepted.
# Keep the dropdown in main.py in sync (it reads this table).
MODELS: dict[str, dict[str, Any]] = {
    "KittenML/kitten-asr-small-enhanced": {
        "label": "Small Enhanced (782M, tags, Apache-2.0)",
        "enriched": True,
        "license": "apache-2.0",
        "quantization": ("int8", "int4"),
    },
    "KittenML/kitten-asr-tiny": {
        "label": "Tiny (470M, plain text, no licence stated)",
        "enriched": False,
        "license": None,
        "quantization": (),
    },
    "KittenML/kitten-asr-medium-enhanced": {
        "label": "Medium Enhanced (2.0B, tags, no licence stated)",
        "enriched": True,
        "license": None,
        "quantization": ("int8", "int4"),
    },
}
DEFAULT_MODEL = "KittenML/kitten-asr-small-enhanced"

# What the preview checkpoints transcribe well (the architecture knows more languages).
LANGUAGES = ["English", "French", "German", "Spanish", "Italian", "Dutch", "Polish", "Portuguese", "Russian"]

DEVICES = ("auto", "cpu", "cuda")

_cache: dict[tuple, Any] = {}


class KittenAsrError(ValueError):
    """A refused request: the message is for the user."""


def _check(model_name: str, quantization: str, device: str) -> None:
    if model_name not in MODELS:
        raise KittenAsrError(f"Unsupported model: {model_name!r}. Choose one of: {', '.join(MODELS)}")
    if quantization and quantization not in MODELS[model_name]["quantization"]:
        offered = ", ".join(MODELS[model_name]["quantization"]) or "none"
        raise KittenAsrError(f"{model_name} has no {quantization!r} build (available: {offered})")
    if device not in DEVICES:
        raise KittenAsrError(f"Unsupported device: {device!r} (one of {', '.join(DEVICES)})")


def unload() -> None:
    """Drop every loaded model."""
    _cache.clear()
    try:
        import gc

        gc.collect()
        import torch

        if torch.cuda.is_available():
            torch.cuda.empty_cache()
    except Exception:  # torch is optional for the cache itself
        pass


def load(model_name: str = DEFAULT_MODEL, quantization: str = "", device: str = "auto", cache_dir: str | None = None):
    """The model, loaded once per (name, quantization, device)."""
    quantization = quantization or ""
    _check(model_name, quantization, device)
    key = (model_name, quantization, device)
    if key not in _cache:
        from kittenml import KittenASR  # heavy: only when a model is really needed

        _cache.clear()  # one model at a time: these are gigabytes
        kwargs: dict[str, Any] = {}
        if device != "auto":
            kwargs["device"] = device
        if quantization:
            kwargs["quantization"] = quantization
        if cache_dir:
            kwargs["cache_dir"] = cache_dir
        _cache[key] = KittenASR(model_name, **kwargs)
    return _cache[key]


def transcribe_detailed(
    audio_path: str | None,
    model_name: str = DEFAULT_MODEL,
    language: str = "",
    context: str = "",
    quantization: str = "",
    device: str = "auto",
) -> dict[str, Any]:
    """Transcribe one file. Returns the transcript and, on the enhanced models, its tags.

    A refusal is returned as {"error": message} (over Gradio's call API a raised error
    arrives without its text). `context` is free-form biasing text for the tiny model and
    the reference transcript for the enhanced ones. `language` empty lets the model detect it.
    """
    if not audio_path:
        return {"error": "No audio file submitted"}
    if not os.path.isfile(audio_path):
        return {"error": f"Audio file not found: {audio_path}"}
    try:
        _check(model_name, quantization or "", device)
        asr = load(model_name, quantization or "", device)
        result = asr.transcribe_detailed(
            audio_path,
            language=(language or "").strip() or None,
            context=(context or "").strip(),
        )[0]
    except (KittenAsrError, ValueError) as e:
        return {"error": str(e)}
    out: dict[str, Any] = {
        "text": result.text,
        "language": result.language,
        "model": model_name,
        # the model gives no timestamps; the key keeps the shape of the Whisper engine's answer
        "chunks": [],
    }
    if MODELS[model_name]["enriched"]:
        out.update(
            enriched_text=result.enriched_text,
            accent=result.accent,
            emotions=result.emotions,
            delivery=result.delivery,
            word_annotations=result.word_annotations,
        )
    return out
