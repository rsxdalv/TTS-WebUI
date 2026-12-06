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
| Other weights it pulls in | Make-An-Audio 2's BigVGAN vocoder (16k), the 16k/44.1k VAEs and Synchformer from the repo's GitHub release v0.1, an OpenCLIP model fetched automatically | **No per-component license is stated** in the README or `docs/MODELS.md`. I did not check the upstream licenses; treat each as unknown until read |

Notes:
- `extensions.json` and `extensions.external.json` have no MMAudio entry today, so there is no wrong "MIT" label to fix. When one is added, the license field must say weights CC BY-NC 4.0, not MIT (the same slip [ABOUT-FINDINGS.md](../ABOUT-FINDINGS.md) lists for musicgen and others).
- The table in the request said "check repo license". The answer: the repo is MIT, but the thing people want (the checkpoints) is not.

## 2. What it is and what it needs

- A Python/PyTorch video-to-audio model (paper arXiv 2412.15322). The README says text-only works too: omit `--video` to get text-to-audio.
- Variants (`docs/MODELS.md`): `small_16k` 601M file, `small_44k` 601M, `medium_44k` 2.4G, `large_44k` 3.9G, `large_44k_v2` 3.9G (marked recommended, the demo default; the doc says it benchmarks lower but generalises better). Parameter counts are not stated.
- Extra files: 16 kHz VAE 655M, 16 kHz BigVGAN 429M, 44.1 kHz VAE 1.2G, Synchformer 907M. A full set is therefore about 5 to 6 GB for the large 44k path (my sum of the stated file sizes; the CLIP and 44.1 kHz vocoder downloads are not sized). The HF repo as a whole is 54.7 GB with examples, so a download must pick files, not the repo.
- Duration: default and training length 8 s; other lengths "could also work" with quality loss as they deviate.
- Output: 16 kHz or 44.1 kHz (from the variant names). Output file type of the demo is .flac, and an .mp4 with the sound muxed in.
- Hardware: "around 6GB of GPU memory (in 16-bit mode)". Speed is not stated. Torch >= 2.5.1, Python 3.9+. **README says tested on Ubuntu only**; Windows is not claimed, and nothing here shows it works.
- Packaging: `pyproject.toml` (hatchling, name `mmaudio`, 1.0.0) with torch>=2.5.1, torchcodec, open_clip_torch>=2.29, timm, torchdiffeq, hydra-core, av>=14, numpy<2.1 and gradio<6. Install is `pip install -e .` from a clone; PyPI is not documented (not checked). A `git+https://github.com/hkchengrex/MMAudio` requirement is likely to work with uv but is unverified.
- Weights download themselves on first use (GitHub release and Hugging Face). That is a Python-side download the app's sha256-checked installer does not see.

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
4. **No MMAudio extension repo or catalog entry** (`extensions.json`, `extensions.external.json`, `frontend/public/about-library/` has no `mmaudio.json`). Searching for an `rsxdalv` MMAudio extension found none (not confirmed against the GitHub org itself).
5. **Python extension weights download** is outside the app's sha256 installer (section 2).
6. **No Windows evidence** for MMAudio (README: Ubuntu only).

## 6. Next steps

Order by effort; none is commercial-safe.

1. **Decide the product line first (Rob):** the weights are non-commercial, so MMAudio and ControlFoley belong in the same bucket as the other CC BY-NC models (musicgen, f5_tts, seamless_m4t). Offer them behind the same notice, not in a default or "recommended" slot.
2. **Cheapest to try, text only:** a `tts_webui_extension.mmaudio` extension (new repo, copy the layout of `rsxdalv/tts_webui_extension.stable_audio`): wrap `mmaudio.eval_utils` `generate()`, text and optional video file, variant picker (`large_44k_v2` default, `small_16k` for low VRAM), 8 s default, seed, steps, CFG, negative prompt; add to `extensions.json` (`extension_class` `audio-music-generation`, license `CC BY-NC 4.0` for the weights) and an About page `frontend/public/about-library/mmaudio.json` in the format of `stable-audio.json`. First task inside the work: a Windows install check in a throwaway uv venv (torch + torchcodec + av + open_clip), and read the licenses of Synchformer, Make-An-Audio 2's BigVGAN and the OpenCLIP model it fetches.
3. **Video path (real use case):** add a `video` file input to whichever page runs it (a Gradio-style file input already renders through `zero-gradio/Renderer.tsx` if the extension exposes it), and mux the sound back with `av`/ffmpeg. A DAW video track is a separate, larger item and not needed for a first version.
4. **Alternative with no Python:** finish audio.cpp package C (per-model task, request fields) and add `video_file` to the `sfx` request in `core/internal/platform/audiocpp/handler.go`, then ControlFoley becomes installable (about 12 GB download; one model at a time). Worth doing only if package C is done for ASR or music anyway. Check `docs/models/controlfoley.md` in audio.cpp for how video frames are decoded (frame rate, size) before wiring it; I did not read it.
5. Do not spend effort on ONNX or a GGUF conversion of MMAudio itself: no one has published one, and the licence would stop at non-commercial anyway.

## 7. Open facts to confirm before building

- Parameter counts, speed, and exact size of the CLIP and 44.1 kHz vocoder downloads (not stated).
- Licenses of Synchformer, Make-An-Audio 2 BigVGAN, the VAEs and the OpenCLIP model.
- Whether MMAudio runs on Windows (and on CPU: not documented).
- Whether ControlFoley reuses MMAudio weights (read arXiv 2604.15086), and its output sample rate.
- PyPI packaging of `mmaudio` (not checked).

## 8. Sources

- MMAudio README: https://raw.githubusercontent.com/hkchengrex/MMAudio/main/README.md
- MMAudio LICENSE (MIT, Sony Research): https://raw.githubusercontent.com/hkchengrex/MMAudio/main/LICENSE
- MMAudio model list and component files: https://raw.githubusercontent.com/hkchengrex/MMAudio/main/docs/MODELS.md
- MMAudio pyproject: https://raw.githubusercontent.com/hkchengrex/MMAudio/main/pyproject.toml
- HF model card: https://huggingface.co/hkchengrex/MMAudio (raw card: https://huggingface.co/hkchengrex/MMAudio/raw/main/README.md); file tree: https://huggingface.co/hkchengrex/MMAudio/tree/main
- Paper: https://arxiv.org/abs/2412.15322
- ControlFoley weights card: https://huggingface.co/YJX-Xiaomi/ControlFoley
- ControlFoley code and LICENSE (Apache 2.0): https://github.com/xiaomi-research/controlfoley
- ControlFoley project page: https://yjx-research.github.io/ControlFoley/
- ControlFoley paper: https://arxiv.org/abs/2604.15086
- audio.cpp ControlFoley spec (v0.9.6): https://raw.githubusercontent.com/0xShug0/audio.cpp/v0.9.6/model_specs/controlfoley.json
- ComfyUI wrapper (not a route for us): https://github.com/kijai/ComfyUI-MMAudio
- Repo files read: `core/internal/platform/audiocpp/modelsearch/catalog.json`, `core/internal/platform/audiocpp/models.generated.json`, `core/internal/platform/audiocpp/*.go`, `core/internal/platform/onnx/modelcatalog/tasks.go`, `extensions.json`, `documentation/core-rewrite/AUDIOCPP-ROOT.md`, `DAW-PLAN.md`, `ABOUT-FINDINGS.md`, `frontend/src/zero-gradio/Renderer.tsx`
