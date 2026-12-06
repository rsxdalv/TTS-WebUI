# tts_webui_extension.whisper

Whisper speech-to-text for [TTS WebUI](https://github.com/rsxdalv/TTS-WebUI), run as an own-venv engine
(`"proxy": "native"` in `extensions.json`) instead of inside the Gradio host.

- The Gradio tab (`whisper_transcribe` api_name) is the same as the old builtin
  `extensions/builtin/extension_whisper`: an audio file in, the text out, a model dropdown limited to
  `ALLOWED_MODELS` (the `transcribe` handler takes the model name from the client, so it is checked).
- It imports `tts_webui.utils.*` from the host checkout, like the other engines (the engine process runs
  with the checkout as its working directory). Models are cached under `data/models/whisper/cache`.
- Needs `ffmpeg` on the PATH to decode anything that is not already a 16 kHz waveform (transformers' own rule).

This folder is the source of the repository `rsxdalv/tts_webui_extension.whisper`. It lives in the TTS WebUI
checkout (`engine-repos/`) until it is published there; the catalog entry points at the published repository.

Not in here yet: the OpenAI-compatible `/v1/audio/transcriptions` side (a separate piece of work).
