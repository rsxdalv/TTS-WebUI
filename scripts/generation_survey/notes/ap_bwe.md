# ap_bwe

## Wiring
- System A decorators: none; no `tts_webui.*` import, no import of another engine.
- UI: direct `process_btn.click(fn=process_with_model_type)` (`gradio_app.py:54-58`) -> `ap_bwe.api.process_audio` (third-party wheel v0.1.0, inspected unzipped, not installed).
- Generator: no.
- `openai_api_adapter.py`: no.
- Saves itself: no. `process_audio` returns `(sample_rate, float32 array)`; only model weights are written, to `./data/models/ap_bwe` (`download.py`).

## Affected by B or by deleting system A
- Nothing.

## Broken under A
- Likely (from reading, not run): stereo input. `ap_bwe/api.py` returns `(channels, samples)` while `gr.Audio` expects `(samples, channels)`; `gradio_app.py:12-17` does not transpose.
- Stale metadata only: `main.py:8-10` says `extension_ap_bwe`, the package is `tts_webui_extension.ap_bwe`.
