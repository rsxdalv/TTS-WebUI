# pyvideotrans_api

## Wiring
- Read at a5d09cc (main.py, api/*.py). No system A decorator (only `@app.post`, `@dataclass`).
- The UI only starts a FastAPI server (direct `.click`, main.py:73). Synthesis is HTTP `POST /api/pyvideotrans/tts` -> `synthesize_to_mp3` (api/integration.py:96). Not a generator.
- No openai_api_adapter.py. Would reach other engines through openai_tts_api's adapter registry, looked up by `importlib` (integration.py:22-38), never by importing an engine.
- Saves its own output: `<OUTPUTS_DIR>/pyvideo_{unixtime}_{hex8}.mp3`, no metadata. Listed in extensions.external.json.

## Affected by B or by deleting system A
- No change. No dictionarize*, no import of any `tts_webui` module.
- If the lookup is fixed it gets whatever the registered adapter returns (`{"audio_out": ...}`); B's extra result keys would not matter to `webui_to_wav`.

## Broken under A
- YES, synthesis always answers "extension not installed": integration.py:32 asks `tts_service` for `generic_tts_adapter`, which openai_tts_api 1.5.2 does not have (only `_generic_tts_adapter`), so integration.py:111 raises ImportError.
- Renaming is not enough: the call passes `(text, params, model)` (integration.py:130); the function takes `(model, text, voice, speed, params)`.
- integration.py:42 goes four levels up from `api/`; installed in site-packages that puts `outputs` beside site-packages, not in the WebUI folder.
