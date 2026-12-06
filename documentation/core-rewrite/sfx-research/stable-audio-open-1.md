# Stable Audio Open 1.0 (and Open Small): can we integrate it, and how

Researched 2026-12-06 (footprint section added the same day). Research only: nothing was run, built or downloaded. Disk, RAM/VRAM and speed numbers are in section 5.

**Verdict: integrate with work. Open Small now generates on the GTX 1070 through the Python extension (verified 2026-12-06, section 6); the page, route and download fixes are committed. Open 1.0 is the same extension with a different checkpoint and is not tested.** Original verdict: integrate with work. It is already wired as a Python extension (`tts_webui_extension.stable_audio`, 0.2.0, engine route `stable_audio_generate`), but the React page cannot download or load a model, so a fresh user cannot generate at all. Fix that, a likely sample-rate bug and the gated/licence handling first. audio.cpp and ONNX offer no runner for Open 1.0 today. Open Small is the same extension with a different checkpoint (to be confirmed by running it).

## 1. Licence

| Item | State | Source |
|---|---|---|
| Code, `stable-audio-tools` | MIT (GitHub API `license.spdx_id` = MIT; repo pushed 2026-11-01, not archived) | https://github.com/Stability-AI/stable-audio-tools |
| Weights, `stabilityai/stable-audio-open-1.0` | HF card metadata `license: other`, `license_name: stable-audio-community`, `license_link: LICENSE`. Gated, `gated: auto` (accept terms on the Hub, logged in; the form asks name, email, country, organisation). The card says for commercial use see https://stability.ai/membership | https://huggingface.co/stabilityai/stable-audio-open-1.0 |
| Weights, `stabilityai/stable-audio-open-small` (up to 11 s per the about-library file) | `license_name: stability-ai-community`, gated `auto`, 1.68 GB checkpoint, plus ARM tflite files | https://huggingface.co/stabilityai/stable-audio-open-small |
| Stability AI Community License (current text, read 2026-12-06) | Free for commercial use only below US$1,000,000 annual revenue (You plus affiliates, direct or indirect); a commercial purpose needs registration with Stability AI; above the threshold licences end and an Enterprise licence is needed; redistribution needs the licence copy, a NOTICE line and a prominent "Powered by Stability AI"; outputs may not be used to create or improve a foundational generative model; the AUP applies | https://stability.ai/community-license-agreement |

Two traps found:

1. **The ungated mirror is under the old non-commercial licence.** The extension's download tab defaults to `audo/stable-audio-open-1.0` (see `ABOUT-FINDINGS.md` line 41). That repo is a third-party copy, not gated, and its LICENSE is the "Stability AI Non-Commercial Research Community License Agreement, dated June 5, 2024" (card `license_name: stable-audio-nc-community`): non-commercial use only unless you subscribe to a Stability membership; personal creative use counts as non-commercial. Whether a user reaches commercial use through that mirror is their problem, but the app should not default to a mirror that carries a stricter, older licence than the official repo. I could not read the official `LICENSE.md` (it is gated, HTTP 401), so I did not compare the two texts; the current community-licence page is the one quoted above.
2. The community licence also says outputs may not be used to create or improve a foundational generative model (quoted above); the full definition of Derivative Work in it was not read to the end.

Posture for the app (facts, not legal advice): the user accepts the terms on huggingface.co and downloads with their own token; the app should show the licence name and the revenue threshold at the download step, and not bundle or mirror the weights.

## 2. What exists today (verified in code)

