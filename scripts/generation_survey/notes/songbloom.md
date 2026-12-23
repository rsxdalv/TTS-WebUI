# songbloom

## Wiring
- Read at fed3a81 (gradio_ui.py, main.py, disable_flash_attention.py). No system A decorator. `@disable_flash_attention_decorator` (gradio_ui.py:121) is its own env-var wrapper, unrelated to system A. Imports no other engine.
- Module function `generate_music` -> `SongBloomInterface.generate_music`, bound with direct `generate_btn.click` (gradio_ui.py:325). Not a generator. Returns `(sr, ndarray)` or None.
- No openai_api_adapter.py. Saves nothing itself (weights go to data/models/songbloom).

## Affected by B or by deleting system A
- No change. No dictionarize*.
- No import of any `tts_webui` module.

## Broken under A
- Nothing found by reading. Not installed or run; the `SongBloom` package calls are unchecked.
- Minor: `mkdir` without `parents=True` (gradio_ui.py:60) fails if `data/models` does not exist in the working directory.
