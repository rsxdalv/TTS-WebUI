# Issue triage: StyleTTS2

| issue | verdict | effort | one line |
|---|---|---|---|
| [#386](https://github.com/rsxdalv/TTS-WebUI/issues/386) StyleTTS2 NLTK data not downloaded automatically | close-fixed | - | The extension downloads `punkt_tab` before loading the model; shipped in v1.5.2. |

## #386

Checked by reading code only; StyleTTS2 was not installed or run.

- [`main.py` of the extension](https://github.com/rsxdalv/tts_webui_extension.styletts2/blob/main/tts_webui_extension/styletts2/main.py): `get_model` looks for `tokenizers/punkt_tab` and calls `nltk.download("punkt_tab")` when it is missing. Generation and the phonemization preview both call `get_model` before tokenizing.
- Fix commit `11f013ee` (2025-04-12, #475), before the split into the extension repo. It is in `origin/main` and `v1.5.2`, and both catalogs install the extension from `@main`.
- The model package [`rsxdalv/StyleTTS2`](https://github.com/rsxdalv/StyleTTS2/blob/main/src/styletts2/tts.py) still downloads only the older `punkt` at import, so the extension's check is what covers newer NLTK.
- Limit: the download needs network access, so a first run offline would still raise the same error.

Draft reply:

> Fixed: the StyleTTS2 extension now downloads the NLTK `punkt_tab` data on first model load (included since before v1.5.2). The first run needs network access. If you still see this error, please update the StyleTTS2 extension and reopen with the log.
