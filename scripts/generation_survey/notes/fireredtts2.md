# fireredtts2

## Wiring
- No system A decorator. `tts_decorated` (api.py:67-69) is a bare passthrough with a `# @decorators` comment; `dialogue_synthesis_function` is plain.
- Direct `.click`: Monologue tts_ui.py:40-41, Dialogue dialogue_ui.py:121-122. No dictionarize/gradio_dict_decorator.
- Not generators. Has openai_api_adapter.py (calls `api.tts`, not decorated). Returns `(sample_rate, array)`.
- Saves nothing itself (no WAV, no metadata).

## Affected by B or by deleting system A
- B changes nothing. No import from `tts_webui.decorators` or `decorator_extensions`.
- Other host imports (utils, must stay): `manage_model_state` api.py:3; `unload_model_button` tts_ui.py:3, dialogue_ui.py:3.
- If moved onto B later: results must become `{"audio_out": ...}` (tuple today), and the OpenAI adapter reads the same function.

## Broken under A
- OpenAI API in-process (no `OPENAI_PROXY_HOST`): `api.tts` returns a tuple (api.py:64), but openai_tts_api 1.5.2
  `webui_to_wav` does `result["audio_out"]` (services/tts_service.py), so it raises TypeError. The out-of-process harness accepts tuples.
- All imported `tts_webui` modules exist on origin/main. Read only; not run.
