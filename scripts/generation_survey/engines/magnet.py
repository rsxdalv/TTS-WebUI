"""MAGNeT. Fakes replace audiocraft's MAGNeT class; get_model and generate stay the engine's own."""

import importlib.metadata
import json
import sys

# Harness workaround: pack_metadata stores the npz "metadata" as a 0-d string array, which child.describe_file
# cannot join and so hashes with the date inside. Read it as JSON, so that dates drop out and key order shows.
_child = sys.modules.get("__main__")
if hasattr(_child, "describe_file"):
    _describe = _child.describe_file

    def _describe_npz_metadata(path):
        out = _describe(path)
        if path.endswith(".npz") and "metadata" in out["npz"]:
            import numpy as np

            with np.load(path) as npz:
                parsed = json.loads(str(npz["metadata"][()]))
            out["npz"]["metadata"] = {"json": _child.norm(parsed), "key_order": _child.key_order(parsed)}
        return out

    _child.describe_file = _describe_npz_metadata

PACKAGE = "tts_webui_extension.magnet"
MODULE = "tts_webui_extension.magnet.main"

# magnet_tab reads version("tts-webui.audiocraft") at import; with audiocraft stubbed there is no such distribution.
_version = importlib.metadata.version


def _version_or_stub(name):
    try:
        return _version(name)
    except importlib.metadata.PackageNotFoundError:
        if name == "tts-webui.audiocraft":
            return "0.0.0-stub"
        raise


importlib.metadata.version = _version_or_stub

CALLS = [
    {"name": "generate", "api_name": "magnet", "kwargs": {"text": "Hello there.", "seed": 1}},
    # the fake returns two channels for audio-magnet, to run the engine's transpose branch
    {"name": "generate_stereo", "api_name": "magnet",
     "kwargs": {"text": "Rain falls.", "seed": 1, "model_name": "facebook/audio-magnet-small"}},
]

REAL_CALLS = [
    {"name": "generate", "api_name": "magnet",
     "kwargs": {"text": "Calm piano melody", "seed": 1, "model_name": "facebook/magnet-small-10secs",
                # few steps: the wiring is compared, not the sound, and four CPU runs have to fit
                "decoding_steps_1": 6, "decoding_steps_2": 2, "decoding_steps_3": 2, "decoding_steps_4": 2}},
]


def fakes(ctx):
    import torch

    magnet = ctx.import_("audiocraft.models.magnet")

    class Model:
        sample_rate = 32000

        def __init__(self, name):
            self.name = name
            self.params = {}

        def set_generation_params(self, **params):
            self.params = params

        def generate(self, descriptions, progress=False, return_tokens=False):
            key = (self.name, descriptions, sorted(self.params.items()))
            channels = 2 if "audio-magnet" in self.name else 1
            audio = torch.stack(
                [torch.from_numpy(ctx.wave(f"{key}{c}")) for c in range(channels)]
            ).unsqueeze(0)
            return audio, torch.randint(0, 2048, (1, 4, 50))

    magnet.MAGNeT.get_pretrained = Model
