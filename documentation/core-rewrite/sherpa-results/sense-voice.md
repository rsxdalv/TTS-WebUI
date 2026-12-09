# sherpa unit `sense-voice`: results

Runtime sherpa-onnx v1.13.8, CPU. Everything below was run on **Linux** (cloud container). Nothing on Windows.

## 1. Models run for real (`tests/sherpa-validate/run.sh`)

| Asset | OS | Result | Check |
|---|---|---|---|
| `sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17.tar.bz2` | Linux | ok | the archive's own `en.wav`; transcript "the tribal chieftain called for the boy and presented him with fifty pieces of code", detected language `en` |
| same asset, `ONNX_VALIDATE_OPTIONS="language=en;itn=true"` | Linux | ok | `testdata/quick-brown-fox.wav`; "The quick brown fox jumps over the lazy dog." (case and punctuation come from ITN) |
| `sherpa-onnx-sense-voice-funasr-nano-int8-2025-12-17.tar.bz2` | Linux | ok | the test sentence; "the quick brown fox jumps over the lazy dog" |

One earlier attempt of the options run failed with `open core/internal/platform/onnx/testdata/quick-brown-fox.wav: no such file or directory`: `ONNX_VALIDATE_WAV` must be an absolute path. It passed with one.

Unit tests (`go test ./internal/platform/onnx/...`) pass, including `TestSenseVoiceMatches` and `TestSenseVoiceArgs`.

## 2. Catalog counts

- Matched: **6** assets (names starting `sherpa-onnx-sense-voice-`: `zh-en-ja-ko-yue` and `zh-en-ja-ko-yue-int8` in 2024-07-17 and 2025-09-09, `funasr-nano` and `funasr-nano-int8` 2025-12-17). The brief said 8; the committed lists hold 6 and I did not look for the other two.
- Offered as runnable: **6** (`TestKindsDoNotOverlap` logs "sense-voice 6 runnable"). `Refuse` is not set.

## 3. What failed or was not run

Nothing failed in a model run. Not run: the four other assets (both non-int8 builds, the `2025-09-09` int8 build, the non-int8 funasr-nano). The `2024-07-17` non-int8 archive is 1,047,870,769 bytes, close to the 1 GB install cap; it is not known whether it installs.

## 4. Not verified

- Windows.
- The four assets above.
- Languages other than English, and `language=auto` or any `language` value besides `en`.
- `itn=false`.
- That the two funasr-nano archives behave like SenseVoice beyond the one English clip (they hold `model.int8.onnx` + `tokens.txt`, so they use the same flags).
