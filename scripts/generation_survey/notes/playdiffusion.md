# playdiffusion

## Wiring
- Read at e3bf071 (api.py, main.py, cli.py; `_upstream/` searched, not read line by line). No system A decorator (only torch / stdlib ones in `_upstream`). Imports no other engine.
- Direct `.click`: `transcribe` (main.py:84), `edit` (main.py:87), `playdiffusion_edit` on a hidden button (main.py:96). No generators.
- No openai_api_adapter.py.
- Saves its own output: `tempfile.mkstemp(prefix="playdiffusion_", suffix=".wav")` in the system temp dir (api.py:256-259). Not under outputs/, no metadata JSON, not deleted afterwards.

## Affected by B or by deleting system A
- No change. No dictionarize*.
- No import of any `tts_webui` module.

## Broken under A
- Nothing found by reading. Not installed or run. pyproject limits Python to >=3.10,<3.12; fairseq2n has no Windows build (api.py:49-59 says so to the user).
