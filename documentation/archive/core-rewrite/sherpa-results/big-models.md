# big-models

Branch `claude/sherpa-big-models`, based on `origin/sherpa-round2-base`. Linux x64, 4 CPUs, 16 GB, CPU runtime sherpa-onnx v1.13.8.

Change: `maxModelBytes` in `install.go` is now `2 << 30` (2147483648 bytes, 2 GiB). `need.go` reads that constant and now says "larger than the 2 GiB a model may be". The error text in `install.go` now says GiB. The check is still `size > maxModelBytes`, so a model of exactly 2 GiB is allowed.

The download from `github.com/k2-fsa/sherpa-onnx/releases` worked before I started (HTTP 200).

## 1. Models run for real

| asset | OS | result | run seconds | peak memory MB | what was checked |
|---|---|---|---|---|---|
| `sherpa-onnx-whisper-medium.en.tar.bz2` (1817 MB archive) | Linux x64 | ok | 9.58 | 2135 | installed through the app's code (sha256 checked), run on `testdata/quick-brown-fox.wav`; kind `whisper`; text was exactly "The quick brown fox jumps over the lazy dog."; layout used the int8 encoder and decoder |
| `sherpa-onnx-cohere-transcribe-14-lang-int8-2026-04-01.tar.bz2` (1621 MB archive) | Linux x64 | ok | 7.19 | 3277 | same; kind `asr-cohere`; text was exactly "The quick brown fox jumps over the lazy dog."; int8 encoder and decoder |

`run_seconds` is the program only. The whole validation test took 674 s, almost all of it downloading and unpacking (whisper 391 s, cohere 282 s). Both peaks fit easily in 16 GB (cohere is the larger, 3.3 GB). Each model was run once. The peak is the one value `validate_test.go` reports for the program.

## 2. What the new limit brings in (committed snapshot)

Counted from the committed lists with `NeedForEntry`, over every asset of every release in `modelcatalog.SherpaReleases`. 13 assets are larger than 1 GiB. The new limit lets all 13 through, because none is above 2 GiB.

Offered as runnable: **9**.

| asset | MB | runnable |
|---|---|---|
| sherpa-onnx-cohere-transcribe-14-lang-int8-2026-04-01 | 1621 | yes (run for real) |
| sherpa-onnx-fire-red-asr-large-zh_en-2025-02-16 | 1401 | yes |
| sherpa-onnx-funasr-nano-2025-12-30 | 1256 | yes |
| sherpa-onnx-omnilingual-asr-1600-languages-300M-ctc-2025-11-12 | 1178 | yes |
| sherpa-onnx-omnilingual-asr-1600-languages-300M-ctc-v2-2026-02-05 | 1180 | yes |
| sherpa-onnx-whisper-large-v2 | 1081 | yes |
| sherpa-onnx-whisper-medium | 1841 | yes |
| sherpa-onnx-whisper-medium.en | 1817 | yes (run for real) |
| sherpa-onnx-zipformer-ctc-zh-2025-07-03 | 1155 | yes |

Now under the limit but still not runnable, because they are fp16 builds (refused by the kinds, not by size). That is **4**:

| asset | MB | note |
|---|---|---|
| sherpa-onnx-fire-red-asr-large-zh_en-fp16-2025-02-16 | 1976 (2072964047 bytes) | the fp16-asr unit may lift the refusal, since the size limit now allows it |
| sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-fp16 | 1069 | fp16 refused |
| sherpa-onnx-streaming-zipformer-ctc-zh-xlarge-fp16-2025-06-30 | 1273 | fp16 refused |
| sherpa-onnx-streaming-zipformer-zh-xlarge-fp16-2025-06-30 | 1276 | fp16 refused |

Assets still over the limit: **none**. The largest in the snapshot is FireRed large fp16 at 2072964047 bytes, which is below 2147483648.

## 3. What failed or could not be run

- `go test ./internal/platform/onnx/...` has **one failure**: `TestInstallModelRefusals` ("too large", `ondemand_test.go:195`). It builds a spec with `Size = 2 << 30` and expects it to be refused. With the 2 GiB limit that size is exactly the limit and is accepted, so the test fails. I did not edit `ondemand_test.go`, as the rules say. The coordinator needs to change that line at merge, for example to `Size = 2<<30 + 1`. I kept the check as `>`, so a model of exactly 2 GiB is allowed. Everything else in `internal/platform/onnx` and `modelcatalog` passes.
- `kind_zipformer_test.go:14` has a comment that still says "1 GB cap". It is only a comment, and I do not own that file.
- Nothing else failed. Both real runs passed.

## 4. What I did not verify

- The other 7 newly runnable models were not run (FireRed large, FunASR-nano, both omnilingual, whisper large-v2, whisper medium, zipformer-ctc-zh). Each belongs to a unit that owns its loading, and they take the same install path as the two I ran.
- Peak memory is one run each, on Linux only. Nothing was run on Windows.
- The limit checks only the size the catalog states. It does not check the bytes downloaded or the size unpacked on disk, as before. Unpacked, the two models took several GB of disk here, and I did not measure that.
- I did not test the web pages or the API around the install, only the install code and the `run.sh` validation.
