"""Seamless M4T: two generate functions (text input, audio input), both save as "seamless".

The fakes replace get_model (processor and model); the engine's own code, including
the mono/stereo handling and the real torchaudio resample, runs.
"""

PACKAGE = "tts_webui_extension.seamless_m4t"
MODULE = "tts_webui_extension.seamless_m4t.main"


def _clip(channels):
    import numpy as np

    mono = (3000 * np.sin(np.arange(4800) * 0.05)).astype(np.int16)
    if channels == 1:
        return mono
    return np.stack([mono, mono // 2], axis=1)  # [samples, channels], as gradio gives it


CALLS = [
    {"name": "text", "api_name": "seamless", "kwargs": {"text": "Hello there.", "seed": 1}},
    {"name": "audio_mono", "api_name": "seamless_audio", "kwargs": {"audio": (48000, _clip(1))}},
    {"name": "audio_stereo", "api_name": "seamless_audio", "kwargs": {"audio": (48000, _clip(2))}},
    # No such caller is known (no adapter, no other module): what a script importing the function gets.
    {"name": "direct_python", "direct": lambda ctx: ctx.module.seamless_translate(
        text="Direct call.", src_lang_name="English", tgt_lang_name="French", seed=1)},
]


def fakes(ctx):
    import hashlib

    import torch

    class Batch(dict):
        def to(self, device):
            return self

    class Processor:
        def __call__(self, text=None, src_lang=None, audios=None, return_tensors=None):
            if text is not None:
                return Batch(key=f"{text}|{src_lang}", seeded=True)
            digest = hashlib.sha256(audios.numpy().tobytes()).hexdigest()
            return Batch(key=f"{tuple(audios.shape)}|{digest}", seeded=False)

    class Model:
        class config:
            sampling_rate = 16000

        def generate(self, key, seeded, tgt_lang):
            # the folder name has one-second resolution and the audio calls have no text
            ctx.chunk_delay()
            # only the text call has a seed
            return (torch.from_numpy(ctx.wave(f"{key}|{tgt_lang}", random=seeded)).unsqueeze(0),)

    ctx.module.get_model = lambda model_name="", device=None, quantize=False: (Model(), Processor())
