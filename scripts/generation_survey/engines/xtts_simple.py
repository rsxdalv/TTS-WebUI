"""XTTS-Simple: the `simple` branch of xtts_rvc_ui (extensions.json installs it from @simple).

Stubbed: the model download and coqui's TTS class are faked; get_xtts and run_xtts run.

--real needs XTTS_SURVEY_MODEL_DIR: a folder with XTTS v2.0.2 (config.json, model.pth,
vocab.json, dvae.pth, mel_stats.pth) and a voice sample voice.wav. It is linked to
./data/models/xtts/base in each variant's working directory.
"""

import os
import types

PACKAGE = "tts_webui_extension.xtts_simple"
MODULE = "tts_webui_extension.xtts_simple.main"
REPO = "xtts_rvc_ui"
REF = "origin/simple"

CALLS = [
    {"name": "tts", "api_name": "xtts_simple",
     "kwargs": {"text": "Hello there.", "seed": "1", "voice": "voice.wav", "speaker": "Ana"}},
    {"name": "refresh_speakers", "api_name": "xtts_simple_refresh_speakers"},
]

# The dropdown's default "base" is not a usable model path, so the real call names the folder.
REAL_CALLS = [
    {"name": "tts", "api_name": "xtts_simple",
     "kwargs": {"model_name": "data/models/xtts/base", "text": "Hello there.", "seed": "1",
                "voice": "data/models/xtts/base/voice.wav", "speaker": None}},
]


def build(ctx):
    if ctx.real:
        os.makedirs("data/models/xtts", exist_ok=True)
        os.symlink(os.environ["XTTS_SURVEY_MODEL_DIR"], "data/models/xtts/base")
    ctx.module.extension__tts_generation_webui()


def fakes(ctx):
    class FakeTTS:
        is_multi_speaker = True
        speakers = ["Ana", "Ben"]
        config = types.SimpleNamespace(audio={"output_sample_rate": 24000})

        def __init__(self, model_path=None, config_path=None):
            pass

        def to(self, device):
            return self

        def tts(self, text, speaker=None, language=None, speaker_wav=None, split_sentences=True):
            # like coqui: a list of numpy samples followed by integer zeros
            return list(ctx.wave(f"{text}|{speaker}|{language}|{speaker_wav}")) + [0] * 100

    ctx.module.download_models = lambda: None
    ctx.import_("TTS.api").TTS = FakeTTS
