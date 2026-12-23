"""Higgs V2: a UI handler and an API adapter, neither of which saves a generation.

Fakes replace the serve engine and Whisper, so the engine's get_engine, _tts_generator,
tts, generate_audio and the adapter's _tts_fn all run. The decorated function
(gradio_app.tts_decorated) has no caller; SURVEY_HIGGS_PROBE=1 calls it anyway (only
meaningful for A, B_legacy and B_plain: the patch removes it).
"""

import os
import types

PACKAGE = "tts_webui_extension.higgs_v2"
MODULE = "tts_webui_extension.higgs_v2.main"

PKG = "tts_webui_extension.higgs_v2"
DEVICES = []


def _is_ui(names, fn):
    return "speaker0_custom_audio_upload" in names


def _api(ctx, voice=None):
    adapter = ctx.import_(f"{PKG}.openai_api_adapter")
    folder = os.path.abspath("voices-fake")
    os.makedirs(folder, exist_ok=True)
    open(os.path.join(folder, "ref.wav"), "wb").close()
    adapter._voices_dir = lambda: folder
    return adapter._tts_fn("higgs_v2", "Hello there.", voice, 1.0, {"seed": 1})


CALLS = [
    {"name": "ui_smart", "match": _is_ui, "kwargs": {"transcript": "Hello there.", "seed": 1}},
    {"name": "ui_clone", "match": _is_ui, "kwargs": {
        "transcript": "Hello there.", "seed": 1, "voice_type": "Voice Clone",
        "ref_audio_dropdown": "Custom Upload", "custom_audio_upload": "ref.wav"}},
    {"name": "api", "direct": lambda ctx: _api(ctx)},
    {"name": "api_voice", "direct": lambda ctx: _api(ctx, "ref.wav")},
    {"name": "api_tts", "direct": lambda ctx: ctx.import_(f"{PKG}.api").tts("Hello there.", seed=1)},
    # which device the engine's own get_engine handed to the serve engine on this CPU machine
    {"name": "device_passed", "direct": lambda ctx: list(DEVICES)},
]

if os.environ.get("SURVEY_HIGGS_PROBE"):
    CALLS.append({"name": "dead_tts_decorated", "direct": lambda ctx: ctx.import_(
        f"{PKG}.gradio_app").tts_decorated(text="Hello there.", seed=1)})

REAL_CALLS = [
    {"name": "api_tts", "direct": lambda ctx: ctx.import_(f"{PKG}.api").tts("Hello there.", seed=1)},
]


def fakes(ctx):
    import torch

    types_module = ctx.import_("boson_multimodal.data_types")

    class Record:
        def __init__(self, **kwargs):
            self.__dict__.update(kwargs)

        def __repr__(self):
            return f"{type(self).__name__}({sorted(self.__dict__.items())})"

    class AudioContent(Record):
        def __repr__(self):
            return f"AudioContent({os.path.basename(self.audio_url)})"

    class Message(Record):
        pass

    class ChatMLSample(Record):
        pass

    types_module.AudioContent = AudioContent
    types_module.Message = Message
    types_module.ChatMLSample = ChatMLSample

    class HiggsAudioServeEngine:
        def __init__(self, model_path, tokenizer_path, device="cuda"):
            DEVICES.append(device)

        def generate(self, chat_ml_sample, temperature, seed=None, **kwargs):
            key = (chat_ml_sample.messages, temperature, seed, sorted(kwargs.items()))
            audio = torch.from_numpy(ctx.wave(key, random=False))
            # both paths seed torch themselves, and only torch
            audio = audio + 0.01 * torch.rand(audio.shape[0])
            return types.SimpleNamespace(audio=audio, sampling_rate=24000)

    serve = ctx.import_("boson_multimodal.serve.serve_engine")
    serve.HiggsAudioServeEngine = HiggsAudioServeEngine
    serve.HiggsAudioResponse = object

    class Whisper:
        def transcribe(self, path):
            return {"text": "reference words"}

    ctx.import_("whisper").load_model = lambda name, device=None: Whisper()

    soundfile = ctx.import_("soundfile")
    if type(soundfile).__name__ == "StubModule":
        from scipy.io.wavfile import write

        soundfile.write = lambda path, data, rate: write(path, rate, data)

    # the UI handler returns a random temp path: make it the same file name in every run
    count = []

    def named_temporary_file(delete=False, suffix=""):
        count.append(1)
        return types.SimpleNamespace(name=f"ui-tempfile-{len(count)}{suffix}")

    ctx.import_(f"{PKG}.gradio_app").tempfile = types.SimpleNamespace(
        NamedTemporaryFile=named_temporary_file
    )