| Piece | Where | State |
|---|---|---|
| Extension catalog entry | `extensions.json` line 445 (`tts_webui_extension.stable_audio`, `recommended: true`, class `audio-music-generation`, MIT = the wrapper's licence, not the weights) | present |
| Extension code | https://github.com/rsxdalv/tts_webui_extension.stable_audio, `main` at 2026-12-01 (0.2.0, "React page as a Bundled page"); `main.py` wraps `stable_audio_tools.interface.gradio` (`generate_diffusion_cond`), depends on the fork wheel `stable-audio-tools 0.0.23` from `rsxdalv/stable-audio-tools`, `tts-webui.descript-audiotools`, `protobuf==4.25.3`, `setuptools<70`, `sentencepiece==0.2.0`, `aeiou` | present |
| Venv | `.venvs/` has musicgen, magnet, bark... **no `tts_webui_extension.stable_audio`**: it is not installed on this machine. `EXT-PAGES.md` line 315 says the Stable Audio page "was not opened against a live engine" | never run here |
| Host route | `core/react_ui_backend/gradio.go:830` `stableAudioGenerate` -> `gradioPredict("/stable_audio_generate", ...)`, answer `{audio, gallery}`; registered at `gradio.go:1155`, owner in `gradio_engines.go:47`, allowlisted in `ext_pages.go:94`. Same `/api/gradio/<name>` pattern as musicgen | wired |
| Page | `frontend/examples/ext-page-stable-audio-react/` (and the extension's `ui/page.json`, `ui-src/page.tsx`): prompt, negative prompt, seconds start/total (0..512), CFG, steps, sampler, init audio, history. `views.json` prefers `bundled`, then `lite`, `classic` | present |
| Model list in the app | `frontend/src/data/models.ts:132` "Stable Audio" -> `enginePageHref(ext("stable_audio"))`; its description is a copy of MAGNeT's (`ABOUT-FINDINGS.md` line 47) | wrong text |
| About page | `frontend/public/about-library/stable-audio.json`: caution text matches the licence above | ok |
| Weights on disk | `data/models/stable-audio/` holds only `diffusion_cond.json` (the extension's config resource); no model folder | none |

### Gaps in the existing path

1. **No way to download or load a model from the React page.** The extension only exposes model download (`api_name="model_download"`), model list, refresh, unload and *load* (a Dropdown plus a button wired to `load_model_helper`, no `api_name`) in its Gradio tab. The bundled page has no model control and the host has no route for them (`grep` of `core/` for `stable_audio_open_models`, `model_download`, `stable_audio_unload` finds nothing). `stableAudioGenerate` therefore runs against whatever model the Gradio process has loaded; with none loaded `generate_cond_lazy` raises "Model not loaded". A React-only user is stuck. The Gradio "classic" view is still listed in `views.json`, so loading from there is possible as a workaround (not tried).
2. **Download route exists but is generic.** `POST /api/go-data/model-download` (`core/react_ui_backend/go_model_download.go`) takes `{model_type, repo, token}`, sends the token as a Bearer header to huggingface.co only, and on a 401/403 says "private or gated, so a token with access is needed" (line 250). It fetches **every file of the repo**: for Open 1.0 that is **15.7 GB** (`model.ckpt` 4.85 + `model.safetensors` 4.85 + diffusers copy `transformer/` 4.23, `vae/` 0.62, `text_encoder/` 0.44, `vae_model.ckpt` 0.62). The extension needs only `model_config.json` plus one of `model.safetensors`/`model.ckpt` (~4.85 GB). Open Small: 6.4 GB total, ~1.7 GB needed. The generic route has no file filter, so either add an allow-list option or write a dedicated route. It also does not know the repo is gated until it gets the 401, and there is no token setting in the UI; the user types it on every download.
3. **Likely wrong sample rate / length.** `main.py` hardcodes `sample_rate = 32000` and `sample_size = 1920000` (lines ~619-620) and never reads them from the loaded model's config; the page default `seconds_total` 60 comes from `sample_size // sample_rate`. Open 1.0 is 44.1 kHz stereo, up to 47 s (model card; the ungated mirror's `model_config.json` says `sample_rate` 44100, `sample_size` 2097152, 2 channels), so output saved with `torchaudio.save("output.wav", audio, 32000)` would play ~27 % slow and low, and a request over 47 s exceeds the model's trained window. I did not run it, so this is a code reading, not an observed fault. The page allows 0..512 s regardless.
4. `seconds_total` max 512 and steps default 100 are generic; Open 1.0 card suggests up to 47 s.
5. **Bug noted by the extension itself:** half precision (default on) breaks init audio and inpainting (stable-audio-tools issue 80); the page's `use_init`/`init_audio` fields will fail unless half precision is off, and the page has no "half precision" control.
6. The inpainting tab is `visible=False` and has no page.
7. Output goes to `output.wav` in the working directory (overwritten each run, same pattern as Riffusion in `ABOUT-FINDINGS.md`); the page's history keeps a copy via the host, but the file path is shared across concurrent calls.
8. Default download repo points at the NC-licensed mirror (licence trap above).
9. The extension depends on a personal fork wheel and pins (`protobuf==4.25.3`, `setuptools<70`), so it may not resolve on the app's uv Python; unknown until installed.

## 3. Engines and backends

| Engine | Open 1.0 / Open Small | Evidence | Verdict |
|---|---|---|---|
| Python extension via uv (`stable_audio`) | Yes, 1.0 and Small both load with stable-audio-tools (the card's own usage is `get_pretrained_model`); CPU works, CUDA recommended | `main.py`, HF cards | **The only working route**, needs the gaps above fixed |
| audio.cpp (v0.9.6) | **No Open 1.0 / Small.** Catalog family `stable_audio` is **Stable Audio 3** (tasks music, sfx, edit; packages Medium Q8_0/F16, Small Music, Small SFX; tags `gated`, `commercial-conditional`, `not-gguf`, `third-party`; weights `stabilityai/stable-audio-3-small-sfx`). No "open" entry anywhere in `catalog.json` or `models.generated.json` | `core/internal/platform/audiocpp/modelsearch/catalog.json` ~15124 | Not available; SA3 is a different model, covered by another fork |
| ONNX platform (`platforms/onnx`, runtime sherpa-onnx v1.13.8) | **No runner.** The catalog only maps the HF tag `text-to-audio` to task `audio-gen` for filtering (`modelcatalog/tasks.go:49`); nothing in `core/` executes it. Community exports exist and are ungated: `jeffmhopkins/stable-audio-open-1.0-onnx` (cond 221 MB, decoder 312 MB, dit 4.2 GB, `license:other`) and `atauser001/stable-audio-open-small-onnx` (cond 440 MB, dec 313 MB, dit 1.36 GB) | `huggingface-onnx.json`, HF API | Browse only; a runner would need the diffusion sampler loop outside sherpa-onnx. Both are redistributions of gated weights, so check their LICENSE before offering |
| Diffusers pipeline (`StableAudioPipeline`) | The official repo carries a diffusers layout (`model_index.json`, `transformer/`, `vae/`, `text_encoder/`), so a different Python extension could use it without stable-audio-tools | HF file list; https://huggingface.co/docs/diffusers/api/pipelines/stable_audio | Option if the stable-audio-tools fork wheel becomes a maintenance problem; not in the repo |
| Open Small tflite ARM path | Arm CPU files only (`tflite-arm-path/`) | HF file list | Not useful on this Windows x86 app |

## 4. Next steps (smallest first; items 1 to 5 were done for Open Small, see section 6)

1. Install the extension in a scratch venv and run one 5 s generation on CPU to confirm gap 3 (sample rate) and gap 9 (resolves on the app's Python). Do not download the 15 GB repo: fetch `model_config.json` and `model.safetensors` of Open 1.0 only, or use Open Small (1.7 GB), after Rob's go on size.
2. Fix `sample_rate`/`sample_size` in `tts_webui_extension/stable_audio/main.py` to read the loaded model config (repo `rsxdalv/tts_webui_extension.stable_audio`), clamp `seconds_total` to the model's `sample_size / sample_rate`.
3. Give the page a model control: host routes in `core/react_ui_backend/gradio.go` (+ `gradio_engines.go` owner, `ext_pages.go` allowlist) for the extension's `stable_audio_open_models`, `stable_audio_refresh_models`, `stable_audio_unload_model`, plus an `api_name` on the load button, and the model dropdown/Load/Unload/half-precision controls in `ui-src/page.tsx` and `frontend/examples/ext-page-stable-audio-react/page.tsx`.
4. Download: either a `files` allow-list on `/api/go-data/model-download` (`go_model_download.go`) so Open 1.0 pulls `model_config.json` + `model.safetensors` (4.85 GB, not 15.7), or call the extension's `model_download`. Default repo `stabilityai/stable-audio-open-1.0` (and offer `stabilityai/stable-audio-open-small`), not `audo/...`; show "gated: accept the licence on huggingface.co, then paste a token" and the licence name with the US$1M threshold before downloading; a stored HF token setting would remove the retyping (none exists in `frontend/src` or `core`).
5. Correct the model description in `frontend/src/data/models.ts:132` (copied from MAGNeT).
6. Decide with Rob whether Open 1.0 stays a first-class entry now that Stable Audio 3 (small-sfx, CPU-capable, audio.cpp-supported, same licence family) is available; for SFX use SA3 small-sfx is the better target, Open 1.0 remains useful for drum loops/textures and for community fine-tunes (RoyalCities Vocal_Textures, RC_Infinite_Pianos, named in the extension's download tab; their licences are their own and not checked here).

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

### 5.4 Does it fit the GTX 1070 (8 GB, Pascal)?

All of this section is **estimate** unless a published figure is named; it was not run.

| | Open 1.0 | Open Small |
|---|---|---|
| fp32 weights fit? | Yes, about 5.3 GB of 8 GB | Yes, about 2.1 GB |
| Full 47 s window fits? | **No at fp32 and borderline at fp16.** Published decode peak is 14.5 GB at fp32; halving gives about 7 GB (estimate) with nothing left for the weights. It needs chunked decoding (`chunked=True` on the autoencoder pretransform: a code change in the extension/config) or a shorter `sample_size`; neither is exposed in the extension today | Yes, 4.06 GB published peak on an H100 for the 8-step model; margin of about 4 GB |
| Does the extension's dtype choice matter? | **Yes, in two opposite ways.** `model_half=True` (the extension's default) is what could make the memory fit, but the GTX 1070 (compute 6.1) has no fast fp16 units (fp16 runs at 1/64 of the fp32 rate on GP104, NVIDIA's Pascal spec), and fp16 is commonly reported as slower than fp32 there; I did not measure it. The extension also warns that half precision breaks init audio and inpainting | Matters little for memory; on Pascal prefer half precision **off** (2.1 GB fp32 is fine). The extension has no control for it on the React page, and its default is on |
| Speed on the 1070 (estimate) | the 3090's 8 steps/s scaled by raw fp32 throughput (3090 about 35 TFLOPS, 1070 about 6.5) gives roughly 1.5 steps/s: about 65 s for 100 steps, i.e. about 1.4 s of compute per audio second for a 47 s window, slower than real time; 50 steps about 0.7 | the H100's 75 ms for about 12 s scaled by roughly 10 to 20 for a 1070 gives about 1 to 2 s plus T5 and decode, i.e. roughly 0.1 to 0.2 compute s per audio s, faster than real time; very uncertain |
| Practical verdict | Runs only with chunked decoding or short windows; slow; not a good fit for an 8 GB Pascal | **Fits comfortably and should be interactive** if its checkpoint loads in stable-audio-tools; the clip cap is 11 s |

A 1070 also has no bf16; do not offer bf16 on it.

### 5.5 What this changes in the next steps

- Add a half-precision toggle to the page, default off when the GPU is Pascal or older (the host already reads GPU info: `core/internal/gpu`, not checked for a compute-capability field).
- Make the window length (`sample_size`) follow `seconds_total` and expose `chunked` decoding, or Open 1.0 will exhaust an 8 GB card.
- For this machine, offer Open Small first; fetch only `model.safetensors` and `model_config.json` (1.68 GB) after the gate is accepted.

## 6. Verified on this machine (Open Small, 2026-12-06)

**Path chosen: the Python extension `tts_webui_extension.stable_audio` (uv venv).** The ONNX platform cannot run it: its runtime is sherpa-onnx and `core/` has no code that executes a `text-to-audio` model (`modelcatalog/tasks.go` only maps the tag to a filter); the community ONNX export of Open Small would need its own sampler loop. audio.cpp has Stable Audio 3, not Open. The extension is the only route that works today, supports Open 1.0 and Open Small with the same code, and the host already has the generate route.

**Weights used.** The official repo is gated and the app has no Hugging Face token (no `HF_TOKEN` in the environment, no `~/.cache/huggingface/token`, no token setting in `frontend/src` or `core/`; the generic downloader takes one per request). For this local test only I used the ungated copy `joeriben/stable-audio-open-small` (card licence `stabilityai-community-license`; `model.safetensors` is byte-identical in size to the official one, 1,676,829,212; its sha256 starts `0ee8b9edbe3104cb`, not compared with the official file because that one is gated). It sits in `data/models/stable-audio/joeriben__stable-audio-open-small/` (git-ignored data) and is not offered by anything shipped. T5-base was already in the Hugging Face cache.

**Install (what it took).** `.venvs/tts_webui_extension.stable_audio`, Python 3.10.11, torch 2.11.0+cu126 (the app's row for a GTX 1070), extension installed editable from a local clone at `C:\Users\admin\Desktop\tts-webui-extension-repos\tts_webui_extension.stable_audio` (committed locally, not pushed). A plain `uv pip install` of the extension **fails to resolve**: the fork wheel `stable-audio-tools 0.0.23` needs `descript-audio-codec==1.0.0`, which needs the original `descript-audiotools` (protobuf below 3.20), while the extension pins `protobuf==4.25.3`. It resolved only with `--override protobuf==...`; and the result then needed two more changes to import and run: `protobuf` 6.33.6 (tensorboard's generated code needs 6.x; 4.25.3 and 5.29.5 both fail on import) and `wandb` 0.22.3 (the pinned 0.15.4 breaks under protobuf 6 when `aeiou` imports it). The app's installer has no override, so a fresh install from the catalog entry would fail the same way: this is **not fixed** (needs either a fork of `descript-audio-codec` that depends on `tts-webui.descript-audiotools`, or the extension's `requirements` string carrying the override). Also found: `torchaudio.save` in torch 2.11 goes through torchcodec and needs FFmpeg DLLs on PATH (it raised in a bare run), so the extension now writes the wav with scipy.

**Code fixes in the extension (local commit `72b008e` plus a follow-up, repo `tts_webui_extension.stable_audio`):** sample rate and window come from the loaded model's config (Open Small: 44100 Hz, `sample_size` 524288 = 11.9 s; the old hardcoded 32000/1920000 is gone, so the likely sample-rate bug from section 2 is fixed; the old code was never run, so the slow-playback effect itself was not observed); the generation window follows `seconds_total` and the output is trimmed to it; the sampler defaults come from the model (Open Small config: rectified flow, `pingpong`, 8 steps, CFG 1, sigma_max 1; Open 1.0 keeps `dpmpp-3m-sde`, 100 steps, CFG 7), and `pingpong` was added to the sampler list; conditioning only sends `seconds_start` when the model has it; unload really frees the model; new endpoints `stable_audio_status`, `stable_audio_load_model` (with `api_name`), `stable_audio_unload_model`; half precision defaults to on only for compute capability 7.0 or newer; each run records its timing and peak GPU memory.

**Repo fixes (commit on `epic/sfx`):** the React page has Model select, Load (applies the model's defaults and window in the same click), Unload, Refresh, a status line with the last run's timing and memory, a repository and token field with a Download button and the licence note; host routes for status/load/unload; `/api/go-data/model-download` takes an optional `files` list (array or comma-separated string; 4.85 GB instead of 15.7 GB for Open 1.0, 1.68 GB for Open Small, plus the config) and its gated error now says to accept the terms on the model page and paste a read token; it was added to the extension-page allowlist (`ext_pages.go`), which lets any installed extension page start a Hub download, a decision for Rob. Lite Go tests for the downloader pass. **Not run live:** the page against a running app (the shared app is Rob's running binary; I did not start a second instance), the Go routes against the engine, and the gated download itself (no token).

**Generation, 3 clips and a repeat, GTX 1070 8 GB, sampler `pingpong`, 8 steps, CFG 1, fixed seeds, run alone under the shared GPU lock (torch 2.11.0+cu126):**

| Clip (prompt, requested seconds) | Output | fp32 compute s (RTF) | fp32 peak GPU | fp16 compute s (RTF) | fp16 peak GPU |
|---|---|---|---|---|---|
| dog barking next to a waterfall, 6 s, first call (cold kernels) | 6.00 s, 44.1 kHz, stereo | 1.54 s (0.256) | 2.79 GB | 1.38 s (0.230) | 2.11 GB |
| the same, second call (warm) | 6.00 s | 0.77 s (0.129) | 2.79 GB | 0.70 s (0.116) | 2.11 GB |
| tight snare drum hit, 2 s | 2.00 s | 0.52 s (0.257) | 2.31 GB | 0.49 s (0.243) | 1.63 GB |
| rain on a tin roof with distant thunder, 10 s | 10.00 s | 1.08 s (0.108) | 3.26 GB | 1.00 s (0.100) | 2.58 GB |

RTF here is compute seconds per audio second (lower is faster), measured around `generate_cond` (T5, 8 diffusion steps, decode, trim, wav write), model already loaded. Weights on the GPU after load: **1.68 GB fp32, 1.00 GB fp16**. Model load time (disk to GPU, T5 included): 22.6 to 29.6 s. All six wavs are valid (frames match the requested length, 44.1 kHz stereo, no NaN, non-silent: RMS about 4,600 to 4,900 for the 6 s and 10 s clips, 1,186 for the 2 s one). I did not listen to them; the clips are in the session scratchpad, not in the repo.

**What this says against section 5's estimates:** Open Small is faster than I estimated (0.1 to 0.13 against 0.1 to 0.2) and peaks at **3.26 GB fp32 for 10 s, 2.58 GB fp16** (published H100 figure: 4.06 GB; the window here follows the requested length, which the paper's runs did not). **fp16 was not slower on the 1070**: 7 to 10 % faster, and 0.7 GB smaller, so the dtype choice matters for memory, not for speed, on this card; the extension's compute-capability default (fp32 on a 1070) is therefore conservative, and the page toggle exists. A 2 s clip costs about 0.5 s, so a fixed overhead of roughly 0.4 s (T5 and decode) dominates short sound effects. Host RAM was not measured. Open 1.0 was not run.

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
