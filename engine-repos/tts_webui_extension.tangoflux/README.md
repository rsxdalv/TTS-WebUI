# tts_webui_extension.tangoflux

TangoFlux (declare-lab) as a TTS WebUI extension: text to 44.1 kHz stereo audio, 1 to 30 s, 515M parameters,
run in fp32 in its own venv (the upstream package pins torch 2.4.0 / transformers 4.44.0 / diffusers 0.30.0).

**Licence: the model weights are for non-commercial research use only** (TangoFlux model card; subject to the
Stability AI Community License, WavCaps academic-only data terms and the licences of the other training data;
"Powered by Stability AI"). Do not use the output of this extension in a product or a paid service.

Model sizes: TangoFlux has one released size (515M). The `model_name` setting offers the aligned checkpoint
`declare-lab/TangoFlux` and the pre-alignment `declare-lab/TangoFlux-base`, both the same size. Downloads about
7.2 GB the first time (tangoflux.safetensors 3.44 GB, vae.safetensors 0.62 GB, google/flan-t5-large 3.13 GB).

Route: `POST /api/gradio/tangoflux_generate`. Research notes: `documentation/core-rewrite/sfx-research/tangoflux.md`.
