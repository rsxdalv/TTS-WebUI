# tts_webui_extension.mmaudio

MMAudio (hkchengrex/MMAudio) text to sound effect for TTS WebUI, run in its own venv (`.venvs/tts_webui_extension.mmaudio`).
Local only for now: this folder is the extension; it is not pushed to any repository.

**Licence: the code is MIT, but MMAudio's checkpoints are CC BY-NC 4.0: non-commercial use only.** It also downloads an Apple CLIP model, BigVGAN and Synchformer under their own terms.

- Sizes: `small_16k` (16 kHz), `small_44k`, `medium_44k`, `large_44k_v2` (44.1 kHz). Files go to `data/models/mmaudio/{weights,ext_weights}`.
- Precision: `auto` is bfloat16 on an Ampere card or newer and float32 on older ones (a GTX 10xx has no bf16 hardware).
- Gradio api names: `mmaudio_generate`, `mmaudio_unload_model`. Text to audio only; video input is a later step.
- Without Gradio: `python -m tts_webui_extension.mmaudio.generate_cli "<prompt>" --variant small_16k` (timing and memory, see `generate_cli.py`).
