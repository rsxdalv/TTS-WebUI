# #500 add UltraSinger

Research note, 2026-12-07 (branch `epic/sfx`). Read-only research: nothing here was installed, built or run.

## 1. Request

- Issue: https://github.com/rsxdalv/TTS-WebUI/issues/500, OPEN, filed 2025-05-07 by rsxdalv (copied from the old repo's
  #434 "Ideas for integration", where it is ticked "checked and good": good licence, good chance of updates, new
  feature, well written). One comment, a pointer to the old issue.
- What it says: licence and basics are fine, but "the project needs fixing to be an installable package": a pip build of
  the git repository failed with ``invalid pyproject.toml config: `project` must contain ['version'] properties``.
- Related: #499 (basic-pitch, same origin), #434.

## 2. Model facts

UltraSinger is **not one model**, it is a pipeline that makes UltraStar karaoke files (`.txt`, MIDI, optional sheet music)
from a song:

| Step | What it uses | Notes |
|---|---|---|
| Vocal separation | Demucs (`htdemucs` default) | MIT |
| Lyrics + timing | WhisperX (Whisper + wav2vec2 alignment), hyphenation | needs a Whisper model (tiny to large-v3); default alignment models for en, fr, de, es, it, ja, zh, nl, uk, pt |
| Pitch | SwiftF0 (ONNX, 60 to 400 Hz used), key quantisation (music21) | replaced CREPE |
| Extras | MusicBrainz lookup, yt-dlp (YouTube input, needs `deno`), MuseScore for sheets, UltraStar score calculation | network + external tools |

- Upstream: https://github.com/rakuri255/UltraSinger, MIT, 571 stars, last push 2026-12-03, no GitHub release, README says
  "still under development" and "Not all options working now"; "You should only use it on Creative Commons licensed songs".
- Install demands (from `pyproject.toml` on `main`): Python **>=3.12,<3.14**, `torch==2.8.0`, `torchaudio==2.8.0`,
  `torchvision==0.23.0`, whisperx (itself `torch~=2.8.0`, `torchcodec<0.8`, `pyannote-audio>=4`, `numpy>=2.1`), demucs,
  swift-f0, music21, yt-dlp, ffmpeg. GPU: NVIDIA CUDA recommended; Whisper large needs more than 8 GB VRAM, smaller
  models or `--force_cpu` otherwise.
- Interface: a command line script (`src/UltraSinger.py`, `main(argv)`), plus `run_on_windows.bat`/`.sh`/`.command`, a
  Dockerfile (Docker Hub image `rakuri255/ultrasinger`), a Colab notebook. No `[project.scripts]` entry point; the
  hatchling wheel contains a top-level package named `src`.

## 3. Coverage

### The reported bug is fixed upstream
`pyproject.toml` now has `version = "0.0.14.dev1"` (bumped 2026-12-02/03; the `project.version` field is present on
`main`). So the exact error in the issue should be gone. Not rebuilt here (see section 6). The package is still not
a normal pip library (no entry point, package name `src`), so the app should clone it at a pinned commit and run its
`main`, not `pip install UltraSinger`.

### audio.cpp: pieces only, not the pipeline
All searchable only (the app's audio.cpp platform installs `tts`, `sfx`, `music` only):

| UltraSinger step | audio.cpp family | Size | Licence |
|---|---|---|---|
| separation | `htdemucs` (task `sep`) | q8 59 MB, f16 80 MB | MIT |
| (also) | `htdemucs_6stems`, `bs_roformer`, `mel_band_roformer` | 40 to 435 MB | MIT / Apache |
| lyrics alignment | `qwen3_forced_aligner` (`align`) | q8 1.09 GB | Apache-2.0 |
| | `mms_forced_aligner` (`align`) | 300M | CC-BY-NC-4.0 |
| speech to text | `moonshine_asr`, `owsm`, `crisperwhisper` (asr+align, non-commercial) ... (no plain Whisper family in the catalog) | 57 MB to 2.9 GB | various |
| notes from singing | `rosvot` (`midi`, singing to notes) | 435 MB | code MIT, checkpoint licence not stated |

The orchestration (word/hyphen splitting, UltraStar txt writer, key quantisation, scoring, MusicBrainz) exists only in
UltraSinger's Python. A pure audio.cpp equivalent would be new work (a separation + align + midi chain and an UltraStar
writer), not a model install.

### ONNX
- SwiftF0 (the pitch step) is an ONNX model run through `onnxruntime` (`swift-f0` on PyPI, 0.3.0), but it gives F0 only.
- The ONNX platform cannot run it or anything else here: kinds are `kitten` and `vits` TTS only; the live catalog has
  a `separation` task but the runner executes TTS only. Nothing ONNX covers the pipeline.

### Python
- Building blocks already in the app's extension catalog (`core/internal/serverpy/extcatalog/catalogdata/extensions.json`):
  `tts_webui_extension.demucs` (recommended), `tts_webui_extension.audio_separator`, the Whisper extension
  (`engine-repos/tts_webui_extension.whisper`), RVC. Pitch/MIDI and UltraStar output do not exist.
