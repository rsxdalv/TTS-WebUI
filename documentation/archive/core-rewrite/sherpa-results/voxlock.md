# sherpa-onnx round 2: `voxlock`

Branch `claude/sherpa-voxlock`. Files: `core/internal/platform/onnx/kind_voxlock.go`, `kind_voxlock_test.go`.

## What VoxLock is

Target-speaker voice isolation (github.com/arbazsiddiqui/voxlock, Apache-2.0, sherpa-onnx PR 4085): it keeps
**one** speaker's voice and removes the other voices. Not a plain denoiser. Each archive has `enroll.onnx` (runs
once on 3 s of the wanted voice) and one chunk model (`chunk_int8.onnx` or `chunk.onnx`, fp32), plus `test_wavs/`.
It runs on `sherpa-onnx-offline-denoiser` with `--speech-denoiser-voxlock-enroll-model` and
`--speech-denoiser-voxlock-chunk-model`. **Those options are in sherpa-onnx v2.0.3, not in v1.13.8** (no "voxlock" in
any v1.13.8 binary or library, and the v1.13.8 `--help` does not list it), so the kind has `Engines: v2.0.3`.
This makes it the first kind that needs the pinned v2.0.3 engine (Windows archive pinned in `pin.go`).

Without `--speech-denoiser-voxlock-voice-sample` the offline program keeps the voice in the loudest 3 s of the
first 15 s of the input. A request cannot choose a voice sample: `Reference` is a speech-only field of the registry
(`run.go` refuses it for other shapes) and `run.go` is not mine.

## 1. Models run for real

All on Linux x64, sherpa-onnx **v2.0.3** `linux-x64-shared`, 4 CPUs, installed through the app's own install path.
`run.sh` could not be used: `TestValidateModels` gives the platform only the Linux v1.13.8 runtime and no `Engines`
entry, and `pin.go` has Windows archives only, so a v2.0.3 kind cannot be installed there (`validate_test.go` is
shared, not mine). I added `TestVoxlockValidate` in my own test file: it builds a platform with the Linux v2.0.3
archive as `Engines["v2.0.3"]` and calls the shared `validate()` (same install, run and checks). Command:

```
cd core
ONNX_VOXLOCK_VALIDATE_ROOT=<dir> ONNX_VOXLOCK_VALIDATE_ASSETS=sherpa-onnx-voxlock-int8.tar.bz2,sherpa-onnx-voxlock.tar.bz2 \
  [ONNX_VALIDATE_WAV=<clip>] go test ./internal/platform/onnx -run TestVoxlockValidate -v -count=1
```

| asset | OS | result | run seconds | peak memory MB | what was checked |
|---|---|---|---|---|---|
| `sherpa-onnx-voxlock-int8.tar.bz2` (clip: archive's `test_wavs/en-combined.wav`, 14.0 s) | Linux x64 | ok | 5.05 | 202 | installed from the release, layout `enroll.onnx` + `chunk_int8.onnx`, output WAV 14.01 s, peak 14331 (validator: 0.5-60 s, peak >= 1000) |
| `sherpa-onnx-voxlock-int8.tar.bz2` (clip: `testdata/quick-brown-fox.wav`) | Linux x64 | ok | 3.13 | 199 | same checks |
| `sherpa-onnx-voxlock.tar.bz2` (fp32; fox clip) | Linux x64 | ok | 4.21 | 234 | layout `enroll.onnx` + `chunk.onnx`, same checks |

Run seconds are the program only (RTF about 0.36 with 4 threads on the 14 s clip; the by-hand run with 1 thread was
5.3 s, RTF 0.378). Also by hand (not the app): the program on `en-combined.wav` wrote a 14.01 s, 16 kHz file whose
per-second RMS is 0.64-1.03 of the input over seconds 0-10 and about 0 (RMS 3-5 against 785-1419) over seconds 10-14,
which is where the clip's second voice is, so the other speaker is removed. I did not listen to it.

## 2. Catalog coverage

`TestVoxlockMatchesTheTwoAssets`: the unit matches **2 of 2** catalog models (`sherpa-onnx-voxlock-int8.tar.bz2`,
`sherpa-onnx-voxlock.tar.bz2`, release `speech-enhancement-models`) and offers both as runnable on engine v2.0.3.
`Match` is the prefix `sherpa-onnx-voxlock`; the `enhancement` kind (prefix `gtcrn`, `dpdfnet`) is unchanged and the two
do not overlap. `go test ./internal/platform/onnx/...` passes, `TestNeedFor` needed no change.

## 3. What failed or could not be run

- Nothing failed. `tests/sherpa-validate/run.sh` could not run these models (reason above); the same `validate()` ran
  them through a voxlock-specific test, which is a deviation from "run only through run.sh".
- The Linux v2.0.3 archive (`sha256 615b1bf0...9aec13`, computed from a download, not from the release page) is in my test
  only; `pin.go` is unchanged.

## 4. What I did not verify

- Windows: the pinned v2.0.3 Windows archive was not downloaded or run here, so neither the engine nor VoxLock on it.
- That the app's engine install path (`InstallEngine` for a non-default engine) works on Windows. It worked on Linux in
  my test via `Options.Engines`.
- Choosing the voice to keep (`--speech-denoiser-voxlock-voice-sample`): not wired, would need a reference clip
  field for process kinds in `registry.go` / `run.go`. Not run. With the default the voice kept is the loudest 3 s of the
  first 15 s; a clip whose first 15 s are mostly someone else keeps the wrong person.
- Quality by ear, other languages (the archive ships Chinese test clips), clips longer than the 14 s tested, 48 kHz or
  stereo input.
- The online (streaming) denoiser and its voxlock options; no kind uses them.
