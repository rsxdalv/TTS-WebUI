# Sherpa unit `vits-more`: results

Runtime sherpa-onnx v1.13.8, CPU. Branch `claude/sherpa-vits-more`, commit b521232 (the code). Written from this session's own
runs; nothing was run again for this file.

## 1. Models run for real

All on **Linux x64** (cloud container), through `bash tests/sherpa-validate/run.sh <asset>`: the app's own install (download,
sha256, unpack, `Discover`) and one real `sherpa-onnx-offline-tts` run. The check is the validator's: a WAV came out and it is
not silent and not an implausible length. Nobody listened to the audio.

| Asset | Loading it covers | Result |
|---|---|---|
| `vits-piper-kk_KZ-iseke-x_low-fp16.tar.bz2` | Piper fp16 (model, tokens, espeak data) | ok |
| `vits-mimic3-af_ZA-google-nwu_low.tar.bz2` | mimic3 (espeak data) | ok |
| `vits-mms-eng.tar.bz2` | mms (no espeak data) | ok |
| `vits-coqui-uk-mai.tar.bz2` | coqui (no espeak data) | first run with the default English text: `the main file is 0.30 s with peak 1202: silent or an implausible length`. Second run with Ukrainian text (`ONNX_VALIDATE_TEXT`): ok. The default text did not suit a Ukrainian model; the loading was the same both times. |
| `vits-melo-tts-en.tar.bz2` | melo with lexicon | ok |
| `vits-melo-tts-zh_en.tar.bz2` | melo with dict dir and rule FSTs (Chinese text) | ok |
| `vits-zh-hf-keqing.tar.bz2` | zh-hf: lexicon, dict, rule FSTs (Chinese text) | ok |
| `vits-icefall-zh-aishell3.tar.bz2` | icefall: lexicon, rule FSTs and `rule.far` (Chinese text) | ok |
| `vits-vctk.tar.bz2` | plain and int8 `.onnx` side by side, lexicon | ok |
| `vits-ljs.tar.bz2` | lexicon only | ok |
| `vits-inflect-en-nano-v2.tar.bz2` | `model.onnx` with espeak data | ok |

fp16 Piper ran, so `refuseFP16` is gone from the vits kind and the three `TestNeedFor` lines (fp16 Piper, mms, coqui) now
expect runnable. `go test ./internal/platform/onnx/...` passes.

## 2. Counts (committed lists, `TestVitsMatchesTheCollections` and `TestKindsDoNotOverlap`)

- Matched: **613** assets of `tts-models` (`Kind == "vits"`): piper 542, coqui 25, mimic3 13, mms 8, melo 2, other VITS names 23
  (ljs, vctk, icefall, zh-hf, inflect, cantonese, `sherpa-onnx-vits-zh-ll`).
- Offered as runnable: **613** (nothing is refused).

## 3. Failed or could not be run

- Nothing failed except the coqui first run above (test text, not loading).
- No asset was skipped for size, a missing file or an old runtime; none was tried and found not to run.

## 4. Not verified

- Windows: nothing was run there.
- About 600 of the 613 models were not run; they are covered only by the layout of the 11 above.
- `sherpa-onnx-vits-zh-ll` (archive listing seen, not run) and `vits-cantonese-hf-xiaomaiiwn` (archive never listed, not run).
- Other coqui or mimic3 voices, and multi-speaker use: `Voices` is not set, so the page takes a speaker number; no speaker
  other than the default was tried.
- `--vits-dict-dir`: the program's help says "Not used". It is passed when the archive has a `dict` folder (as the melo
  example does); that the melo zh_en and zh-hf runs passed does not show it does anything.
- The audio was checked mechanically only, not by ear.
