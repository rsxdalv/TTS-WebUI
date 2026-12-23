"""Chatterbox: TTS (plain and streaming), voice conversion, batch conversion, the OpenAI adapter.

Fakes replace the model classes of the chatterbox library, so the engine's loaders,
tts / tts_stream / vc and the interrupt wrapper all run as published.
"""

import hashlib
import os
import pathlib

PACKAGE = "tts_webui_extension.chatterbox"
MODULE = "tts_webui_extension.chatterbox.main"
# harness.register imports requests, which the harness venv may lack; nothing is registered here
EXTRA_STUBS = ("requests",)

# for the real wav_stream of the OpenAI adapter's streaming path (another repository)
HARNESS_REPO = pathlib.Path(
    os.environ.get("SURVEY_ENGINES_DIR", pathlib.Path(__file__).resolve().parents[3].parent / "engines")
) / "openai_tts_api"

# three chunks: speech, 500 ms of silence, speech
TEXT = "Hello there. [pause:500] General Kenobi."


def _seed_all():
    import random

    import numpy as np
    import torch

    random.seed(0)
    np.random.seed(0)
    torch.manual_seed(0)


def _adapter_tts(ctx):
    adapter = ctx.import_("tts_webui_extension.chatterbox.openai_api_adapter")
    _seed_all()
    return adapter._tts_fn("chatterbox", TEXT, "random", 1.0, {})


def _adapter_stream(ctx):
    import sys

    sys.path.append(str(HARNESS_REPO))
    adapter = ctx.import_("tts_webui_extension.chatterbox.openai_api_adapter")
    _seed_all()
    chunks = list(adapter._stream_fn("chatterbox", TEXT, "random", 1.0, {}))
    return {"chunks": len(chunks), "sha": hashlib.sha256(b"".join(chunks)).hexdigest()[:16]}


_TTS = {"text": TEXT, "seed": 1}
_VC = {"audio_in": "in.wav", "audio_ref": "ref.wav"}

CALLS = [
    {"name": "tts", "api_name": "chatterbox_tts", "kwargs": _TTS},
    {"name": "tts_stream", "api_name": "chatterbox_tts_streaming", "kwargs": _TTS},
    {"name": "tts_interrupted", "api_name": "chatterbox_tts", "kwargs": {"text": "Stop. [pause:500] Unsaid.", "seed": 1}},
    {"name": "stream_interrupted", "api_name": "chatterbox_tts_streaming", "kwargs": {"text": "Stop here. [pause:500] Unsaid.", "seed": 1}},
    {"name": "vc", "api_name": "chatterbox_vc", "kwargs": _VC},
    {"name": "vc_batch", "api_name": "chatterbox_vc_batch", "kwargs": {"files": ["a.wav", "b.wav"], "audio_ref": "ref.wav"}},
    {"name": "api_tts", "direct": _adapter_tts},
    {"name": "api_stream", "direct": _adapter_stream},
]

_CPU = {"device": "cpu", "dtype": "float32", "max_new_tokens": 150, "max_cache_len": 600}
# real runs need two recordings for voice conversion
_REAL_VC = {"audio_in": os.environ.get("SURVEY_VC_IN"), "audio_ref": os.environ.get("SURVEY_VC_REF")}


REAL_CALLS = [
    {"name": "tts", "api_name": "chatterbox_tts", "kwargs": {"text": "Hello there.", "seed": 1, **_CPU}},
    {"name": "tts_stream", "api_name": "chatterbox_tts_streaming",
     "kwargs": {"text": "Hello there. [pause:200] Goodbye now.", "seed": 1, **_CPU}},
    {"name": "vc", "api_name": "chatterbox_vc", "kwargs": _REAL_VC},
    {"name": "vc_batch", "api_name": "chatterbox_vc_batch",
     "kwargs": {"files": [_REAL_VC["audio_in"]], "audio_ref": _REAL_VC["audio_ref"]}},
]


def fakes(ctx):
    from unittest.mock import MagicMock

    import torch

    api = ctx.import_("tts_webui_extension.chatterbox.api")

    class Model:
        sr = 24000

        def __init__(self):
            self.ve, self.t3, self.conds, self.s3gen = (MagicMock() for _ in range(4))

        @classmethod
        def from_pretrained(cls, device):
            return cls()

        def prepare_conditionals(self, path, exaggeration=0.5):
            pass

        def generate(self, text, **kwargs):
            ctx.chunk_delay()
            if text.startswith("Stop"):
                api.global_interrupt_flag.interrupt()
            yield torch.from_numpy(ctx.wave(text)).unsqueeze(0)

    class VC(Model):
        def generate(self, audio, target_voice_path):
            ctx.chunk_delay()  # apart, so that a batch does not overwrite its own folder
            key = os.path.basename(audio) + os.path.basename(target_voice_path)
            return torch.from_numpy(ctx.wave(key, random=False)).unsqueeze(0)

    ctx.import_("chatterbox.tts").ChatterboxTTS = Model
    ctx.import_("chatterbox.vc").ChatterboxVC = VC
