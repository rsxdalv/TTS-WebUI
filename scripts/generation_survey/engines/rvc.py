"""RVC: voice conversion. The fake replaces rvc's VC class, so get_vc, run_rvc and the index lookup run.

No seed parameter, so the fake audio takes nothing from the random generators.
The model name stands in for "text" (folder name and metadata).
"""

import os

PACKAGE = "tts_webui_extension.rvc"
MODULE = "tts_webui_extension.rvc.main"
STRIP_EXTRA = ("decorator_rvc_use_model_name_as_text",)

INPUTS = {
    "pitch_up_key": "0",
    "original_audio_path": "in.wav",
    "index_path": "Auto",
    "pitch_collection_method": "harvest",
    "model_path": "voice",
    "index_rate": 0.66,
    "filter_radius": 3,
    "resample_sr": 0,
    "rms_mix_rate": 1,
    "protect": 0.33,
}

# Real runs: a voice in $RVC_SURVEY_MODEL (voice.pth), copied into the working
# directory, and a synthetic input recording. See notes/rvc.md.
REAL_INPUTS = {**INPUTS, "pitch_collection_method": "pm"}

CALLS = [
    {"name": "convert", "api_name": "rvc", "kwargs": INPUTS},
    # sub-folder model, characters the folder name replaces, the rmvpe branch
    {"name": "convert_subfolder", "api_name": "rvc",
     "kwargs": {**INPUTS, "model_path": "sub/My Voice: v2.0", "pitch_collection_method": "rmvpe", "pitch_up_key": "-3"}},
    # openai_tts_api's rvc_adapter calls the undecorated run_rvc and uses audio_out only
    {"name": "openai_rvc_adapter",
     "direct": lambda ctx: ctx.import_("tts_webui_extension.rvc.rvc_tab").run_rvc(**INPUTS)["audio_out"]},
]

REAL_CALLS = [
    {"name": "convert", "api_name": "rvc", "kwargs": REAL_INPUTS},
    {"name": "openai_rvc_adapter",
     "direct": lambda ctx: ctx.import_("tts_webui_extension.rvc.rvc_tab").run_rvc(**REAL_INPUTS)["audio_out"]},
]


def fakes(ctx):
    import numpy as np

    class VC:
        def get_vc(self, model_path):
            self.model_path = model_path

        def vc_inference(self, **kwargs):
            key = (self.model_path, str(kwargs["input_audio_path"]), kwargs["f0_up_key"], kwargs["f0_method"])
            audio = (ctx.wave(key, random=False) * 32767).astype(np.int16)
            return 40000, audio, {}, None

    ctx.import_("rvc.modules.vc.modules").VC = VC
    tab = ctx.import_("tts_webui_extension.rvc.rvc_tab")
    tab.download_rmvpe = lambda: None
    tab.get_hubert_path = lambda: os.path.join("models", "hubert_base.pt")


def build(ctx):
    if ctx.real:
        _prepare_real()
    ctx.module.extension__tts_generation_webui()


def _prepare_real():
    """The working directory is empty: put the voice and an input recording in it.

    The engine resolves models under <host root>/data/models/rvc/checkpoints and
    rvc reads $weight_root, so both are pointed at the copy.
    """
    import shutil

    import numpy as np
    from scipy.io.wavfile import write

    import tts_webui_extension.rvc.rvc_tab as tab

    source = os.environ["RVC_SURVEY_MODEL"]  # a folder with voice.pth (and optionally voice.index)
    # inside a hidden gradio folder, which the harness snapshot skips
    dest = os.path.abspath(os.path.join(".gradio", "checkpoints"))
    shutil.copytree(source, dest)
    os.environ["weight_root"] = dest
    os.environ["index_root"] = dest  # the app's .env sets both; rvc fails without them
    tab.RVC_LOCAL_MODELS_DIR = dest
    rate = 16000
    t = np.arange(rate * 2) / rate
    f0 = 140 + 30 * np.sin(2 * np.pi * 1.3 * t)
    phase = 2 * np.pi * np.cumsum(f0) / rate
    voice = sum(np.sin(k * phase) / k for k in range(1, 12)) * (0.6 + 0.4 * np.sin(2 * np.pi * 3 * t))
    write(os.path.join(".gradio", "in.wav"), rate, (voice / np.abs(voice).max() * 0.6).astype(np.float32))
    # relative: the path goes into the metadata, and each variant has its own working directory
    REAL_INPUTS["original_audio_path"] = os.path.join(".gradio", "in.wav")

    # RVC has no seed parameter and its decoder draws noise: fix the generator so A and B can be compared
    original = tab.get_vc

    def get_vc(model_path):
        import torch

        vc = original(model_path)
        torch.manual_seed(0)
        return vc

    tab.get_vc = get_vc
