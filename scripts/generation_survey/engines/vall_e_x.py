"""VALL-E X: fakes replace the valle_x library, not the engine's own generate_audio_gradio() / api.tts()."""

import os
import tempfile

PACKAGE = "tts_webui_extension.vall_e_x"
MODULE = "tts_webui_extension.vall_e_x.main"
ENV = {"TORCH_FORCE_NO_WEIGHTS_ONLY_LOAD": "1"}  # as in extensions.json

COMMON = {"language": "English", "accent": "no-accent", "seed": "1"}  # the seed Textbox sends a string


def _adapter(ctx):
    """What the engine's own OpenAI API server calls (openai_api_adapter._tts_fn)."""
    import torch

    torch.manual_seed(7)
    import random

    import numpy as np

    np.random.seed(7)
    random.seed(7)
    adapter = ctx.import_("tts_webui_extension.vall_e_x.openai_api_adapter")
    return adapter._tts_fn("vall-e-x", "Hello from the API.", "", 1.0, {"language": "English", "extra": 1})


CALLS = [
    {"name": "generate", "api_name": "vall_e_x_generate",
     "kwargs": {"text": "Hello there.", "mode": "short", **COMMON}},
    {"name": "generate_long", "api_name": "vall_e_x_generate",
     "kwargs": {"text": "Second one. Two parts.", "mode": "sliding-window", **COMMON}},
    {"name": "tokenize", "api_name": "vall_e_x_tokenize",
     "kwargs": {"Text": "Hello there.", "Language": "English"}},
    {"name": "split", "api_name": "vall_e_x_split_text_into_sentences",
     "kwargs": {"Text": "One. Two."}},
    {"name": "openai_adapter", "direct": _adapter},
]

# Not in the real run: "split" and the long modes with English text raise LookupError under A on a fresh install
# (NLTK's punkt_tab is never downloaded), so they cannot be compared.
REAL_CALLS = [
    CALLS[0],
    CALLS[2],
    CALLS[4],
]


def build(ctx):
    if ctx.real:
        # The engine downloads its 1.4 GB checkpoint to ./data/models/; share one copy between the variants.
        # A symlinked directory is not walked by the harness snapshot.
        cache = os.environ.get("SURVEY_VALLE_DATA") or os.path.join(tempfile.gettempdir(), "survey-vall_e_x-data")
        os.makedirs(os.path.join(cache, "models"), exist_ok=True)
        os.symlink(cache, "data")
    ctx.module.extension__tts_generation_webui()


def fakes(ctx):
    generation = ctx.import_("valle_x.utils.generation")
    cutter = ctx.import_("valle_x.utils.sentence_cutter")

    # the real tables of valle_x/macros.py
    generation.SAMPLE_RATE = 24000
    generation.langdropdown2token = {"English": "[EN]", "中文": "[ZH]", "日本語": "[JA]", "Mix": ""}
    generation.token2lang = {"[ZH]": "zh", "[JA]": "ja", "[EN]": "en", "": "mix"}
    generation.lang2token = {"zh": "[ZH]", "ja": "[JA]", "en": "[EN]", "mix": ""}

    class Tokenizer:
        def tokenize(self, text):
            return list(text)

    generation.text_tokenizer = Tokenizer()
    generation.preload_models = lambda checkpoints_dir: None

    def generate_audio(text, prompt=None, language="auto", accent="no-accent"):
        return ctx.wave(f"short|{text}|{prompt}|{language}|{accent}")

    def generate_audio_from_long_text(text, prompt=None, language="auto", accent="no-accent", mode="sliding-window"):
        return ctx.wave(f"long|{text}|{prompt}|{language}|{accent}|{mode}", 4800)

    generation.generate_audio = generate_audio
    generation.generate_audio_from_long_text = generate_audio_from_long_text
    cutter.split_text_into_sentences = lambda text: [s for s in text.split(". ") if s]
