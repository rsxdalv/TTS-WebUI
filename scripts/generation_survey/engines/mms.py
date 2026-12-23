"""MMS: the UI call, and the OpenAI adapter's tts_fn (it calls api.tts, not the decorated function).

The fakes replace transformers' VitsModel/VitsTokenizer, so the engine's own
preload_models_if_needed (with manage_model_state) and tts() run.
"""

import hashlib

PACKAGE = "tts_webui_extension.mms"
MODULE = "tts_webui_extension.mms.main"


def _seed_all():
    # The adapter path never seeds (in A or B); seed here so that two variants can be compared.
    import random

    import numpy as np
    import torch

    torch.manual_seed(1)
    np.random.seed(1)
    random.seed(1)


def _adapter(params):
    def call(ctx):
        adapter = ctx.import_("tts_webui_extension.mms.openai_api_adapter")
        _seed_all()
        try:
            # what the harness server passes: (model, text, voice, speed, params)
            return adapter._make_tts_fn()("mms", "Hello there.", None, 1.0, params)
        except Exception as e:
            return {"raised": f"{type(e).__name__}: {e}"}

    return call


CALLS = [
    {"name": "mms", "api_name": "mms", "kwargs": {"text": "Hello there.", "seed": 1}},
    {"name": "mms_non_default", "api_name": "mms", "kwargs": {
        "text": "Guten Tag.", "language": "deu", "speaking_rate": 1.5, "noise_scale": 0.5,
        "noise_scale_duration": 0.6, "seed": "2",
    }},
    {"name": "openai_adapter", "direct": _adapter({})},
    # a param the adapter also passes by name: see the notes ("Broken under A")
    {"name": "openai_adapter_language", "direct": _adapter({"language": "deu"})},
]


def fakes(ctx):
    import torch

    class Lang:
        def __init__(self, code):
            self.name = code

    ctx.module.Lang = Lang  # iso639-lang, only used for the dropdown's labels

    class Inputs(dict):
        def to(self, device):
            return self

    class Tokenizer:
        def __init__(self, repo):
            self.repo = repo

        @classmethod
        def from_pretrained(cls, repo):
            return cls(repo)

        def __call__(self, text, return_tensors=None):
            return Inputs(text=text)

    class Model:
        device = "cpu"

        def __init__(self, repo):
            self.repo = repo
            self.config = type("Config", (), {"sampling_rate": 16000})()

        @classmethod
        def from_pretrained(cls, repo):
            return cls(repo)

        def to(self, device):
            return self

        def __call__(self, text):
            key = (self.repo, text, self.speaking_rate, self.noise_scale, self.noise_scale_duration)
            wave = torch.from_numpy(ctx.wave(key))[None]
            return type("Output", (), {"waveform": wave})()

    transformers = ctx.import_("transformers")
    transformers.VitsModel = Model
    transformers.VitsTokenizer = Tokenizer


def _openai_http(params):
    """The harness server the engine starts for the OpenAI API, in process (--real only)."""

    def call(ctx):
        from fastapi.testclient import TestClient

        from tts_webui_extension.openai_tts_api.harness import create_app

        adapter = ctx.import_("tts_webui_extension.mms.openai_api_adapter")
        app = create_app(adapter._make_tts_fn(), lambda model: [])
        _seed_all()
        response = TestClient(app).post(
            "/v1/audio/speech", json={"model": "mms", "input": "Hello there.", "params": params}
        )
        if response.status_code != 200:
            return {"status": response.status_code, "detail": response.json()["detail"]}
        return {"status": 200, "bytes": len(response.content), "audio": hashlib.sha256(response.content).hexdigest()[:16]}

    return call


# Real weights facebook/mms-tts-eng and -deu (about 150 MB each), CPU.
REAL_CALLS = [
    *CALLS,
    {"name": "openai_http", "direct": _openai_http({})},
    {"name": "openai_http_language", "direct": _openai_http({"language": "deu"})},
]
