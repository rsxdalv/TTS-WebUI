# TangoFlux: integration research

**Verdict: integrate with work, non-commercial only.** TangoFlux fits one backend, a new Python extension on the uv platform, and the extension is straightforward to build. There is no audio.cpp or ONNX route. The weights are research-only, so this can be offered only behind a visible non-commercial notice, not as a commercially usable model.

Researched 2026-12-06. Nothing was built, downloaded or installed. Repo claims below come from reading the code in this checkout.

## 1. License (the "check model/base terms" question)

Plainly: **commercial use is not allowed.** The model card and the repo's `LICENSE.md` both say the checkpoints are for non-commercial research use only. Three layers stack:

| Layer | Terms | Effect |
|---|---|---|
| TangoFlux checkpoints (HF `declare-lab/TangoFlux`) | Model card: "The TangoFlux checkpoints are for non-commercial research use only." No `license:` field in the card's YAML. An older README snapshot carried `mit`; that tag is stale. | Non-commercial, research only |
| TangoFlux repo `LICENSE.md` | Says it was created "for non-commercial, research-only purposes under the UK data copyright exemption"; names three conditions (below); "Any commercial usage requires registering with Stability AI or obtaining a separate commercial license." Requires "Powered by Stability AI" where the model is built upon or showcased. | Same, plus a notice duty |
| Stability AI Community License (copy shipped as `STABILITY_AI_COMMUNITY_LICENSE.md` in the weights repo) | Free below USD 1M annual revenue; commercial use needs registration with Stability; "Powered by Stability AI" notice; no using materials or outputs to build a foundation model. | Applies on top |
| WavCaps (training data) | Academic use only. | Commercial use is blocked regardless of Stability's terms |
| AudioCaps (training data) | Repo has an MIT file but its README says "free to use for academic purposes only". | Treat as academic-only |

The code repo (`declare-lab/TangoFlux`) has no separate code license: `LICENSE` and `pyproject.toml` return 404 and `LICENSE.md` is the only file. There is no MIT/Apache code grant to rely on.

Why Stability's license applies: the weights repo ships its own `vae.safetensors` (624 MB) next to `tangoflux.safetensors` (3.44 GB), and the card ties the checkpoints to "the Stable Audio Open's license". I could not read the code that loads the VAE (see gaps), so that the VAE is the Stable Audio Open autoencoder is the card's implication, not something I confirmed in code. The good news: the VAE ships inside the TangoFlux repo, so the user does **not** need to accept the gated `stabilityai/stable-audio-open-1.0` terms to download it (the TangoFlux page shows no gating).

Open question from the wild: GitHub issue #33 (Feb 2026, open) asks for a commercial license and has no maintainer answer. So there is no known commercial path.

