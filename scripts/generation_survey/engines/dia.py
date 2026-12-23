"""Dia: fakes replace dia.model.Dia (and sf.write); the engine's get_dia() and tts() run."""

import numpy as np

PACKAGE = "tts_webui_extension.dia"
MODULE = "tts_webui_extension.dia.main"

# (sample_rate, int16 stereo (N, 2)), the shape gr.Audio(type="numpy") hands over
PROMPT = (16000, (np.arange(3200).reshape(1600, 2) % 200 - 100).astype(np.int16) * 100)

CALLS = [
    {"name": "defaults", "api_name": "dia", "kwargs": {"seed": "1"}},
    {"name": "audio_prompt", "api_name": "dia",
     "kwargs": {"text": "[S1] With a prompt.", "audio_prompt_input": PROMPT, "speed_factor": 1.0, "seed": "1"}},
]

REAL_CALLS = [
    {"name": "tts", "api_name": "dia",
     "kwargs": {"text": "[S1] Hello there.", "max_new_tokens": 172, "seed": "1"}},
]


def fakes(ctx):
    class Dia:
        @classmethod
        def from_pretrained(cls, model_name, compute_dtype=None, device=None):
            return cls()

        def generate(self, text, max_tokens=None, cfg_scale=3.0, temperature=1.3, top_p=0.95,
                     cfg_filter_top_k=30, use_torch_compile=False, audio_prompt_path=None):
            key = f"{text}|{max_tokens}|{cfg_scale}|{temperature}|{top_p}|{cfg_filter_top_k}"
            if audio_prompt_path:
                with open(audio_prompt_path, "rb") as f:
                    key += f.read().hex()
            return ctx.wave(key, 4410)

    def write(path, data, samplerate, subtype=None):
        with open(path, "wb") as f:
            f.write(f"{samplerate} {subtype} {data.dtype} {data.shape}".encode() + data.tobytes())

    ctx.import_("dia.model").Dia = Dia
    ctx.module.sf.write = write
