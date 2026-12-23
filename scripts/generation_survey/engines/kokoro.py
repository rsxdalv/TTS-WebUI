"""Kokoro: the reference spec. Fakes replace the model, not the engine's own tts().

The direct calls are the callers of tts() that do not go through dictionarize: the engine's
own OpenAI registrar and the in-process adapter of the openai_tts_api repo. Neither may
start writing to outputs/ (the run's file list would show it).
"""

import hashlib
import os
import pathlib
import sys
import types

PACKAGE = "tts_webui_extension.kokoro"
MODULE = "tts_webui_extension.kokoro.main"

OPENAI_TTS_API = (
    pathlib.Path(os.environ.get("SURVEY_ENGINES_DIR", "/home/user/engines"))
    / "openai_tts_api"
    / "tts_webui_extension"
    / "openai_tts_api"
)


def _load_file(name, path):
    import importlib.util

    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _seed():
    """These callers pass no seed, so make the fake model's noise repeat."""
    import random

    import numpy as np
    import torch

    torch.manual_seed(1)
    np.random.seed(1)
    random.seed(1)


def _digest(data):
    return {"bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()[:16]}


def engine_adapter(ctx):
    """openai_api_adapter._tts_fn, with the real harness result_to_wav."""
    name = "tts_webui_extension.openai_tts_api.harness"
    sys.modules[name] = _load_file(name, OPENAI_TTS_API / "harness" / "helpers.py")
    adapter = ctx.import_("tts_webui_extension.kokoro.openai_api_adapter")
    _seed()
    return _digest(adapter._tts_fn("kokoro", "Hello there.", "af_heart", 1.0, {}))


def engine_adapter_voices(ctx):
    adapter = ctx.import_("tts_webui_extension.kokoro.openai_api_adapter")
    return len(adapter._voices_fn("kokoro"))


def api_extension_adapter(ctx):
    """openai_tts_api services/adapters.py: `from ...kokoro.main import tts`, called as is."""
    registry = types.ModuleType("tts_webui_extension.openai_tts_api.services.tts_adapter_registry")
    registered = {}
    registry.register_tts_adapter = lambda name, fn: registered.__setitem__(name, fn)
    registry.register_tts_streaming_adapter = lambda name, fn: None
    sys.modules[registry.__name__] = registry
    _load_file("survey_openai_adapters", OPENAI_TTS_API / "services" / "adapters.py")
    _seed()
    result = registered["kokoro"]("kokoro", "Hello there.", "af_heart", 1.0, {})
    sample_rate, audio = result["audio_out"]
    return {"keys": list(result), "sample_rate": sample_rate, "audio": _digest(audio.tobytes())}


CALLS = [
    {"name": "tts", "api_name": "kokoro", "kwargs": {"text": "Hello there.", "seed": 1}},
    # the UI sends the seed as a string; a voice formula and two chunks
    {"name": "tts_formula", "api_name": "kokoro",
     "kwargs": {"text": "Second one. Two chunks.", "voice": "af_heart * 0.5 + af_bella * 0.5",
                "speed": 1.2, "seed": "7"}},
    {"name": "tokenize", "needs": ["text", "voice"], "match": lambda names, fn: fn.__name__ == "tokenize_first",
     "kwargs": {"Text to generate": "Hello there.", "Voice": "af_heart"}},
    {"name": "engine_adapter", "direct": engine_adapter},
    {"name": "engine_adapter_voices", "direct": engine_adapter_voices},
    {"name": "api_extension_adapter", "direct": api_extension_adapter},
]

REAL_CALLS = [
    {"name": "tts", "api_name": "kokoro", "kwargs": {"text": "Hello there.", "seed": 1, "use_gpu": False}},
    {"name": "tts_formula", "api_name": "kokoro",
     "kwargs": {"text": "Second one. Two chunks.\nThis is the second line.", "voice": "af_heart * 0.5 + af_bella * 0.5",
                "speed": 1.2, "seed": "7", "use_gpu": False}},
    {"name": "tokenize", "match": lambda names, fn: fn.__name__ == "tokenize_first",
     "kwargs": {"Text to generate": "Hello there.", "Voice": "af_heart"}},
    {"name": "engine_adapter", "direct": engine_adapter},
    {"name": "api_extension_adapter", "direct": api_extension_adapter},
]


def fakes(ctx):
    import torch

    module = ctx.module

    class Pipeline:
        def __call__(self, text, voice, speed=1):
            for sentence in [s for s in text.split(". ") if s]:
                yield sentence, "hɛlˈO", None

    class Model:
        def __call__(self, phonemes, ref_s, speed):
            return torch.from_numpy(ctx.wave(phonemes))

    module.get_pipeline = lambda lang_code: Pipeline()
    module.get_voice = lambda voice: torch.zeros(510, 1, 256)
    module.get_model = lambda model_name="", use_gpu=False: Model()
