# sherpa unit `kokoro`: results

Runtime sherpa-onnx v1.13.8, CPU. Files: `kind_kokoro.go`, `kind_kokoro_test.go`, two lines of `ondemand_test.go`.

## 1. Run for real (`tests/sherpa-validate/run.sh`, Linux x64)

The check: installed through the platform's code (sha256 verified), run once with the English test sentence,
output WAV not silent and 0.5 to 60 s long.

| Asset | OS | Result |
|---|---|---|
| `kokoro-int8-en-v0_19.tar.bz2` | Linux x64 | ok (plain layout; clip length was not kept) |
| `kokoro-int8-multi-lang-v1_1.tar.bz2` | Linux x64 | ok, 2.53 s, peak 7074 (lexicons + Chinese rule FSTs) |
| `nabra-82m-arabic-int8.tar.bz2` | Linux x64 | ok, 2.62 s, peak 20068 (plain layout) |

## 2. Catalog

Matches 7 catalog assets (`e.Kind == "kokoro"` or name starts `nabra-`); all 7 are offered as runnable
(none refused). `TestKokoroMatchesTheCatalog` counts them; `TestKindsDoNotOverlap` is clean.

## 3. Failed or could not be run

Nothing failed. No asset was over the 1 GB cap, none needed a missing file or a newer runtime.

## 4. Not verified

- Not run: `kokoro-en-v0_19`, `kokoro-multi-lang-v1_0`, `kokoro-multi-lang-v1_1` (fp32), `kokoro-int8-multi-lang-v1_0`. They share the layouts of the models that were run.
- Windows.
- Voices other than 0; `Voices` is left 0 (unknown) because the models differ (Nabra 1 speaker, v0.19 11, v1.0 and v1.1 more).
- Chinese and other non-English text; multi-language builds always get the `gb-en`, `us-en` and `zh` lexicons and the three rule FSTs, and `--kokoro-lang` is not exposed.
- Listening quality (checks are mechanical only).
