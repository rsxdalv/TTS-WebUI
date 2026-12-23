# karafan

## Wiring
- No system A decorator; no engine function imported (`karafan.api.separate_audio` is the library).
- Direct `button.click(fn=_separate)` main.py:42-47. No dictionarize/gradio_dict_decorator.
- Not a generator. No openai_api_adapter.py. Audio source separation, not TTS.
- Saves itself (api.py `save_stems`): `outputs/<date>__karafan__<name>/<same>_vocals.wav` and `_music.wav`, 16 bit.
  No metadata JSON.

## Affected by B or by deleting system A
- Nothing. No import from `tts_webui.decorators` or `decorator_extensions`.
- Other host import (utils, must stay, optional with fallback): `get_path_from_root` api.py:44.
- B's single `audio_out` result shape does not fit two stems; no reason to move it.

## Broken under A
- Nothing obvious; the one `tts_webui` import exists on origin/main. Repo has unit tests (tests/), not run here.
