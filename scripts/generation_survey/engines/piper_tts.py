"""Piper TTS. The fake replaces piper.PiperVoice; the engine's tts(), setup_voice_model() and
synthesize_numpy() run as published.

Real mode: ONNX Runtime draws Piper's noise itself (the seed does not reach it), so the real calls
set both noise scales to 0 to compare A with B; "ui_default_noise" records what the sliders' defaults do.
The real voice is read from SURVEY_PIPER_VOICES (default: the folder named below) and linked into the cwd. Put en_US-lessac-medium.onnx and
.onnx.json there first (the engine's "Download Voices" tab, or rhasspy/piper-voices); the real venv also
needs the host's gradio-iconbutton.
"""

import os
import pathlib

PACKAGE = "tts_webui_extension.piper_tts"
MODULE = "tts_webui_extension.piper_tts.main"

VOICE = "en_US-lessac-medium"
TEXT = "Hello there."
UI = {"voice_name": VOICE, "text": TEXT, "seed": 1}
ADAPTER_PARAMS = {"noise_scale": 0.0, "noise_w": 0.0}


def _adapter(ctx, params):
    # the OpenAI API path (openai_api_adapter.py): calls api.tts without the UI, nothing is saved
    adapter = ctx.import_("tts_webui_extension.piper_tts.openai_api_adapter")
    ctx.fake_random = False  # this path has no seed
    try:
        return adapter._make_tts_fn()("piper-tts", TEXT, VOICE, 1.0, params)
    finally:
        ctx.fake_random = True


CALLS = [
    {"name": "tts", "api_name": "piper_tts", "kwargs": UI},
    {"name": "openai_adapter", "direct": lambda ctx: _adapter(ctx, {})},
]


def _link_voice(ctx):
    source = pathlib.Path(os.environ.get("SURVEY_PIPER_VOICES", "/home/user/models/piper_tts_survey"))
    target = pathlib.Path("data/models/piper")
    target.mkdir(parents=True, exist_ok=True)
    for name in (f"{VOICE}.onnx", f"{VOICE}.onnx.json"):
        if not (target / name).exists():
            (target / name).symlink_to(source / name)


def _real_ui(ctx):
    # the voice is linked here because nothing under cwd may exist before the calls
    _link_voice(ctx)
    from tts_webui.utils.manage_model_state import unload_model

    unload_model("piper", silent=True)
    return None


REAL_CALLS = [
    {"name": "link_voice", "direct": _real_ui},
    {"name": "tts", "api_name": "piper_tts", "kwargs": {**UI, "noise_scale": 0.0, "noise_w": 0.0}},
    {"name": "openai_adapter", "direct": lambda ctx: _adapter(ctx, ADAPTER_PARAMS)},
]


def fakes(ctx):
    import numpy as np

    piper = ctx.import_("piper")
    ctx.fake_random = True

    class Config:
        sample_rate = 22050

    class PiperVoice:
        config = Config()

        @classmethod
        def load(cls, model_path, config_path=None, use_cuda=False):
            return cls()

        def synthesize_stream_raw(self, text, **kwargs):
            key = f"{text}|{sorted(kwargs.items())}"
            for i in range(2):  # piper streams one chunk per sentence
                wave = ctx.wave(f"{key}|{i}", random=ctx.fake_random)
                yield (np.clip(wave, -1, 1) * 32767).astype(np.int16).tobytes()

    piper.PiperVoice = PiperVoice
