"""Maha TTS. Fakes replace maha_tts.inference (the model), not the engine's api.tts().

The direct calls are the OpenAI registrar (openai_api_adapter), which calls the
undecorated api.tts: it may not start writing to outputs/ (the file list would show it).

The speaker clip lives outside the run's working directory and is linked into
voices/maha-tts/demo, so it is not part of the compared files. --real takes the
clips from SURVEY_MAHA_REF (a directory of mono wav files).
"""

import hashlib
import os
import tempfile

PACKAGE = "tts_webui_extension.maha_tts"
MODULE = "tts_webui_extension.maha_tts.main"


def build(ctx):
    ref = os.environ.get("SURVEY_MAHA_REF")
    if not ref:
        ref = tempfile.mkdtemp(prefix="maha-ref-")
        open(os.path.join(ref, "ref.wav"), "wb").close()  # only globbed, the model is fake
    os.makedirs("voices/maha-tts", exist_ok=True)
    os.symlink(ref, "voices/maha-tts/demo")
    ctx.module.extension__tts_generation_webui()


def _seed():
    """The adapter passes no seed, so make the fake model's noise repeat."""
    import random

    import numpy as np
    import torch

    torch.manual_seed(1)
    np.random.seed(1)
    random.seed(1)


def adapter_tts(ctx):
    """openai_api_adapter's tts_fn: what POST /v1/audio/speech runs."""
    adapter = ctx.import_("tts_webui_extension.maha_tts.openai_api_adapter")
    _seed()
    result = adapter._make_tts_fn()("maha_tts", "Hello there.", "demo", None, {})
    sample_rate, audio = result["audio_out"]
    return {
        "keys": list(result),
        "sample_rate": sample_rate,
        "sha256": hashlib.sha256(audio.tobytes()).hexdigest()[:16],
    }


def adapter_voices(ctx):
    """get_voices_fn as the harness server calls it: get_voices_fn(model)."""
    adapter = ctx.import_("tts_webui_extension.maha_tts.openai_api_adapter")
    try:
        return adapter._get_maha_tts_voices("maha_tts")
    except TypeError as error:
        return f"TypeError: {error}"


CALLS = [
    # the UI sends the seed as a string
    {"name": "tts", "api_name": "maha_tts",
     "kwargs": {"text": "Hello there.", "speaker_name": "demo", "seed": "1"}},
    {"name": "tts_hindi_cpu", "api_name": "maha_tts",
     "kwargs": {"text": "Second one.", "speaker_name": "demo", "seed": "7",
                "text_language": "hindi", "device": "cpu", "model_name": "Smolie-en"}},
    {"name": "adapter_tts", "direct": adapter_tts},
    {"name": "adapter_voices", "direct": adapter_voices},
]

REAL_CALLS = [
    {"name": "tts", "api_name": "maha_tts",
     "kwargs": {"text": "Hello there.", "speaker_name": "demo", "seed": "1", "device": "cpu"}},
]


def fakes(ctx):
    import numpy as np

    ctx.module.version = lambda name: "1.0.0"  # importlib.metadata of the absent maha_tts
    inference = ctx.import_("maha_tts.inference")

    class config:
        lang_index = {name: i for i, name in enumerate(ctx.module.config.langs)}

    def infer_tts(text, ref_clips, diffuser, diff_model, ts_model, vocoder, language=None):
        key = f"{text}|{len(ref_clips)}|{language.tolist()}"
        # int16 at 22050 Hz, as maha_tts.inference.infer_tts returns it
        return (ctx.wave(key) * 32767).astype(np.int16), 22050

    inference.config = config
    inference.infer_tts = infer_tts
    inference.load_models = lambda name, device=None: (object(), object(), object(), object())
