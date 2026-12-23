# gpt_sovits

## Wiring
- No system A decorator; no other engine's function imported (synthesizers come from the `gpt_sovits` wheel, not inspected).
- Direct `.click(...).then(fn)`: `get_audio` gradio_app.py:378-394, `get_streaming_audio` (partial of it) :403-419.
  No dictionarize/gradio_dict_decorator.
- Generator: yes (`get_audio`, also the two download handlers). No openai_api_adapter.py.
- The extension saves no generation itself (what the wheel writes is unverified). Full mode yields the synthesizer's
  numpy result (or its file path for `remote`); streaming yields a WAV header then chunks. No metadata JSON.

## Affected by B or by deleting system A
- Nothing. No import from `tts_webui.decorators` or `decorator_extensions`.
- Other host import (utils, must stay): `apply_torch_load_patch` main.py:2.
- B would need a dictionarize/`with_effects` rewrite of `get_audio`, which takes positional `*data` and yields bare values.

## Broken under A
- Nothing provable by reading; all `tts_webui` imports exist on origin/main. Catalog name says "[low compatibility]". Not run.
