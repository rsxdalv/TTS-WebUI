# audiocraft_plus

## Wiring
- System A decorators: none; no `tts_webui.*` import, no import of another engine (only the `audiocraft` library). All code is `main.py`.
- UI: direct `submit.click(predict_full)` / `submit_a.click(predict_full)` (`main.py:1712`, `1719`). Generator: no.
- `openai_api_adapter.py`: no.
- Saves itself: `./output/<YYYYMMDD>/<music|audio>/{wav,mp4,json}/<seed>[(n)].*` (`main.py:718-764`), tags in the wav/mp4; not the History layout.
- Catalog: already in `extensions.broken.json`.

## Affected by B or by deleting system A
- Nothing.

## Broken under A (from reading; library behaviour not run here)
- `pyproject.toml` pins `gradio==4.44.1`; the host pins `gradio==5.49.1`.
- `main.py:160` `gr.make_waveform` was removed in Gradio 5, so generation would fail on the host's Gradio.
- `main.py:1727` `gr.Textbox.update` does not exist since Gradio 4: changing the "Prompts" slider raises.
- `main.py:209,279,377` use `audio_path.name`, but `gr.File(type="filepath")` (`main.py:1500`) passes a `str`: Audio Info fails.
- `main.py:115` replaces `subprocess.call` process-wide with a version returning None (also silences `check_call` errors in the host).
- `main.py:673-674` batched mode (HF Space only) calls `_do_predictions` with the wrong arguments.
