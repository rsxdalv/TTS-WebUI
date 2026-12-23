# voice_manager
## Wiring
- No system A decorators, no import of another engine's functions, no openai_api_adapter.py.
- Not a generation engine: direct `.click` / `.change` / `.select` file-management handlers (main.py:148-195). No generators.
- Writes only user uploads into `voices/[subdir]/` (or `$TTS_WEBUI_VOICES_DIR`, store.py:12-17); no metadata.
- Not listed in extensions.json.
## Affected by B or by deleting system A
- Nothing.
- Imports from `tts_webui.*`: none at all.
## Broken under A
- Nothing obvious from reading (not run).
