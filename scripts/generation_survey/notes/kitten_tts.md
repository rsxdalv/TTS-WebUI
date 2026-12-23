# kitten_tts

## Wiring
- No system A decorator; no other engine's function imported (library is `kittentts`).
- Direct `button.click(fn=tts)` main.py:37-42. No dictionarize/gradio_dict_decorator.
- Not a generator. Has openai_api_adapter.py (calls the same plain `api.tts`).
- Saves nothing itself; returns `(24000, audio)` (api.py:15). No metadata.

## Affected by B or by deleting system A
- B changes nothing. No import from `tts_webui.decorators` or `decorator_extensions`.
- Other host import (utils, must stay): `manage_model_state` api.py:1.
- If moved onto B later: the result must become `{"audio_out": ...}`.

## Broken under A
- OpenAI API in-process (no `OPENAI_PROXY_HOST`): tuple result meets `result["audio_out"]` in openai_tts_api 1.5.2
  services/tts_service.py `webui_to_wav`, so TypeError. The out-of-process harness accepts tuples.
- Stale identity: main.py:53,55 report `extension_kitten_tts` and its old URL; extensions.json uses
  `tts_webui_extension.kitten_tts`. `tts_webui` imports exist on origin/main. Read only; not run.
