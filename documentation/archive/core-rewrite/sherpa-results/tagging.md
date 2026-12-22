# sherpa-onnx unit `tagging`: results

Runtime sherpa-onnx v1.13.8, CPU. Files: `core/internal/platform/onnx/kind_tagging.go`, `kind_tagging_test.go`.

## 1. Models run for real

All with `bash tests/sherpa-validate/run.sh`, on **Linux x64**, input `testdata/quick-brown-fox.wav` (spoken sentence). The check was: install through the app (checksum matched), run the real `sherpa-onnx-offline-audio-tagging`, parse at least one label. All three were `ok`, with plausible labels (Speech, Narration/monologue, Speech synthesizer, Female speech):

| Asset | Loads with | Result |
|---|---|---|
| `sherpa-onnx-zipformer-audio-tagging-2024-04-09.tar.bz2` | `--zipformer-model` | ok |
| `sherpa-onnx-zipformer-small-audio-tagging-2024-04-15.tar.bz2` | `--zipformer-model` | ok |
| `sherpa-onnx-ced-tiny-audio-tagging-2024-04-19.tar.bz2` | `--ced-model` | ok (the first try failed with `input name cannot be empty` because the zipformer flag was used for a CED model; fixed by detecting CED) |

Not run on Windows.

## 2. Catalog

The unit matches 6 of 6 assets in `audio-tagging-models` and offers 6 as runnable (`TestTaggingMatches`; `TestKindsDoNotOverlap` reports 6 runnable). They are ced-tiny, ced-mini, ced-small, ced-base, zipformer and zipformer-small.

## 3. Failed or not run

Nothing failed in the final state. No model was refused (the largest, ced-base, is 387 MB, under the 1 GB cap).

## 4. Not verified

- ced-mini, ced-small, ced-base were not run for real (same loading as ced-tiny).
- Windows was not run.
- `top_k` (option 1..50, default 5) was only run with the default for real; other values are only unit-tested through argument building.
- Only a speech clip was used, so label quality on other sounds (music, animals) is not checked.
- CED is detected from the folder's `README.md` ("RicherMans/CED") or a folder name containing `ced-`; the other archives were not inspected beyond the file lists.
