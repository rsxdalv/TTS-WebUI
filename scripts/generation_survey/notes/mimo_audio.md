# mimo_audio

## Wiring
- No system A decorator and no `tts_webui` import; no engine function imported (`mimo_audio.mimo_audio.MimoAudio`).
- Builds its own `gr.Blocks` inside the tab; direct `.click`/`.submit` on methods (run_mimo_audio.py:632-726).
  No dictionarize/gradio_dict_decorator.
- Not a generator. No openai_api_adapter.py.
- TTS and spoken dialogue write to `tempfile.NamedTemporaryFile` wavs; nothing under `outputs/`, no metadata.
- Model is loaded by a button from `./models/...`, outside `manage_model_state` (no unload).

## Affected by B or by deleting system A
- Nothing. No import from `tts_webui.decorators`, `decorator_extensions` or any other host module.

## Broken under A
- Error paths return 2 values where 3 outputs are wired, so Gradio raises instead of showing the message:
  run_mimo_audio.py:117 and :120 (TTS), :179 and :182 (spoken dialogue). E.g. "Generate" before loading the model.
- Read only; not run.
