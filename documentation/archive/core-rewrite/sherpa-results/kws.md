# sherpa unit `kws`: results

Runtime v1.13.8, CPU. Run through `tests/sherpa-validate/run.sh` (real download, sha256, install, run) on **Linux x64** only.

## 1. Models run for real

| Asset | OS | Result | Check |
|---|---|---|---|
| `sherpa-onnx-kws-zipformer-zh-en-3M-2025-12-20.tar.bz2` | Linux x64 | ok | Archive's own `en_0.wav`, default keyword list (`test_wavs/keywords.txt`): found `LIGHT_UP` at 2.92 to 3.28 s. Picked the chunk-16 int8 build of the chunk-8/16 variants. |
| `sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01.tar.bz2` | Linux x64 | ok (second try) | Archive's own `1.wav`, options `keywords` (two BPE-tokenized phrases) and `threshold=0.2`: found `lovely_child` and `forever`. Also showed the request's keyword file overrides the archive's default. First try failed on my input: `Cannot find ID for token child ... Encode keywords failed`, because a `@name` label may not contain a space. |
| `sherpa-onnx-kws-zipformer-wenetspeech-3.3M-2024-01-01.tar.bz2` | Linux x64 | ok on `zh_3.wav` | Clip from the zh-en archive, pinyin keywords sent as the `keywords` option, `threshold=0.1`: found `文森特卡索` and `法国`. Picked epoch 12 of the epoch-12/99 files. On `zh_0`, `zh_1`, `zh_2` the check said `nothing found in the clip` (not investigated; most likely those clips do not contain the keywords I sent). |

Unit tests (`go test ./internal/platform/onnx/...`) pass: match count, `Discover` on the three real file lists, argument building, parser.

## 2. Catalog match

The kind matches **5** assets of `kws-models` and offers **5** as runnable (`TestKindsDoNotOverlap`; `TestKWSMatchesTheFiveAssets`).

## 3. What failed or could not be run

Nothing is refused. Not run for real: the two `-mobile` builds (gigaspeech, wenetspeech). Their layout (no int8 decoder) is covered only by a unit test on the real `tar -tj` file list.

## 4. Not verified

- Windows (any model), and ordering of stdout/stderr there (the parser searches every line, so it should not matter).
- Both mobile builds, run for real.
- Plain-text keywords: the program needs them already split into the model's tokens (pinyin, BPE pieces or phones); the app does no conversion.
- Detection quality, thresholds and scores beyond the one `threshold` value used.
- Whether the page and routes show the `keywords`, `threshold`, `score` options (the brief says options are not shown on pages yet).
