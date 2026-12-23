# pyrnnoise

## Wiring
- Read at 73efa30 (api.py, main.py). No system A decorator; only `@manage_model_state` (api.py:7). Imports no other engine.
- `process_audio` (audio in, audio out) is bound with direct `button.click(api_name="pyrnnoise")` (main.py:22). Not a generator.
- No openai_api_adapter.py. Saves nothing itself.

## Affected by B or by deleting system A
- No change to processing: no dictionarize*.
- Must keep existing: `tts_webui.utils.manage_model_state` (api.py:4). No decorators / decorator_extensions import.
- B side effect, opt-in: with `TTS_WEBUI_MODEL_IDLE_SECONDS` set, processing here never restarts the idle clock (only generation/effects.py does), so the model is unloaded regardless of use.

## Broken under A
- Nothing found that stops mono int16 input. Not installed or run.
- Likely bug, from reading only: stereo input arrives as (samples, channels), and `librosa.resample` (api.py:24) works on the last axis, i.e. across channels.
- `librosa` (api.py:1) is not declared in pyproject.toml.
