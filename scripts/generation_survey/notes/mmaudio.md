# mmaudio

## Wiring
- Read at fc56bce (main.py, generate.py, generate_cli.py). No system A decorator, no decorator at all, no import of another engine.
- `_generate` (main.py:12) goes to the UI by a direct `go.click(..., api_name="mmaudio_generate")` (main.py:78). Not a generator. No openai_api_adapter.py.
- Saves its own output, flat: `outputs/mmaudio/mmaudio_{variant}_{unixtime}_{seed}.wav` (main.py:9, 31-33). No per-generation folder, no metadata JSON.
- `generate_cli.py` writes a wav only with `--out`.

## Affected by B or by deleting system A
- No change. Nothing is passed to dictionarize*.
- No import of any `tts_webui` module (generate.py states this as a design rule; main.py has none either).

## Broken under A
- Nothing found by reading. Not installed or run.
