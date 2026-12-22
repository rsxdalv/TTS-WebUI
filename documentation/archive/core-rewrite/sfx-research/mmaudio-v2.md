# MMAudio V2: integration research

**Verdict: integrate with work, non-commercial only.** The only real route is a new Python extension on the uv platform (`tts_webui_extension.mmaudio`). There is no audio.cpp or ONNX build of MMAudio. The weights are CC BY-NC 4.0, so it can be offered only behind a visible non-commercial notice. Its main use (video in, sound out) also needs a video input the app does not have today; the text-only mode works without one. Its closest relative that audio.cpp already lists, ControlFoley, is a different model, also non-commercial, and is not runnable in the app yet.

Researched 2026-12-06. Nothing was built, downloaded or installed, and no generation was run. Repo claims come from reading the code in this checkout; upstream claims come from the pages in section 8. "Not stated" means no page I read gave the figure.

## 1. License (the "check repo license" question)

Plainly: **the code is MIT, the weights are non-commercial. Commercial use of the released checkpoints is not allowed.**

| Layer | Terms | Effect |
|---|---|---|
| Code (`hkchengrex/MMAudio`) | MIT, "Copyright (c) 2024 Sony Research Inc." (`LICENSE`) | Free to use, change and ship |
| Checkpoints (HF `hkchengrex/MMAudio`) | README: released "under the CC-BY-NC 4.0 license". HF card metadata `license: cc-by-nc-4.0`; the card says they can be used for non-commercial purposes only | Non-commercial; attribution |
| README on commercial use | "We do not guarantee that the pre-trained models are suitable for commercial use." | The authors say so themselves |
| Training data | AudioSet, Freesound, VGGSound, AudioCaps, WavCaps; the README says each is "subject to specific licenses" | Not checked one by one here; WavCaps and AudioCaps are academic-use data (see [tangoflux.md](tangoflux.md)), so no commercial route through the data either |
| Other weights it pulls in | Make-An-Audio 2's BigVGAN vocoder (16k), the 16k/44.1k VAEs and Synchformer from the repo's GitHub release v0.1 (mirrored on HF in `ext_weights/`); `nvidia/bigvgan_v2_44khz_128band_512x` (44.1 kHz vocoder) and `apple/DFN5B-CLIP-ViT-H-14-384` (OpenCLIP), both fetched from Hugging Face on first use | **MMAudio states no per-component license.** Upstream, as seen on 2026-12-06: Synchformer MIT (`LICENSE` read); BigVGAN v2 HF tag `mit` (text not shown); Make-An-Audio 2 repo sidebar "MIT" (file not read); **DFN5B CLIP HF tag `apple-amlr`, text not read** (that is Apple's own model license; read it before shipping, because it may carry its own research-only terms). The two VAEs are MMAudio's own and fall under the checkpoint terms |

Notes:
- `extensions.json` and `extensions.external.json` have no MMAudio entry today, so there is no wrong "MIT" label to fix. When one is added, the license field must say weights CC BY-NC 4.0, not MIT (the same slip [ABOUT-FINDINGS.md](../ABOUT-FINDINGS.md) lists for musicgen and others).
- The table in the request said "check repo license". The answer: the repo is MIT, but the thing people want (the checkpoints) is not.

## 2. What it is and what it needs

- A Python/PyTorch video-to-audio model (paper arXiv 2412.15322). The README says text-only works too: omit `--video` to get text-to-audio.
- Variants (`docs/MODELS.md`): `small_16k`, `small_44k`, `medium_44k`, `large_44k`, `large_44k_v2` (marked recommended, the demo default; the doc says it benchmarks lower but generalises better). Parameters, from the paper's Table 1 (excluding CLIP, VAEs and vocoders): 157M, 157M, 621M, 1.03B (the paper does not list `large_44k_v2` separately; it has the same shape as large). Exact file sizes are in section 2a; `MODELS.md` labels them in rounded and in places lower figures (it says 3.9G for the 4.12 GB large files), so use the byte counts.
- Extra files: two VAEs, the 16 kHz BigVGAN vocoder, Synchformer, plus two Hugging Face downloads (44.1 kHz vocoder, OpenCLIP); see section 2a. The HF repo as a whole is 54.7 GB with examples, so a download must pick files, not the repo.
- Duration: default and training length 8 s; other lengths "could also work" with quality loss as they deviate.
- Output: 16 kHz or 44.1 kHz (from the variant names). Output file type of the demo is .flac, and an .mp4 with the sound muxed in.
- Hardware: "around 6GB of GPU memory (in 16-bit mode)" (README, for the default `large_44k_v2`). Speed: the paper gives 1.23 to 1.96 s per 8 s clip on an H100 (section 2a); the README gives none. Torch >= 2.5.1, Python 3.9+. **README says tested on Ubuntu only**; Windows is not claimed, and nothing here shows it works.
- Packaging: `pyproject.toml` (hatchling, name `mmaudio`, 1.0.0) with torch>=2.5.1, torchcodec, open_clip_torch>=2.29, timm, torchdiffeq, hydra-core, av>=14, numpy<2.1 and gradio<6. Install is `pip install -e .` from a clone; PyPI is not documented (not checked). A `git+https://github.com/hkchengrex/MMAudio` requirement is likely to work with uv but is unverified.
- Weights download themselves on first use (GitHub release and Hugging Face). That is a Python-side download the app's sha256-checked installer does not see.

## 2a. Footprint

Rob's box for reference: GTX 1070, 8 GB (Pascal, sm_61: no bf16 hardware, fp16 arithmetic at a small fraction of fp32 speed). Labels: **published** = in a source in section 8; **derived** = arithmetic from published numbers; **estimate** = mine, unmeasured; **not stated** = nobody published it. Nothing was downloaded or run.

**Disk** (exact bytes from the Hugging Face API for `hkchengrex/MMAudio`, `weights/` and `ext_weights/`; published)

| File | Bytes | GB |
|---|---|---|
| `mmaudio_small_16k.pth` | 629,395,261 | 0.63 |
| `mmaudio_small_44k.pth` | 629,946,624 | 0.63 |
| `mmaudio_medium_44k.pth` | 2,487,535,109 | 2.49 |
| `mmaudio_large_44k.pth` | 4,120,388,840 | 4.12 |
| `mmaudio_large_44k_v2.pth` (default) | 4,122,474,715 | 4.12 |
| `v1-16.pth` (16 kHz VAE) | 686,652,758 | 0.69 |
| `best_netG.pt` (16 kHz BigVGAN, from Make-An-Audio 2) | 449,217,313 | 0.45 |
| `v1-44.pth` (44.1 kHz VAE) | 1,221,942,998 | 1.22 |
| `synchformer_state_dict.pth` | 950,058,171 | 0.95 |
| OpenCLIP `apple/DFN5B-CLIP-ViT-H-14-384` (`features_utils.py`), fetched by open_clip | **not stated** (the model page shows no size) | **about 3.9 GB: estimate** (a ViT-H/14 CLIP, about 1B parameters, in fp32) |
| `nvidia/bigvgan_v2_44khz_128band_512x` (44.1 kHz vocoder, `BigVGANv2.from_pretrained`) | **not stated**; the model page lists 122M parameters | **about 0.5 GB: estimate** (122M x 4 B; the generator file only) |

The five checkpoints sum to 12.0 GB (HF page: 12 GB); the four extra files to 3.31 GB (HF page: 3.31 GB). Checkpoint size / parameters is 4 bytes per parameter (629 MB / 157M; 4.12 GB / 1.03B), so **the files are fp32**.

Download per variant (checkpoint + the VAE and vocoder of its rate + Synchformer + CLIP):

| Variant | Published parts only | With the two estimates (CLIP, 44k vocoder) |
|---|---|---|
| `small_16k` | 2.72 GB (ckpt + `v1-16` + `best_netG` + Synchformer) | **about 6.6 GB** |
| `small_44k` | 2.80 GB (ckpt + `v1-44` + Synchformer) | **about 7.2 GB** |
| `medium_44k` | 4.66 GB | **about 9.1 GB** |
| `large_44k` / `large_44k_v2` | 6.29 GB | **about 10.7 GB** |
| everything (all five checkpoints + all extras) | 15.3 GB | about 19.7 GB |

The CLIP model is the biggest single item and is shared by every variant; the first run pulls it silently (and the 44.1 kHz vocoder) into the Hugging Face cache, outside the app's sha256-checked installer. The CLIP and the 44.1 kHz vocoder come from Hugging Face; the VAEs and Synchformer are GitHub release assets that `mmaudio/utils/download_utils.py` fetches with an MD5 check (the HF `ext_weights/` mirror has the same four files). The v0.1 release page's own asset list did not render when read, so the GitHub sizes were not checked; the HF byte counts above are what I used.

**Memory**

- Published: README, for the default `large_44k_v2`: "around 6GB of GPU memory (in 16-bit mode)". Nothing else. No VRAM figure for the other variants, none for fp32, no host RAM figure (**not stated**).
- What "16-bit" means in the code: `demo.py` uses `torch.bfloat16` unless `--full_precision` is passed (then float32); `gradio_demo.py` hard-codes `bfloat16` with no option. The default device chain is CUDA, then MPS, then CPU with a logged warning; on CPU it also runs in bfloat16 unless `--full_precision`. The README mentions no CPU or fp32 fallback. There is no fp16 option in the code.
- Derived: all weights loaded, fp32 is about the disk sum (large about 10.7 GB, medium 9.1, small_44k 7.2, small_16k 6.6); in 16-bit the weights are half of that (large 5.3 GB, medium 4.5, small_44k 3.6, small_16k 3.3). Large at 5.3 GB plus activations fits the published "around 6 GB", so the derivation is consistent with the README (it assumes the whole CLIP is loaded and the VAE encoder is not dropped; both unverified).
- Estimate, host RAM: checkpoints load to CPU first, so a peak of roughly the biggest file plus the CLIP file during load (about 6 to 8 GB for large; less for small). Not measured.

**Which variant fits a GTX 1070 8 GB** (all estimates except the 6 GB figure)

| Variant | 16-bit (README setting) | fp32 (`--full_precision`) |
|---|---|---|
| `small_16k` | fits (about 3.3 GB + activations) | borderline fits (about 6.6 GB + activations) |
| `small_44k` | fits (about 3.6 GB) | borderline, probably too tight (about 7.2 GB + activations) |
| `medium_44k` | fits (about 4.5 GB) | does not fit (about 9.1 GB) |
| `large_44k_v2` | fits by the published "around 6 GB" | does not fit (about 10.7 GB) |

**The Pascal problem (unverified; nobody published a run on a 1070):** the published 6 GB figure is for bfloat16, and a GTX 1070 has no bf16 hardware and runs fp16 arithmetic at a small fraction of its fp32 rate. The code offers only bf16 or fp32. So on that card the fits-by-memory variants in the "16-bit" column may be slow or may fall back to emulation, and an fp16 run would need an extension-side `dtype` change that the authors did not test (the model was not shown to be stable in fp16; the paper's training precision was not read). The safe plan on the 1070 is the **small models in fp32**, and `medium`/`large` only if a bf16 run is confirmed to work and be tolerable. Also unconfirmed: that torch 2.5.1+ builds with CUDA wheels still ship sm_61 kernels (recent CUDA toolchains are dropping Pascal; check the wheel's supported architectures before promising it).

**Speed (real-time factor RTF = seconds of compute per second of audio)**

Published, paper Table 1 (arXiv 2412.15322; VGGSound test set; "total running time using the official code" for one sample, batch size one, after warm-up, no disk I/O, **on an H100**; 25 Euler steps are the default in Section 3.5.2; precision of the timing run not found):

| Variant | Params | Time per 8 s clip | RTF (derived: time / 8) |
|---|---|---|---|
| S-16kHz | 157M | 1.23 s | 0.15 |
| S-44.1kHz | 157M | 1.30 s | 0.16 |
| M-44.1kHz | 621M | 1.35 s | 0.17 |
| L-44.1kHz | 1.03B | 1.96 s | 0.25 |

The README gives no timing and no GPU; it only says that with a video, encoding/decoding of high-resolution frames "can be >95% of the processing time". Text-only (no video) skips that, so the table is the closest published match for the text-only case.

Estimate for a GTX 1070 (mine, not measured; the order of magnitude matters, not the digits): the flow network does 25 steps, each a forward pass over about 700 tokens (my assumption from memory of the model config, not read here: roughly 345 audio, 64 CLIP, 192 Synchformer and some text tokens) in a doubled classifier-free-guidance batch, so about 11 TFLOP for a small model, about 43 TFLOP for medium and about 72 TFLOP for large, per 8 s clip. At a realistic 3 to 5 TFLOPS fp32 on a 1070 that is a few seconds for a small model (**RTF about 0.3 to 1**), about 10 to 15 s for medium (**RTF about 1.5**, fp32 does not fit anyway) and about 15 to 25 s for large (**RTF about 2 to 3**, only if bf16 or fp16 works at all on Pascal, which would likely make it slower, not faster). Add the vocoder and VAE decode, and the one-time CLIP and Synchformer feature pass if a video is given. Treat all of this as a guess to be replaced by one timed run.

### Verified: `small_16k` on the GTX 1070 8 GB (2026-12-06)

Measured with the new extension's `generate_cli` (text only, 25 Euler steps, CFG 4.5, torch 2.11.0+cu126, Windows, Python 3.10, one process per row). The GPU was shared with other sessions' work (a lock kept two heavy runs from overlapping, but idle processes held about 0.7 GB), so treat the times as typical, not best case. First clip of each process includes warm-up.

| Check | Result |
|---|---|
| Downloaded (once) | checkpoint 629,395,261 B, VAE 686,652,758 B, vocoder 449,217,313 B, Synchformer 950,058,171 B: **2.72 GB, matches the HF byte counts**; plus the Apple CLIP model into the Hugging Face cache (size not measured). The first load took about an hour with these downloads at roughly 1 to 3 MB/s |
| Load time, files cached | **about 30 s** (fp32 29.5 s, fp16 30.4 s) |
| Output | 16 kHz mono float, 4.0 s = 64,000 samples (a 3 s request gave 3.008 s); finite; not silent: abs peak 0.34 to 0.83, RMS 0.045 to 0.091 for fp32 |
| **fp32 RTF** (real-time factor, compute seconds per audio second) | 4 s clips: 0.70 (first, warm-up), 0.51, 0.49; second process, 3 s clips: 0.88 (first), 0.62. **Warm: about 0.5 to 0.6** (about 2 s per 4 s clip). The H100 figure from the paper is 0.15, so this card is about 3 to 4 times slower, inside my estimate of 0.3 to 1 |
| **fp16 RTF** | 4 s clips: 0.79 (first), 0.61. **Not faster than fp32** on this card, as expected for Pascal |
| **GPU memory, fp32** | peak allocated **5.8 GB** (reserved 6.0 to 6.1 GB). My estimate was 6.6 GB of weights plus activations; the real peak is lower, so part of the load is not resident at once |
| **GPU memory, fp16** | peak allocated **2.9 GB** (reserved 3.1 GB): half, as derived |
| **Host RAM peak** | about **9.0 GB** working set in both precisions (my estimate was 6 to 8 GB; the checkpoint, the CLIP file and the helper files are read to the CPU first) |

What this settles:
- `small_16k` runs on a GTX 1070 in **fp32 and fp16 with no error**, so Pascal is not a blocker for the small model, and the "no bf16" worry is avoided by the extension choosing float32 when the card is older than Ampere (compute capability below 8).
- fp16 halves GPU memory but gives no speed-up here. **An fp16 option needs nothing more than `dtype=torch.float16` in `generate.py`**: the extension already offers it (`precision`), the upstream code only has bf16 or fp32, and the model ran. What is not verified is audio quality: the second fp16 clip is much quieter (RMS 0.017) than the fp32 clips; one prompt and seed each is no evidence either way, so it is offered and labeled untested.
- Not measured: `small_44k`, `medium_44k` and `large_44k_v2` (the extra downloads were not approved), bf16 (no hardware here), CPU, video input.

## 3. Engines and backends

| Backend | MMAudio | Evidence |
|---|---|---|
| **uv Python extension** | **Possible, new work.** Needs `tts_webui_extension.mmaudio` (separate repo like the others) | `extensions.json` lists the same shape for `stable_audio` and `musicgen` (`extension_class` `audio-music-generation`, `extension_type` `interface`, `proxy` `native`). No MMAudio entry exists |
| audio.cpp | **No.** No MMAudio family in the pinned catalog | `core/internal/platform/audiocpp/modelsearch/catalog.json` (152 families, tag v0.9.6) has no `mmaudio` string; only `controlfoley` (section 4) |
| ONNX platform | **No.** No ONNX export found; none is mentioned in the README either | A web search found none. The ONNX catalog has a `text-to-audio` kind (`TaskAudioGen`, `core/internal/platform/onnx/modelcatalog/tasks.go`), but that is for ONNX models on Hugging Face and nothing there is MMAudio |
| ComfyUI / Kijai wrapper | Exists outside this app (`kijai/ComfyUI-MMAudio`, safetensors at `Kijai/MMAudio_safetensors`), not a route for us | Search results only; not opened |
| openai platform | Not applicable | `core/internal/platform/openai` is a remote API client |

Cost of the extension route (judgement): the code to call is small (`demo.py` shows load, feature utils, sample, vocode). The uncertain parts are Windows install (torchcodec, av, open_clip, Synchformer), CUDA wheels in a uv venv, and the first-run downloads.

## 4. ControlFoley in audio.cpp: related, not the same

The catalog's "ControlFoley" (`catalog.json` line 2079) is the only foley model audio.cpp has. It is **not MMAudio**:
- Different project: Xiaomi MiLM Plus, weights `YJX-Xiaomi/ControlFoley`, code `xiaomi-research/controlfoley` (Apache 2.0), weights **CC BY-NC 4.0** (model card, and the catalog says `commercial_use: No`, tags `experimental`, `noncommercial`).
- Lineage: its README says only that it is "inspired by" stable-audio-tools, MMAudio, Make-An-Audio 2, Synchformer and audiocraft. No page says it reuses MMAudio code or weights. The audio.cpp spec lists tensor groups `flow`, `vae`, `bigvgan`, `open_clip`, `cav_mae`, `synchformer`, `clap`, `mert`, `musicgen_style`: some parts look MMAudio-like, but I did not verify any reuse (the paper, arXiv 2604.15086, was not read).
- Tasks in the original: T2A, V2A, TV2A, TC-V2A and AC-V2A (reference audio). In audio.cpp's spec (`model_specs/controlfoley.json`, v0.9.6): task `sfx`, status `experimental`, options `duration_sec` (default 8), `num_inference_steps` (25), `guidance_scale` (4.5), `negative_prompt`, `seed`, `mask_away_clip`, and an optional `video_file` path. **No reference-audio field**, so audio-conditioned foley is not exposed.
- Size: default package `controlfoley_large_44k_q8_0`, 11,974 MB (offered); the f32 variant is 19,046 MB (not offered). That is about 12 GB for one sound-effect model. Output rate is not stated; the "44k" in the file name suggests 44.1 kHz (inference).

So audio.cpp can in principle give a video-to-sound or text-to-sound-effect model with no Python, but it is non-commercial too and it cannot be installed from this app today (section 5).

## 5. Gaps in the repo (verified by reading the code)

1. **The audio.cpp platform runs only `tts`.** `AUDIOCPP-ROOT.md` (line 119) says `modelConf.Task` is fixed and the other task kinds are "searchable but not installable"; package C of that file (non-TTS tasks) is the open item. `models.generated.json` has 62 TTS families and no `controlfoley` (its one `sfx` entry is `minimax_h3`, a multi-task TTS-listed family). So ControlFoley shows in search only.
2. **No video request path in the audio.cpp handler.** `grep video_file` over `core/internal/platform/audiocpp/*.go` finds nothing; the handler has `reference` and `reference_text` for clips (commit `14ad01de`) but nothing for a video path or upload.
3. **No video input or track in the UI.** `frontend/src` has no video player, upload or track outside tutorial embeds (`pages/tools/youtube_tutorials.tsx`) and the zero-gradio renderer, which will render a Gradio file input with `video` in `file_types` (`zero-gradio/Renderer.tsx`). The DAW plan and DAW notes (`DAW-PLAN.md`, `DAW.md`) never mention video; the waveform-playlist library is audio only. So "sync foley to a video" has no home in the DAW, and text-only MMAudio would work as an ordinary text-to-sound page.
4. **Extension: published and installable (2026-12-09).** https://github.com/rsxdalv/tts_webui_extension.mmaudio (public, first commit `fc56bce1`, MIT code; weights CC BY-NC 4.0). Both catalog copies install it from `git+…@main` (commit `c5b67331`). A copy stays in `engine-repos/tts_webui_extension.mmaudio/`, as for Whisper; it matched the repo file for file at publish time. The app's page is `ui/page.json` (commit `d869ae09`).

   **Verified through the app (2026-12-09, GTX 1070, `small_16k`, fp32 by `auto`):** `POST /api/go-data/extensions/install` built a fresh venv from the published commit (torch 2.11.0+cu126, gradio 5.49.1). Two `POST /api/gradio/mmaudio_generate` calls of 4 s answered 200 with 16 kHz mono wavs (peak 0.38 and 0.30, RMS 0.011 and 0.004: quiet, not silent): the first 107 s wall with engine start and load (generation 5.9 s, RTF 1.47), the second 5.8 s wall (generation 3.7 s, RTF 0.92; slower than the CLI's 0.5 to 0.6, with other processes on the GPU: 7.8 GB of 8 GB in use while loaded). The returned file loaded in a browser through the file proxy, and `mmaudio_unload_model` brought GPU use down to 1.8 GB. **Not verified:** clicking Generate on the page itself (the shared Vite dev server answered 504 for two stale dependencies, so no page rendered).

   First built locally on 2026-12-06: `generate.py` (Gradio-free text to audio, the four sizes, `precision` auto/float32/bfloat16/float16), `main.py` (Gradio tab, api names `mmaudio_generate` and `mmaudio_unload_model`, with the non-commercial notice, wavs to `outputs/mmaudio/`), `generate_cli.py` (timing and memory), `pyproject.toml` (MMAudio pinned to commit `974010a0`, gradio 5.49.1). Its venv is `.venvs/tts_webui_extension.mmaudio`, weights go to `data/models/mmaudio/`. The Go api names are in `core/react_ui_backend/gradio_engines.go`; the About row names the package. **Still not done:** the shim stage, video input, and the other three sizes.
5. **Python extension weights download** is outside the app's sha256 installer (section 2).
6. **No Windows evidence** for MMAudio (README: Ubuntu only).

## 6. Next steps

Order by effort; none is commercial-safe.

1. **Decide the product line first (Rob):** the weights are non-commercial, so MMAudio and ControlFoley belong in the same bucket as the other CC BY-NC models (musicgen, f5_tts, seamless_m4t). Offer them behind the same notice, not in a default or "recommended" slot.
2. **Cheapest to try, text only:** a `tts_webui_extension.mmaudio` extension (new repo, copy the layout of `rsxdalv/tts_webui_extension.stable_audio`): wrap `mmaudio.eval_utils` `generate()`, text and optional video file, variant picker (`large_44k_v2` default, `small_16k` for low VRAM), 8 s default, seed, steps, CFG, negative prompt; add to `extensions.json` (`extension_class` `audio-music-generation`, license `CC BY-NC 4.0` for the weights) and an About page. The About page is already written (`frontend/public/about-library/mmaudio.json`, row `["mmaudio", "MMAudio", "audio-music-generation", []]` in `LIBRARY_FAMILIES` of `frontend/src/data/families.ts`). The row's package list stays empty on purpose: naming `tts_webui_extension.mmaudio` now fails the "name only packages the catalog or the model list has" test in `frontend/src/about/about.test.ts`. When the `extensions.json` entry lands, change the row's list to `["mmaudio"]` (the short package name, like `["stable_audio"]` on the Stable Audio row), in the same commit, so the engine page gets its "About MMAudio" link. First task inside the work: a Windows install check in a throwaway uv venv (torch + torchcodec + av + open_clip), and read the licenses of Synchformer, Make-An-Audio 2's BigVGAN and the OpenCLIP model it fetches.
3. **Video path (real use case):** add a `video` file input to whichever page runs it (a Gradio-style file input already renders through `zero-gradio/Renderer.tsx` if the extension exposes it), and mux the sound back with `av`/ffmpeg. A DAW video track is a separate, larger item and not needed for a first version.
4. **Alternative with no Python:** finish audio.cpp package C (per-model task, request fields) and add `video_file` to the `sfx` request in `core/internal/platform/audiocpp/handler.go`, then ControlFoley becomes installable (about 12 GB download; one model at a time). Worth doing only if package C is done for ASR or music anyway. Check `docs/models/controlfoley.md` in audio.cpp for how video frames are decoded (frame rate, size) before wiring it; I did not read it.
5. Do not spend effort on ONNX or a GGUF conversion of MMAudio itself: no one has published one, and the licence would stop at non-commercial anyway.

## 7. Open facts to confirm before building

- Exact size of the CLIP and 44.1 kHz vocoder downloads (estimates in section 2a), the VRAM of every variant but the default, host RAM, and the precision of the paper's timing run (not stated).
- The text of the Apple DFN5B CLIP license (`apple-amlr` tag) and of the Make-An-Audio 2 and BigVGAN v2 licenses (tags only); the training-data licenses.
- Whether MMAudio runs on Windows, on CPU, and in bf16 or fp16 on a Pascal card (not documented, not tested).
- Whether ControlFoley reuses MMAudio weights (read arXiv 2604.15086), and its output sample rate.
- PyPI packaging of `mmaudio` (not checked).

## 8. Sources

- MMAudio README: https://raw.githubusercontent.com/hkchengrex/MMAudio/main/README.md
- MMAudio LICENSE (MIT, Sony Research): https://raw.githubusercontent.com/hkchengrex/MMAudio/main/LICENSE
- MMAudio model list and component files: https://raw.githubusercontent.com/hkchengrex/MMAudio/main/docs/MODELS.md
- MMAudio pyproject: https://raw.githubusercontent.com/hkchengrex/MMAudio/main/pyproject.toml
- HF model card: https://huggingface.co/hkchengrex/MMAudio (raw card: https://huggingface.co/hkchengrex/MMAudio/raw/main/README.md); file tree: https://huggingface.co/hkchengrex/MMAudio/tree/main
- Paper (parameters and H100 timing, Table 1): https://arxiv.org/abs/2412.15322 (HTML: https://arxiv.org/html/2412.15322)
- Exact file sizes (HF API): https://huggingface.co/api/models/hkchengrex/MMAudio/tree/main/weights and https://huggingface.co/api/models/hkchengrex/MMAudio/tree/main/ext_weights
- Download paths and MD5s: https://raw.githubusercontent.com/hkchengrex/MMAudio/main/mmaudio/utils/download_utils.py
- CLIP and dtype in code: https://raw.githubusercontent.com/hkchengrex/MMAudio/main/mmaudio/model/utils/features_utils.py, https://raw.githubusercontent.com/hkchengrex/MMAudio/main/demo.py, https://raw.githubusercontent.com/hkchengrex/MMAudio/main/gradio_demo.py, https://raw.githubusercontent.com/hkchengrex/MMAudio/main/mmaudio/ext/autoencoder/autoencoder.py (44.1 kHz vocoder)
- Component licenses seen: https://huggingface.co/apple/DFN5B-CLIP-ViT-H-14-384, https://huggingface.co/nvidia/bigvgan_v2_44khz_128band_512x, https://github.com/v-iashin/Synchformer/blob/main/LICENSE, https://github.com/bytedance/Make-An-Audio-2
- ControlFoley weights card: https://huggingface.co/YJX-Xiaomi/ControlFoley
- ControlFoley code and LICENSE (Apache 2.0): https://github.com/xiaomi-research/controlfoley
- ControlFoley project page: https://yjx-research.github.io/ControlFoley/
- ControlFoley paper: https://arxiv.org/abs/2604.15086
- audio.cpp ControlFoley spec (v0.9.6): https://raw.githubusercontent.com/0xShug0/audio.cpp/v0.9.6/model_specs/controlfoley.json
- ComfyUI wrapper (not a route for us): https://github.com/kijai/ComfyUI-MMAudio
- Repo files read: `core/internal/platform/audiocpp/modelsearch/catalog.json`, `core/internal/platform/audiocpp/models.generated.json`, `core/internal/platform/audiocpp/*.go`, `core/internal/platform/onnx/modelcatalog/tasks.go`, `extensions.json`, `documentation/archive/core-rewrite/AUDIOCPP-ROOT.md`, `DAW-PLAN.md`, `ABOUT-FINDINGS.md`, `frontend/src/zero-gradio/Renderer.tsx`
