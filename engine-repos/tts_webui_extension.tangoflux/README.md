# tts_webui_extension.tangoflux

[TangoFlux](https://github.com/declare-lab/TangoFlux) (declare-lab) as a TTS WebUI extension: text to 44.1 kHz stereo
sound effects and soundscapes, 1 to 30 seconds. 515M parameters, run in fp32 in its own venv.

## Licence: research use only

**The model weights are for non-commercial research use only.** They are subject to the
[Stability AI Community License](https://stability.ai/community-license-agreement), the academic-only terms of the
WavCaps training data and the licences of the other training datasets. Do not use the model or its output in a product
or a paid service. See the [model card](https://huggingface.co/declare-lab/TangoFlux).

**Powered by Stability AI**

This Stability AI Model is licensed under the Stability AI Community License, Copyright (c) Stability AI Ltd. All
Rights Reserved.

The MIT `LICENSE` file covers only the code of this extension, not the weights and not the upstream `tangoflux`
package it installs.

## Install

The upstream package pins `torch==2.4.0`. PyPI's build of it is CPU-only on Windows, so ask for the CUDA 2.4.0 wheels
in the same command:

```
pip install git+https://github.com/rsxdalv/tts_webui_extension.tangoflux@main torch==2.4.0 torchaudio==2.4.0 torchvision==0.19.0 --extra-index-url=https://download.pytorch.org/whl/cu121
```

The first generation downloads about 7.2 GB (TangoFlux 3.44 GB, VAE 0.62 GB, `google/flan-t5-large` 3.13 GB).

## Memory and speed

Measured on a GTX 1070 8 GB (fp32): the VAE decodes in chunks, so a generation stays under 8 GB (about 5.1 GB of
tensors; a one-shot decode would need 11 GB). About 9 GB of system RAM while loading. A 3 s clip at 10 steps takes
about 4 s and a 30 s clip at 25 steps about 12 s once the model is loaded.

## Model

TangoFlux has one released size. `model_name` offers the preference-aligned `declare-lab/TangoFlux` and
`declare-lab/TangoFlux-base`, both 515M. Gradio API name: `tangoflux_generate`.
