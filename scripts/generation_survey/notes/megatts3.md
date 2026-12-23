# megatts3

## Wiring
- No system A decorator. `tts_decorated` (tts.py, last function) is a bare passthrough to `tts`.
- Direct `btn_generate.click(fn=tts_decorated)` ui.py:38-39. No dictionarize/gradio_dict_decorator.
- Not a generator. Has openai_api_adapter.py (calls `tts.tts`).
- Saves no output: returns WAV **bytes** from `MegaTTS3DiTInfer.forward` (fork tts-webui.megatts3 1e14716,
  infer_cli.py:253). Writes a converted `.wav` next to the uploaded reference. No metadata.

## Affected by B or by deleting system A
- B changes nothing. No import from `tts_webui.decorators` or `decorator_extensions`.
- Other host imports (utils, must stay): `manage_model_state` tts.py:5, `unload_model_button` ui.py:3.
- If moved onto B later: bytes must become `{"audio_out": (sr, array)}`.

## Broken under A
- OpenAI API in-process (no `OPENAI_PROXY_HOST`): bytes meet `result["audio_out"]` in openai_tts_api 1.5.2
  `webui_to_wav`, so TypeError. The out-of-process harness passes bytes through.
- Adapter defaults `reference_audio_path`/`latent_npy_path` to "" (needs both in `params`). Not run.
