# sherpa unit `fp16-asr`: results

Runtime sherpa-onnx v1.13.8, Linux x64 (4 cores, 16 GB), CPU. All runs through `bash tests/sherpa-validate/run.sh`.
Download from `github.com/k2-fsa/sherpa-onnx/releases` works from this machine. Size limit not raised (`maxModelBytes` = 1 GiB).

## 1. Models run for real

| Asset (`.tar.bz2`) | OS | Result | Run seconds | Peak MB | What was checked |
|---|---|---|---|---|---|
| `sherpa-onnx-streaming-zipformer-multi-zh-hans-fp16-2023-12-13` (streaming transducer) | Linux x64 | ok | 5.5 | 462 | install through the app, one run of the test clip; transcript came back: "对我做了介绍那么我想说的是大家如果对我的研究感兴趣" (plausible Chinese; clip is English, so only "a transcript" was checked, not accuracy) |
| `sherpa-onnx-streaming-zipformer-ctc-multi-zh-hans-fp16-2023-12-13` (streaming zipformer2 CTC, `ctc-*.fp16.onnx`) | Linux x64 | ok (run twice, also with the final code) | 3.0 / 3.4 | 446 / 447 | same; "我做了介绍那么我想说的是大家如果对我的研究感兴趣呢" |
| `sherpa-onnx-funasr-nano-fp16-2025-12-30` (FunASR-nano: `llm.fp16.onnx`, int8 encoder + embedding) | Linux x64 | ok | 11.1 | **5261** | validator's English check: "The quick brown fox jumps over the lazy dog." (exact). 1.03e9 bytes: under the 1 GiB limit of the code, over 1 GB decimal |
| `sherpa-onnx-zipformer-ctc-small-zh-fp16-2025-07-16` (offline zipformer CTC, `model.fp16.onnx`) | Linux x64 | FAIL: `the onnx runtime failed: signal: segmentation fault` while "Creating recognizer ..." (`--zipformer-ctc-model=.../model.fp16.onnx --tokens=... --num-threads=4`) | – | – | – |
| `sherpa-onnx-zipformer-ctc-zh-fp16-2025-07-03` (same loading, 575 MB) | Linux x64 | FAIL: same segmentation fault | – | – | run to see whether it is size related: it is not |

## 2. Catalog

The 11 fp16 ASR models of `asr-models`: the unit matches all 11 (streaming 6, zipformer 2, nemo 1, funasr-nano 1, firered 1).
**5 are offered as runnable** (up from 0): `streaming-zipformer-multi-zh-hans-fp16`, `streaming-zipformer-ctc-multi-zh-hans-fp16`,
`streaming-zipformer-zh-fp16`, `streaming-zipformer-ctc-zh-fp16` (the last two untested themselves, same loading as the two run;
282 and 280 MB) and `funasr-nano-fp16`. The streaming Refuse (`refuseFP16`) was removed from `kind_streaming.go`.
`TestFP16AsrOffers` (new, `kind_fp16_asr_test.go`) checks each of the 11 for kind, runnable and a reason when not.
`go test ./internal/platform/onnx/...` passes.

Files: new `kind_fp16_asr.go` (helpers `refuseFP16Zipformer`, `refuseFP16Nemo`, `refuseFP16FireRed`, `isFP16Asr`); `Refuse` lines changed in `kind_streaming.go`
(removed), `kind_zipformer.go`, `kind_nemo.go`; `refuseFP16Asr` in `kind_asr_tail.go` (now lets funasr-nano through). The nemo and zipformer kinds no longer
use the shared `refuseFP16` (so the `fp16-tts` unit can change it freely).
Two existing assertions had to change (not in the "owns" list, but they asserted the old behaviour): `kind_streaming_test.go` (fp16 streaming "should be refused") and
`kind_asr_tail_test.go` (funasr-nano fp16 "is refused"). `ondemand_test.go` was not touched and still passes.

## 3. Failed or not run

- **Offline zipformer CTC fp16** (`zipformer-ctc-small-zh-fp16`, `zipformer-ctc-zh-fp16`): segmentation fault in v1.13.8 at both sizes. Kept refused, reason
  "this fp16 model crashes sherpa-onnx v1.13.8 (segmentation fault when the recognizer is created)". Not chased.
- Not run, over 1 GiB, kept refused/not runnable: `sherpa-onnx-fire-red-asr-large-zh_en-fp16-2025-02-16` (2.07 GB), `sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-fp16` (1.12 GB; the NeMo
  way of loading was therefore not tested with fp16, Refuse says "not tried: larger than the 1 GB limit"), `streaming-zipformer-zh-xlarge-fp16` and
  `streaming-zipformer-ctc-zh-xlarge-fp16` (1.34 GB each; refused by the size check in `Annotate`, not by a kind refusal, so they work if the limit is raised, untested).
  If the limit is raised, FireRed and Parakeet still carry a kind refusal that must then be tested and lifted or kept.

## 4. Not verified

- Transcript accuracy of the Chinese fp16 streaming models (the test clip is English; only that a transcript came back).
- `streaming-zipformer-zh-fp16` and `streaming-zipformer-ctc-zh-fp16` (offered, not run themselves).
- Windows: nothing run there. fp16 on the Windows runtime was not tried.
- FunASR-nano fp16 needs about 5.3 GB of memory at peak; machines with less may fail, the app does not warn.
- Peak memory is from one run each; the `TestNeedFor` expectations in `ondemand_test.go` do not list any asset of this unit, so nothing there changes.
