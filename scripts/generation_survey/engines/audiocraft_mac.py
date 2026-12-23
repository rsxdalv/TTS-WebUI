"""MusicGen (Mac): no system A decorators, saves its own files behind a plain .click.

The published engine is broken on either host, before system B is involved:
  - tts_webui.history_tab is gone from the app, so main.py does not import;
  - `from tts_webui.utils import audio_array_to_sha256` binds the submodule, not the function, so every
    generation raises TypeError after the wav and png are written.
  - with the real library: the fork's models/builders.py still does `import audiocraft` (its old name),
    so load_model raises ModuleNotFoundError unless upstream audiocraft is installed.
So that the generate path can be compared at all, this spec stands in for all three (the third only with
--real). SURVEY_NO_SHIM=1 leaves the stand-ins out: the published engine then fails at import; the patched
one passes stubbed and, with --real, fails at the third.

The fakes replace audiocraft_apple_silicon.models.musicgen.MusicGen; the engine's own load_model,
generate and save_generation run.
"""

import importlib
import importlib.metadata
import importlib.util
import os
import sys
import types

PACKAGE = "tts_webui_extension.audiocraft_mac"
MODULE = "tts_webui_extension.audiocraft_mac.main"

_MISSING = "tts_webui.history_tab.save_to_favorites"

if not os.environ.get("SURVEY_NO_SHIM"):
    _favorites = types.ModuleType(_MISSING)
    _favorites.save_to_favorites = lambda folder_root: None
    sys.modules["tts_webui.history_tab"] = types.ModuleType("tts_webui.history_tab")
    sys.modules[_MISSING] = _favorites

# main.py reads the library's version at import time; without the library there is none.
_version = importlib.metadata.version


def _version_or_stub(name):
    try:
        return _version(name)
    except importlib.metadata.PackageNotFoundError:
        if name != "audiocraft_apple_silicon":
            raise
        return "0.0.0-stub"


importlib.metadata.version = _version_or_stub


def _published_imports(ctx):
    """What the published import lines get from this host (the same for every variant)."""
    from tts_webui.utils import audio_array_to_sha256

    path = _MISSING.replace(".", os.sep) + ".py"
    return {
        "host_has_" + _MISSING: any(os.path.isfile(os.path.join(p or ".", path)) for p in sys.path),
        "from tts_webui.utils import audio_array_to_sha256": type(audio_array_to_sha256).__name__,
    }


def build(ctx):
    sha256 = ctx.module.audio_array_to_sha256
    if type(sha256).__name__ == "module" and not os.environ.get("SURVEY_NO_SHIM"):
        ctx.module.audio_array_to_sha256 = sha256.audio_array_to_sha256
    if ctx.real and not os.environ.get("SURVEY_NO_SHIM") and not importlib.util.find_spec("audiocraft"):
        alias = types.ModuleType("audiocraft")  # builders.py: audiocraft.modules.SEANetEncoder
        alias.__getattr__ = lambda name: getattr(importlib.import_module("audiocraft_apple_silicon"), name)
        sys.modules["audiocraft"] = alias
    ctx.module.extension__tts_generation_webui()


# 0.3 s of a 440 Hz tone as int16, what gr.Audio(type="numpy") hands the handler
def _melody():
    import numpy as np

    sr = 16000
    return sr, (8000 * np.sin(2 * np.pi * 440 * np.arange(int(sr * 0.3)) / sr)).astype(np.int16)


_TEXT = {"text": "Hello there.", "seed": 1, "duration": 1}

CALLS = [
    {"name": "published_imports", "direct": _published_imports},
    {"name": "musicgen", "api_name": "musicgen_mac", "kwargs": {**_TEXT, "model": "small"}},
    {"name": "musicgen_melody", "api_name": "musicgen_mac",
     "kwargs": {**_TEXT, "model": "melody", "melody": _melody()}},
]

# musicgen-melody is a 1.5B model: not downloaded for the real run
REAL_CALLS = CALLS[:2]


def fakes(ctx):
    import torch

    class Model:
        device = "cpu"
        sample_rate = 32000
        lm = types.SimpleNamespace(cfg=types.SimpleNamespace(dataset=types.SimpleNamespace(segment_duration=30)))

        def __init__(self, name):
            self.name = name
            self.params = {}

        def set_generation_params(self, **params):
            self.params = params

        def _audio(self, key):
            ctx.chunk_delay()  # two calls in one second would share a folder
            return torch.from_numpy(ctx.wave(f"{self.name} {sorted(self.params.items())} {key}"))[None, None]

        def generate(self, descriptions, progress=False):
            return self._audio(descriptions)

        def generate_with_chroma(self, descriptions, melody_wavs, melody_sample_rate, progress=False):
            melody = (tuple(melody_wavs.shape), float(melody_wavs.abs().sum()), melody_sample_rate)
            return self._audio(f"{descriptions} {melody}")

    class MusicGen:
        get_pretrained = staticmethod(Model)

    ctx.import_("audiocraft_apple_silicon.models.musicgen").MusicGen = MusicGen
