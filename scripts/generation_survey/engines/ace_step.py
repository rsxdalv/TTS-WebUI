"""ACE-Step: the buttons call ace_step_infer (no dictionarize). The fakes replace the
pipeline (and soundfile's file reading), not the engine's decorated function or its adapters.

The pipeline writes its own audio and input_params JSON under ./outputs and returns
[audio path, params]; the engine reads the audio back to save the generation.
"""

import json
import os

PACKAGE = "tts_webui_extension.ace_step"
MODULE = "tts_webui_extension.ace_step.main"

# what the UI's JSON box holds after a generation; retake/repaint/edit/extend read it
PREVIOUS = {
    "format": "wav",
    "audio_duration": 30.0,
    "prompt": "retake tags",
    "lyrics": "la la",
    "infer_step": 60,
    "guidance_scale": 15.0,
    "scheduler_type": "euler",
    "cfg_type": "apg",
    "omega_scale": 10.0,
    "actual_seeds": [5],
    "guidance_interval": 0.5,
    "guidance_interval_decay": 0.0,
    "min_guidance_scale": 3.0,
    "use_erg_tag": True,
    "use_erg_lyric": False,
    "use_erg_diffusion": True,
    "oss_steps": [],
    "audio_path": "outputs/previous.wav",
}


def _named(name):
    return lambda names, fn: fn.__name__ == name


CALLS = [
    {"name": "text2music", "api_name": "ace_step_infer",
     "kwargs": {"prompt": "music tags", "lyrics": "la la", "manual_seeds": "1"}},
    {"name": "retake", "match": _named("retake_process_func"), "needs": ["json_data"],
     "kwargs": {"json_data": PREVIOUS, "retake_seeds": "2"}},
    {"name": "repaint", "match": _named("repaint_process_func"),
     "kwargs": {"text2music_json_data": PREVIOUS, "prompt": "repaint tags"}},
    {"name": "edit", "match": _named("edit_process_func"),
     "kwargs": {"text2music_json_data": PREVIOUS, "prompt": "edit tags"}},
    {"name": "extend", "match": _named("extend_process_func"),
     "kwargs": {"text2music_json_data": PREVIOUS, "prompt": "extend tags"}},
    {"name": "from_python", "direct": lambda ctx: ctx.import_(
        "tts_webui_extension.ace_step.gradio_app"
    ).ace_step_infer_decorated(prompt="python tags", lyrics="la la", manual_seeds="1")},
]

REAL_CALLS = [
    {"name": "text2music", "api_name": "ace_step_infer",
     "kwargs": {"prompt": "calm piano", "lyrics": "[inst]", "manual_seeds": "1",
                "audio_duration": 10, "infer_step": 8}},
]


def fakes(ctx):
    import numpy as np
    from scipy.io import wavfile

    soundfile = ctx.import_("soundfile")

    def read(path):
        sr, data = wavfile.read(path)
        return data.astype(np.float64) / 32768.0, sr

    if type(soundfile).__name__ == "StubModule":  # real soundfile is kept when installed
        soundfile.read = read

    class Pipeline:
        def __call__(self, **kwargs):
            key = json.dumps(kwargs, sort_keys=True, default=str)
            stem = "_".join(str(kwargs.get(k)) for k in ("task", "prompt")).replace(" ", "_")
            mono = ctx.wave(key, random=False)
            os.makedirs("outputs", exist_ok=True)
            audio_path = f"outputs/output_{stem}_0.wav"
            wavfile.write(audio_path, 48000, (np.stack([mono, mono * 0.5], 1) * 32767).astype(np.int16))
            params = {**PREVIOUS, "task": kwargs.get("task"), "prompt": kwargs.get("prompt"),
                      "audio_path": audio_path}
            with open(f"outputs/output_{stem}_0_input_params.json", "w") as f:
                json.dump(params, f)
            return [audio_path, params]

    pipeline = Pipeline()
    ctx.import_("tts_webui_extension.ace_step.gradio_app").get_model = lambda *a, **k: pipeline
