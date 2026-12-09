# sherpa unit `paraformer`: results

Runtime sherpa-onnx v1.13.8, CPU. Program `sherpa-onnx-offline`, options `--paraformer=<model> --tokens=<tokens>`.
Files: `core/internal/platform/onnx/kind_paraformer.go`, `kind_paraformer_test.go`.

## 1. Models run for real (`bash tests/sherpa-validate/run.sh`, Linux)

| Asset | OS | Result | Check |
|---|---|---|---|
| `sherpa-onnx-paraformer-zh-int8-2025-10-07.tar.bz2` | Linux | ok (36 s) | downloaded, sha256 checked, installed, run on a clip from its own archive; transcript non-empty and plausible Chinese (`来哥哥再给你唱首歌哈儿哎呦把伴奏给我放起来放就放嘛还要动人家钩子`). Layout found: `model.int8.onnx`, `tokens.txt` |
| `sherpa-onnx-paraformer-en-2024-03-09.tar.bz2` | Linux | ok (147 s) | same install and run on `testdata/quick-brown-fox.wav`; transcript `the quick brown fox jumps over the lazy dog` (all words). Archive holds both `model.onnx` and `model.int8.onnx`; int8 was chosen |

Nothing was run on Windows.

## 2. Catalog counts

- Matched: 8 assets (`TestParaformerMatchesOfflineOnly`): en-2024-03-09, trilingual-zh-cantonese-en, zh-2023-03-28, zh-2023-09-14, zh-2024-03-09, zh-2025-10-07, zh-int8-2025-10-07, zh-small-2024-03-09.
- Offered as runnable: 8 (`TestKindsDoNotOverlap` logs `paraformer 8 runnable`). No `Refuse` is set.
- The 4 `streaming-paraformer` assets are not matched (`IsStreaming`); they belong to the streaming unit.

## 3. Failed or could not be run

Nothing failed. No asset is over the 1 GB cap or refused.

## 4. Not verified

- The other 6 models were never run: trilingual-zh-cantonese-en, zh-2023-03-28, zh-2023-09-14, zh-2024-03-09, zh-2025-10-07, zh-small-2024-03-09. They are assumed to share the `model*.onnx` + `tokens.txt` layout.
- Only the archive file lists of zh-int8-2025-10-07 (first 20 entries) and en-2024-03-09 were read. I started listings of zh-2024-03-09 and trilingual but never read their output.
- Discover needs exactly one `model*.onnx` per build kind (int8 preferred, else plain) and one `tokens.txt`; an archive with extra `model*.onnx` files would fail install with "several files".
- No run on Windows; no option or language handling (the kind sets no `Options`); no clip longer than the test clips.
