"""OpenVoice (V1). Fakes replace the loaded models, soundfile and langid; the engine's own tts() runs.

The fake models write outputs/tmp.wav and outputs/output.wav as the real ones do, so those
show up as extra files. For --real, OPENVOICE_REFERENCE names a speech clip to clone, and
OPENVOICE_MODEL_CACHE a directory that keeps the checkpoints between the variants.
"""

import os
import sys
import types

PACKAGE = "tts_webui_extension.openvoice"
MODULE = "tts_webui_extension.openvoice.main"

SAMPLE_RATE = 22050

_fake = {"reference_audio": "reference.wav", "style": "default", "seed": 1}
CALLS = [
    {"name": "tts_en", "api_name": "openvoice", "kwargs": {**_fake, "text": "Hello there."}},
    {"name": "tts_en_style", "api_name": "openvoice",
     "kwargs": {**_fake, "text": "Good morning to you.", "style": "cheerful"}},
    {"name": "tts_zh", "api_name": "openvoice", "kwargs": {**_fake, "text": "你好，今天天气很好。"}},
]

REAL_CALLS = [
    {"name": "tts_en", "api_name": "openvoice", "kwargs": {
        "text": "Hello there, this is a short test.", "style": "default", "seed": 1,
        "reference_audio": os.environ.get("OPENVOICE_REFERENCE", "/tmp/openvoice_reference.wav")}},
]


def build(ctx):
    cache = os.environ.get("OPENVOICE_MODEL_CACHE")
    if ctx.real and cache:
        # the engine downloads into ./data/models/openvoice; snapshot() does not follow the link
        os.makedirs(cache, exist_ok=True)
        os.makedirs("data/models", exist_ok=True)
        os.symlink(cache, "data/models/openvoice")
    ctx.module.extension__tts_generation_webui()


def fakes(ctx):
    import numpy as np
    from scipy.io.wavfile import read, write

    def sf_read(path):
        sr, data = read(path)
        return data.astype(np.float64), sr  # soundfile's default dtype

    soundfile = types.ModuleType("soundfile")
    soundfile.read = sf_read
    sys.modules["soundfile"] = soundfile

    class Langid:
        def classify(self, text):
            return ("zh" if any("\u4e00" <= c <= "\u9fff" for c in text) else "en", 1.0)

    class Base:
        def tts(self, text, output_path, speaker, language):
            write(output_path, SAMPLE_RATE, ctx.wave(f"{text}|{speaker}|{language}"))

    class Converter:
        def convert(self, audio_src_path, src_se, tgt_se, output_path, message):
            sr, data = read(audio_src_path)
            write(output_path, sr, (data * 0.5).astype(np.float32))

    class SeExtractor:
        def get_se(self, reference_audio, converter, target_dir, vad):
            return "target_se", "wavs_folder"

    def get_openvoice_models(model_name="camenduru/OpenVoice"):
        os.makedirs("outputs", exist_ok=True)
        return {
            "en_base_speaker_tts": Base(),
            "zh_base_speaker_tts": Base(),
            "tone_color_converter": Converter(),
            "en_source_default_se": "en_default_se",
            "en_source_style_se": "en_style_se",
            "zh_source_se": "zh_se",
            "device": "cpu",
            "output_dir": "outputs",
            "se_extractor": SeExtractor(),
        }

    ctx.module.langid = Langid()
    ctx.module.get_openvoice_models = get_openvoice_models
