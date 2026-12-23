# demucs

## Wiring
- System A decorators: none.
- UI: direct `button.click(fn=demucs_audio, api_name="demucs")` (`main.py:71-76`). The Bundled page calls the host's `/api/gradio/demucs_stems`, a Go pass-through of `/demucs` (`core/react_ui_backend/gradio/gradio_demucs.go`).
- Generator: no.
- `openai_api_adapter.py`: no.
- Saves itself: no; returns four `(sample_rate, int16)` stems (drums, bass, other, vocals). History is added by the page (`history.add`).

## Affected by B or by deleting system A
- Nothing. `tts_webui` imports that must keep existing:
  - `main.py:5` `tts_webui.utils.manage_model_state.manage_model_state`
  - `main.py:6` `tts_webui.utils.list_dir_models.unload_model_button`

## Broken under A
- Nothing found by reading. Minor: `main.py:45` int16 conversion without clipping can wrap. Stale `package_name` `extension_demucs` (`main.py:85`).
