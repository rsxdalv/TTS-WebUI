# Stable Audio Open 1.0 (and Open Small): can we integrate it, and how

Researched 2026-12-06, run in the app on 2026-12-09.

**Verdict: Open Small works in the app through the Python extension `tts_webui_extension.stable_audio` 0.3.0 (download, load, generate, unload, gated message), verified on a GTX 1070. One thing is left before a fresh install gets it: 0.3.0 is committed locally and not yet pushed, so the catalog entry still installs 0.2.0, which does not resolve with uv.** Open 1.0 is the same extension with another checkpoint and was not run.

## 1. Licence

| Item | State | Source |
|---|---|---|
| Code, `stable-audio-tools` | MIT (GitHub API `license.spdx_id` = MIT; repo pushed 2026-11-01, not archived) | https://github.com/Stability-AI/stable-audio-tools |
| Weights, `stabilityai/stable-audio-open-1.0` | HF card metadata `license: other`, `license_name: stable-audio-community`, `license_link: LICENSE`. Gated, `gated: auto` (accept terms on the Hub, logged in; the form asks name, email, country, organisation). The card says for commercial use see https://stability.ai/membership | https://huggingface.co/stabilityai/stable-audio-open-1.0 |
| Weights, `stabilityai/stable-audio-open-small` (up to 11 s per the about-library file) | `license_name: stability-ai-community`, gated `auto`, 1.68 GB checkpoint, plus ARM tflite files | https://huggingface.co/stabilityai/stable-audio-open-small |
| Stability AI Community License (current text, read 2026-12-06) | Free for commercial use only below US$1,000,000 annual revenue (You plus affiliates, direct or indirect); a commercial purpose needs registration with Stability AI; above the threshold licences end and an Enterprise licence is needed; redistribution needs the licence copy, a NOTICE line and a prominent "Powered by Stability AI"; outputs may not be used to create or improve a foundational generative model; the AUP applies | https://stability.ai/community-license-agreement |

Two traps found:

1. **An ungated mirror carries the old non-commercial licence.** `audo/stable-audio-open-1.0` is a third-party copy under the "Stability AI Non-Commercial Research Community License Agreement, dated June 5, 2024". It was the default of the extension's download tab; 0.3.0 defaults to `stabilityai/stable-audio-open-small` and the app points nowhere at the mirror. The official `LICENSE.md` is gated, so the two texts were not compared.
2. The community licence also says outputs may not be used to create or improve a foundational generative model (quoted above); the full definition of Derivative Work in it was not read to the end.

Posture for the app (facts, not legal advice): the user accepts the terms on huggingface.co and downloads with their own token; the app should show the licence name and the revenue threshold at the download step, and not bundle or mirror the weights.

## 2. What is in place

