# sherpa unit: moonshine

Branch `claude/sherpa-moonshine` (PR #803). Files: `kind_moonshine.go`, `kind_moonshine_test.go`.

## 1. Ran for real

Linux x64, `bash tests/sherpa-validate/run.sh`, runtime v1.13.8 CPU. Check: install through the app, run the
default `testdata/quick-brown-fox.wav`, the transcript must contain the sentence.

| Asset | Layout | OS | Result |
|---|---|---|---|
| `sherpa-onnx-moonshine-tiny-en-quantized-2026-02-27.tar.bz2` | v2 (`encoder_model.ort`, `decoder_model_merged.ort`) | Linux | ok: "The quick brown fox jumps over the lazy dog." |
| `sherpa-onnx-moonshine-tiny-en-int8.tar.bz2` | v1 (preprocess, encode, uncached and cached decode) | Linux | ok: "The quick brown fox jumps over the lazy dog." |

## 2. Matches

12 catalog assets matched, 12 offered as runnable (`TestKindsDoNotOverlap`, no overlap; `TestMoonshineMatchesTheCatalog`
asserts 12). v1: 2 (`base-en-int8`, `tiny-en-int8`). v2: 10 (`*-quantized-2026-02-27`: base ar, en, es, ja, uk, vi, zh;
tiny en, ja, ko).

## 3. Failed or could not be run

Nothing failed. Nothing refused: no asset is over the 1 GB cap and none needs a newer runtime.

## 4. Not verified

- The other 10 assets (they share the v1 or v2 layout of the two run above), including all non-English models.
- Windows.
- `MaxSeconds: 60` is a guess, not a measured limit of the runtime.
- Moonshine has no language option, so `Options` is empty.
- Only the unit test `go test ./internal/platform/onnx/...` and the two real runs above; no UI check.
