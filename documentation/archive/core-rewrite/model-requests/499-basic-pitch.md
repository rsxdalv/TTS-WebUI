# #499 add spotify's basic-pitch

Research note, 2026-12-07 (branch `epic/sfx`). Read-only research: nothing here was installed or run.

## 1. Request

- Issue: https://github.com/rsxdalv/TTS-WebUI/issues/499, OPEN, filed 2025-05-07 by rsxdalv (copied from the old repo's
  issue 434, "Ideas for integration", where basic-pitch is ticked as "checked and good": good licence, known company,
  well written, easy to integrate). No comments.
- What it says: basic-pitch is pip-installable and its dependencies are "mostly compatible", but it lists `tensorflow`
  (not part of the app), plus `onnxruntime` / `tflite-runtime` / `coremltools` per platform.
- Related: #500 (UltraSinger, same origin), #434 (the umbrella list). NeuralNote (a plugin that uses basic-pitch) was
  mentioned in the old thread.

## 2. Model facts

| | |
|---|---|
| What | Audio to MIDI, any instrument (polyphonic), with pitch bends. Spotify Audio Intelligence Lab. |
| Upstream | https://github.com/spotify/basic-pitch, v0.4.0 (2024-08-16), last commit 2025-11-13, 6.2k stars |
| Licence | Apache-2.0 (code and weights; the weights ship in the wheel). Commercial use fine. |
| Size | **230 KB** `nmp.onnx` (also `nmp.tflite` 204 KB, `nmp.mlpackage`, TF SavedModel 1.1 MB `saved_model.pb`). The whole PyPI wheel is 758 KB. |
| Input / output | Raw audio windows (22 050 Hz, 43 844 samples, about 2 s, overlapping) go in; `note`, `onset`, `contour` activation maps come out. Note creation (thresholds, minimum note length, pitch bend) and the `.mid` file (pretty_midi) are numpy/Python code in the package. |
| Speed | Tiny model: runs on CPU in real time or faster (not measured here). No GPU needed. |
| Limits | One-voice or many-voice, but no lyrics, no instrument labels, no key/tempo analysis. Quality on dense mixes is modest (it is a 2022 ICASSP model). |

## 3. Coverage

### audio.cpp: no basic-pitch family

audio.cpp has a `midi` task with three families (all in `modelsearch/catalog.json`, none in `models.generated.json`,
so **searchable only**, the platform installs and runs only `tts`, `sfx` and `music`):

| Family | What | Size (default package) | Licence |
|---|---|---|---|
| `rosvot` | singing voice to note pitches/durations (+ word boundaries), uses RMVPE; offline, up to ~160 s; clean isolated vocals work best | 435 MB (`rosvot_f32`, repo `audio-cpp/SoulX-Singer-GGUF`) | code MIT; the checkpoint licence is not stated (catalog tag `commercial-unknown`) |
| `muscriptor` | polyphonic audio to MIDI / note events, streaming | small 392 MB, medium 1.2 GB, large 5.2 GB | CC-BY-NC-4.0 (no commercial use) |
| `sheetsage2` | audio to an ABC score (not MIDI) | 2.6 GB | CC-BY-NC-4.0 |

These are different (bigger, heavier) models, not basic-pitch. `muscriptor` is the closest in purpose.

### ONNX

- The model itself **is** an ONNX file (`nmp.onnx`, input `serving_default_input_2:0`, outputs
  `StatefulPartitionedCall:0/1/2` = contour/note/onset, as read from `basic_pitch/inference.py`).
- The app's ONNX platform (`core/internal/platform/onnx`) cannot run it: `kinds.go` has two kinds only (`kitten`, `vits`)
  and both drive the sherpa-onnx text-to-speech executable. The live catalog (`modelcatalog/tasks.go`) has no
  pitch/MIDI task; sherpa-onnx has no audio-to-MIDI model.

### Python

- `pip install basic-pitch` (PyPI 0.4.0). Backend by platform and Python version (from its `pyproject.toml`):
  - Python < 3.11: Windows gets `onnxruntime`, Linux `tflite-runtime`, macOS `coremltools`. **No TensorFlow.**
  - Python >= 3.11: also pulls `tensorflow>=2.4.1,<2.15.1` (Windows/Linux). TF 2.15.0 has wheels for cp39-cp311 only
    (checked on PyPI), so **on Python 3.12 the install fails** (no TF wheel in range; checked, not run), and the ONNX
    dependency is not requested there either.
  - Other deps: librosa, mir_eval, pretty_midi, resampy<0.4.3, scikit-learn, scipy, numpy. No torch.
