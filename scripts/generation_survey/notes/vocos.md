# vocos
## Wiring
- No system A decorators, no import of another engine's functions, no openai_api_adapter.py.
- Direct `.click`: `vocos_predict` (main.py:48-53, api `vocos_wav`); returns `(24000, ndarray)`. Not a generator.
- Saves no output of its own.
## Affected by B or by deleting system A
- Nothing: no function goes through `dictionarize*`.
- Imports from `tts_webui.decorators` / `decorator_extensions`: none.
- Keep: `utils.list_dir_models.unload_model_button` (main.py:5), `utils.manage_model_state` (main.py:6). Both exist on origin/main.
## Broken under A
- Nothing obvious in `vocos_wav` (not run).
- Outside A/B: ui/extension.json also calls `vocos_npz` and `encodec_decode`; this package registers only `vocos_wav`. Both are registered by the bark extension (bark/vocos_tab_bark.py:67,74), but the Go host assigns `vocos_npz` to vocos (core/react_ui_backend/gradio/gradio_engines.go:104).