| Piece | Where |
|---|---|
| Extension | repo `rsxdalv/tts_webui_extension.stable_audio`, local clone `C:\Users\admin\Desktop\tts-webui-extension-repos\tts_webui_extension.stable_audio`, version 0.3.0 (5 commits ahead of `origin/main`, not pushed). Built on the fork wheel `stable-audio-tools 0.0.23`; pins `tensorboard<2.17` and `sentry-sdk<2` |
| Catalog entry | `extensions.json` (`requirements`: the extension's `@main` on GitHub) |
| Host routes | `/api/gradio/stable_audio_{generate,status,load_model,unload_model,download}` (`gradio.go`, `gradio_engines.go`, allowlist in `ext_pages.go`) |
| Page | shipped by the extension (`ui/`), source also in `frontend/examples/ext-page-stable-audio-react/`: model list, Load (applies the model's steps, CFG, sampler and length), Unload, half precision, status and last-run line, repository and token with Download, licence note with "Powered by Stability AI" |
| Download | the engine's own downloader: `model_config.json` plus one checkpoint, default repository `stabilityai/stable-audio-open-small`. A gated repository without access shows "is gated or private. Sign in at https://huggingface.co/<repo>, accept its terms..." on the page |
| Token | typed per download; page fields named `token` are not saved in the browser's storage. The app has no token setting |
| Models | `data/models/stable-audio/<folder>/`; only folders with a config and a checkpoint are listed |
| About page | `frontend/public/about-library/stable-audio.json` (owned by the Stable Audio 3 work) |

## 3. Engines and backends

| Engine | Open 1.0 / Open Small | Evidence | Verdict |
|---|---|---|---|
| Python extension via uv (`stable_audio`) | Yes, 1.0 and Small both load with stable-audio-tools (the card's own usage is `get_pretrained_model`); CPU works, CUDA recommended | `main.py`, HF cards | **The route in use** |
| audio.cpp (v0.9.6) | **No Open 1.0 / Small.** Catalog family `stable_audio` is **Stable Audio 3** (tasks music, sfx, edit; packages Medium Q8_0/F16, Small Music, Small SFX; tags `gated`, `commercial-conditional`, `not-gguf`, `third-party`; weights `stabilityai/stable-audio-3-small-sfx`). No "open" entry anywhere in `catalog.json` or `models.generated.json` | `core/internal/platform/audiocpp/modelsearch/catalog.json` ~15124 | Not available; SA3 is a different model, covered by another fork |
| ONNX platform (`platforms/onnx`, runtime sherpa-onnx v1.13.8) | **No runner.** The catalog only maps the HF tag `text-to-audio` to task `audio-gen` for filtering (`modelcatalog/tasks.go:49`); nothing in `core/` executes it. Community exports exist and are ungated: `jeffmhopkins/stable-audio-open-1.0-onnx` (cond 221 MB, decoder 312 MB, dit 4.2 GB, `license:other`) and `atauser001/stable-audio-open-small-onnx` (cond 440 MB, dec 313 MB, dit 1.36 GB) | `huggingface-onnx.json`, HF API | Browse only; a runner would need the diffusion sampler loop outside sherpa-onnx. Both are redistributions of gated weights, so check their LICENSE before offering |
| Diffusers pipeline (`StableAudioPipeline`) | The official repo carries a diffusers layout (`model_index.json`, `transformer/`, `vae/`, `text_encoder/`), so a different Python extension could use it without stable-audio-tools | HF file list; https://huggingface.co/docs/diffusers/api/pipelines/stable_audio | Option if the stable-audio-tools fork wheel becomes a maintenance problem; not in the repo |
| Open Small tflite ARM path | Arm CPU files only (`tflite-arm-path/`) | HF file list | Not useful on this Windows x86 app |

## 4. Still open

1. Push 0.3.0 of the extension (needs Rob's go), then install it once from the catalog entry on a clean venv.
2. A real gated download with a token of an account that accepted the terms was not tried.
3. Open 1.0 was not run. Its checkpoint is 4.85 GB, and the published decode peak for the full 47 s window is 14.5 GB (section 5), so check long clips on an 8 GB card; chunked decoding is not exposed.
4. No progress bar during a download from the page.
5. Output goes through one shared `output.wav` in the working folder.
6. Init audio and inpainting were not tried; stable-audio-tools issue 80 says half precision breaks them. The inpainting tab has no page.
7. The model card text in `frontend/src/data/models.ts` for Stable Audio is copied from MAGNeT (`ABOUT-FINDINGS.md`).

## 5. Footprint (Open 1.0 and Open Small)

Sizes are decimal GB from the Hugging Face file listings (`/api/models/<repo>?blobs=true`, read 2026-12-06, nothing downloaded). Labels: **published** = a number from a paper or card, **derived** = arithmetic on published numbers, **estimate** = my reasoning, no source, **not stated** = I found nothing. Rob's box: GTX 1070 8 GB.

### 5.1 Disk

| | Open 1.0 | Open Small |
|---|---|---|
| What the extension loads (`model_config.json` + one checkpoint) | `model.safetensors` 4.854 GB (all 1,213,448,210 parameters are F32, HF safetensors metadata) + config 4 KB = **4.85 GB**. This holds the DiT (1057M) and the autoencoder (156M); `model.ckpt` is a second copy (4.854 GB) | `model.safetensors` 1.677 GB (HF metadata: 341M F32 + 156M F16 = 497M parameters, i.e. the autoencoder is already fp16) + config 5.6 KB = **1.68 GB** |
| T5 text encoder | **Not in the checkpoint.** `model_config.json` names `t5_model_name: "t5-base"` (ungated mirror's config), so transformers fetches `google-t5/t5-base` from the Hub at first load: `model.safetensors` 891.6 MB (encoder+decoder, 222.9M F32; the encoder alone, 109M, is what stays loaded) plus tokenizer 1.4 MB. Cached in the HF cache, not under `data/models/stable-audio/`. For Open Small the card and config are gated, so **not stated**; the ARC paper lists a 109M T5 embedder, so assume the same | same, assumed |
| **Minimum on disk** (derived) | **about 5.75 GB** (4.85 + 0.89) | **about 2.57 GB** (1.68 + 0.89, T5 assumed) |
| Whole repo, what `/api/go-data/model-download` fetches (derived) | **15.68 GB**: `model.ckpt` 4.85 + `model.safetensors` 4.85 + `transformer/` 4.23 + `vae/` 0.62 + `vae_model.ckpt` 0.62 + `text_encoder/` 0.44 + dataset attribution CSVs 0.05 (the `transformer/vae/text_encoder` folders are a diffusers copy the extension does not read) | **6.44 GB**: `model.ckpt` 1.68 + `model.safetensors` 1.68 + `base_model.ckpt` 1.68 (the pre-adversarial base, same size) + `tflite-arm-path/` 1.41 (Arm phone files, useless here) |
| fp16 vs fp32 on disk | Only an fp32 checkpoint is published; there is no fp16 file. The extension's "half precision" option (default checked in `main.py`) converts at load time, so **disk stays fp32**; only memory halves | mixed as above; no pure-fp16 or int8 file for desktop (the int8/tflite files are Arm-only) |

Community ONNX exports (ungated, `license:other`, licence not checked): Open 1.0 `jeffmhopkins/stable-audio-open-1.0-onnx` has `dit.onnx.data` 4.23 GB + `cond.onnx` 221 MB + `dec.onnx` 312 MB (about 4.8 GB); Small `atauser001/stable-audio-open-small-onnx` has 1.36 GB + 440 MB + 313 MB (about 2.1 GB). No runner for them in this app (section 3).

### 5.2 RAM and VRAM

| | Open 1.0 | Open Small |
|---|---|---|
| Weights in memory, fp32 (derived from parameter counts x 4 bytes) | DiT 4.23 GB + autoencoder 0.62 GB + T5 encoder 0.44 GB = **about 5.3 GB** | DiT about 1.36 GB (the ONNX export of the same model is 1.364 GB) + autoencoder 0.31 GB (fp16) + T5 0.44 GB = **about 2.1 GB** (estimate: the split is inferred from the ONNX export and the tflite sizes) |
| Weights in fp16 (extension default `model_half=True`: `load_model` runs `model.to(torch.float16)`, upstream `interface/gradio.py` line 155) | about 2.7 GB (estimate: half of the above) | about 1.1 GB (estimate) |
| Peak VRAM, published | **5.9 GB** while the DiT runs; **14.5 GB** at the decode step for the full 47 s window (Open paper, appendix B; it says "RAM" under a VRAM heading, I read it as GPU memory). Appendix B.1 says chunked decoding lowers it, but the table of chunked numbers is not in the HTML version, so **not stated** here. ARC paper table 1 (H100): **5.51 GB** for "SAO" at 100 steps, on its test clips (length per clip not stated in the table) | **4.06 GB** for the ARC-post-trained 8-step model in the ARC paper (H100, Table 1). Whether the released Open Small is exactly that row is my reading of the Small card being linked to that paper in `about-library/stable-audio.json`; the card is gated, so **not stated** |
| Host RAM | **not stated.** Estimate: loading reads the 4.85 GB checkpoint to CPU before `.to(device)`, so peak system RAM is about 6-7 GB during load, then low | **not stated.** Estimate about 3 GB at load |
| Window length | The extension passes a fixed `sample_size` (1,920,000 in its code, 2,097,152 in the model config) for every request, so a 10 s sound effect pays the cost of the full window; `seconds_total` is only conditioning (code reading of `generate_cond`). Chunked decode is a `chunked` argument of the autoencoder pretransform and is off in the config and the extension | Small's cap is 11 s (card text via `about-library`); window config not readable (gated) |

### 5.3 Speed (real-time factor)

Definitions differ, so both are shown. The ARC paper's RTF is **audio seconds divided by latency (higher is faster)**; Rob's definition is **compute seconds per audio second (lower is faster)**, the reciprocal.

| Source | Setting | Published | As compute s per audio s |
|---|---|---|---|
| Open paper section 5.4 | Open 1.0: steps per second: RTX 3090 24 GB **8**, RTX A6000 48 GB **11**, H100 80 GB **20** (the audio length of that measurement is not stated) | 8, 11, 20 steps/s | derived, if the full 47 s window at the default 100 steps: 3090 12.5 s (0.27), A6000 9.1 s (0.19), H100 5 s (0.11) |
| ARC paper Table 1 (H100) | Open 1.0 ("SAO") 100 steps / 50 / 8 | RTF 3.56 / 7.01 / 37.58 | 0.28 / 0.14 / 0.027 |
| ARC paper Table 1 (H100) | Open Small's recipe (rectified flow + ARC, 8 steps) | RTF 156.42 (1 step: 440.30; 4 steps: 247.67) | 0.0064 (about 75 ms for about 12 s of audio, abstract) |
| ARC paper abstract | the same model on a phone CPU (Vivo X200 Pro, Arm, 12 GB RAM, dynamic int8, LiteRT) | about 7 s for about 12 s of audio | about 0.6 (Arm tflite path; not usable by the extension) |

The two H100 figures for Open 1.0 disagree (0.11 against 0.28 per audio second); the papers do not say why (different clip length, CFG, decoder time are possible). Treat the RTX 3090 line as the better anchor for a consumer card.

### 5.4 Measured on the GTX 1070 (Open Small)

`pingpong`, 8 steps, CFG 1, direct calls of the extension on 2026-12-06 (torch 2.11.0+cu126). RTF is compute seconds per audio second, model already loaded.

| Clip | fp32 compute s (RTF) | fp32 peak GPU | fp16 compute s (RTF) | fp16 peak GPU |
|---|---|---|---|---|
| 6 s, first call | 1.54 (0.256) | 2.79 GB | 1.38 (0.230) | 2.11 GB |
| 6 s, warm | 0.77 (0.129) | 2.79 GB | 0.70 (0.116) | 2.11 GB |
| 2 s | 0.52 (0.257) | 2.31 GB | 0.49 (0.243) | 1.63 GB |
| 10 s | 1.08 (0.108) | 3.26 GB | 1.00 (0.100) | 2.58 GB |

Weights on the GPU after load: 1.68 GB fp32, 1.00 GB fp16. Load time 23 to 38 s. Host RAM not measured. fp16 was not slower on this Pascal card (7 to 10 % faster, about 0.7 GB smaller), against what the 1/64 fp16 hardware rate suggested; the extension still defaults to fp32 below compute capability 7.0 and the page has the toggle. A short effect pays a fixed cost of roughly 0.4 s.

## 6. Run in the app (2026-12-09)

A second instance of the app built from `epic/sfx`, loopback only, ports 7881 and 7882, in a throwaway root that reached `.venvs`, `data` and `platforms` through junctions.

- **Install:** a fresh venv built with the app's own uv steps (torch cu126, torchcodec, extension plus compatibility packages) from the local clone resolved and imports (protobuf 3.19.6, tensorboard 2.16.2); `sentry-sdk<2` was added after that first install showed it was needed. The install was not made through the Extension Installer page, because the catalog entry points at GitHub.
- **Routes:** status (starts the engine on demand), load, three generations (random seed, fixed seed, a 20 s request capped at 11.9 s), unload. The wavs fetched through the file proxy were 4.0, 8.0 and 11.9 s, 44.1 kHz stereo, not silent. Nobody listened to them.
- **Page:** Start, model dropdown, Load, Generate (11 s clip with waveform), Unload and Download without a token (gated message shown). The page was installed with `frontend/examples/install-page.mjs`, the same build as the extension's `ui/`, because the app rightly refuses a bundled page that a junction places outside its root.
- **Found and fixed by this run:** a random seed crashed on Windows (`high is out of bounds for int32`); the page's Download got 415 from the JSON-only Hub downloader (it now uses the engine's); the generic downloader's gated message named the file and not the repository, and left an empty model folder; the status line was blank; the token would have been saved with the page settings.
- **Weights used:** the ungated copy `joeriben/stable-audio-open-small` (community licence tag, same byte size as the official checkpoint), for local testing only.

**Not part of this, noticed:** `frontend/node_modules` in the shared checkout lacks `@emotion/react`, so `vite build` fails there and the running dev server answered 504 for the engine page; `npm ci` in `frontend/` should fix it. `frontend/out` dates from 2026-11-30.

## Sources

- https://huggingface.co/stabilityai/stable-audio-open-1.0 (card metadata via `https://huggingface.co/api/models/stabilityai/stable-audio-open-1.0?blobs=true`: gated auto, licence name, file sizes)
- https://huggingface.co/stabilityai/stable-audio-open-small (same API; card body is gated)
- https://huggingface.co/audo/stable-audio-open-1.0 (README and LICENSE read directly: NC research community licence, dated June 5, 2024)
- https://stability.ai/community-license-agreement (revenue threshold, registration, "Powered by Stability AI", no use of outputs to train foundation models)
- https://github.com/Stability-AI/stable-audio-tools (MIT per GitHub API)
- https://github.com/rsxdalv/tts_webui_extension.stable_audio (read via `gh api`: `pyproject.toml`, `main.py`, `ui/views.json`)
- https://arxiv.org/abs/2407.14358 (Stable Audio Open paper, via the repo's about-library link)
- https://huggingface.co/jeffmhopkins/stable-audio-open-1.0-onnx and https://huggingface.co/atauser001/stable-audio-open-small-onnx (HF API file lists)
- https://huggingface.co/docs/diffusers/api/pipelines/stable_audio
- https://arxiv.org/html/2407.14358v2 (sections 2, 5.4 and appendix B: parameter counts, steps per second, VRAM)
- https://arxiv.org/abs/2505.08175 and https://arxiv.org/html/2505.08175 (ARC paper: Table 1 RTF and VRAM, phone timing)
- https://huggingface.co/google-t5/t5-base (file sizes via HF API)
- https://github.com/Stability-AI/stable-audio-tools (`interface/gradio.py` load_model, `models/pretransforms.py` chunked flag)
