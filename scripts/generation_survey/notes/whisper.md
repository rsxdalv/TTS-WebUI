# whisper
## Wiring
- No system A decorators, no import of another engine's functions, no openai_api_adapter.py.
- Speech-to-text. Direct `.click`: `transcribe` (main.py:177-182, api `whisper_transcribe`) and `transcribe_detailed` (main.py:190-195, hidden, api `whisper_transcribe_detailed`). Not generators.
- Saves no output (model cache under `data/models/whisper/`).
## Affected by B or by deleting system A
- Nothing: no function goes through `dictionarize*`; returns text/dict, not audio.
- Imports from `tts_webui.decorators` / `decorator_extensions`: none.
- Keep: `utils.manage_model_state` (main.py:7), `utils.list_dir_models.unload_model_button` (main.py:8). Both exist on origin/main.
## Broken under A
- Nothing obvious from reading (not run). Default `device="cuda:0"` and float16 (main.py:49-51, 90) mean it needs a GPU.
