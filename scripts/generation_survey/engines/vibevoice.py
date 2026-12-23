"""VibeVoice-Realtime 0.5B (the realtime/ package of the vibevoice repo, the one with decorators).

The root package of the same repo has none: see vibevoice_large.py. Fakes replace the
model, the processor and the voice preset download; infer.synthesize and main.tts run.
"""

PACKAGE = "tts_webui_extension.vibevoice_realtime"
MODULE = "tts_webui_extension.vibevoice_realtime.main"
SRC_SUBDIR = "realtime"

UI = {"text": "Hello there, how are you?", "voice": "en-Emma_woman", "seed": "1"}


def adapter_call(ctx):
    """The OpenAI API adapter calls main.tts, not the decorated function."""
    import random

    import numpy as np
    import torch

    adapter = ctx.import_("tts_webui_extension.vibevoice_realtime.openai_api_adapter")
    # nothing seeds on this path: seed here so that the fake audio repeats
    torch.manual_seed(0)
    np.random.seed(0)
    random.seed(0)
    out = adapter._tts_fn(
        "vibevoice-realtime", "Hello from the API.", "Emma", None, {"cfg_scale": 2.0, "device": "cpu"}
    )
    if isinstance(out, bytes):  # --real: the installed harness makes the WAV
        import hashlib

        return {"wav_sha": hashlib.sha256(out).hexdigest()[:16], "size": len(out)}
    return out


CALLS = [
    {"name": "tts", "api_name": "vibevoice_realtime_generate", "kwargs": UI},
    {"name": "openai_adapter", "direct": adapter_call},
]

REAL_CALLS = [
    {"name": "tts", "api_name": "vibevoice_realtime_generate",
     "kwargs": {**UI, "device": "cpu"}},
    {"name": "openai_adapter", "direct": adapter_call},
]


def fakes(ctx):
    import io
    import types

    import torch

    infer = ctx.import_("tts_webui_extension.vibevoice_realtime.infer")
    preset = io.BytesIO()
    torch.save({}, preset)

    class Processor:
        tokenizer = None

        def process_input_with_cached_prompt(self, text, cached_prompt, **kwargs):
            return {"text": text}

    class Model:
        steps = None

        def set_ddpm_inference_steps(self, num_steps):
            self.steps = num_steps

        def generate(self, text=None, cfg_scale=None, **kwargs):
            audio = torch.from_numpy(ctx.wave((text, cfg_scale, self.steps)))
            return types.SimpleNamespace(speech_outputs=[audio], reach_max_step_sample=None)

    infer.load = lambda device="auto": infer.Engine(Model(), Processor(), "cpu")
    infer.voice_bytes = lambda name: preset.getvalue()
    # the sibling extension is a stub here; hand the adapter's audio back as it is
    harness = ctx.import_("tts_webui_extension.openai_tts_api.harness")
    harness.result_to_wav = lambda result: {"audio_out": result["audio_out"]}
