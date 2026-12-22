# sherpa-onnx unit `diarization`: results

Runtime sherpa-onnx v1.13.8, CPU. Code: `core/internal/platform/onnx/kind_diarization.go` and `kind_diarization_test.go`.
Everything below was run in the session that wrote the unit; nothing was re-run when this file was written.

## 1. Models run for real

All with `bash tests/sherpa-validate/run.sh`, on Linux x64 (cloud container). Input: `0-four-speakers-zh.wav` from the
`speaker-segmentation-models` release (about 57 s, four speakers), passed as `ONNX_VALIDATE_WAV`. The check: install
through the app's code (download, sha256, unpack, embedding dependency), run the program, and get at least one segment.

| Asset | OS | Options | Result |
|---|---|---|---|
| `sherpa-onnx-pyannote-segmentation-3-0.tar.bz2` | Linux x64 | none | ok, PASS. 11 speaker labels (`speaker_00`..`speaker_10`): the default threshold over-splits |
| `sherpa-onnx-pyannote-segmentation-3-0.tar.bz2` | Linux x64 | `num_speakers=4` | ok, PASS. Exactly 4 labels, `speaker_00`..`speaker_03` |
| `sherpa-onnx-reverb-diarization-v1.tar.bz2` | Linux x64 | `num_speakers=4` | ok, PASS |

The embedding model installed with each was `3dspeaker_speech_eres2net_base_sv_zh-cn_3dspeaker_16k.onnx`
(`deps/Embedding/` in the model folder). The v1 run is the same way of loading as pyannote's.

## 2. Catalog assets matched

- Matched by the kind: 3 (`sherpa-onnx-pyannote-segmentation-3-0`, `sherpa-onnx-reverb-diarization-v1`,
  `sherpa-onnx-reverb-diarization-v2`), all in the `speaker-segmentation-models` release.
- Offered as runnable: 3 (no `Refuse`). `TestDiarizationMatches` pins the list, and `TestKindsDoNotOverlap` passes.
- The `speaker-recongition-models` assets are not matched: they are only installed as the dependency.

## 3. What failed or could not be run

- Nothing failed.
- `sherpa-onnx-reverb-diarization-v2.tar.bz2` was not run for real: the archive is 254 MB (under the 1 GB cap). It is
  offered as runnable on the strength of the same loading as v1. It also ships `sym_shape_infer_temp.onnx`, which
  `Discover` skips by matching `model*.onnx`; that is covered only by a unit test on a fake folder.

## 4. Not verified

- Windows or any other OS: only Linux x64.
- Reverb v2 end to end (see above).
- The `threshold` option was only unit-tested (it builds `--clustering.cluster-threshold=`), never run for real.
- The 30-minute `MaxSeconds` cap is a guess, not measured.
- The embedding model is fixed (the 3D-Speaker eres2net base, trained on Chinese); the English wespeaker or other
  embedding models were not tried, and the choice is not offered to the user.
- No UI check: the page does not show options yet.
