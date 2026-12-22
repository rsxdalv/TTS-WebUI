# sherpa-onnx unit `fp16-tts`: results

Runtime sherpa-onnx v1.13.8, CPU. Files: `kind_kitten.go` (the `Refuse: refuseFP16` line removed; the `refuseFP16` function stays, other kinds use it), `kind_kitten_test.go` (new).
Download from `github.com/k2-fsa/sherpa-onnx/releases` worked (HTTP 200).

## 1. Run for real (`tests/sherpa-validate/run.sh`, Linux x64)

| Asset | OS | Result | Run seconds | Peak memory MB | Checked |
|---|---|---|---|---|---|
| `kitten-nano-en-v0_1-fp16.tar.bz2` | Linux x64 | ok | 1.95 | 112.9 | install through the app (sha256), layout `model.fp16.onnx`, one speech run; 3.15 s of audio, not silent |
| `kitten-nano-en-v0_2-fp16.tar.bz2` | Linux x64 | ok | 2.14 | 136.9 | same; 3.89 s of audio |
| `kitten-mini-en-v0_1-fp16.tar.bz2` | Linux x64 | ok | 3.77 | 547.3 | same; 3.98 s of audio |

Before the refusal was removed, the first run of the nano build failed at install with "fp16 models are not tried on the CPU runtime" (the refusal, not the runtime).

## 2. Catalog

The kitten kind matches 7 assets of `tts-models`; all 7 are offered as runnable now (the 3 fp16 ones were refused before). `TestKittenFp16Matches` (`kind_kitten_test.go`) checks 3 fp16 assets matched and none refused; `TestKindsDoNotOverlap` passes.

## 3. Failed or not run

Nothing failed. **`TestNeedFor` in `ondemand_test.go` now fails** (I may not edit that file): line 30 expects `kitten-nano-en-v0_1-fp16.tar.bz2` to be `{"kitten", "", false}`; it is now `{"kitten", "v1.13.8", true}`. The coordinator must change that line at merge. It is the only failing test in `go test ./internal/platform/onnx/...`.

## 4. Not verified

- Windows (only Linux x64 was run).
- Audio quality of the fp16 builds against int8/fp32; the check only confirms plausible length and non-silence.
- Voices other than the default one; the voice count (8) is the existing unverified figure.
- fp16 builds of other TTS kinds (Kokoro, Piper etc.) are untouched and still refused or handled by their own units.
