# vox_cpm
## Wiring
- No system A decorators, no openai_api_adapter.py.
- Direct `.click`: `VoxCPMDemo.generate_tts_audio` (ui.py:193-199, api `generate`), returns `(16000, ndarray)`. Not a generator.
- `prompt_wav.change` calls `prompt_wav_recognition` (ui.py:200), which imports another extension's `transcribe` (ui.py:53). That function is not decorated.
- Saves no output (only downloads the model to `data/models/voxcpm/`).
## Affected by B or by deleting system A
- Nothing: no function goes through `dictionarize*`, so it gets no history/metadata before or after B.
- Imports from `tts_webui.*`: none at all.
## Broken under A
- ui.py:53 `from extensions.builtin.extension_whisper.main import transcribe`: that path does not exist on origin/main (extensions.json still lists `extensions.builtin.extension_whisper`). Fails with ImportError when prompt audio changes; the replacement package is `tts_webui_extension.whisper`.
- The api name is the generic `generate` (ui.py:198), which can collide with other extensions in one app.
