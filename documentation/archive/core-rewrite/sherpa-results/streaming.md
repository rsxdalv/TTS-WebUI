# sherpa unit `streaming`: results

Kind `streaming` (`core/internal/platform/onnx/kind_streaming.go`), program `sherpa-onnx`, runtime v1.13.8.
Written from what was run in the session; nothing was run to write this file.

## 1. Models run for real

All on Linux x64, CPU, with `bash tests/sherpa-validate/run.sh`. The check: install through the app, run the
test clip once, a transcript must come back. For English models, at least 4 of 6 words of "The quick brown fox
jumps over the lazy dog." must be in it; for the others (own sample clip from the archive) any transcript counts.

| Asset (`.tar.bz2`) | Loading | Result |
|---|---|---|
| `sherpa-onnx-streaming-zipformer-en-2023-06-26` | transducer | ok, exact sentence |
| `sherpa-onnx-streaming-zipformer-en-kroko-2025-08-06` | transducer | ok, exact sentence |
| `sherpa-onnx-nemo-streaming-fast-conformer-transducer-en-80ms-int8` | transducer | ok, exact sentence |
| `sherpa-onnx-nemotron-speech-streaming-en-0.6b-80ms-int8-2026-04-25` | transducer | ok, exact sentence |
| `sherpa-onnx-nemo-parakeet-unified-en-0.6b-int8-streaming-240ms` | transducer | ok, exact sentence |
| `sherpa-onnx-lstm-en-2023-02-17` | transducer | ok, but weak: "ON FOX JUMPS OVER THE LAZY DOG" (4 of 6 words) |
| `sherpa-onnx-x-asr-160ms-streaming-zipformer-transducer-zh-en-int8-2026-06-05` | transducer | ok, plausible mixed zh/en (own sample clip) |
| `sherpa-onnx-streaming-paraformer-bilingual-zh-en` | paraformer encoder+decoder | ok, plausible mixed zh/en (own sample clip) |
| `sherpa-onnx-streaming-zipformer-ctc-small-2024-03-18` | zipformer2 CTC, `ctc-*.onnx` | ok, exact sentence |
| `sherpa-onnx-streaming-zipformer-ctc-zh-int8-2025-06-30` | zipformer2 CTC, `model*.onnx` | ok, plausible Chinese (own sample clip) |
| `sherpa-onnx-nemo-streaming-fast-conformer-ctc-en-80ms-int8` | NeMo CTC | ok, exact sentence |
| `sherpa-onnx-nemo-ctc-fa-shenava-rizeh-pizeh-v1.0-streaming-int8-2026-06-26` | NeMo CTC | ok, plausible Persian |
| `sherpa-onnx-streaming-t-one-russian-2025-09-08` | T-one CTC | validator FAIL: `heard "дак хыйк браун факс джомбс овреде лэйзи дог", 0 of 6 words`. The model loaded and transcribed the English clip in Russian letters; the validator wanted English words because the language is not in the name. Counted as working, not as verified quality. |

Also: `go test ./internal/platform/onnx/...` passes (unit test checks the match list and the file layout of each
way of loading).

## 2. Catalog counts

Committed `asr-models` list: **103 assets matched** (`IsStreaming(name)` or `sherpa-onnx-lstm-*`), **97 offered as
runnable** (`NeedForEntry`).

## 3. Failed or not run

- 6 matched assets are not runnable: fp16 builds are refused by `refuseFP16`, and one is over the 1 GB install cap.
- `sherpa-onnx-conformer-*` is not matched: they are offline transducers (judged from the archive and name, not run).
- No streaming wenet CTC archive exists in the catalog, so there is no wenet loader.
- T-one: see the table (validator limit, not a load failure).

## 4. Not verified

- Windows: nothing was run there.
- Assets not run: kroko de/es/fr, `bn-vosk`, the other x-asr chunk sizes and punct builds, `streaming-conformer-*`,
  the `-mobile` builds, the trilingual paraformer, the zipformer-ctc xlarge/int8 variants, the nemotron-3.5 builds,
  the other nemo streaming sizes. They share a loader with a model that was run.
- A lone `model*.onnx` (NeMo, T-one or zipformer2 CTC) is told apart by the install folder's name; each of the
  three was run, but a differently named future archive could be misclassified.
- The kind offers no options (decoding method, hotwords, endpointing).
- Accuracy and speed were not measured; the check is "a plausible transcript".
