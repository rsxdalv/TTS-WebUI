"""Kyutai TTS. The fake is the moshi TTSModel that infer.load returns, so the engine's own tts(),
infer.synthesize() and _generate_part() (split, voice lookup, decode loop, join) run.

The OpenAI adapter calls the plain tts(), not the decorated function: the direct call checks
that it returns the same bytes and writes nothing. "progress" records what the page's progress
bar was told (the engine's wrapper is what creates gr.Progress()).
"""

import hashlib
import os

PACKAGE = "tts_webui_extension.kyutai_tts"
MODULE = "tts_webui_extension.kyutai_tts.main"
# the real harness.result_to_wav for the adapter call (a sibling clone, not the engine under test)
EXTRA_PATH = (
    os.path.join(os.environ.get("SURVEY_ENGINES_DIR", "/home/user/engines"), "openai_tts_api"),
)

# harness.register imports requests at load; it is never called here
EXTRA_STUBS = ("requests",)

_PROGRESS = []

SMALL = "kyutai/tts-0.75b-en-public"


def _adapter(ctx, params={"cfg_coef": 3.0}):
    import random

    import numpy as np
    import torch

    adapter = ctx.import_("tts_webui_extension.kyutai_tts.openai_api_adapter")
    # the API path has no seed; fix the generators here so the fake noise repeats
    torch.manual_seed(0)
    np.random.seed(0)
    random.seed(0)
    data = adapter._tts_fn("kyutai-tts", "Adapter speaks here.", None, 1.0, dict(params))
    return {"wav_sha": hashlib.sha256(data).hexdigest()[:16], "size": len(data)}


CALLS = [
    {"name": "tts", "api_name": "kyutai_tts_generate", "kwargs": {"text": "Hello there.", "seed": 1}},
    {"name": "dialogue", "api_name": "kyutai_tts_generate",
     "kwargs": {"text": "Turn one is here.\nTurn two answers.", "dialogue": True, "seed": 2}},
    {"name": "small", "api_name": "kyutai_tts_generate",
     "kwargs": {"text": "The small model.", "model_name": SMALL, "n_q": 16, "seed": 3}},
    {"name": "progress", "direct": lambda ctx: list(_PROGRESS)},
    {"name": "openai_api", "direct": _adapter},
]

REAL_CALLS = [
    {"name": "tts", "api_name": "kyutai_tts_generate",
     "kwargs": {"text": "Hello there.", "model_name": SMALL, "n_q": 16, "device": "cpu", "seed": 1}},
    {"name": "openai_api", "direct": lambda ctx: _adapter(ctx, {"model_name": SMALL, "device": "cpu"})},
]


def fakes(ctx):
    import contextlib
    import pathlib
    import types

    import torch

    infer = ctx.import_("tts_webui_extension.kyutai_tts.infer")
    frame_size = 1920

    class Mimi:
        sample_rate = 24000
        frame_rate = 12.5

        def __init__(self):
            self.wave = None

        def set_num_codebooks(self, n):
            pass

        def streaming(self, batch):
            return contextlib.nullcontext()

        def decode(self, codes):
            i = int(codes[0, 0, 0])
            return torch.from_numpy(self.wave[i * frame_size : (i + 1) * frame_size].copy()).reshape(1, 1, -1)

    class Model:
        delay_steps = 2
        final_padding = 4
        multistream = False

        def __init__(self, repo):
            self.multi_speaker = repo != SMALL
            self.n_q = 32 if self.multi_speaker else 16
            self.lm = types.SimpleNamespace(n_q=self.n_q, device="cpu")
            self.valid_cfg_conditionings = {1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0} if self.multi_speaker else set()
            self.mimi = Mimi()

        def get_voice_path(self, voice):
            return pathlib.Path("voices") / voice

        def prepare_script(self, turns, padding_between=1):
            return list(turns)

        def make_condition_attributes(self, paths, cfg_coef=None):
            return (tuple(str(p) for p in paths), cfg_coef)

        def get_prefix(self, path):
            return torch.zeros(1, self.n_q + 1, 3, dtype=torch.long)

        def generate(self, entries, attrs, prefixes=None, on_frame=None):
            n = 12
            key = (entries, attrs, self.n_q, self.temp, self.cfg_coef)
            self.mimi.wave = ctx.wave(key, n * frame_size, random=True)
            frames = []
            for i in range(self.delay_steps + n):
                frame = torch.zeros(1, self.n_q + 1, 1, dtype=torch.long)
                frame[0, 1, 0] = max(0, i - self.delay_steps)
                if on_frame:
                    on_frame(frame)
                frames.append(frame)
            return types.SimpleNamespace(frames=frames, end_steps=[n - 2])

    infer.load = lambda repo, device="auto", precision="auto": Model(repo)

    class Progress:
        def __init__(self, *args, **kwargs):
            pass

        def __call__(self, progress=None, desc=None, **kwargs):
            _PROGRESS.append([None if progress is None else round(float(progress), 4), desc])

    ctx.module.gr.Progress = Progress
