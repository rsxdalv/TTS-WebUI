# omnivoice

## Wiring
- Read at 5c675bd (api.py, gradio_app.py, main.py, openai_api_adapter.py). No system A decorator; only `@manage_model_state` (api.py:77). Imports no other engine's function.
- `api.generate` is called by local `_clone_fn` / `_design_fn`, bound with direct `.click` (gradio_app.py:246, 343). Not a generator.
- Has openai_api_adapter.py; its in-process and proxy paths call the same `api.generate`, which returns `{"audio_out": ...}`.
- Saves nothing itself. Listed only in catalogdata/extensions.external.json.

## Affected by B or by deleting system A
- No change to generation: nothing is passed to dictionarize*.
- Must keep existing: `tts_webui.utils.manage_model_state` (api.py:31-35), `tts_webui.utils.list_dir_models.unload_model_button` (gradio_app.py:24). No decorators / decorator_extensions import.
- B side effect, opt-in: with `TTS_WEBUI_MODEL_IDLE_SECONDS` set, the idle clock (tts_webui/generation/models.py) is only restarted by `generation/effects.py`. This engine never goes through it, so once N seconds have passed since start its model is unloaded even while in use.

## Broken under A
- Nothing definite found by reading. Not installed or run.
- Unverified risk: `get_model()` with no args (api.py:172) loads with the default float16 on any device, including CPU.
