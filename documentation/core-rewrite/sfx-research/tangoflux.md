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

Why Stability's license applies: the weights repo ships its own `vae.safetensors` (624 MB) next to `tangoflux.safetensors` (3.44 GB), and the card ties the checkpoints to "the Stable Audio Open's license". The paper says "We use the VAE from Stable Audio Open" (Sec. 2.1), and `tangoflux.py` loads it as a diffusers `AutoencoderOobleck` from `vae.safetensors` in the TangoFlux repo itself (read in code). Whether that file is byte-identical to Stability's is not verifiable from the files. So the user does **not** need to accept the gated `stabilityai/stable-audio-open-1.0` terms to download it (the TangoFlux page shows no gating).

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

## Footprint (added 2026-12-06; no downloads, sizes are the HF listings)

"Published" means a number in the model card, README, paper or HF file list. "Estimate" is my arithmetic from those numbers. "Not stated" means I found nothing.

### Size on disk

| File | Size | Source | Note |
|---|---|---|---|
| `declare-lab/TangoFlux` `tangoflux.safetensors` | 3.44 GB | published (HF listing) | No fp16 or other precision variant is listed. 515M params x 4 bytes is only 2.06 GB, and the extra ~1.4 GB matches a FLAN-T5-large encoder in fp32 (about 340M params). `model.py` loads with `strict=False` and the code comment expects only `text_encoder.encoder.embed_tokens.weight` missing, so the checkpoint very likely carries the T5 encoder. Estimate. |
| `declare-lab/TangoFlux` `vae.safetensors` | 624 MB | published | The diffusers `AutoencoderOobleck`, loaded from this file; no gated download (read in `tangoflux.py`). |
| `google/flan-t5-large` `model.safetensors` | 3.13 GB | published (HF listing, fp32) | Fetched at run time by `T5EncoderModel.from_pretrained("google/flan-t5-large")` into the HF cache. It is the whole seq2seq file though only the encoder is used, so about 1.8 GB of it (the decoder) is never used. Tokenizer files are a few MB. |
| Total after first run | **about 7.2 GB** (3.44 + 0.62 + 3.13) | estimate from the above | The weights repo alone is 4.06 GB. Nothing else is fetched that I found. |

fp32 vs fp16: everything is stored and loaded as fp32 (HF shows F32 for FLAN-T5; the TangoFlux code sets no dtype anywhere in `model.py`, `__init__.py` or `tangoflux.py`). A half-precision copy would be about half the size, but none is published and the repo's code does not offer it.

Possible saving (not verified, needs a test): if the checkpoint really contains the encoder, a custom extension could skip the 3.13 GB FLAN-T5 download by building the encoder from its config and loading the weights from `tangoflux.safetensors`; `T5EncoderModel.from_pretrained(text_encoder_dir)` shows the code already has a local-directory path.

### Verified run (2026-12-07, GTX 1070 8 GB, torch 2.4.0+cu121, fp32, one process)

Measured with the extension's `infer.py` (TangoFluxInference, `declare-lab/TangoFlux`), seed 1, guidance 4.5, in `.venvs/tts_webui_extension.tangoflux`. Nothing was tuned. The "estimate" labels in the first version of this section are replaced by these numbers.

| Item | Verified value | Estimate I had |
|---|---|---|
| Download plus first load | 903 s (first run only: it includes the whole ~7 GB download, so it is not a load time) | tens of seconds |
| VRAM after load (weights, fp32) | **3.95 GB** | about 4.0 GB (right) |
| VRAM peak during generation | **11.0 GB allocated** (`torch.cuda.max_memory_allocated`), the same for the 3 s, 10 s and 30 s clips | 5 to 6 GB (wrong) |
| System RAM | **9.0 GB peak** (during load: the 3.44 GB state dict and the FLAN-T5 file), 2.8 GB after load | 6 to 8 GB peak, 2 to 3 GB steady (close) |
| Output | 44.1 kHz, stereo, shape (samples, 2); 3.00 s, 10.00 s and 29.95 s; no NaN; RMS 0.20, 0.09, 0.15 (not silent). Raw peaks go above full scale (1.1 to 1.6), so the extension clips to +-1 | n/a |

The 11 GB peak is larger than the card's 8 GB, yet nothing failed. The likely reason is the Windows driver spilling into shared system memory (the "CUDA sysmem fallback" of recent NVIDIA drivers); I did not capture `nvidia-smi` during the run, so that is an inference, not a measurement. The peak is identical for a 3 s clip, so it does not depend on the duration: the model always works on `audio_seq_len` 645 latent frames (30 s) and cuts the result to the requested length afterwards (the VAE decode of the full 30 s is the likely peak). So **a short clip costs almost as much as a long one**, and on an 8 GB card it relies on spill-over; a 6 GB card would probably be much slower or fail. Not measured with spill-over disabled.

