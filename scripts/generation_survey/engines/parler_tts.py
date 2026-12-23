"""Parler-TTS. Fakes replace the model and tokenizer classes, so api.tts() and its model cache run."""

PACKAGE = "tts_webui_extension.parler_tts"
MODULE = "tts_webui_extension.parler_tts.main"

API = "tts_webui_extension.parler_tts.api"
ADAPTER = "tts_webui_extension.parler_tts.openai_api_adapter"


def build(ctx):
    if ctx.real:
        import os

        # the engine caches under the cwd, which is new for every variant: download once
        shared = os.environ.get("SURVEY_PARLER_CACHE")
        if shared:
            ctx.import_(API).LOCAL_MODEL_DIR = shared
    ctx.module.extension__tts_generation_webui()


def _adapter_call(ctx):
    """What the OpenAI API runs. It calls api.tts, never the decorated function: nothing is saved."""
    from tts_webui.utils.set_seed import set_seed

    set_seed(1)  # the adapter has no seed of its own
    tts_fn = ctx.import_(ADAPTER)._make_tts_fn()
    return tts_fn("parler-tts", "Hello from the API.", None, None, {})


CALLS = [
    {"name": "tts", "api_name": "parler_tts", "kwargs": {"text": "Hello there.", "seed": 1}},
    {"name": "openai_adapter", "direct": _adapter_call},
]

REAL_CALLS = CALLS


def fakes(ctx):
    import torch

    api = ctx.import_(API)
    api.SAMPLE_RATE = 44100

    class Encoded:
        def __init__(self, text):
            self.input_ids = text
            self.attention_mask = None

        def to(self, device):
            return self

    class Tokenizer:
        @staticmethod
        def from_pretrained(*args, **kwargs):
            return lambda text, return_tensors=None: Encoded(text)

    class Model:
        @staticmethod
        def from_pretrained(*args, **kwargs):
            return Model()

        def to(self, device):
            return self

        def generate(self, input_ids, prompt_input_ids, **kwargs):
            return torch.from_numpy(ctx.wave(f"{input_ids}|{prompt_input_ids}")).unsqueeze(0)

    api.AutoTokenizer = Tokenizer
    ctx.import_("parler_tts").ParlerTTSForConditionalGeneration = Model
