"""TangoFlux inference without any web-UI import, so it can be run and measured on its own.

fp32 only: the upstream code has no half-precision path and Pascal GPUs (GTX 10xx) gain nothing from fp16.
"""
import time

# Both checkpoints are the same size (515M); `model_name` arrives from the client as an api_name argument, so it
# must be checked against this list (from_pretrained / snapshot_download would fetch any repository).
ALLOWED_MODELS = ["declare-lab/TangoFlux", "declare-lab/TangoFlux-base"]
SAMPLE_RATE = 44100
MAX_DURATION = 30
# Decoding the whole 30 s of latents at once needs about 11 GB; in chunks it needs about 5 GB. Each chunk is decoded
# with this much context on both sides, which is then cut off (measured difference to a full decode: below 1e-5).
HOP = 2048  # audio samples per latent frame
CHUNK_FRAMES = 64
OVERLAP_FRAMES = 16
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


def decode_chunked(vae, latents, frames):
    """Decodes the first `frames` of latents (batch, channels, time) piece by piece; returns audio on the CPU."""
    import torch

    total = latents.shape[-1]
    pieces = []
    for start in range(0, frames, CHUNK_FRAMES):
        end = min(frames, start + CHUNK_FRAMES)
        left = max(0, start - OVERLAP_FRAMES)
        right = min(total, end + OVERLAP_FRAMES)
        audio = vae.decode(latents[..., left:right]).sample
        skip = (start - left) * HOP
        pieces.append(audio[..., skip : skip + (end - start) * HOP].cpu())
        del audio
    return torch.cat(pieces, dim=-1)


def synthesize(model, prompt, steps=25, duration=10, guidance_scale=4.5, seed=0):
    """Returns (sample_rate, float32 array of shape (samples, 2)).

    Does what TangoFluxInference.generate does, with two differences: the seed reaches the sampler (upstream's
    generate() leaves inference_flow on seed 0) and the VAE decodes in chunks, only as far as the clip needs.
    """
    import numpy as np
    import torch

    duration = max(1, min(MAX_DURATION, int(round(duration))))
    steps = max(1, int(steps))
    cuda = torch.cuda.is_available()
    if cuda:
        torch.cuda.empty_cache()
        torch.cuda.reset_peak_memory_stats()
    t0 = time.perf_counter()
    with torch.no_grad():
        latents = model.model.inference_flow(
            prompt, duration=duration, num_inference_steps=steps, guidance_scale=guidance_scale, seed=int(seed)
        ).transpose(2, 1)
        samples = duration * SAMPLE_RATE
        frames = min(latents.shape[-1], -(-samples // HOP))
        audio = decode_chunked(model.vae, latents, frames)[0, :, :samples]
    if cuda:
        torch.cuda.synchronize()
    elapsed = time.perf_counter() - t0
    # The model can overshoot full scale a little (seen: peaks of 1.1 to 1.6); keep it valid for 16-bit files.
    wav = np.clip(audio.float().numpy().T, -1.0, 1.0)
    _stats.update(
        generate_s=elapsed,
        audio_s=wav.shape[0] / SAMPLE_RATE,
        rtf=elapsed / max(wav.shape[0] / SAMPLE_RATE, 1e-9),
        peak_vram_mb=(torch.cuda.max_memory_allocated() / 2**20) if cuda else None,
    )
    if cuda:
        torch.cuda.empty_cache()
    return SAMPLE_RATE, wav


def last_stats():
    return dict(_stats)
