# sherpa-onnx unit `pocket`: results

Runtime sherpa-onnx v1.13.8, CPU. Files: `kind_pocket.go`, `kind_pocket_test.go`.

## 1. Run for real (`tests/sherpa-validate/run.sh`, Linux x64)

| Asset | OS | Result | Check |
|---|---|---|---|
| `sherpa-onnx-pocket-tts-int8-2026-01-26.tar.bz2` | Linux x64 | ok | 3.92 s of audio, peak 11649 |
| `sherpa-onnx-pocket-tts-2026-01-26.tar.bz2` | Linux x64 | ok | 3.76 s of audio, peak 18122 |

The check: install through the app's own path (sha256 verified), one run with text "The quick brown fox jumps over the lazy dog." and `testdata/quick-brown-fox.wav` as the reference clip; the output must be 0.5 to 60 s long and not silent.

## 2. Catalog

The unit matches 2 assets (`e.Kind == "pocket-tts"`, release `tts-models`) and offers 2 as runnable. `TestKindsDoNotOverlap` shows no overlap.

## 3. Failed or not run

Nothing failed. All matched assets were run.

## 4. Not verified

- Windows (only Linux x64 was run).
- Quality or similarity of the cloned voice: the check only confirms the audio is not silent and has a plausible length.
- Reference clips other than the 16 kHz test sentence; reference text is not used (`ReferenceText` is false).
- Speed (the model has no speed option) and the page/API path in a browser: only the platform `Run` was exercised.
