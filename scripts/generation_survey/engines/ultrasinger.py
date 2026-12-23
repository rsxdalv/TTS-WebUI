"""UltraSinger. The fake replaces the worker process (infer.run_worker), so generate(), infer.create(),
the ffmpeg calls, the zip and the move into outputs/ are the engine's own.

The engine applies its decorator list in code (no @ lines), so B_plain strips nothing and equals
B_legacy: only B_patch and B_fixed say anything about the cutover.
"""

import os
import pathlib
import shutil
import tempfile

PACKAGE = "tts_webui_extension.ultrasinger"
MODULE = "tts_webui_extension.ultrasinger.main"

# outside the working directory, so the input is not part of the recorded files; same name in every run
SONG = os.path.join(
    os.environ.get("SURVEY_SONG_DIR", tempfile.gettempdir()), "ultrasinger-survey-input", "Test Artist - Test Song.wav"
)


# the real run needs speech: a short English sentence that is in this repository
REAL_SONG = os.path.join(os.path.dirname(os.path.dirname(SONG)), "ultrasinger-survey-real", os.path.basename(SONG))
os.makedirs(os.path.dirname(REAL_SONG), exist_ok=True)
shutil.copyfile(
    pathlib.Path(__file__).resolve().parents[3] / "core/internal/platform/onnx/testdata/quick-brown-fox.wav", REAL_SONG
)


def _direct(**kwargs):
    """A Python caller of generate(), which does not go through dictionarize. An error is part of the result."""

    def call(ctx):
        try:
            result = ctx.module.generate(**kwargs)
        except Exception as e:
            return {"error": f"{type(e).__name__}: {e}"}
        return {k: v for k, v in result.items()}

    return call


CALLS = [
    {"name": "defaults", "api_name": "ultrasinger_generate", "kwargs": {"audio": SONG}},
    # no separation: the preview is a copy of the input; artist/title change the folder name and make ffmpeg copy
    {"name": "named", "api_name": "ultrasinger_generate",
     "kwargs": {"audio": SONG, "artist": "Some One", "title": "A: title? #1", "separate": False, "language": "de"}},
    {"name": "direct_generate", "direct": _direct(audio=SONG, title="Direct")},
    {"name": "direct_no_audio", "direct": _direct(audio=None)},
    {"name": "direct_worker_fails", "direct": _direct(audio=SONG, title="fail")},
]

REAL_CALLS = [
    {"name": "defaults", "api_name": "ultrasinger_generate",
     "kwargs": {"audio": REAL_SONG, "whisper_model": "tiny", "device": "cpu", "language": "en", "batch_size": 4}},
    {"name": "direct_generate",
     "direct": _direct(audio=REAL_SONG, title="Direct", whisper_model="tiny", device="cpu", language="en",
                       separate=False, batch_size=4)},
]


def fakes(ctx):
    import numpy as np
    from scipy.io import wavfile

    infer = ctx.module.infer

    def write(path, key):
        wavfile.write(path, 24000, (ctx.wave(key, random=False) * 32767).astype(np.int16))

    os.makedirs(os.path.dirname(SONG), exist_ok=True)
    write(SONG, "song")

    def run_worker(args, work_dir, on_progress=None):
        input_path = args[args.index("-i") + 1]
        name = os.path.splitext(os.path.basename(input_path))[0]
        if name.endswith(" - fail"):
            raise RuntimeError("UltraSinger failed: fake error")
        song = os.path.join(args[args.index("-o") + 1], name)
        os.makedirs(song)
        for ext in (".txt", ".mid"):
            with open(os.path.join(song, name + ext), "w") as f:
                f.write(" ".join(a for a in args[4:]))
        if "--disable_separation" not in args:
            for tag in ("[Instrumental]", "[Vocals]"):
                write(os.path.join(song, f"{name} {tag}.wav"), name + tag)
        if on_progress:
            on_progress(0.9, "Writing the UltraStar file...")
        return ""

    zip_folder = infer.zip_folder

    def zip_with_fixed_times(folder, zip_path):
        for root, _, names in os.walk(folder):
            for name in names:
                os.utime(os.path.join(root, name), (1_700_000_000, 1_700_000_000))
        return zip_folder(folder, zip_path)

    infer.run_worker = run_worker
    infer.zip_folder = zip_with_fixed_times
