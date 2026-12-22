"""One song in, a folder of UltraStar karaoke files out. No Gradio and no tts_webui imports here."""

from __future__ import annotations

import collections
import glob
import os
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile
from dataclasses import dataclass, field

WHISPER_MODELS = ["tiny", "base", "small", "medium", "large-v1", "large-v2", "large-v3"]
DEFAULT_WHISPER_MODEL = "large-v2"  # upstream's default
# The languages WhisperX has a default alignment model for that upstream names. "auto" lets Whisper decide.
LANGUAGES = ["auto", "en", "fr", "de", "es", "it", "ja", "zh", "nl", "uk", "pt"]
DEMUCS_MODELS = ["htdemucs", "htdemucs_ft"]
FORMAT_VERSIONS = ["1.2.0", "1.1.0", "1.0.0"]
DEVICES = ["auto", "cpu"]
COMPUTE_TYPES = ["auto", "float16", "int8"]

# A line UltraSinger prints -> how far along the job is and what to say.
STAGES = [
    ("Separating vocals", 0.05, "Separating the vocals (demucs)..."),
    ("Loading whisper", 0.35, "Loading Whisper..."),
    ("Transcribing", 0.45, "Transcribing the lyrics..."),
    ("Pitching with", 0.75, "Detecting the pitch..."),
    ("Creating UltraStar", 0.9, "Writing the UltraStar file..."),
]

_ANSI = re.compile(r"\x1b\[[0-9;]*m")
# The line of a traceback or of UltraSinger's own output that says what went wrong.
_ERROR_LINE = re.compile(r"^[\w.]*(Error|Exception)\b|\bError:")


def what_went_wrong(lines) -> str:
    """The last line that names an error, else the last few lines: the page shows only the start of a message."""
    for line in reversed(lines):
        if _ERROR_LINE.search(line):
            return line[:300]
    return " | ".join(list(lines)[-3:])[:300]


@dataclass
class Options:
    whisper_model: str = DEFAULT_WHISPER_MODEL
    language: str = "auto"
    separate: bool = True
    demucs_model: str = "htdemucs"
    hyphenation: bool = True
    format_version: str = "1.2.0"
    online_metadata: bool = False
    device: str = "auto"
    compute_type: str = "auto"
    batch_size: int = 16
    artist: str = ""
    title: str = ""


@dataclass
class Result:
    song_dir: str
    ultrastar_txt: str
    preview_audio: str
    zip_path: str
    files: list = field(default_factory=list)


def check_options(o: Options) -> None:
    """Every value comes from a web request and becomes a command line argument, so each is checked."""
    for value, allowed, what in (
        (o.whisper_model, WHISPER_MODELS, "Whisper model"),
        (o.demucs_model, DEMUCS_MODELS, "Demucs model"),
        (o.format_version, FORMAT_VERSIONS, "UltraStar format version"),
        (o.device, DEVICES, "device"),
        (o.compute_type, COMPUTE_TYPES, "compute type"),
    ):
        if value not in allowed:
            raise ValueError(f"Unknown {what}: {value!r}")
    if o.language != "auto" and not re.fullmatch(r"[a-z]{2,3}", o.language or ""):
        raise ValueError(
            f"The language is a 2 or 3 letter code or 'auto', not {o.language!r}"
        )
    if not 1 <= int(o.batch_size) <= 64:
        raise ValueError("The batch size is 1 to 64")


def safe_name(text: str) -> str:
    """A name part that cannot leave its folder."""
    text = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "", text or "")
    return text.strip().strip(".").strip()[:80]


def gpu_info():
    """(cuda available, is ROCm, CUDA compute capability major) of the torch in this environment."""
    try:
        import torch

        if not torch.cuda.is_available():
            return False, False, 0
        if getattr(torch.version, "hip", None):
            return True, True, 0
        return True, False, torch.cuda.get_device_capability(0)[0]
    except Exception:
        return False, False, 0


def build_args(input_path: str, out_dir: str, o: Options, gpu=None) -> list:
    """UltraSinger's command line for these options."""
    cuda, rocm, capability = gpu if gpu is not None else gpu_info()
    args = [
        "-i",
        input_path,
        "-o",
        out_dir,
        "--whisper",
        o.whisper_model,
        "--whisper_batch_size",
        str(int(o.batch_size)),
        "--demucs",
        o.demucs_model,
        "--format_version",
        o.format_version,
        # "tags" stays on this machine; "auto" looks the song up on musicbrainz.org.
        "--metadata_source",
        "auto" if o.online_metadata else "tags",
    ]
    if o.language != "auto":
        args += ["--language", o.language]
    if not o.separate:
        args.append("--disable_separation")
    if not o.hyphenation:
        args.append("--disable_hyphenation")
    if o.device == "cpu":
        args.append("--force_cpu")
        cuda = False
    elif rocm:
        args.append(
            "--force_whisper_cpu"
        )  # CTranslate2, which runs Whisper here, has no ROCm build
    compute = o.compute_type
    if compute == "auto" and cuda and not rocm and capability < 7:
        compute = "int8"  # Pascal and Maxwell have no efficient float16 in CTranslate2
    if compute != "auto":
        args += ["--whisper_compute_type", compute]
    return args


