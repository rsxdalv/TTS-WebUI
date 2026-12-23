# riffusion

## Wiring
- Read at 06ed2dd (main.py; spectro.py and spectro2.py in part). No system A decorator, no decorator at all, no import of another engine.
- `predict` returns `(spectrogram image, "output.wav")`, bound with direct `send_btn.click` (main.py:257). Not a generator.
- No openai_api_adapter.py.
- Saves its own output: always `output.wav` in the working directory, overwritten each run (main.py:123, 143). No metadata.

## Affected by B or by deleting system A
- No change. No dictionarize*.
- No import of any `tts_webui` module.

## Broken under A
- Nothing found that stops text-to-music on the default CUDA device. Not installed or run.
- `style_transfer` is unreachable from the UI: its audio input is `visible=False` (main.py:227).
- pyproject.toml does not declare `torch` or `torchaudio`, which the code imports.
