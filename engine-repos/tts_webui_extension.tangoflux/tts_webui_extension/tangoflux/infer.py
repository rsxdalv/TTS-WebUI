"""TangoFlux inference without any web-UI import, so it can be run and measured on its own.

fp32 only: the upstream code has no half-precision path and Pascal GPUs (GTX 10xx) gain nothing from fp16.
"""
import time

# Both checkpoints are the same size (515M); `model_name` arrives from the client as an api_name argument, so it
# must be checked against this list (from_pretrained / snapshot_download would fetch any repository).
ALLOWED_MODELS = ["declare-lab/TangoFlux", "declare-lab/TangoFlux-base"]
SAMPLE_RATE = 44100
MAX_DURATION = 30
_stats = {}


def check_model_name(model_name):
    if model_name not in ALLOWED_MODELS:
        raise ValueError(f"model_name must be one of {ALLOWED_MODELS}, not {model_name!r}")
    return model_name


def load(model_name):
    import torch
    from tangoflux import TangoFluxInference

    check_model_name(model_name)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    t0 = time.perf_counter()
    model = TangoFluxInference(name=model_name, device=device)
    _stats["load_s"] = time.perf_counter() - t0
    return model


def synthesize(model, prompt, steps=25, duration=10, guidance_scale=4.5, seed=0):
    """Returns (sample_rate, float32 array of shape (samples, 2))."""
    import numpy as np
    import torch

    duration = max(1, min(MAX_DURATION, int(round(duration))))
    steps = max(1, int(steps))
    torch.manual_seed(int(seed))
    if torch.cuda.is_available():
        torch.cuda.reset_peak_memory_stats()
        torch.cuda.synchronize()
    t0 = time.perf_counter()
    audio = model.generate(prompt, steps=steps, duration=duration, guidance_scale=guidance_scale)
    if torch.cuda.is_available():
        torch.cuda.synchronize()
    elapsed = time.perf_counter() - t0
    wav = audio.detach().float().cpu().numpy()  # (channels, samples)
    # The model can overshoot full scale a little (seen: peaks of 1.1 to 1.6); keep it valid for 16-bit files.
    wav = np.clip(wav.T, -1.0, 1.0)
    _stats.update(
        generate_s=elapsed,
        audio_s=wav.shape[0] / SAMPLE_RATE,
        rtf=elapsed / max(wav.shape[0] / SAMPLE_RATE, 1e-9),
        peak_vram_mb=(torch.cuda.max_memory_allocated() / 2**20) if torch.cuda.is_available() else None,
    )
    return SAMPLE_RATE, wav


def last_stats():
    return dict(_stats)
