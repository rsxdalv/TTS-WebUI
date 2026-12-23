# xtts_ft_demo
## Wiring
- No system A decorators, no import of another engine's functions, no openai_api_adapter.py.
- Direct `.click` (main.py:369-418): `preprocess_dataset`, `train_model`, `load_model`, `run_tts`; none has an api_name. No generators.
- Own output: `run_tts` writes a temp `.wav` (main.py:156-159), no metadata; training data/checkpoints under `./temp/xtts_ft/`; `log.out` in cwd.
## Affected by B or by deleting system A
- Nothing: no function goes through `dictionarize*`.
- Imports from `tts_webui.*`: none at all.
## Broken under A
- Nothing confirmed. `TTS.demos.xtts_ft_demo.utils.*` (main.py:41-42) comes from coqui-tts==0.26.0; not installed or verified.
- Import side effects: replaces `sys.stdout`/`sys.stderr` for the whole process (main.py:176-177) and patches `tqdm.__init__` twice (main.py:34, 52).
