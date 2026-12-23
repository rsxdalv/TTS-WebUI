"""MusicGen: fakes replace load_model and multi-band diffusion, not the engine's generate().

There is no openai_api_adapter.py and no other caller of generate(): the React pages reach it
through the Go route /api/gradio/musicgen, which calls the same Gradio handler as the tab.
"""

import importlib.metadata as _metadata
import json
import sys

import numpy as np

PACKAGE = "tts_webui_extension.musicgen"
MODULE = "tts_webui_extension.musicgen.main"
# the harness pattern misses it (leading underscore); left in place it fails on the missing "date"
STRIP_EXTRA = ("_decorator_musicgen_save_metadata",)

# Harness workaround: pack_metadata writes a 0-d string array, which child.py cannot parse and
# hashes with its date, so no two runs agree. Parse it here and compare the JSON and its key order.
_child = sys.modules.get("__main__")
if hasattr(_child, "describe_file"):
    _describe = _child.describe_file

    def _describe_file(path):
        out = _describe(path)
        if path.endswith(".npz"):
            with np.load(path) as npz:
                if "metadata" in npz.files and npz["metadata"].ndim == 0:
                    parsed = json.loads(str(npz["metadata"]))
                    out["npz"]["metadata"] = {"json": _child.norm(parsed), "key_order": _child.key_order(parsed)}
        return out

    _child.describe_file = _describe_file

# musicgen_tab.py reads the audiocraft version at import; under stubs the package is absent.
_real_version = _metadata.version


def _version(name):
    try:
        return _real_version(name)
    except _metadata.PackageNotFoundError:
        if name == "tts-webui.audiocraft":
            return "0.0.0-survey"
        raise


_metadata.version = _version

# int16 mono, as gr.Audio(type="numpy") hands an upload to the handler
MELODY = (32000, (8000 * np.sin(np.arange(3200) * 0.05)).astype(np.int16))


def _call(name, text, model_name, **more):
    return {
        "name": name,
        "api_name": "musicgen",
        "kwargs": {"text": text, "model_name": model_name, "duration": 1, "seed": "1", **more},
    }


CALLS = [
    _call("text", "Lofi beats", "facebook/musicgen-small"),
    _call("melody", "Follow the tune", "facebook/musicgen-melody", melody=MELODY),
    # AudioGen returns no tokens, so no .npz
    _call("audiogen", "A dog barking", "facebook/audiogen-medium"),
    _call("stereo_mbd", "Stereo diffusion", "facebook/musicgen-stereo-small", use_multi_band_diffusion=True),
]

# Real weights: musicgen-small only (melody and audiogen are several times larger). The second call
# hands a melody to a model that ignores it, which still puts the melody hash into the metadata.
REAL_CALLS = [
    _call("text", "Lofi beats", "facebook/musicgen-small"),
    _call("with_melody", "Follow the tune", "facebook/musicgen-small", melody=MELODY),
]


def fakes(ctx):
    import torch

    tab = ctx.import_("tts_webui_extension.musicgen.musicgen_tab")

    class Interleaved:
        def get_left_right_codes(self, tokens):
            return tokens, tokens

    def audio(key, channels):
        return torch.stack([torch.from_numpy(ctx.wave(f"{key}/{c}")) for c in range(channels)])[None]

    class Model:
        device = "cpu"

        def __init__(self, name):
            self.name = name
            self.sample_rate = 16000 if "audiogen" in name else 32000
            self.channels = 2 if "stereo" in name else 1
            self.compression_model = Interleaved() if self.channels == 2 else object()
            self.lm = type("LM", (), {})()
            self.lm.cfg = type("Cfg", (), {})()
            self.lm.cfg.dataset = type("Dataset", (), {"segment_duration": 30})()

        def set_generation_params(self, **params):
            self.params = params

        def generate(self, descriptions, progress=False, return_tokens=False):
            out = audio(f"{self.name}{descriptions}{sorted(self.params.items())}", self.channels)
            tokens = torch.randint(0, 2048, (1, 4 * self.channels, 50))
            return (out, tokens) if return_tokens else out

        def generate_with_chroma(self, descriptions, melody_wavs, melody_sample_rate, progress, return_tokens):
            key = f"{self.name}{descriptions}{melody_sample_rate}{float(melody_wavs.sum())}"
            return audio(key, self.channels), torch.randint(0, 2048, (1, 4, 50))

    class Diffusion:
        @classmethod
        def get_mbd_musicgen(cls):
            return cls()

        def tokens_to_wav(self, tokens):
            return audio("mbd", tokens.shape[0])[0][:, None, :]

    tab.load_model = lambda model_name: Model(model_name)
    ctx.import_("audiocraft.models.multibanddiffusion").MultiBandDiffusion = Diffusion
    ctx.import_("audiocraft.models.encodec").InterleaveStereoCompressionModel = Interleaved
    # einops.rearrange(x, "(s b) c t -> b (s c) t", s=2) for b = c = 1
    tab.rearrange = lambda x, pattern, s: x.reshape(1, s, x.shape[-1])
