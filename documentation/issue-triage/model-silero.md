# Issue triage: Silero (2026-12-09)

| issue | verdict | effort | one line |
|---|---|---|---|
| #422 | close-wontdo | - | Silero v3 TTS is CC BY-NC-SA; the Piper TTS extension already covers fast CPU TTS, including Russian |

Builds on [the 2026-12-07 research note](../archive/core-rewrite/model-requests/422-silero.md) (coverage, languages, extension sketch).

## #422 silero-models cpu / gpu

- Still not served, in release v1.5.2 or on `origin/main`: no Silero TTS entry in `extensions.json` or `extensions.external.json`; the only Silero hits in the code are VAD file names (`core/internal/platform/onnx/modelcatalog/`).
- Licence, now read from the files (the earlier note had only the README): [LICENSE](https://github.com/snakers4/silero-models/blob/master/LICENSE) is CC BY-NC-SA 4.0. The `v5_cis_base*` models are MIT ([LICENSE_CIS](https://github.com/snakers4/silero-models/blob/master/LICENSE_CIS)); the request is for v3.1, which is not one of them.
- Upstream is maintained (last push 2026-10-15, not archived).
- Covered today in release v1.5.2: the Piper TTS extension (`extensions.json`) lists voices from the Piper index and downloads them ([gradio_app.py](https://github.com/rsxdalv/tts_webui_extension.piper_tts/blob/main/tts_webui_extension/piper_tts/gradio_app.py), `get_downloadable_voice_list`). Read from code, not run; per-voice licences not checked.
- If Rob wants Silero anyway: a small Python extension (torch + `silero`, CPU) is an S job, labelled non-commercial.

Draft reply:

> Closing this one. The Silero v3 models are licensed CC BY-NC-SA 4.0 (non-commercial), so we are not adding them. For fast CPU speech, including Russian, try the Piper TTS extension and pick a `ru_RU` voice from its download list. If you specifically need Silero for personal use, comment here with the language and speaker.