- No `tts_webui_extension.ultrasinger` repository (checked `gh repo list rsxdalv`), nothing in this repo mentions it.
- **Version conflict with the uv platform:** the platform's venvs default to Python 3.10.11 (entries may name another
  with `"python": "3.12"`, `entry.go`), and every torch row installs `torch==2.11.0` (`core/internal/torchrows`:
  `TorchVersion`, rows cu128/cu126/cpu/pypi/...), while whisperx needs `torch~=2.8.0` and UltraSinger pins 2.8.0.
  Installing the requirements after the row would make uv swap torch for 2.8.x from PyPI (on Windows that wheel is
  CPU-only), discarding the CUDA row. This is read from the code, not run.

## 4. Served today?

**NOT SERVED.** Only separate ingredients exist in the app (Demucs, Audio Separator, Whisper extensions); there is no
pitch-to-UltraStar pipeline and none is in the catalog.

## 5. Solution

**Recommended route: Python (own venv), low priority.** audio.cpp and ONNX only cover single steps and the app cannot run
those task types yet. UltraSinger is a heavy, fast-moving CLI for a niche (karaoke game files); the cheapest honest answer
is instructions plus, optionally, a thin wrapper.

For a user today (works outside the app, per the upstream README, not run by us):
1. Install Python 3.12, ffmpeg on PATH. Clone https://github.com/rakuri255/UltraSinger, run the script in `install/` for your OS
   (GPU or CPU), then `run_on_windows.bat` (or `py src/UltraSinger.py -i "song.mp3" -o out --whisper small`).
   Docker alternative: `rakuri255/ultrasinger` (see `container/README.md` in the repo).
2. Use only Creative Commons songs (upstream's request). Pass `--force_cpu` or a smaller `--whisper` model on low VRAM,
   `--disable_separation` if vocals are already isolated.
3. Inside the app you can do the separation part today: install the Demucs extension (Extensions page) and feed its
   vocals to UltraSinger with `--disable_separation`.

If a later wave builds it (size: medium to large, risk: dependency stack):
1. `engine-repos/tts_webui_extension.ultrasinger/`: own venv, `"python": "3.12"` in the entry, requirements = a pinned
   commit of UltraSinger plus its dependencies; wrapper `infer.py` calls `UltraSinger.main([... "-i", wav, "-o", out])`
   and returns the output folder (`.txt`, `.mid`, karaoke txt, the vocals) as files. Long jobs (minutes): needs the
   progress/job shape the other extensions use.
2. **Platform gap to close first:** an entry option to skip the row's torch pin (or a row at torch 2.8.x, e.g. `cu128-2.8`),
   because `torch==2.11.0` rows conflict with whisperx/UltraSinger `torch 2.8`. Without it the extension would install
   CPU torch on Windows.
3. Same four touch points as tangoflux (`git show --stat 48cc1f62`): both `extensions.json` files, the three Go route
   files, `families.ts`. UI: audio in; whisper model, language, separation on/off; files out.
4. Licence note on the card: MIT code, CC-songs-only request, YouTube input needs `deno` and may need cookies, MusicBrainz
   lookup sends artist/title to the internet (default `--metadata_source auto`; `tags` stays local).

Not recommended: re-building the pipeline on audio.cpp (htdemucs q8 + forced aligner + ROSVOT) for this request alone;
it only makes sense if a `sep`/`align`/`midi` task lands in the platform for other reasons (package C in
`documentation/archive/core-rewrite/AUDIOCPP-ROOT.md`).

## 6. Verified vs not

- Read (GitHub API, PyPI JSON, repo files): UltraSinger `pyproject.toml` (version present, Python and torch pins), README
  (options, pitcher, GPU, install), commit history of `pyproject.toml`, whisperx 3.8.6 and demucs 4.1.0 requirements,
  swift-f0 0.3.0; the app's uv platform (Python default, entry `python`/`torch` fields), torch rows (2.11.0) and ONNX kinds;
  audio.cpp catalog entries and the ROSVOT docs.
- **Not run, not built:** I tried `pip wheel --no-deps git+https://github.com/rakuri255/UltraSinger` to confirm the
  `version` error is gone; the sandbox's safety check refused to build code from a git checkout and I did not work around it.
  So "fixed upstream" is from reading `main`, and the torch-conflict claim is from the pins, not from an install.

## 7. Suggested reply to the issue

> The packaging error in the issue is fixed upstream (`pyproject.toml` has a version since the December 2026 releases),
> though UltraSinger is still a command-line script (Python 3.12+, torch 2.8, whisperx, demucs), not a pip library.
> It is not in the app yet: the app's Python environments pin a newer torch than whisperx accepts, and audio.cpp/ONNX
> only cover single steps (separation, alignment, singing to MIDI). For now run it from its own install (README:
> `install/` scripts or the Docker image); the Demucs extension can do the vocal separation inside the app.
