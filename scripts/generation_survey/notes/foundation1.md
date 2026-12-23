# foundation1

## Wiring
- No system A decorator and no `tts_webui` import at all.
- main.py:19-24 calls `create_ui` of the fork `rsxdalv/tts-webui.foundation1` (`stable_audio_tools`, read at 62076d9);
  its button is a direct `.click(fn=generate_cond)` (interface/gradio.py:996-997). No dictionarize/gradio_dict_decorator.
- The fork has no `tts_webui` import, so no decorated engine function arrives indirectly. Not a generator. No openai_api_adapter.py.
- Saves itself (in the fork, gradio.py:578-591): flat `outputs-rvc/foundation1/<prompt_with_underscores>_<seed>[_n].wav`
  (directory set in main.py:7), plus MIDI when conversion works. No metadata JSON, not under `outputs/`.

## Affected by B or by deleting system A
- Nothing. No import from `tts_webui.decorators`, `decorator_extensions` or any other host module.
- B would only apply after replacing the library UI with an extension-owned generate function.

## Broken under A
- Nothing obvious from reading. It relies on patching `builtins.open` for `config.json` at import (_utils.py). Not installed or run.