- The issue's worry (TensorFlow) does not apply to the app's default venv: the uv platform uses Python **3.10.11**
  (`core/internal/platform/uv/pin.go`), where the ONNX/TFLite backends are picked. To force ONNX everywhere, load
  `build_icassp_2022_model_path(FilenameSuffix.onnx)` explicitly (`Model(path)` chooses the backend by the file suffix)
  and list `onnxruntime` in the extension's own dependencies.
- No rsxdalv extension repo for it exists (`gh repo list rsxdalv` has demucs, audio_separator, rvc, xtts_rvc_ui but nothing
  pitch/MIDI); nothing in this repo mentions it (`rg -i "basic.?pitch"` finds nothing).

## 4. Served today?

**NOT SERVED.** Nothing in the app (catalogs, extensions, audio.cpp list, ONNX) installs or runs basic-pitch. Nearest
neighbours are searchable only (ROSVOT, MuScriptor, SheetSage2).

## 5. Solution

**Recommended route: Python extension, ONNX backend, no torch needed** (audio.cpp has no equivalent; ONNX platform cannot
run it; Python is the only route that works today and the model is 230 KB).

For a user today (outside the app, works): Python 3.10 or 3.11 venv,

```powershell
pip install basic-pitch
basic-pitch out_dir song.wav        # writes song_basic_pitch.mid
basic-pitch out_dir song.wav --model-serialization onnx   # force the ONNX file
```

On Python 3.12 (unverified): `pip install basic-pitch --no-deps onnxruntime librosa mir_eval pretty_midi "resampy<0.4.3" scikit-learn scipy numpy typing_extensions`, then use the ONNX model path explicitly from Python.

For the app, the smallest change (a later wave can build it; about the size of the mmaudio/tangoflux extensions, ~150
lines of Python plus a `ui/page.json`):

1. New local extension `engine-repos/tts_webui_extension.basic_pitch/` (shape: `git show --stat 48cc1f62`):
   `pyproject.toml` with `basic-pitch`, `onnxruntime`, `gradio`; `infer.py` that builds
   `Model(build_icassp_2022_model_path(FilenameSuffix.onnx))` once and calls `predict(path, model)`; returns the `.mid`
   bytes and a note-event list (start, end, pitch, velocity). Parameters: onset threshold (0.5), frame threshold (0.3),
   minimum note length (127.7 ms), min/max frequency, multiple pitch bends, melodia trick.
2. Catalog entry in `core/internal/serverpy/extcatalog/catalogdata/extensions.json` and `extensions.json`
   (`"python"` left at 3.10.11, `"torch": "cpu"` because every row installs torch, 400 MB wasted: **a torch-free row is a
   small platform gap**), a route in `react_ui_backend/{ext_pages,gradio,gradio_engines}.go`, a family row in
   `frontend/src/data/families.ts` (same four touch points as tangoflux).
3. Check that the extension page schema has a file/download output for a `.mid`; if not, return the note events as JSON
   (a table) and the MIDI as a data link.

Later, optional: a `midi` task in the audio.cpp platform (package C in `AUDIOCPP-ROOT.md`) would make ROSVOT (vocals)
and MuScriptor (any music, non-commercial) installable and would give a second, bigger audio-to-MIDI option. A native
Go port of basic-pitch (onnxruntime + windowing + note creation) is possible but not worth it next to the 150-line
Python extension.

## 6. Verified vs not

- Read (GitHub API, PyPI JSON, repo files): upstream `pyproject.toml`, `inference.py`, `constants.py`, `__init__.py`,
  file sizes of the bundled models, licence, release date; TF 2.15.0 vs 2.16.1 wheel tags on PyPI; the app's uv
  platform pin (Python 3.10.11, torch rows) and ONNX kinds; the audio.cpp catalog entries.
- **Not run:** no pip install, no inference, no timing. (A `pip wheel` of an upstream repository was attempted for the
  sibling issue #500 and was blocked by the sandbox; nothing was worked around.) The claim that Python 3.12 fails to
  install is from the dependency markers and PyPI wheel tags, not from a run.

## 7. Suggested reply to the issue

> basic-pitch is a good fit: Apache-2.0, 230 KB ONNX model, no TensorFlow needed. In the new app the default Python
> is 3.10, where basic-pitch pulls onnxruntime (Windows) or tflite-runtime (Linux) instead of TensorFlow, so the
> dependency worry from the issue does not apply. It is not in the catalog yet; planned as a small extension that
> forces the ONNX model and returns a MIDI file. audio.cpp has other audio-to-MIDI models (ROSVOT for vocals,
> MuScriptor) but they are not installable in the app yet.
