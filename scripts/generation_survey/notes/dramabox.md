# dramabox

## Wiring
- System A decorators: none; no import of another engine's generate function (only `openai_tts_api` registry/harness, `openai_api_adapter.py:15,21`).
- UI: direct `generate_btn.click(fn=tts_wrapper, api_name="dramabox")` (`main.py:19-24`) -> `api.tts`. Generator: no.
- `openai_api_adapter.py`: yes; it passes `api.tts`'s `(sr, array)` tuple on as is (in-process registry, or the harness if `OPENAI_PROXY_HOST`).
- Saves itself: no; returns audio only (GUI: int16 `(samples, channels)`).
- Catalog: `extensions.external.json`, not the root `extensions.json`.

## Affected by B or by deleting system A
- Nothing: neither path goes through `dictionarize*`. `tts_webui` import that must keep existing:
  - `api.py:1` `tts_webui.utils.manage_model_state.manage_model_state`

## Broken under A
- In-process OpenAI API (from reading `openai_tts_api` 8fb044c): `services/tts_service.py` `webui_to_wav` does `result["audio_out"]`, but `openai_api_adapter.py:31-38` returns a tuple (`api.py:89`), so it raises TypeError. The out-of-process harness does accept a tuple.
- Possible: `_get_voices_fn` offers `"default"` (`openai_api_adapter.py:42-44`), which would reach the model as a voice reference file.
