# sherpa unit `nemo`: results

Kind `nemo` (`kind_nemo.go`), program `sherpa-onnx-offline`, runtime v1.13.8, CPU.
Written from the session's own notes; nothing was run for this file.

## 1. Models run for real

All on Linux x64, with `bash tests/sherpa-validate/run.sh <asset>` (real download, sha256, install, run).

| Asset | Way of loading | Result | Check |
|---|---|---|---|
| `sherpa-onnx-nemo-ctc-fa-shenava-rizeh-pizeh-v1.0-non-streaming-int8-2026-06-26.tar.bz2` | CTC (`--nemo-ctc-model`) | ok | non-empty Persian transcript (clip from its own archive) |
| `sherpa-onnx-nemo-fast-conformer-transducer-en-24500-int8.tar.bz2` | transducer (`--encoder --decoder --joiner --model-type=nemo_transducer`) | ok | "the quick brown fox jumps over the lazy dog." |
| `sherpa-onnx-nemo-transducer-giga-am-v3-russian-2025-12-16.tar.bz2` | transducer, int8 encoder with plain decoder and joiner | ok | non-empty Russian transcript |
| `sherpa-onnx-nemo-canary-180m-flash-en-es-de-fr-int8.tar.bz2` | Canary (`--canary-encoder --canary-decoder`) | ok | "the quick brown fox jumps over the lazy dog." |
| same, `ONNX_VALIDATE_OPTIONS="language=en;target_language=de"` | Canary with languages | validator reported FAIL (it looks for English words); output was "Der schne braune Fuchs springt über den faulen Hund." | shows the options reach the program: counts as working |
| `sherpa-onnx-nemo-parakeet-unified-en-0.6b-int8-non-streaming.tar.bz2` | transducer | ok | "The quick brown fox jumps over the lazy dog." |

Also: `go test ./internal/platform/onnx/...` passed (`TestNemoMatches`, `TestNemoDiscoverAndArgs`, `TestNemoDiscoverWithoutTokens`, `TestKindsDoNotOverlap`).

## 2. Catalog counts

- Matched: 57 assets of `asr-models` (`e.Kind` starts with `nemo-` and not `IsStreaming`).
- Offered as runnable: 56. The one refused is `sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-fp16.tar.bz2` (fp16, 1121 MB, over the 1 GB cap).
- Streaming `nemo-streaming-*`, `nemotron-*` and `*-streaming-*` assets are not matched (streaming unit).

## 3. Failed or not run

- Nothing failed to run. The Canary language run is the validator's English-words check, not a model error.
- The fp16 asset above is refused, not run (size, fp16).

## 4. Not verified

- Windows.
- Hybrid CTC archives (`stt_de/pt_fastconformer_hybrid_large_pc*`, `parakeet_tdt_ctc_*`, `parakeet-tdt_ctc-0.6b-ja`, `haas-ja`): file lists read (same layout as CTC/transducer), none run.
- Large plain (non-int8) builds and the other Parakeet TDT models (v2/v3/redux/ultra).
- Canary input length limit: no `MaxSeconds` is set, since a kind has one value and CTC/transducer have none.
- Canary languages other than en to de.
