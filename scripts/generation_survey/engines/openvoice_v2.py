"""OpenVoice V2: two generate functions, tts_v1 ("openvoice") and tts_v2 ("openvoice_v2").

The published loader call of tts_v2 passes model_name_v2=, which get_openvoice_models
does not accept, so the V2 tab always fails. "v2_as_published" records that; "v2"
runs tts_v2 with that one argument dropped so the effects around it can be compared.
"""

import os
import sys
import types

PACKAGE = "tts_webui_extension.openvoice_v2"
MODULE = "tts_webui_extension.openvoice_v2.main"

V1 = {"text": "Hello from version one.", "reference_audio": "ref.wav", "seed": 1}
V2 = {"text": "Hello from version two.", "reference_audio": "ref.wav", "seed": 1}

_loaders = {}


def _error_of(fn):
    try:
        fn()
    except BaseException as e:
        return f"{type(e).__name__}: {e}"
    return "no error"


def v2_as_published(ctx):
    module = ctx.module
    module.get_openvoice_models = _loaders["published"]
    try:
        return _error_of(lambda: module.tts_v2(**V2))
    finally:
        module.get_openvoice_models = _loaders["shim"]


def v2_after_v1_cache(ctx):
    """The loader caches by model_name only: a V1 load is handed to a later V2 request."""
    unload = ctx.import_("tts_webui.utils.manage_model_state").unload_model
    load = _loaders["published"]
    unload("openvoice_v2", silent=True)
    load(model_name="camenduru/OpenVoice", use_v2=False)
    models = load(model_name="camenduru/OpenVoice", use_v2=True)
    unload("openvoice_v2", silent=True)
    return {"has_v2_converter": "tone_color_converter_v2" in models}


CALLS = [
    {"name": "v2_as_published", "direct": v2_as_published},
    {"name": "v2", "api_name": "openvoice_v2", "kwargs": V2},
    {"name": "v1", "api_name": "openvoice_v1", "kwargs": V1},
    {"name": "v2_after_v1_cache", "direct": v2_after_v1_cache},
]

# Real run: V1 as published. V2 cannot run as published (recorded by v2_as_published),
# so "v2" uses the same loader shim as the stubbed run, and only the English MeloTTS
# voice is loaded to keep the downloads small (the other languages fail in the
# loader's own per-language try).
# --real: a few seconds of mono speech to clone from
REF_WAV = os.environ.get("SURVEY_OPENVOICE_REF", "/tmp/openvoice_v2.ref.wav")
REAL_CALLS = [
    {"name": "v2_as_published", "direct": lambda ctx: v2_as_published(ctx)},
    {"name": "v1", "api_name": "openvoice_v1", "kwargs": {**V1, "reference_audio": REF_WAV}},
    {"name": "v2_after_v1_unload", "direct": lambda ctx: ctx.import_("tts_webui.utils.manage_model_state").unload_model("openvoice_v2", silent=True)},
    {"name": "v2", "api_name": "openvoice_v2", "kwargs": {**V2, "reference_audio": REF_WAV}},
]


def build(ctx):
    module = ctx.module
    if ctx.real:
        import os

        # the engine downloads into ./data/models of each run's fresh cwd; share one copy
        shared = os.environ.get("SURVEY_MODEL_DIR")
        if shared:
            os.makedirs(shared, exist_ok=True)
            os.makedirs("data", exist_ok=True)
            os.symlink(shared, "data/models")
        _shim_loader(module)
        melo = ctx.import_("melo.api")
        real_tts = melo.TTS

        def english_only(language, **kwargs):
            if language != "EN":
                raise RuntimeError("not loaded by the survey")
            return real_tts(language=language, **kwargs)

        melo.TTS = english_only
    module.extension__tts_generation_webui()


def _shim_loader(module):
    original = module.get_openvoice_models

    def shim(model_name="default", model_name_v2=None, use_v2=True):
        return original(model_name, use_v2=use_v2)

    _loaders.update(published=original, shim=shim)
    module.get_openvoice_models = shim


def fakes(ctx):
    import numpy as np
    import torch
    from scipy.io import wavfile

    module = ctx.module
    rate = 22050

    def write(path, audio):
        wavfile.write(path, rate, np.asarray(audio, dtype=np.float32))

    class BaseSpeakerTTS:
        def __init__(self, config, device="cpu"):
            pass

        def load_ckpt(self, path):
            pass

        def tts(self, text, output_path, speaker="default", language="English"):
            write(output_path, ctx.wave(f"{text}|{speaker}|{language}"))

    class ToneColorConverter(BaseSpeakerTTS):
        def convert(self, audio_src_path, src_se, tgt_se, output_path, message=""):
            write(output_path, wavfile.read(audio_src_path)[1] * 0.5)

    class MeloTTS:
        def __init__(self, language, device="cpu"):
            key = "EN-Default" if language.startswith("EN") else language
            self.hps = types.SimpleNamespace(data=types.SimpleNamespace(spk2id={key: 0}))

        def tts_to_file(self, text, speaker_id, output_path, speed=1.0):
            write(output_path, ctx.wave(f"{text}|{speaker_id}|{speed}"))

    openvoice = ctx.import_("openvoice")
    api = ctx.import_("openvoice.api")
    api.BaseSpeakerTTS = BaseSpeakerTTS
    api.ToneColorConverter = ToneColorConverter
    openvoice.se_extractor = types.SimpleNamespace(
        get_se=lambda path, converter, **kwargs: (torch.zeros(1), "ref")
    )
    ctx.import_("melo")
    ctx.import_("melo.api").TTS = MeloTTS

    soundfile = types.ModuleType("soundfile")
    soundfile.read = lambda path: (wavfile.read(path)[1].astype(np.float64), rate)
    sys.modules["soundfile"] = soundfile

    module.download_model = lambda *args, **kwargs: None
    torch.load = lambda *args, **kwargs: torch.zeros(1)

    _shim_loader(module)
