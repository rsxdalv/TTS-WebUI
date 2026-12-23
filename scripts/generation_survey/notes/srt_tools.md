# srt_tools
## Wiring
- No system A decorators, no import of another engine's functions, no openai_api_adapter.py.
- Direct `.click` (main.py:490-524): `generate_speech` (api `srt_to_speech`, generator, yields log text), `request_stop`, `list_voices`, `multi_srt_import` (not generators).
- Gets audio over HTTP from `/v1/audio/speech` (main.py:288), not by calling engine functions in Python.
- Saves its own output: `outputs/srt_speech/<srt name>.wav` (`(2)` etc. if taken, `.partial.wav` on failure, main.py:293-304); parse-only writes `<srt name>.json` (segment list). No metadata sidecar.
## Affected by B or by deleting system A
- Nothing: no function goes through `dictionarize*`.
- Imports from `tts_webui.decorators` / `decorator_extensions`: none.
- Only tts_webui import: `config.config_utils.get_config_value` (main.py:169, inside try; exists on origin/main).
## Broken under A
- Nothing obvious from reading (not run).
