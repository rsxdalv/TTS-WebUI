"""One-call generate used by the Gradio tab and by the host's `/api/gradio/ace_music_flash_generate` route."""

from __future__ import annotations

import json
import random
from typing import Callable, Optional

from .client import AceClient, progress_fraction
from .service import ServiceManager
from .settings import load_settings


def generate(
    caption: str,
    lyrics: str = "",
    audio_duration: float = 0,
    seed: int = -1,
    use_random_seed: bool = False,  # the host page resolves "random" itself and omits this; seed < 0 is random too
    abc: bool = False,
    bpm: float = 0,
    keyscale: str = "",
    timesignature: int = 0,
    audio_format: str = "flac",
    progress: Optional[Callable[[float, str], None]] = None,
):
    """Returns (audio_path, metadata dict). Starts the service first when auto-start is on."""
    settings = load_settings()
    manager = ServiceManager(settings)
    say = progress or (lambda f, m: None)
    say(0.0, "Starting ACE Music Flash (first start loads the models)...")
    base = manager.ensure_running()
    client = AceClient(base)

    try:
        seed = int(seed)
    except (TypeError, ValueError):
        seed = -1
    if use_random_seed or seed < 0:
        seed = random.randint(0, 2**31 - 1)
    duration = float(audio_duration) if audio_duration and audio_duration > 0 else None

    def on_event(ev):
        f = progress_fraction(ev, duration)
        if f is not None:
            say(f, "Generating...")
        elif ev.get("event") == "lm_progress":
            say(0.0, f"Writing {ev.get('stage', 'plan')}: {ev.get('tokens', 0)} tokens")

    result = client.generate(
        caption, lyrics, duration, seed, out_dir=settings.out_path() / "webui", fmt=audio_format,
        on_event=on_event, abc=bool(abc), bpm=bpm or None, keyscale=keyscale or None,
        timesignature=int(timesignature) if timesignature else None,
    )
    metadata = {
        "caption": caption, "lyrics": lyrics, "seed": result.seed, "duration": result.metadata.get("duration", duration),
        "bpm": result.metadata.get("bpm"), "keyscale": result.metadata.get("keyscale"),
        "timesignature": result.metadata.get("timesignature"), "sample_rate": result.sample_rate,
        "session_id": result.session_id, "model": "ACE-Music-V1-Flash",
    }
    return str(result.path), metadata


def generate_json(*args, **kwargs):
    path, meta = generate(*args, **kwargs)
    return path, json.dumps(meta, indent=2, ensure_ascii=False)
