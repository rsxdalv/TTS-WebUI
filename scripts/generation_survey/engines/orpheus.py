"""Orpheus TTS. The fakes replace llama.cpp and the SNAC decoder below infer.load(); the engine's
get_model(), tts(), synthesize(), token reading and decode() run as published.

The model name is "orpheus_tts" (decorator_add_model_type), not the package name "orpheus".
The direct call is the OpenAI API adapter, which calls tts() without the UI and saves nothing.
"""

import hashlib
import os
import pathlib
import sys

PACKAGE = "tts_webui_extension.orpheus"
MODULE = "tts_webui_extension.orpheus.main"

OPENAI_TTS_API = (
    pathlib.Path(os.environ.get("SURVEY_ENGINES_DIR", "/home/user/engines"))
    / "openai_tts_api"
    / "tts_webui_extension"
    / "openai_tts_api"
)

# more than 30 words: two parts, joined with a pause
LONG_TEXT = (
    "<sigh> This first sentence is here to make the text long enough to be cut in two. "
    "The second sentence follows it, and it has to be long as well so that both do not fit "
    "into one part of thirty words."
)


def _adapter(ctx, params):
    """openai_api_adapter._tts_fn, with the real harness result_to_wav."""
    import importlib.util

    name = "tts_webui_extension.openai_tts_api.harness"
    loader = importlib.util.spec_from_file_location(name, OPENAI_TTS_API / "harness" / "helpers.py")
    module = importlib.util.module_from_spec(loader)
    loader.loader.exec_module(module)
    sys.modules[name] = module
    adapter = ctx.import_("tts_webui_extension.orpheus.openai_api_adapter")
    ctx.fake_random = False  # no host seed on this path
    try:
        data = adapter._tts_fn("orpheus-tts", "Hello there.", "leo", 1.0, params)
    finally:
        ctx.fake_random = True
    return {"bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()[:16]}


def _progress(ctx):
    """What the engine reported to gr.Progress during the calls above.

    Empty today under A as well: a new gr.Progress() is falsy (it defines __len__), so tts()'s
    `progress or (lambda ...)` throws it away.
    """
    return ctx.progress_reports


CALLS = [
    {"name": "tts", "api_name": "orpheus_tts_generate", "kwargs": {"text": "Hello there.", "seed": 1}},
    # the UI sends the seed as a string; two parts
    {"name": "tts_long", "api_name": "orpheus_tts_generate",
     "kwargs": {"text": LONG_TEXT, "voice": "zoe", "temperature": 0.9, "seed": "7", "device": "cpu"}},
    {"name": "openai_adapter", "direct": lambda ctx: _adapter(ctx, {})},
    {"name": "progress", "direct": _progress},
]

REAL_CALLS = [
    {"name": "tts", "api_name": "orpheus_tts_generate",
     "kwargs": {"text": "Hello there.", "seed": 1, "device": "cpu"}},
    {"name": "tts_tag", "api_name": "orpheus_tts_generate",
     "kwargs": {"text": "Well <laugh> that worked.", "voice": "leo", "seed": "7", "device": "cpu"}},
    {"name": "openai_adapter",
     "direct": lambda ctx: _adapter(ctx, {"seed": 3, "device": "cpu"})},
]


def fakes(ctx):
    import gradio as gr
    import torch

    infer = ctx.import_("tts_webui_extension.orpheus.infer")
    ctx.fake_random = True
    ctx.progress_reports = []
    gr.Progress.__call__ = lambda self, progress, desc=None, **kwargs: ctx.progress_reports.append(desc)

    class Llama:
        def tokenize(self, text, add_bos=True, special=False):
            return list(text)

        def reset(self):
            pass

        def set_seed(self, seed):
            self.seed = seed

        def generate(self, prompt, **kwargs):
            key = f"{self.seed}|{bytes(t for t in prompt if t < 256)}|{sorted(kwargs.items())}"
            digest = hashlib.sha256(key.encode()).digest()
            for frame in range(3):
                for slot in range(7):
                    yield infer.AUDIO_BASE + slot * infer.CODES + digest[frame * 7 + slot]
            yield infer.END_OF_SPEECH

    class Snac:
        def parameters(self):
            return iter([torch.zeros(1)])

        def decode(self, codes):
            key = str([c.tolist() for c in codes])
            return torch.from_numpy(ctx.wave(key, random=ctx.fake_random))[None, None]

    infer.load = lambda quant="", device="auto": infer.Model(llm=Llama(), snac=Snac(), device="cpu")
