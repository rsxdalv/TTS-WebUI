# sherpa-onnx unit `zipformer`: results

Written from the session's own record; nothing was run for this file. Runtime sherpa-onnx v1.13.8, CPU.

## 1. Models run for real

All three on Linux x64 (Windows was not tried), with `tests/sherpa-validate/run.sh`, one run each. The check is the validator's: a non-empty transcript; for English the clip's words (at least 4 of 6) must be heard; for other languages the clip comes from the archive's `test_wavs` and any transcript counts.

| Asset | Way of loading | Result |
|---|---|---|
| `sherpa-onnx-zipformer-vi-30M-int8-2026-02-09.tar.bz2` | transducer: `--encoder --decoder --joiner --tokens` | ok: "RỒI CŨNG HỖ TRỢ CHO LÂU LÂU CŨNG CHO GẠO CHO NÀY KIA" |
| `sherpa-onnx-zipformer-ctc-en-2023-10-02.tar.bz2` | CTC: `--zipformer-ctc-model` | ok: "THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG" |
| `icefall-asr-zipformer-wenetspeech-20230615.tar.bz2` | transducer, files in `exp/` and `data/lang_char/` | ok: "文森特卡索是全球知名的法国性格派演员" |

Unit tests (`go test ./internal/platform/onnx/...`) pass, including `TestZipformerTakesTheOfflineOnes`, `TestZipformerLayouts` (fake folders: int8 transducer, both builds present, icefall folders, CTC, missing tokens, missing model) and `TestZipformerRuns` (install and route with the fake program).

## 2. Counts

- Matched in `asr-models`: **39** (names containing `zipformer`, not `IsStreaming`).
- Offered as runnable by `NeedForEntry`: **37**; the 2 fp16 builds are refused by `refuseFP16`.

## 3. What failed or could not be run

- Nothing failed in the three runs.
- The 1 GB cap is applied on the catalog entry's size, not in the kind, so `NeedForEntry` still counts `sherpa-onnx-zipformer-ctc-zh-2025-07-03` (1.2 GB) as runnable. The catalog should show it as not runnable ("larger than the 1 GB a model may be"); that was not checked.
- fp16 builds (`...ctc-small-zh-fp16...`, `...ctc-zh-fp16...`): refused on purpose, not run.

## 4. Not verified

- Windows: nothing run there.
- The other 36 matched models were not run. I listed archive files for them, but the job was stopped part way, so only about 22 listings finished. They fit the layouts above, but an archive that has only fp16 and plain builds of one role would fail at install with a "several files" message instead of running.
- `MaxSeconds: 60` is my guess; the brief gave no limit for this family.
- The `x-asr-zipformer-transducer-*` models were matched but not run.