def prepare_input(audio_path: str, work_dir: str, o: Options) -> str:
    """A copy of the song named "Artist - Title", which is how UltraSinger reads the two without a lookup."""
    stem, ext = os.path.splitext(os.path.basename(audio_path))
    ext = ext.lower() or ".wav"
    artist, title = safe_name(o.artist), safe_name(o.title)
    in_dir = os.path.join(work_dir, "in")
    os.makedirs(in_dir, exist_ok=True)
    if artist or title:
        if " - " in stem:
            old_artist, old_title = stem.split(" - ", 1)
        else:
            old_artist, old_title = "Unknown Artist", stem
        stem = f"{artist or safe_name(old_artist) or 'Unknown Artist'} - {title or safe_name(old_title) or 'Song'}"
    else:
        stem = safe_name(stem) or "Song"
    target = os.path.join(in_dir, stem + ext)
    if artist or title:
        # The file's own tags would win over the name, so they are left out of the copy.
        done = subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-loglevel",
                "error",
                "-i",
                audio_path,
                "-map",
                "0:a",
                "-map_metadata",
                "-1",
                "-c",
                "copy",
                target,
            ],
            capture_output=True,
        )
        if done.returncode == 0:
            return target
    shutil.copyfile(audio_path, target)
    return target


def run_worker(args: list, work_dir: str, on_progress=None) -> str:
    """Runs UltraSinger, passing its output to the engine's log. Returns what it last said went wrong."""
    env = dict(
        os.environ,
        PYTHONUTF8="1",
        PYTHONUNBUFFERED="1",
        PYANNOTE_METRICS_ENABLED="0",
        MPLBACKEND="Agg",
    )
    tail = collections.deque(maxlen=40)
    process = subprocess.Popen(
        [sys.executable, "-m", "tts_webui_extension.ultrasinger.worker", *args],
        cwd=work_dir,
        env=env,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    try:
        for line in process.stdout:
            print(line, end="", flush=True)
            plain = _ANSI.sub("", line).strip()
            if plain:
                tail.append(plain)
                for marker, fraction, text in STAGES:
                    if on_progress and marker in plain:
                        on_progress(fraction, text)
        code = process.wait()
    finally:
        if process.poll() is None:
            process.kill()
    said = what_went_wrong(tail)
    if code != 0:
        raise RuntimeError(f"UltraSinger failed: {said} (the engine log has the rest)")
    return said


def find_song_dir(out_dir: str):
    """The song folder UltraSinger made and the UltraStar file in it."""
    for txt in sorted(glob.glob(os.path.join(glob.escape(out_dir), "*", "*.txt"))):
        if os.path.basename(os.path.dirname(txt)) != "cache":
            return os.path.dirname(txt), txt
    return None, None


def pick_preview(song_dir: str, input_path: str) -> str:
    """The karaoke track when there is one, else the song itself."""
    for tag in ("[Instrumental]", "[Karaoke]"):
        for name in sorted(os.listdir(song_dir)):
            if tag in name:
                return os.path.join(song_dir, name)
    return input_path


def zip_folder(folder: str, zip_path: str) -> str:
    """The song folder as a zip that unpacks to one folder, the way UltraStar wants a song."""
    base = os.path.dirname(folder)
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
        for root, _, names in os.walk(folder):
            for name in sorted(names):
                path = os.path.join(root, name)
                zf.write(path, os.path.relpath(path, base))
    return zip_path


def read_audio(path: str):
    """(sample rate, int16 samples) of any audio file ffmpeg reads."""
    from scipy.io import wavfile

    with tempfile.TemporaryDirectory(prefix="ultrasinger-wav-") as work_dir:
        wav = os.path.join(work_dir, "preview.wav")
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-loglevel",
                "error",
                "-i",
                path,
                "-map",
                "0:a:0",
                "-acodec",
                "pcm_s16le",
                wav,
            ],
            check=True,
        )
        rate, samples = wavfile.read(wav)
        return rate, samples.copy()


def move_result(result: Result, folder: str) -> Result:
    """Moves a song folder and its zip into another folder (the generation's, in outputs/)."""
    os.makedirs(folder, exist_ok=True)
    moved = [
        os.path.join(folder, os.path.basename(p))
        for p in (result.song_dir, result.zip_path)
    ]
    shutil.move(result.song_dir, moved[0])
    shutil.move(result.zip_path, moved[1])

    def inside(path):
        return os.path.join(moved[0], os.path.relpath(path, result.song_dir))

    return Result(
        moved[0],
        inside(result.ultrastar_txt),
        inside(result.preview_audio),
        moved[1],
        result.files,
    )


def create(audio_path: str, dest_dir: str, o: Options, on_progress=None) -> Result:
    """Makes the karaoke files of one song in dest_dir/<Artist - Title>/ and zips that folder."""
    check_options(o)
    if not audio_path or not os.path.isfile(audio_path):
        raise ValueError("Give a song: no audio file arrived")
    os.makedirs(dest_dir, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="ultrasinger-") as work_dir:
        input_path = prepare_input(audio_path, work_dir, o)
        out_dir = os.path.join(work_dir, "out")
        said = run_worker(build_args(input_path, out_dir, o), work_dir, on_progress)
        made, txt = find_song_dir(out_dir)
        if not made:
            # Upstream ends with exit code 0 after some errors.
            raise RuntimeError(f"UltraSinger wrote no UltraStar file: {said}")
        song_dir = os.path.join(dest_dir, os.path.basename(made))
        shutil.move(made, song_dir)
        preview = pick_preview(song_dir, input_path)
        if preview == input_path:
            preview = os.path.join(song_dir, os.path.basename(input_path))
            if not os.path.isfile(preview):
                shutil.copyfile(input_path, preview)
    # The zip is offered as a link: '#', '?' and '%' in its name would change what the link points at.
    zip_name = re.sub(r"[#?%]", "", os.path.basename(song_dir)) + ".zip"
    zip_path = zip_folder(song_dir, os.path.join(dest_dir, zip_name))
    files = sorted(
        os.path.relpath(os.path.join(r, n), song_dir)
        for r, _, ns in os.walk(song_dir)
        for n in ns
    )
    return Result(
        song_dir,
        os.path.join(song_dir, os.path.basename(txt)),
        preview,
        zip_path,
        files,
    )
