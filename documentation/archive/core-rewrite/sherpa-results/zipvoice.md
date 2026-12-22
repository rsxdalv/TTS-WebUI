# sherpa unit `zipvoice`: results

Runtime sherpa-onnx v1.13.8, CPU. Written from what was done in the session; nothing was re-run for this file.

## 1. Models run for real

| Asset | OS | Result | Check |
|---|---|---|---|
| `sherpa-onnx-zipvoice-distill-int8-zh-en-emilia.tar.bz2` | Linux x64 | ok | `bash tests/sherpa-validate/run.sh <asset>` (install through the app's own path, then one run): reference clip `testdata/quick-brown-fox.wav` with its text, `num-steps=4`, text "Hello there, this is a short test of voice cloning." Output: one WAV, 4.40 s, peak 19616 (non-silent). Total 26 s. |

The install also fetched the `vocos_24khz.onnx` vocoder from `vocoder-models` into `deps/Vocoder/`. Layout found: Encoder `encoder.int8.onnx`, Decoder `decoder.int8.onnx`, Tokens, DataDir `espeak-ng-data`, Lexicon `lexicon.txt`.

`go test ./internal/platform/onnx/...` passed (`kind_zipvoice_test.go`: matches, vocoder dependency and checksum, `Discover` and `Args` on fake int8 and fp32 folders, `RunArgs`).

## 2. Counts

- Catalog assets matched: 4 (`name` contains `zipvoice`, release `tts-models`).
- Offered as runnable: 2 (`...-distill-int8-zh-en-emilia`, `...-distill-fp32-zh-en-emilia`).

## 3. Failed or not run

- `sherpa-onnx-zipvoice-distill-zh-en-emilia.tar.bz2` and `sherpa-onnx-zipvoice-zh-en-emilia.tar.bz2` are listed but refused (`Refuse`). They are the August 2025 archives (`fm_decoder*.onnx`, `text_encoder*.onnx`, `pinyin.raw`, bundled vocoder). The v1.13.8 help (`testdata/help/sherpa-onnx-offline-tts.txt`) has no option for them, only `--zipvoice-encoder/-decoder/-lexicon/-data-dir/-tokens/-vocoder`. Not tried; the rule is "no `int8` or `fp32` in the name".
- `sherpa-onnx-zipvoice-distill-fp32-zh-en-emilia.tar.bz2` was not downloaded or run (478 MB). Offered on the strength of the unit tests only.

## 4. Not verified

- The fp32 model installing and running; in particular that its archive has `espeak-ng-data` (my file listing hid that line), which `Discover` requires.
- Chinese text or a Chinese reference clip: only English was run.
- Windows: only Linux x64.
- That the output sounds like the reference voice (only that it is a non-silent WAV).
- The `num-steps` option through the page or HTTP route (the validation went through `Platform.Run`); other `num-steps` values; the default step count of the non-distilled models.
- `--speed`, `--zipvoice-guidance-scale`, `--zipvoice-t-shift` and the other runtime options: not offered.