| Clip | Steps | Generate time | RTF (compute s per audio s) |
|---|---|---|---|
| 3 s | 10 | 14.0 s | 4.67 (includes first-call warm-up) |
| 10 s | 25 | 16.3 s | 1.63 |
| 30 s | 50 | 23.3 s (the sampler ran 3.5 it/s, 14 s of it) | **0.78** |

Published A40 figure for the same 30 s / 50 steps case: 3.7 s (RTF 0.12). So the GTX 1070 is about 6.3 times slower, a bit slower than my 3 to 6 times estimate (which gave RTF 0.4 to 0.75; the real 0.78 is just outside it). Because the cost is almost flat in the duration, RTF is only meaningful for the 30 s case; a 3 s sound effect takes about 14 s here (about 9 s of it outside the sampling loop: text encoding, VAE decode, the spill-over).

### Does it fit Rob's GTX 1070 (8 GB, Pascal)? Yes, since 2026-12-09

The 11 GB peak above was the VAE decoding all 30 s of latents in one piece. Measured phase by phase (torch allocator): loaded weights 3.85 GB, sampling 3.94 GB, **one-shot VAE decode 10.77 GB**, decode in 64-frame chunks with 16 frames of context **5.14 GB** (128-frame chunks 5.80 GB). The chunked output differs from the one-shot output by at most 7e-6. The extension (`infer.py`, `decode_chunked`) now decodes in 64-frame chunks and only as far as the requested length. T5 offload was not needed.

Run through the host harness (`tts_webui.extensions_loader.proxy_harness`, Gradio API `/tangoflux_generate`, decorators empty): `nvidia-smi` peaked at **7.87 GB** total on the card, with about 1.7 GB already in use by other things before the model loaded. 3 s / 10 steps: 61 s for the first call (loads the model), then 4.1 s; 30 s / 25 steps: 12.2 s (RTF 0.41). Output 44.1 kHz stereo, not silent. This replaces the 14 s for a short clip above.

Two faults found and fixed by that run: upstream's `TangoFluxInference.generate` never passes the seed to the sampler (every clip used seed 0), and the tab was missing the `metadata` the history needs (every call failed with `KeyError: 'metadata'`).

**Install:** upstream pins `torch==2.4.0`, and PyPI's build is CPU-only on Windows, so a plain install would have replaced the app's GPU torch with a CPU one (dry run confirmed). The catalog `requirements` now add `torch==2.4.0 torchaudio==2.4.0 torchvision==0.19.0 --extra-index-url=https://download.pytorch.org/whl/cu121 --index-strategy=unsafe-best-match` (dry run resolves `2.4.0+cu121`). Installing through the app itself has not been run. On a Mac or AMD GPU these pins have not been tried.

**Published (2026-12-09):** https://github.com/rsxdalv/tts_webui_extension.tangoflux, commit `69421b9`, identical to `engine-repos/tts_webui_extension.tangoflux` (which stays in this repo, as for whisper). `extensions.json` and the embedded catalog copy both point at the git URL with the torch pins.

**Through the app (running dev instance, port 7770):** uninstall, then install by package name (`POST /api/go-data/extensions/install`) from the published repo succeeded and ended on `torch 2.4.0+cu121` (the app first installs its cu126 torch, then the pins replace it; a CPU build of `torchcodec` stays behind and nothing uses it). The engine opened to `ready`, and `POST /api/gradio/tangoflux_generate` returned two valid clips (3.0 s / 10 steps / seed 1 and 29.95 s / 25 steps / seed 2; 44.1 kHz stereo, RMS 0.15 and 0.14). They took 76 s (includes loading the model) and 51 s. The 51 s is much slower than the 12 s in the harness: about 3.8 GB of the card was already in use by other work when it started (peak 7.97 GB), so it was probably short of memory; not re-measured on an idle card. **Not verified:** the page in the browser. `/python/tangoflux` stayed blank because the dev server's Vite answered 504 for `src/pages/engines/engine.tsx`.

### The local extension

- Source: `engine-repos/tts_webui_extension.tangoflux/` (where the repo keeps local extension sources, like `tts_webui_extension.whisper`): `pyproject.toml`, `README.md`, `tts_webui_extension/tangoflux/{infer.py, tangoflux_tab.py, main.py, ui/{extension.json, page.json, views.json}}`. The route is `tangoflux_generate`; the model name is checked against an allow-list of two checkpoints (`declare-lab/TangoFlux`, `declare-lab/TangoFlux-base`, both 515M: TangoFlux has one released size, so the model-size parameter has nothing smaller to offer). The page and the extension metadata carry the non-commercial notice.
- Venv: `.venvs/tts_webui_extension.tangoflux` (Python 3.10.11 from the uv platform, torch 2.4.0+cu121, upstream `tangoflux` from git, numpy<2, gradio 5.49.1). It is not in git.
- Wired: `extensions.json` and `core/internal/serverpy/extcatalog/catalogdata/extensions.json` (entry, not `recommended`), `core/react_ui_backend/gradio_engines.go`, `gradio.go`, `ext_pages.go`, and the `tangoflux` row of `frontend/src/data/families.ts` now names its package. `about.test.ts` passes (68 of 68).
- Not done: running the page through the app, an `ext_pages_test.go` row, and `TestRealCatalogRequires` in `core/internal/serverpy/extcatalog` currently fails on its fixed count (`uv=49`, expected 43): other sessions' entries had already moved it, mine adds one more.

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

