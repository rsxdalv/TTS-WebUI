# cosyvoice

## Wiring
- System A decorators: none; no `tts_webui.*` import, no import of another engine.
- UI: four direct `.click` handlers in `gradio_app.py`: `inference_zero_shot` (162), `inference_instruct` (204), `inference_cross_lingual` (248), local `inference_chunked` (296).
- Generator: no (the `stream` checkbox still collects everything with `list()`).
- `openai_api_adapter.py`: no.
- Saves itself: no; returns `(sample_rate, array)`. Models go to `data/models/cosyvoice/<name>`.

## Affected by B or by deleting system A
- Nothing: no audio reaches History today, and B does not change that.

## Broken under A (from reading; library not installed)
- `gradio_app.py:23-55` always builds `CosyVoice2`, so the offered `CosyVoice-300M*` / `ttsfrd` choices (`gradio_app.py:142-149`) are likely to fail to load.
- `gradio_app.py:28` caches one model and ignores `model_name` afterwards.
