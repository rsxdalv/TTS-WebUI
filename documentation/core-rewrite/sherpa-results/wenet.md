# sherpa unit `wenet`: results

Kind file: `core/internal/platform/onnx/kind_wenet.go` (offline `sherpa-onnx-offline`, `--wenet-ctc-model` + `--tokens`).

## 1. Run for real (Linux x64, `tests/sherpa-validate/run.sh`)

| Asset | Result | Check |
|---|---|---|
| `sherpa-onnx-wenetspeech-wu-u2pp-conformer-ctc-zh-int8-2026-02-03.tar.bz2` | ok | install + run, default `testdata/quick-brown-fox.wav`; passed the harness check (output text not recorded here) |
| `sherpa-onnx-en-wenet-gigaspeech.tar.bz2` | ok | old layout (model.onnx, model.int8.onnx and model-streaming*.onnx together); layout picked `model.int8.onnx`; heard "THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG" |
| `sherpa-onnx-zh-wenet-aishell.tar.bz2` | harness reported failure: `heard "回不让法将欧分增勒胁招", 0 of 6 words` | English clip fed to a Chinese model, so the expected words could not appear. Install, Discover and run worked (model.int8.onnx); this is not counted as a model failure and was not re-run with a Chinese clip |

## 2. Catalog counts

- Matched: 9 (`TestWenetMatchesTheWenetArchives` logs the names): en-wenet-gigaspeech, en-wenet-librispeech, zh-wenet-aishell, zh-wenet-aishell2, zh-wenet-wenetspeech, wenetspeech-wu (plain + int8), wenetspeech-yue (plain + int8).
- Offered as runnable: 9 (`TestKindsDoNotOverlap` reports "wenet 9 runnable"). No `Refuse` is set; no overlap with other kinds; the `icefall-asr-zipformer-*wenetspeech*` models are not matched.

## 3. Failed or could not be run

Nothing failed because of the runtime, size (largest archive about 360 MB, under the 1 GB cap) or missing files. Only the aishell run above reported a failure, caused by the test clip's language.

## 4. Not verified

- Windows.
- The plain (non-int8) `model.onnx` builds, the cantonese (`wenetspeech-yue`) models, en-wenet-librispeech, zh-wenet-aishell2, zh-wenet-wenetspeech.
- Chinese output checked against a Chinese reference clip.
- Clips longer than a few seconds: `MaxSeconds: 60` is a guess, not taken from the brief or tested.
