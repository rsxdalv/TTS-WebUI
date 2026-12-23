"""Audiocraft (superseded by the musicgen and magnet packages): two tabs, two generate functions.

The published engine does not import on a current host: both tab modules import
tts_webui.history_tab.save_to_favorites, which was deleted. To compare the wiring
at all, a stand-in for that one module is put in place. To see the raw failure:

    AUDIOCRAFT_NO_SHIM=1 python run.py audiocraft --variants A B_patch

Fakes replace the loaders and the diffusion decoder, not the engine's generate().

With --real on a CPU, the published engine also fails to build a model ("xformers
is not installed"); AUDIOCRAFT_NO_TORCH_ATTENTION=1 shows that failure.
"""

import importlib.metadata
import importlib.util
import os
import sys
import types

PACKAGE = "tts_webui_extension.audiocraft"
MODULE = "tts_webui_extension.audiocraft.main"
# the leading underscore hides it from the harness's private-decorator pattern
STRIP_EXTRA = ("_decorator_musicgen_save_metadata",)

if not os.environ.get("AUDIOCRAFT_NO_SHIM"):
    _history = types.ModuleType("tts_webui.history_tab")
    _history.__path__ = []
    _favorites = types.ModuleType("tts_webui.history_tab.save_to_favorites")
    _favorites.save_to_favorites = lambda folder_root: None
    sys.modules[_history.__name__] = _history
    sys.modules[_favorites.__name__] = _favorites

# the tabs read the version of the model distribution at import; only needed without it
_version = importlib.metadata.version


def _version_or_stub(name):
    if name == "tts-webui.audiocraft":
        try:
            return _version(name)
        except importlib.metadata.PackageNotFoundError:
            return "0.0.0-stub"
    return _version(name)


importlib.metadata.version = _version_or_stub

# The harness reads npz metadata as an array of characters, but pack_metadata writes one
# 0-d string, which it then compares byte for byte, date included. Parse it here.
_child = sys.modules.get("__main__")
if hasattr(_child, "describe_file"):
    _describe = _child.describe_file

    def _describe_npz(path):
        out = _describe(path)
        if path.endswith(".npz"):
            import json

            import numpy as np

            with np.load(path) as npz:
                parsed = json.loads(str(npz["metadata"][()]))
            out["npz"]["metadata"] = {
                "json": _child.norm(parsed),
                "key_order": _child.key_order(parsed),
            }
        return out

    _child.describe_file = _describe_npz

MUSICGEN = "tts_webui_extension.audiocraft.musicgen.musicgen_tab"
MAGNET = "tts_webui_extension.audiocraft.magnet.magnet_tab"


def _melody():
    import numpy as np

    return (32000, (3000 * np.sin(np.arange(3200) * 0.05)).astype(np.int16))


def _musicgen(text, **over):
    return {
        "text": text,
        "model_name": "facebook/musicgen-small",
        "melody": None,
        "seed": 1,
        **over,
    }


def _magnet(text, **over):
    return {"text": text, "model_name": "facebook/magnet-small-10secs", "seed": 1, **over}


def _direct_musicgen(ctx):
    return ctx.import_(MUSICGEN).generate(
        **_musicgen("direct musicgen"),
        duration=2,
        topk=250,
        topp=0.0,
        temperature=1.0,
        cfg_coef=3.0,
        use_multi_band_diffusion=False,
    )


def _direct_magnet(ctx):
    return ctx.import_(MAGNET).generate(
        **_magnet("direct magnet"),
        decoding_steps_1=80,
        decoding_steps_2=40,
        decoding_steps_3=40,
        decoding_steps_4=20,
        use_sampling=True,
        top_k=0,
        top_p=0.95,
        temperature=1.0,
        max_cfg_coef=20.0,
        min_cfg_coef=1.0,
        span_arrangement="nonoverlap",
    )


