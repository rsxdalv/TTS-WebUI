# audio_separator

## Wiring
- System A decorators: none.
- UI: direct `button.click(fn=separate, api_name="audio_separator")` (`main.py:92-97`).
- Generator: no.
- `openai_api_adapter.py`: no.
- Saves itself: `outputs/audio_separator/<YYYY-MM-DD_HH-MM-SS_usec>/<stem files>` under the repo root (`main.py:40-60`); no metadata.

## Affected by B or by deleting system A
- Nothing. Its `tts_webui` imports are all outside decorators/decorator_extensions and must keep existing:
  - `main.py:6` `tts_webui.utils.get_path_from_root.get_path_from_root`
  - `main.py:7` `tts_webui.utils.list_dir_models.unload_model_button`
  - `main.py:8` `tts_webui.utils.manage_model_state.manage_model_state`
  - `main.py:9` `tts_webui.utils.open_folder.open_folder`

## Broken under A
- Nothing found by reading; all four modules exist on `origin/main`.
