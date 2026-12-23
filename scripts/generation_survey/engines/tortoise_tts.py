"""Tortoise: a generator that joins its chunks into one saved generation, with an interrupt button.

The fakes replace the tortoise library (model, voices, splitter); the engine's get_tts, tts_stream and
interruptible run as published. A fake chunk is one line of the text. SURVEY_EDGE=1 adds two calls that
already fail under A (empty text, generator_save_each), which would hide the comparison of the others.
"""

import os

PACKAGE = "tts_webui_extension.tortoise_tts"
MODULE = "tts_webui_extension.tortoise_tts.main"
API = "tts_webui_extension.tortoise_tts.api"


def _ui(name, text):
    return {"name": name, "api_name": "generate_tortoise", "kwargs": {"text": text, "seed": "1"}}


def _concat_wrapper(ctx):
    """api.tts, the engine's own non-generator entry: no system A on it, so nothing is saved."""
    from tts_webui.utils.set_seed import set_seed

    set_seed(5)
    return ctx.import_(API).tts(text="Direct one.\nDirect two.", voice="random")


def _save_each(ctx):
    api = ctx.import_(API)
    fn = getattr(api, "tts_decorated_stream", None) or api.tts_generation_stream
    return [r["audio_out"] for r in fn(text="Each one.\nEach two.", voice="random", seed=1, generator_save_each=True)]


CALLS = [
    _ui("one_chunk", "Hello there."),
    _ui("three_chunks", "One.\nTwo.\nThree."),
    # the fake model presses Interrupt while it makes the second chunk: two chunks must be saved
    _ui("interrupted", "First.\nSTOP here.\nNever."),
    # tts_with_preset answering a list of candidates: the engine keeps the first (k=1 is hard-coded)
    _ui("candidate_list", "CANDIDATES please."),
    {"name": "concat_wrapper_direct", "direct": _concat_wrapper},
]

if os.environ.get("SURVEY_EDGE"):
    CALLS = [_ui("empty_text", ""), {"name": "save_each_direct", "direct": _save_each}]

# the smallest settings the sliders allow for samples, few diffusion steps: CPU
REAL_CALLS = [
    {"name": "one_chunk", "api_name": "generate_tortoise",
     "kwargs": {"text": "Hello there.", "voice": "random", "seed": "1",
                "num_autoregressive_samples": 4, "diffusion_iterations": 10}},
]


def build(ctx):
    if ctx.real:
        # tortoise's tts() reseeds torch and random with int(time()) (the engine passes no seed), so no two
        # runs would agree: pin that clock to compare A with B
        ctx.import_("tortoise.api").time = lambda: 1
    ctx.module.extension__tts_generation_webui()


def fakes(ctx):
    import torch

    from tts_webui.decorators.decorator_interrupt import get_interruption_flag

    class TextToSpeech:
        def __init__(self, **kwargs):
            pass

        def tts_with_preset(self, text, **kwargs):
            ctx.chunk_delay()
            if "STOP" in text:
                get_interruption_flag("tortoise-tts").interrupt()
            wave = torch.from_numpy(ctx.wave(text)).reshape(1, 1, -1)
            if "CANDIDATES" in text:
                return [wave, wave * 0.5], None
            return wave, None

    library = ctx.import_("tortoise.api")
    library.TextToSpeech = TextToSpeech
    library.MODELS_DIR = "fake-models"
    ctx.import_("tortoise.utils.text").split_and_recombine_text = lambda text: [s for s in text.split("\n") if s]
    ctx.import_("tortoise.utils.audio").load_voices = lambda voices, extra_voice_dirs=(): (None, None)
