# index_tts

## Wiring
- No system A decorator; no other engine's function imported (model is `indextts.infer_v2.IndexTTS2`).
- Direct `gen_button.click(tts, ...)` ui.py:326. No dictionarize/gradio_dict_decorator.
- Not a generator. No openai_api_adapter.py. Metadata declares `"proxy": "native"`.
- Saves itself: flat `outputs-rvc/index-tts/spk_<unix seconds>.wav` (ui.py:41-43), returns that path. No metadata JSON;
  two runs in one second share a name. Also creates `voices/index-tts` at import (ui.py:29-30).

## Affected by B or by deleting system A
- Nothing. No import from `tts_webui.decorators` or `decorator_extensions`.
- Other host imports (utils, must stay): `is_model_loaded` ui.py:8, `unload_model_button` ui.py:9,
  `manage_model_state` loader/get_model.py:2.
- B would need `tts` to return `{"audio_out": (sr, array)}` instead of a file path.

## Broken under A
- Nothing obvious; all `tts_webui` imports exist on origin/main. Checkpoint download errors are swallowed
  (loader/download_indextts_checkpoint.py), so a failed download only surfaces at model load. Not run.
