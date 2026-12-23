# pip_install_ui

## Wiring
- Read at 4f94320 (main.py). Not an engine. No system A decorator, no decorator at all, no import of another engine.
- `install_package` / `uninstall_package` are bound with direct `.click` (main.py:89, 96). Both are generators (console text, no audio).
- No openai_api_adapter.py. Saves no output. Listed in catalogdata/extensions.external.json.

## Affected by B or by deleting system A
- No change. No dictionarize*, no decorators / decorator_extensions import.
- Only `tts_webui` import: `tts_webui.utils.pip_install` (main.py:2).

## Broken under A
- YES, fails at import on origin/main: main.py:2 imports `tts_webui.utils.pip_install`, which does not exist there. It was deleted in 6a0b3614 (#744).
- The replacement is Go (core/internal/serverpy/extcatalog/install.go:391, 458); no Python `pip_install_wrapper` remains. Unrelated to A/B.