1. Built locally on 2026-12-07 (see "The local extension" below): the extension source, its catalog entry, the Go route, the page JSON and the About row now exist. Since 2026-12-09 it is published and installs and generates through the app (see "Through the app" above); the browser page is not yet verified.
2. License gating in the UI: the app has no mechanism I found for a "non-commercial, show notice" tag on an extension. The catalog's `license` string is free text. A visible notice has to be added in the page or the catalog entry. Check whether the extension manager can show a license warning on install before relying on it.
3. Resolved: `TangoFluxInference` (in `tangoflux/__init__.py` and `tangoflux.py` on the HF repo) takes the VAE and the main weights from the TangoFlux repo via `snapshot_download` and downloads only `google/flan-t5-large` besides, which is not gated. `tangoflux/inference.py` does not exist (404). The CLI (`cli.py`) was not read.
4. VRAM is not published; measured here at 11.0 GB peak on an 8 GB card (see Verified run).
5. The pinned `torch 2.4.0` / `transformers 4.44.0` / `diffusers 0.30.0` may conflict with newer dependencies the extension template pulls in (the Musicgen venv runs torch 2.11, for example). A fresh venv with the pins should isolate it, but it is untested.

## 5. Next steps

1. Decide whether a non-commercial-only model should be offered at all (an app-level policy call for Rob). If yes, proceed; if the goal is commercially usable SFX, skip TangoFlux and use MOSS-SoundEffect v2 (Apache 2.0, already in the audio.cpp catalog).
2. (Done: no gated download, see gap 3.) The About page is written: `frontend/public/about-library/tangoflux.json`, registered as a library family in `frontend/src/data/families.ts` with no Python package yet. The row stays `["tangoflux", "TangoFlux", "audio-music-generation", []]` on purpose: naming `tangoflux` as its package now would fail the "name only packages the catalog or the model list has" test in `frontend/src/about/about.test.ts` (no catalog entry) and give a menu entry for an extension that cannot be installed. When the extension and its `extensions.json` entry exist, change the row to `["tangoflux"]` in the same commit, so the engine page gets its "About TangoFlux" link.
3. Create `rsxdalv/tts_webui_extension.tangoflux` from the Stable Audio extension layout, pinned deps in a fresh venv, one `tangoflux_generate` Gradio route.
4. Wire Go: `core/react_ui_backend/gradio_engines.go`, `gradio.go`, `ext_pages.go`, `ext_pages_test.go`.
5. Add catalog entries to `extensions.json` and `extensions.external.json` with the real license text, the page under `frontend/examples/ext-page-tangoflux-react/`, and `frontend/public/about-library/tangoflux.json`, with the "Powered by Stability AI" and non-commercial notice on the page.
6. (Done.) Left: look at the TangoFlux page in the browser once the dev server serves it.

## Sources

- HF model card: https://huggingface.co/declare-lab/TangoFlux (and `/raw/main/README.md`, `/tree/main`, `LICENSE.md`)
- GitHub repo: https://github.com/declare-lab/TangoFlux (`LICENSE.md`, `requirements.txt`, `setup.py`, `tangoflux/model.py`); issue #33 https://github.com/declare-lab/TangoFlux/issues/33
- Paper: https://arxiv.org/abs/2412.21037
- Stable Audio Open 1.0 card and license: https://huggingface.co/stabilityai/stable-audio-open-1.0 , https://stability.ai/community-license-agreement
- FLAN-T5 large: https://huggingface.co/google/flan-t5-large
- AudioCaps: https://github.com/cdjkim/audiocaps
- audio.cpp: https://github.com/0xShug0/audio.cpp (`model_specs`, `docs/model_licenses.md`)
- Community ComfyUI node (link checked only): https://github.com/LucipherDev/ComfyUI-TangoFlux
- Footprint: HF file listings of `declare-lab/TangoFlux` and `google/flan-t5-large`; `tangoflux.py` and `config.json` at https://huggingface.co/declare-lab/TangoFlux/raw/main/ ; paper https://arxiv.org/html/2412.21037 (Table 1, Sec. 2.1, 3.3; appendix A.2 via summary only)
