# ace_music_flash

## Wiring
- System A decorators: none; no `tts_webui.*` import at all, no import of another engine.
- UI: direct `.click(fn=generate_ui, api_name="ace_music_flash_generate")` (`gradio_app.py:157-162`); `generate_ui` -> `generation.generate_json` -> `generate` (`generation.py:13`). Go route of the same name maps the fields positionally.
- Generator: generate is not one (progress via `gr.Progress`); install/service buttons are generators (`_log_run`).
- `openai_api_adapter.py`: no.
- Saves itself: `<ACE_MUSIC_FLASH_HOME or data/ace_music_flash>/songs/webui/ace_music_flash_<session>.<flac|mp3|wav>` (or the `out_dir` setting); audio only, metadata is returned as JSON text, not written; not the History layout.

## Affected by B or by deleting system A
- Nothing. No `dictionarize*`, no import from `tts_webui.decorators` or `tts_webui.extensions_loader.decorator_extensions`.

## Broken under A
- Nothing found by reading (tests not run). Go route field list matches `generate_ui`'s inputs (`core/react_ui_backend/gradio/gradio_acemusicflash.go`).
