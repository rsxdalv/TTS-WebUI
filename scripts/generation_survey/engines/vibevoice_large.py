"""VibeVoice 1.5B / Large (the root package of the vibevoice repo, the one extensions.json installs).

It has no system A decorators and calls no dictionarize: the spec is here to show that
B changes nothing for it (nothing is saved by A, nothing may be saved by B).
"""

PACKAGE = "tts_webui_extension.vibevoice"
MODULE = "tts_webui_extension.vibevoice.main"
REPO = "vibevoice"


def _podcast(names, fn):
    return fn.__name__ == "generate_podcast_wrapper"


def adapter_call(ctx):
    adapter = ctx.import_("tts_webui_extension.vibevoice.openai_api_adapter")
    return adapter._make_tts_fn()("vibevoice", "Hello from the API.", "en-Alice_woman", None, {})


CALLS = [
    {"name": "podcast_large", "match": _podcast, "index": 0, "kwargs": {"script": "Speaker 0: Hello."}},
    {"name": "podcast_1_5b", "match": _podcast, "index": 1, "kwargs": {"script": "Speaker 0: Hello."}},
    {"name": "openai_adapter", "direct": adapter_call},
]


def fakes(ctx):
    import os
    import queue
    import types

    import numpy as np
    import torch

    api = ctx.import_("tts_webui_extension.vibevoice.backend_api")
    # the voices the tabs select by default; only their names are read
    os.makedirs("voices/vibevoice", exist_ok=True)
    for voice in ("en-Alice_woman", "en-Carter_man", "en-Frank_man", "en-Maya_woman"):
        open(f"voices/vibevoice/{voice}.wav", "wb").close()

    class Streamer:
        def __init__(self, **kwargs):
            self.items = queue.Queue()

        def put(self, item):
            self.items.put(item)

        def end(self):
            self.items.put(None)

        def get_stream(self, index):
            return iter(self.items.get, None)

    class Processor:
        tokenizer = None

        def __call__(self, text, **kwargs):
            return {"text": text}

    class Model:
        def set_ddpm_inference_steps(self, num_steps):
            pass

        def generate(self, text=None, audio_streamer=None, **kwargs):
            chunks = [torch.from_numpy(ctx.wave((text, i), random=False)) for i in range(3)]
            if audio_streamer is None:
                return types.SimpleNamespace(speech_outputs=[torch.cat(chunks)])
            for chunk in chunks:
                audio_streamer.put(chunk)
            audio_streamer.end()

    def load_model(self):
        self.processor = Processor()
        self.model = Model()

    api.VibeVoiceDemo.load_model = load_model
    api.VibeVoiceDemo.read_audio = lambda self, path, target_sr=24000: np.zeros(100)
    api.AudioStreamer = Streamer
    # the log shows the elapsed time: stop the clock so that two runs print the same
    api.time = types.SimpleNamespace(time=lambda: 0.0, sleep=lambda seconds: None)


def built(ctx):
    """--real stops here: the smaller model is about 5.4 GB (Large about 18.7 GB), so nothing is generated."""
    api = ctx.import_("tts_webui_extension.vibevoice.backend_api")
    return [api.VibeVoiceForConditionalGenerationInference.__name__, api.VibeVoiceProcessor.__name__]


def empty_voices_dir(ctx):
    """What the tabs do when voices/vibevoice exists and holds no audio file (broken without B too)."""
    import os

    api = ctx.import_("tts_webui_extension.vibevoice.backend_api")
    os.makedirs("voices/vibevoice", exist_ok=True)
    try:
        api.VibeVoiceDemo(model_path="unused", device="cpu")
    except Exception as e:
        return f"{type(e).__name__}: {e}"
    finally:
        os.rmdir("voices/vibevoice")
    return "built"


REAL_CALLS = [
    {"name": "import_and_build", "direct": built},
    {"name": "empty_voices_dir", "direct": empty_voices_dir},
]
