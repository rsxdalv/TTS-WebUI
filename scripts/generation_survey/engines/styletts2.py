"""StyleTTS2. Fakes replace the styletts2 package; get_model, find_local_model and tts() run as published."""

import os

PACKAGE = "tts_webui_extension.styletts2"
MODULE = "tts_webui_extension.styletts2.main"


def _pin():
    """The API calls take no seed, so pin the fake's noise here (stubbed runs only)."""
    import random

    import numpy as np
    import torch

    random.seed(1)
    np.random.seed(1)
    torch.manual_seed(1)


def _api(ctx):
    """What the harness server calls for POST /v1/audio/speech (openai_api_adapter._tts_fn)."""
    _pin()
    adapter = ctx.import_("tts_webui_extension.styletts2.openai_api_adapter")
    return adapter._tts_fn("styletts2", "Hello there.", "alloy", 1.0, {"diffusion_steps": 3})


def _legacy_api(ctx):
    """The call of openai_tts_api services/adapters.py _styletts2_adapter."""
    _pin()
    return ctx.module.tts("Hello there.", voice="alloy", speed=1.0)


_UI = [
    {"name": "tts", "api_name": "style_tts2_generate", "kwargs": {"text": "Hello there.", "seed": 1}},
    {"name": "phonemize", "api_name": "style_tts2_phonemize", "kwargs": {"Text": "Hello there."}},
]

CALLS = [*_UI, {"name": "openai_adapter", "direct": _api}, {"name": "legacy_openai_adapter", "direct": _legacy_api}]

# the two API calls have no seed, so their audio differs run to run with real weights
REAL_CALLS = [
    *_UI,
    {"name": "openai_adapter", "direct": lambda ctx: _shape(_api(ctx))},
    {"name": "legacy_openai_adapter", "direct": lambda ctx: _shape(_legacy_api(ctx))},
]


def _shape(result):
    sr, audio = result["audio_out"]
    return {"keys": sorted(result), "sample_rate": sr, "dtype": str(audio.dtype), "dims": audio.ndim,
            "has_audio": len(audio) > sr // 4}


def build(ctx):
    # --real where the engine's GitHub downloads are blocked: SURVEY_STYLETTS2_MODELS names a folder
    # with libritts/{one .pth, config.yml with absolute ASR/F0/PLBERT paths}, the engine's own-weights feature
    local = os.environ.get("SURVEY_STYLETTS2_MODELS")
    if ctx.real and local:
        ctx.module.MODELS_DIR = local
    ctx.module.extension__tts_generation_webui()


def fakes(ctx):
    class Model:
        def __init__(self, model_checkpoint_path=None, config_path=None):
            pass

        def inference(self, text, **kwargs):
            return ctx.wave(f"{text}|{sorted(kwargs.items())}", random=True)

    class Phonemizer:
        def phonemize(self, text):
            return text.lower()

    ctx.import_("styletts2.tts").StyleTTS2 = Model
    ctx.import_("styletts2.phoneme").PhonemeConverterFactory.load_phoneme_converter = lambda name: Phonemizer()
    ctx.import_("nltk.tokenize").word_tokenize = str.split