CALLS = [
    {"name": "musicgen", "api_name": "musicgen", "kwargs": _musicgen("small: a calm song")},
    {
        "name": "musicgen_melody",
        "api_name": "musicgen",
        "kwargs": _musicgen(
            "melody: a calm song", model_name="facebook/musicgen-melody", melody=_melody()
        ),
    },
    {
        "name": "musicgen_stereo",
        "api_name": "musicgen",
        "kwargs": _musicgen("stereo: a song", model_name="facebook/musicgen-stereo-small"),
    },
    {
        "name": "audiogen",  # no tokens, so no npz
        "api_name": "musicgen",
        "kwargs": _musicgen("audiogen: rain", model_name="facebook/audiogen-medium"),
    },
    {
        "name": "musicgen_mbd",
        "api_name": "musicgen",
        "kwargs": _musicgen("diffusion: a song", use_multi_band_diffusion=True),
    },
    {"name": "magnet", "api_name": "magnet", "kwargs": _magnet("magnet: a song")},
    {"name": "direct_musicgen", "direct": _direct_musicgen},
    {"name": "direct_magnet", "direct": _direct_magnet},
]

# CPU, small models, short output
REAL_CALLS = [
    {
        "name": "musicgen",
        "api_name": "musicgen",
        "kwargs": _musicgen("small: a calm song", duration=2),
    },
    {
        "name": "magnet",
        "api_name": "magnet",
        "kwargs": _magnet(
            "magnet: a song",
            decoding_steps_1=10,
            decoding_steps_2=5,
            decoding_steps_3=5,
            decoding_steps_4=5,
        ),
    },
]


def build(ctx):
    if ctx.real and not os.environ.get("AUDIOCRAFT_NO_TORCH_ATTENTION"):
        _torch_attention()
    ctx.module.extension__tts_generation_webui()


def _torch_attention():
    """On CPU, current xformers does not import fully and no model builds. Use the stand-in
    that the musicgen package ships (the same one in A and B); does nothing where xformers works."""
    engines = os.environ.get("SURVEY_ENGINES_DIR") or os.path.join(
        os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "..", "engines"
    )
    path = os.path.join(
        engines, "musicgen", "tts_webui_extension", "musicgen", "torch_attention.py"
    )
    spec = importlib.util.spec_from_file_location("survey_torch_attention", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    module.use_torch_attention_if_xformers_missing()


def fakes(ctx):
    import torch

    class Model:
        sample_rate = 32000
        device = "cpu"

        def __init__(self, name):
            self.name = name
            self.channels = 2 if "stereo" in name else 1
            self.lm = types.SimpleNamespace(
                cfg=types.SimpleNamespace(dataset=types.SimpleNamespace(segment_duration=30))
            )
            self.compression_model = object()
            self.params = {}

        def set_generation_params(self, **params):
            self.params = params

        def _make(self, key, return_tokens):
            key = f"{self.name}|{key}|{sorted(self.params.items())}"
            audio = torch.stack(
                [torch.from_numpy(ctx.wave(f"{key}|{c}")) for c in range(self.channels)]
            ).unsqueeze(0)
            if not return_tokens:
                return audio
            tokens = torch.randint(0, 2048, (1, 4, 20))
            return audio, tokens

        def generate(self, descriptions, progress=False, return_tokens=False):
            return self._make(descriptions, return_tokens)

        def generate_with_chroma(
            self, descriptions, melody_wavs, melody_sample_rate, progress=False, return_tokens=False
        ):
            key = (descriptions, tuple(melody_wavs.shape), melody_sample_rate)
            return self._make(key, return_tokens)

    class Diffusion:
        @staticmethod
        def get_mbd_musicgen():
            return Diffusion()

        def tokens_to_wav(self, tokens):
            return torch.from_numpy(ctx.wave(f"mbd|{tokens.sum().item()}")).reshape(1, 1, -1)

    class Interleaved:
        pass

    ctx.import_("audiocraft.models.multibanddiffusion").MultiBandDiffusion = Diffusion
    ctx.import_("audiocraft.models.encodec").InterleaveStereoCompressionModel = Interleaved
    ctx.import_(MUSICGEN).load_model = Model
    ctx.import_(MAGNET).get_model = Model
