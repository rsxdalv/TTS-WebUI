# qwen3_tts

## Wiring
- Read at d50aa18 (api.py, main.py, openai_api_adapter.py, __init__.py). No system A decorator; only `@manage_model_state` (api.py:17). Imports no other engine.
- `tts_wrapper` -> `api.tts`, bound with direct `generate_btn.click(api_name="qwen3_tts")` (main.py:39). Not a generator.
- Has openai_api_adapter.py. `api.tts` returns a tuple `(sr, audio)`, not a dict.
- Saves nothing itself. `proxy: native`. Not found in extensions.json or either catalogdata list.

## Affected by B or by deleting system A
- No change to generation: no dictionarize*.
- Must keep existing: `tts_webui.utils.manage_model_state` (api.py:1). No decorators / decorator_extensions import.
- B side effect, opt-in: with `TTS_WEBUI_MODEL_IDLE_SECONDS` set, this engine never restarts the idle clock (only generation/effects.py does), so its model is unloaded regardless of use.

## Broken under A
- YES, in-process OpenAI API: the adapter returns the tuple (openai_api_adapter.py:33) and `webui_to_wav` does `result["audio_out"]` -> TypeError. The proxy path (harness/app.py) does accept the tuple.
- Speaker list never loads: dropdown starts with `choices=[]` and is filled only by its own `.change` (main.py:14, 37). The first speaker is used.
- Speed slider does nothing: `speed` is accepted and never passed on (api.py:25, 53-58).
- All from reading; not installed or run.
