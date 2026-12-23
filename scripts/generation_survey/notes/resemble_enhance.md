# resemble_enhance

## Wiring
- Read at 08a095b (main.py, the only Python file). No system A decorator, no decorator at all, no import of another engine.
- `_denoise_enhance` returns two audios `(denoised, enhanced)`, bound with direct `.click` (main.py:94). Not a generator.
- No openai_api_adapter.py. Saves nothing itself (weights go to data/models/resemble_enhance).

## Affected by B or by deleting system A
- No change. No dictionarize*.
- No import of any `tts_webui` module.

## Broken under A
- Nothing found by reading. Not installed or run; the upstream `resemble_enhance` calls are unchecked.
- Stale metadata: returns `package_name` "extension_resemble_enhance" and the old repo URL (main.py:10, 12); extensions.json uses `tts_webui_extension.resemble_enhance`.