Text encoder `google/flan-t5-large` (the code's default) is Apache 2.0 and not gated, so it adds no constraint.

Stable Audio Open 1.0 itself (relevant if the VAE is derived from it): Stability AI Community License, gated, USD 1M revenue threshold, registration for commercial use, "Powered by Stability AI". Training data CC0/CC-BY/CC Sampling+ from Freesound and FMA (not AudioCaps).

What this means for this app: a user running it locally for their own research or hobby use is within the terms. We must not present it as commercially usable and should show the notice and the "Powered by Stability AI" line on its page. Not legal advice.

## 2. Weights and requirements

| Item | Value |
|---|---|
| Weights repo | `declare-lab/TangoFlux`, 4.06 GB total: `tangoflux.safetensors` 3.44 GB, `vae.safetensors` 624 MB, plus `config.json`, `model.py`, `tangoflux.py`, `handler.py` |
| Gating | None seen on the model page or file list |
| Output | 44.1 kHz stereo, 1 to 30 s (`duration` must be 1 to 30) |
| Steps | default 25, README recommends 50 |
| Architecture | FluxTransformer (DiT + MMDiT) conditioned on text and a duration embedding, rectified flow over VAE latents; the code uses diffusers' `FluxTransformer2DModel` and `FlowMatchEulerDiscreteScheduler` with its own denoising loop, **not** a `DiffusionPipeline` |
| Text encoder | `google/flan-t5-large` (default in `model.py`) |
| Pinned deps | `torch==2.4.0`, `torchaudio==2.4.0`, `torchvision==0.19.0`, `transformers==4.44.0`, `diffusers==0.30.0`, `accelerate==0.34.2`, `datasets==2.21.0`, `torchlibrosa==0.1.0` (unpinned: librosa, tqdm, wandb, plus click and gradio in `setup.py`) |
| Install | `pip install git+https://github.com/declare-lab/TangoFlux` (not on PyPI) |
| API | `TangoFluxInference(name='declare-lab/TangoFlux').generate(prompt, steps=50, duration=10)`; CLI `tangoflux "..." out.wav --duration 10 --steps 50`; demo `tangoflux-demo` |
| VRAM | Not stated anywhere I read. Do not promise a number; measure on a test run. |
| Dates | arXiv 2412.21037 (Dec 2024); README news says accepted to ICLR 2026 |

The exact pins are old (`torch==2.4.0`, `transformers==4.44.0`). Each extension gets its own venv here (`.venvs/tts_webui_extension.<name>`), so that does not clash with other engines, but it will not share torch with them.

## 3. Engine and backend fit

| Backend | Fit | Evidence |
|---|---|---|
| audio.cpp | **No.** No TangoFlux spec, family or license row. | `core/internal/platform/audiocpp/modelsearch/catalog.json` has 152 families; its sfx families are ControlFoley, LatentSync, LiveAvatar, MiniMax-H3, MOSS-SoundEffect v2, SoulX-FlashHead and Stable Audio 3. A grep for `tango` finds nothing in the catalog or `models.generated.json`. The upstream `model_specs` (main and v0.9.6) and `docs/model_licenses.md` show no match either (the listings I could read were truncated, so a spec past the cut cannot be fully ruled out). |
| ONNX platform | **No.** No export exists, and no ONNX catalog entry. | A web search for a TangoFlux GGUF, ONNX or ggml port found none. `core/internal/platform/onnx/modelcatalog/tasks.go` has an `audiogen` task, but nothing in it covers this model. |
| Python extension via uv | **Yes, the only route.** | See below. |
| diffusers / ComfyUI | Possible but not useful for us. | The code is not a diffusers pipeline. A community ComfyUI node exists (`LucipherDev/ComfyUI-TangoFlux`, not read); this app has no ComfyUI backend. |

How a `tts_webui_extension.tangoflux` would slot in (read from the repo):

- Catalog entry in `extensions.json` and `extensions.external.json`, same shape as Musicgen / Stable Audio: `package_name`, `requirements` (`git+https://github.com/rsxdalv/tts_webui_extension.tangoflux@main`), `extension_type: interface`, `extension_class: audio-music-generation`, `proxy: native`, and a `license` field that must say non-commercial rather than MIT (the Stable Audio entry says `MIT` for the code only; do not copy that for TangoFlux). The extension repo `rsxdalv/tts_webui_extension.tangoflux` is not in the author's catalog and a search found nothing, so it would have to be created.
- Engine side: a Gradio tab in the extension exposing one API name (for example `tangoflux_generate`) that wraps `TangoFluxInference.generate`, with `prompt`, `steps`, `duration`, `seed`, `guidance` fields and an audio output. The model keeps the default HF cache.
- Go side: add the API name to `engineOwners` in `core/react_ui_backend/gradio_engines.go:30` (the map already lists `musicgen`, `magnet`, `stable_audio_generate`), add a handler next to `stableAudioGenerate` in `core/react_ui_backend/gradio.go:~832` (for a text-only tool the simple `musicgen`-style `simpleOutputMap` shape is closer than Stable Audio's `destructure(…, 2)` audio plus gallery shape), register it in the handler table near `gradio.go:1155`, and add `POST /api/gradio/tangoflux_generate` to the allow-list in `core/react_ui_backend/ext_pages.go:~94`, plus the matching row in `ext_pages_test.go`.
- UI: a React page copying `frontend/examples/ext-page-stable-audio-react/` (`extension.json`, `views.json`, `page.tsx`, 57 lines). Add an `frontend/public/about-library/tangoflux.json` card; the license wording there must say non-commercial.
- Platform: the uv platform (`platforms/uv/platform.json`: Python 3.10.11, uv 0.13.6, GPU class "NVIDIA GPU, older than Turing") fits the `torch==2.4.0` pin, which still supports that GPU class. Confirm CUDA wheel selection when the extension is first installed.

## 4. Gaps

1. No extension repo, catalog entry, Go handler, page or about card exist for TangoFlux. Nothing in this checkout mentions it (grep over `extensions*.json`, the audio.cpp and ONNX catalogs, `frontend/public/about-library` found no hit).
2. License gating in the UI: the app has no mechanism I found for a "non-commercial, show notice" tag on an extension. The catalog's `license` string is free text. A visible notice has to be added in the page or the catalog entry. Check whether the extension manager can show a license warning on install before relying on it.
3. Unverified: whether `TangoFluxInference` downloads anything from a gated repo. The weights repo contains `vae.safetensors`, so it should not, but I read `model.py` only, not `tangoflux/__init__.py`, `inference.py` or `cli.py`. Read these before writing the extension.
4. VRAM is unknown. The only evidence of a size is the 4 GB of weights plus FLAN-T5-large (about 3 GB).
5. The pinned `torch 2.4.0` / `transformers 4.44.0` / `diffusers 0.30.0` may conflict with newer dependencies the extension template pulls in (the Musicgen venv runs torch 2.11, for example). A fresh venv with the pins should isolate it, but it is untested.

## 5. Next steps

1. Decide whether a non-commercial-only model should be offered at all (an app-level policy call for Rob). If yes, proceed; if the goal is commercially usable SFX, skip TangoFlux and use MOSS-SoundEffect v2 (Apache 2.0, already in the audio.cpp catalog).
2. Read `tangoflux/inference.py` and `__init__.py` upstream to confirm no gated download; note the VAE source.
3. Create `rsxdalv/tts_webui_extension.tangoflux` from the Stable Audio extension layout, pinned deps in a fresh venv, one `tangoflux_generate` Gradio route.
4. Wire Go: `core/react_ui_backend/gradio_engines.go`, `gradio.go`, `ext_pages.go`, `ext_pages_test.go`.
5. Add catalog entries to `extensions.json` and `extensions.external.json` with the real license text, the page under `frontend/examples/ext-page-tangoflux-react/`, and `frontend/public/about-library/tangoflux.json`, with the "Powered by Stability AI" and non-commercial notice on the page.
6. Test one 10 s generation on Rob's GPU to measure VRAM and time (this needs a 4 GB download, so ask first).

## Sources

- HF model card: https://huggingface.co/declare-lab/TangoFlux (and `/raw/main/README.md`, `/tree/main`, `LICENSE.md`)
- GitHub repo: https://github.com/declare-lab/TangoFlux (`LICENSE.md`, `requirements.txt`, `setup.py`, `tangoflux/model.py`); issue #33 https://github.com/declare-lab/TangoFlux/issues/33
- Paper: https://arxiv.org/abs/2412.21037
- Stable Audio Open 1.0 card and license: https://huggingface.co/stabilityai/stable-audio-open-1.0 , https://stability.ai/community-license-agreement
- FLAN-T5 large: https://huggingface.co/google/flan-t5-large
- AudioCaps: https://github.com/cdjkim/audiocaps
- audio.cpp: https://github.com/0xShug0/audio.cpp (`model_specs`, `docs/model_licenses.md`)
- Community ComfyUI node (not read): https://github.com/LucipherDev/ComfyUI-TangoFlux
