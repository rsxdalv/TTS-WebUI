"""MARS5: one tab, one generate function (the decorated `tts` itself), no API adapter.

The fakes replace librosa.load and the `mars5.inference` library; the engine's own
tts() and get_mars5() run.
"""

import os
import tempfile

PACKAGE = "tts_webui_extension.mars5"
MODULE = "tts_webui_extension.mars5.main"

# The UI passes the seed as the textbox string.
CALLS = [
    {"name": "deep_clone", "api_name": "mars5", "kwargs": {
        "text": "Hello there.", "ref_audio": "ref.wav", "ref_transcript": "A reference.", "seed": "1"}},
    # no transcript: the engine turns deep_clone off itself; non-default sampling values
    {"name": "shallow_clone", "api_name": "mars5", "kwargs": {
        "text": "Second sentence.", "ref_audio": "ref.wav", "ref_transcript": "", "seed": "2",
        "temperature": 0.5, "top_k": 50}},
]

# A real run reads a reference recording: MARS5_REF_AUDIO, or a synthetic one written by build() (the
# output then means nothing, but A and B must still agree). The path lands in the metadata, so it is fixed.
REF_AUDIO = os.environ.get("MARS5_REF_AUDIO") or os.path.join(tempfile.gettempdir(), "survey-mars5-ref.wav")

# Shallow clone (no transcript) is the cheaper path on a CPU.
REAL_CALLS = [
    {"name": "shallow_clone", "api_name": "mars5", "kwargs": {
        "text": "Hello there.", "ref_audio": REF_AUDIO, "ref_transcript": "", "seed": "1"}},
]


def build(ctx):
    if ctx.real and not os.environ.get("MARS5_REF_AUDIO"):
        import numpy as np
        from scipy.io.wavfile import write

        t = np.arange(2 * 24000) / 24000
        tone = sum(np.sin(2 * np.pi * 140 * k * t) / k for k in range(1, 12))
        write(REF_AUDIO, 24000, (0.2 * tone * (0.6 + 0.4 * np.sin(2 * np.pi * 3 * t))).astype(np.float32))
    ctx.module.extension__tts_generation_webui()


def fakes(ctx):
    import dataclasses
    import sys
    import types

    import numpy as np
    import torch

    # field names and defaults of rsxdalv/mars5-tts@8a42774 mars5/inference.py
    InferenceConfig = dataclasses.make_dataclass("InferenceConfig", [
        (name, type(value), value) for name, value in dict(
            temperature=0.7, top_k=200, top_p=0.2, typical_p=1.0, freq_penalty=3.0,
            presence_penalty=0.4, rep_penalty_window=80, eos_penalty_decay=0.5,
            eos_penalty_factor=1.0, eos_estimated_gen_length_factor=1.0, timesteps=200,
            x_0_temp=0.7, q0_override_steps=20, nar_guidance_w=3.0, max_prompt_dur=12.0,
            generate_max_len_override=-1, deep_clone=True, use_kv_cache=True, trim_db=27.0,
            beam_width=1, ref_audio_pad=0.0,
        ).items()
    ])

    class Mars5TTS:
        sr = 24000

        @classmethod
        def from_pretrained(cls, model_name):
            return cls()

        def tts(self, text, wav, ref_transcript, cfg):
            key = (text, ref_transcript, len(wav), float(wav.sum()), dataclasses.asdict(cfg))
            return torch.zeros(4), torch.from_numpy(ctx.wave(repr(key)))

    inference = types.ModuleType("mars5.inference")
    inference.Mars5TTS = Mars5TTS
    inference.InferenceConfig = InferenceConfig
    library = types.ModuleType("mars5")
    library.inference = inference
    sys.modules["mars5"] = library
    sys.modules["mars5.inference"] = inference

    def load(path, sr, mono=True):
        return np.linspace(-0.1, 0.1, sr, dtype=np.float32), sr

    ctx.module.librosa = types.SimpleNamespace(load=load)
