# tts_webui_extension.mmaudio

[MMAudio](https://github.com/hkchengrex/MMAudio) text to sound effect for [TTS WebUI](https://github.com/rsxdalv/TTS-WebUI), run in its own venv.

## Licence

- This extension's code: MIT (see `LICENSE`). MMAudio's code: MIT.
- **MMAudio's model weights: CC BY-NC 4.0, non-commercial use only.**
- The model also downloads an Apple CLIP model, BigVGAN and Synchformer, each under its own terms.

## Use

- Sizes: `small_16k` (16 kHz), `small_44k`, `medium_44k`, `large_44k_v2` (44.1 kHz). Files go to `data/models/mmaudio/{weights,ext_weights}`. Only `small_16k` has been tested.
- Precision: `auto` is bfloat16 on an Ampere card or newer and float32 on older ones.
- Gradio api names: `mmaudio_generate`, `mmaudio_unload_model`. Text to audio only; video input is not built.
- Without Gradio: `python -m tts_webui_extension.mmaudio.generate_cli "<prompt>" --variant small_16k` prints timing and memory.
