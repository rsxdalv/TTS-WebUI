# Stable Audio 3 (small-sfx, small-music, medium): can we integrate it?

**Verdict: integrated through audio.cpp (CPU or Vulkan, GGUF, no Hugging Face login).** Small SFX, Small Music and Medium are offered; Small SFX was installed
and generated from the app's Stable Audio 3 page on 2026-12-09. The Python route is possible but second best (gated weights, new dependency set). ONNX is not possible with the
runtime we have. License: **conditional commercial use** (free under USD 1M yearly revenue, registration and a visible "Powered by Stability AI"),
not the plain "Yes" of the pasted table.

Researched 2026-12-06 (sections 1-3 and the published footprint numbers); wired in `85672c96` and the audio.cpp studio pages; real runs 2026-12-06 and 2026-12-09.

## 1. License (as of today)

| Part | License | Source |
|---|---|---|
| Code `Stability-AI/stable-audio-3` | MIT (file `LICENSE`, "Copyright (c) 2026 Stability AI") | [LICENSE](https://raw.githubusercontent.com/Stability-AI/stable-audio-3/main/LICENSE) |
| Weights (small-sfx, small-music, medium) | Stability AI Community License. The Hugging Face API reports `license: other`, `license_name: stable-audio-community`, `license_link: LICENSE.md` | [HF API, small-sfx](https://huggingface.co/api/models/stabilityai/stable-audio-3-small-sfx) |
| Text encoder inside the repo (`t5gemma-b-b-ul2/`, file `LICENSE_GEMMA.md`) | Google Gemma Terms of Use, on top of the above | HF file list (same API call); audio.cpp's note below |
| Large (2.7B) | not downloadable: API or enterprise license only | [GitHub README](https://github.com/Stability-AI/stable-audio-3) |

What the Community License says (read from the 2024-07-05 text; the SA3 repo's own `LICENSE.md` is behind the gate and returned 401 to us, so
the SA3 copy may be a newer revision: confirm it when someone accepts the gate):

- Free for research and non-commercial use at any revenue; commercial use free **while you and your affiliates generate under USD 1,000,000 yearly
  revenue**, counted "regardless of whether that revenue is generated directly or indirectly from the Stability AI Materials".
- Commercial use requires registering at https://stability.ai/community-license. Above the threshold the license ends and an enterprise license
  (https://stability.ai/enterprise) must be requested, at Stability's sole discretion.
- When you give the model (or a product that uses it) to a third party: give them the license, keep the notice "This Stability AI Model is licensed
  under the Stability AI Community License, Copyright Stability AI Ltd. All Rights Reserved" in a `Notice` file, and **prominently display "Powered by
  Stability AI"** on a related website, UI, about page or docs.
- Outputs belong to you "to the extent permitted by applicable law"; use must follow Stability's Acceptable Use Policy. Fine-tunes and LoRAs are Derivative Works under the same license.

Source of the license text: [Wind River copy of the 2024 text](https://open.windriver.com/info/uni-license-list/licenses/stability-ai-community-2024.html);
Stability's summary page [stability.ai/license](https://stability.ai/license). The audio.cpp project's own summary for this family (its `docs/model_licenses.md`,
dated 2026-09-21): "Free while the yearly revenue of you and your affiliates stays under USD 1M; above that an enterprise license is needed. Register commercial use
with Stability AI, and display 'Powered by Stability AI'. The Gemma text encoder falls under the Gemma Terms of Use."
([file](https://raw.githubusercontent.com/0xShug0/audio.cpp/v0.9.6/docs/model_licenses.md)). Our catalog already carries this as
`license: Stability AI Community License`, `commercial_use: Conditional`, tag `commercial-conditional`.

Reading for this app (not legal advice): a user who downloads the weights and runs them is the licensee; they carry the registration and revenue
conditions. If the app ever **bundles or redistributes** the weights, or presents the model as part of the product, it must ship the license and
Notice and show "Powered by Stability AI". Cheap, safe default: show the license link, the tag and that line on the model card and on the page that
generates with it.

## 2. Weights: availability, size, gating

| Package (audio.cpp id) | Files | Size | Where | Gated? |
|---|---|---|---|---|
| `stable_audio_3_small_sfx_q8_0` | 1 GGUF | 1605 MB | `audio-cpp/audio.cpp-gguf`, folder `Stable-Audio-3-Small-SFX-GGUF/` | **no** (API: `gated: false`) |
| `stable_audio_3_small_sfx_f16` | 1 GGUF | 2249 MB | same | no |
| `stable_audio_3_small_music_q8_0` / `_f16` | 1 GGUF | 1605 / 2249 MB | same repo, `Stable-Audio-3-Small-Music-GGUF/` | no |
| `stable_audio_3_medium_q8_0` (family default) / `_f16` | 1 GGUF | 3416 / 5564 MB | same repo, `Stable-Audio-3-Medium-GGUF/` | no |
| `stable_audio_3_*_safetensors` (3 variants) | `model.safetensors` + `model_config.json` (+ T5Gemma folder upstream) | 2.2 GB small; 9.2 GB medium | `stabilityai/stable-audio-3-small-sfx` etc. | **yes, `gated: auto`** (HF login and clicking accept) |

(Sizes and ids: `core/internal/platform/audiocpp/modelsearch/catalog.json`, family `stable_audio`, line ~15126; ungated check: HF API call for
`audio-cpp/audio.cpp-gguf`, which lists the six GGUF files above.) The official repos are `gated: auto`, `license: other`, created 2026-05-17. One
GGUF holds everything for a package in audio.cpp's layout (the platform needs only `GGUF`); that the text encoder is inside it is **inferred from the
size, not checked** (arithmetic in the Footprint section).

Hardware, from the upstream README (H200 and Mac numbers, so **not** a Windows CPU figure): small 433M parameters, up to 120 s, "CPU, no GPU required",
peak VRAM 1.7-2.4 GB; medium 1.4B, up to 380 s, **CUDA only, needs Flash Attention 2** upstream. Output is stereo 44.1 kHz. (A press report says 459M for small; the
README says 433M.) Small SFX is **text to audio only** in audio.cpp (`capabilities.sfx = prompt_generation`); init-audio and inpainting are listed for Small Music
and Medium (`audio_input_kind`, `inpaint_mask_*`), not for the SFX package.

## 3. Fit per engine in this app

| Engine / backend | Fit | Why (verified) |
|---|---|---|
| **audio.cpp** (platform `audiocpp`, v0.9.6, GGML, `cpu` or `vulkan` row) | **Best. Works.** Small SFX Q8 1.6 GB runs without a GPU by design; Medium may use Vulkan | `stable_audio` is a supported family (`status: supported`, tasks `music`, `sfx`, `edit`, `runtime.tags: gguf`). Its docs: `--task gen --family stable_audio`, small-sfx example with `--duration-seconds 8`. Our platform runs it (section 4) |
| **ONNX platform** (`platforms/onnx`) | **No** | `core/internal/platform/onnx/doc.go`: the platform runs `sherpa-onnx-offline-tts`, one child per clip, CPU, TTS models only. `modelcatalog/tasks.go` has an `audio-gen` label, but that is only a filter name for the list. An SA3 ONNX bundle exists ([SeasonEngine/stable-audio-3-onnx](https://huggingface.co/SeasonEngine/stable-audio-3-onnx)) but it is for the .NET library SeasonAudio (T5Gemma tokenizer, DiT, sampler and decoder in their code), which sherpa cannot run |
| **Python extension via uv** | **Possible, not recommended first** | `Stability-AI/stable-audio-3` is MIT, `python>=3.10`, `torch==2.7.1`, `transformers>=5.8.0`, installs with `uv sync`; small runs on CPU, medium needs CUDA + flash-attn (not in its lockfile). The existing `tts_webui_extension.stable_audio` (0.2.0) pins a fork of `stable-audio-tools` 0.0.23, `protobuf==4.25.3`, `setuptools<70`: it is an Open 1.0 package and its dependency set very likely clashes with `transformers>=5.8` (clash not tested). SA3 needs a **new** extension (`tts_webui_extension.stable_audio_3`) and a new Gradio endpoint; today's `stableAudioGenerate` in `core/react_ui_backend/gradio.go:835` calls `/stable_audio_generate` with stable-audio-tools' arguments (`init_audio`, `prompt`, ...). Weights need an HF token and accepting the gate; no stable-audio venv exists under `.venvs/` today |
| sa3.cpp (third party GGML port, [betweentwomidnights/sa3.cpp](https://github.com/betweentwomidnights/sa3.cpp)) | Not needed | Same job as audio.cpp with a second runtime and a multi-file layout (DiT, SAME, conditioner, plus a shared T5Gemma GGUF). Mentioned only because [thepatch/stable-audio-3-small-sfx-GGUF](https://huggingface.co/thepatch/stable-audio-3-small-sfx-GGUF) shows smaller quants (Q4_K_M 374 MB total) |
| MLX / CoreML | n/a | Mac-only; this app is Windows x64 |

## Footprint (disk, memory, speed, and what fits a GTX 1070 8 GB)

Researched 2026-12-06 from file listings and published benchmarks only; nothing downloaded or run. Sizes are decimal GB (the catalog's `size_mb` is MiB).
**Published** = a number someone measured and wrote down; **estimate** = mine; **not stated** = no source.

### Disk

| Variant | audio.cpp GGUF Q8_0 | audio.cpp GGUF F16 | Python weights (`model.safetensors`) | Whole official repo (with T5Gemma) |
|---|---|---|---|---|
| Small SFX | 1.68 GB | 2.36 GB | 2.27 GB | 3.49 GB |
| Small Music | 1.68 GB | 2.36 GB | 2.27 GB | 3.49 GB |
| Medium | 3.58 GB | 5.83 GB | 9.22 GB | 10.45 GB |

Sources: GGUF byte sizes from `modelsearch/catalog.json` (the six files of `audio-cpp/audio.cpp-gguf`); safetensors and repo totals summed from the Hugging Face file
listing of each official repo (`/api/models/<repo>/tree/main?recursive=true`, readable without a login even though the files are gated). The Python route also
needs the **T5Gemma encoder** from the same repo: `t5gemma-b-b-ul2/model.safetensors` 1.18 GB + `tokenizer.json` 34 MB (about 1.22 GB, identical for all three models, so
small = 2.27 + 1.22 = 3.49 GB and medium = 9.22 + 1.22 = 10.45 GB including small config files). The audio.cpp GGUF is one file; whether it contains the encoder is not
stated, but the arithmetic says yes: sa3.cpp's separate DiT + autoencoder is 1084 MB at F16 and 581 MB at Q8, so audio.cpp's 2.36 / 1.68 GB leaves about 1.3 / 1.1 GB, the
size of a T5Gemma (estimate, not verified). Other quants exist only in the third-party sa3.cpp layout (small-sfx Q4_K_M 374 MB + the shared encoder; not offered by audio.cpp).
For comparison, Stable Audio Open 1.0 needs 4.85 GB (`model.safetensors`) of a 15.7 GB repo, Open Small 1.68 GB of a 6.44 GB repo
(`documentation/archive/core-rewrite/sfx-research/stable-audio-open-1.md`).

### Memory

| Route | Small SFX / Music | Medium | Source |
|---|---|---|---|
| PyTorch reference code, peak VRAM (H200, unchunked decode) | 1.69 GB at 5 s, 1.89 GB at 30 s, 2.40 GB at 120 s | 5.07 GB at 5 s, 5.49 GB at 30 s, 6.49 GB at 120 s, 6.52 GB at 380 s (chunked decode: ~5.14 GB at 120 s) | **published**, [README](https://github.com/Stability-AI/stable-audio-3) |
| audio.cpp (GGUF, CPU / Vulkan / CUDA) | not stated (audio.cpp's [Q8 report](https://raw.githubusercontent.com/0xShug0/audio.cpp/v0.9.6/docs/reports/gguf_q8_performance.md) and `stable_audio` spec have no memory or speed figure; the spec's session options `mem_saver` and `weight_type` exist) | not stated | spec, docs |
| sa3.cpp (third-party GGML port, same weights) | f16 model set fits easily; a 12 s small-sfx clip took ~1.7 s on an RTX 5070 laptop (8 GB) | all three nets at f16 ≈ 5.7 GB vs 10.3 GB at f32 (F32 on 8 GB thrashes: 41 s vs 7 s); with "early free" (default) peak ≈ 3.0 GB at 20 s (f16) and ≈ 6 GB at a 120 s decode; q4_k_m ≈ 1.3 GB at 20 s | **published**, [BENCHMARKS.md](https://raw.githubusercontent.com/betweentwomidnights/sa3.cpp/main/docs/BENCHMARKS.md), [GGUF card](https://huggingface.co/thepatch/stable-audio-3-small-sfx-GGUF) |
| System RAM, audio.cpp CPU backend | about the file size plus working buffers: ~2-3 GB for Q8 (estimate) | ~4-6 GB for Q8 (estimate) | mine |

### Speed (RTF = compute seconds per second of audio; lower is faster; 1.0 = real time)

| Hardware / runtime | Model, length | Time | RTF | Status |
|---|---|---|---|---|
| H200, PyTorch | small, 5 / 30 / 120 s | 0.41 / 0.46 / 0.45 s | 0.082 / 0.015 / 0.004 | published (README) |
| H200, PyTorch | medium, 5 / 30 / 120 / 380 s | 0.60 / 0.65 / 0.78 / 1.31 s | 0.12 / 0.022 / 0.0065 / 0.0034 | published (README) |
| Mac, CPU only (CoreML DiT + TFLite decoder; chip not stated) | small, 5 / 30 / 120 s | 0.70 / 1.72 / 5.92 s | 0.14 / 0.057 / 0.049 | published (README), not a Windows figure |
| RTX 5070 laptop 8 GB, sa3.cpp CUDA, f16, 8 steps (includes ~2-3 s model load) | medium, 12 / 30 / 60 / 120 s | 3.6 / 4.4 / 6.0 / 9.1 s | 0.30 / 0.15 / 0.10 / 0.076 | published (BENCHMARKS.md) |
| same, small-sfx f16 | 12 s | ~1.7 s | ~0.14 | published (GGUF card) |
| Core Ultra 9 275HX (24 threads), sa3.cpp CPU, small-music f16, **4 steps** | 5 s; 60 s | 2.86 s; 9.4 s | 0.57; 0.16 | published (BENCHMARKS.md); 8 threads: 3.90 s for 5 s (RTF 0.78); default threads: 25.6 s for 60 s |
| audio.cpp, Vulkan GTX 1070, small-sfx Q8 | 3-6 s | 0.9-1.9 s warm | 0.29-0.37 | **verified** (see "Verified" below) |
| audio.cpp, CPU i5-4690K 4 threads | 4 s | 10.9 s warm | 2.7 | **verified** |

The sa3.cpp CPU note matters: its small-music CPU speed needs AVX2/FMA-class code (generic x64/SSE builds were 6-13x slower in its tests); our audio.cpp CPU build's
instruction set was not checked.

### Does it fit a GTX 1070 (Pascal, sm_61, 8 GB, no tensor cores, no FlashAttention)?

| Variant / route | Fits? | Why | Speed estimate (mine, unverified) |
|---|---|---|---|
| Small SFX or Music, audio.cpp Q8 or F16, **Vulkan** | **Yes** | 1.7-2.4 GB of weights; reference peak 1.7-2.4 GB at up to 120 s | a 4-8 s SFX clip in seconds to a few tens of seconds; RTF likely 0.3-1 |
| Small SFX or Music, audio.cpp, **CPU** | **Yes** (designed for it) | no VRAM needed; RAM ~2-3 GB | RTF around 1 or worse for a 5 s clip at 8 steps on a mid-range CPU (the 275HX row above is a fast chip at 4 steps); fine for 3-8 s SFX |
| Medium, audio.cpp Q8, Vulkan | **Probably** | 3.6 GB weights; sa3.cpp peaks ~3 GB at 20 s and ~6 GB at a 120 s decode with early free; the 1070 has 8 GB | RTF maybe 0.5-2 (Pascal has no tensor cores and slow fp16: prefer Q8); lengths above ~60 s risk the memory limit |
| Medium, audio.cpp F16 (5.8 GB file) | **Marginal** | weights alone take 5.8 GB of 8 GB | slow; not recommended |
| Python reference code, Small | Probably (PyTorch peak 2.4 GB), **not verified**: needs a torch 2.7.1 build that still supports sm_61 | | CPU fallback works per the README |
| Python reference code, **Medium** | **No** | the README says Medium requires FlashAttention 2, and FlashAttention-2's own README supports only Ampere, Ada or Hopper GPUs ([README](https://raw.githubusercontent.com/Dao-AILab/flash-attention/main/README.md)); the 1070 is Pascal | n/a |

Bottom line for Rob's box: **Small SFX Q8 (1.68 GB) on Vulkan, through audio.cpp.** It fits with room to spare (measured speed in "Verified" below; the estimates in the table above were written before that run). Medium is a maybe via audio.cpp Vulkan Q8 and a no via Python.

## Verified: a real run of Small SFX Q8 (2026-12-06, branch `epic/sfx`, commit `85672c96`)

Machine: Rob's box, GTX 1070 8 GB (Pascal, Vulkan, `fp16: 0`, no matrix cores), i5-4690K (4 cores). audio.cpp v0.9.6, the platform's Vulkan row. Installed through the app's own path
(`Platform.Create` for `audiocpp_stable_audio_3_small_sfx_q8_0`, sha256 checked), then generated with `Server.Speak` (the code the page's route uses). **Nothing in the platform code or page had to be fixed.**

| Question | Answer (verified) |
|---|---|
| Install | 1605 MB, checksum matched. **36 min** here (download about 0.7-1 MB/s; a first attempt killed by my own 25-minute timeout at 65% did not resume: the `.part` file restarted from 0%). Plan for a slow download; the app has no resume for a part file |
| `server.json` task | `"task": "gen"` with `"family": "stable_audio"` is accepted; the server loaded the model lazily on the first request |
| Answer of `POST /v1/tasks/run` | JSON with a top-level `"audio"` = Base64 WAV (`{"audio":"UklGR..."}`); the platform's parser took it as written. Not a raw WAV |
| Options | `duration_sec`, `seed`, `num_inference_steps` accepted through `request.options` (checked by the platform against the spec first). Same seed + prompt gave identical audio (same peak and RMS) |
| Audio | PCM 16-bit, **44.1 kHz, stereo**, exact requested length (4.00 s, 6.00 s, 3.00 s), not silent: peak 0.46 / 0.67 / 1.00, RMS 0.019 / 0.067 / 0.055 (the 3 s clip at 4 steps reaches full scale: possible clipping, not listened to) |

Speed (wall time of the whole request; RTF = seconds taken per second of audio):

| Backend | Clip | Time | RTF |
|---|---|---|---|
| **Vulkan (GTX 1070)**, cold (first request, includes model load) | 4 s, 8 steps | 6.73 s | 1.68 |
| Vulkan, warm | 4 s, 8 steps | 1.47 s | **0.37** |
| Vulkan, warm | 6 s, 8 steps | 1.85 s | **0.31** |
| Vulkan, warm | 3 s, 4 steps | 0.87 s | 0.29 |
| **CPU, 4 threads** (i5-4690K) | 4 s, 8 steps | 13.7 s cold, 10.9 s warm | 3.4 cold, **2.7** warm |
| CPU, 2 threads | 4 s, 8 steps | 20.7 s cold, 19.2 s warm | 5.2 cold, **4.8** warm |

Notes: (1) The GPU is about 7x faster than the CPU here, so for this model on this box **Vulkan is the right default**, and it beats the earlier estimate (0.3-1) at its best end. (2) The platform
writes `threads = NumCPU/2` clamped to 2..8 (`server.go`), i.e. **2 on this 4-core CPU**; 4 threads was 1.75x faster on CPU. A CPU row would want more threads for
generation models. (3) Peak VRAM and RAM were not measured (no counter was read); the file is 1.6 GB and a 1070 has 8 GB. (4) Small Music and Medium were not run (same family, same options, same code path:
`stable_audio` spec; Medium Q8 is 3.6 GB, skipped on purpose). (5) The page was run later, below.
The model stays installed in `platforms/audiocpp/models/stable_audio_3_small_sfx_q8_0/` (1.6 GB) so nobody has to download it again.

**Through the page (2026-12-09, `/audiocpp-ui/stable_audio` on the running dev app, Vulkan):** the page selected the installed Small SFX variant, the "Glass breaking" sound board entry
set a 3 s length, Generate sent `POST /api/go-data/audiocpp/speech` (200), the player showed the 3 s waveform and History saved the WAV (44.1 kHz stereo, 3.0 s, peak 1.00, RMS 0.095;
full scale again, possible clipping, not listened to). The player draws only once it is scrolled into view. Nothing on this path needed a fix.

## 4. What is in the repo

- `models.generated.json` offers `stable_audio_3_small_sfx_q8_0` (task `sfx`), `stable_audio_3_small_music_q8_0` and `stable_audio_3_medium_q8_0` (task `music`).
- The platform writes the server task per model (`serverTask()`, `gen` for sfx and music), runs them through `POST /v1/tasks/run` (`gen.go`), and checks request options against the spec.
- Pages: the studio `/audiocpp-ui/stable_audio` (`frontend/src/audiocpp-ui/families/stable_audio.tsx`) and the generic `/audiocpp/<model>`. The studio says "Powered by Stability AI".
- About page: `frontend/public/about-library/stable-audio.json`, registered in `frontend/src/data/families.ts`; the audio.cpp group `stable-audio` equals the family id, so it links without an extra entry.

## 5. Open (none blocks use)

- **Source clips:** init audio and inpainting are not offered by the page ("What this page cannot do yet").
- **History** keeps prompt and model for a generation, not duration, seed or steps (the saved JSON of the 2026-12-09 run has none of them).
- **CPU threads:** `server.go` `config()` uses `NumCPU/2` (2..8) for the whole server, so 2 on this 4-core i5 without hyper-threading, where 4 was 1.75x faster. Left as it is: the setting is shared
  with every model, `NumCPU` counts logical processors (so half is about the physical cores on hyper-threaded CPUs), and only one CPU and one model were measured. Rob's row is Vulkan, where it matters little.
- **Gemma terms** (text encoder) are shown on the About page, not on the studio.
- Small Music and Medium have not been run. The studio marks generated models "not checked in this app" by design (`Verified: false` for every generated entry).
- A Python `stable_audio_3` extension stays optional (needs an HF token UI).

## 6. What was not verified

- The SA3 repo's own `LICENSE.md`, `NOTICE`, `LICENSE_GEMMA.md` and the official model cards (gated, 401). The license summary comes from the 2024 Community License text plus audio.cpp's and the GGUF mirrors' statements.
- Output quality by ear, peak VRAM and RAM, Small Music and Medium runs.
- The dependency clash between the old extension and `transformers>=5.8` (inferred from pins).

## Sources

- [Stability-AI/stable-audio-3 README](https://github.com/Stability-AI/stable-audio-3) (models, hardware table, MIT) and [pyproject.toml](https://raw.githubusercontent.com/Stability-AI/stable-audio-3/main/pyproject.toml), [LICENSE](https://raw.githubusercontent.com/Stability-AI/stable-audio-3/main/LICENSE)
- [Stability AI announcement](https://stability.ai/news-updates/meet-stable-audio-3-the-model-family-built-for-artistic-experimentation-with-open-weight-models); [technical report](https://arxiv.org/abs/2605.17991)
- Hugging Face API: [stabilityai/stable-audio-3-small-sfx](https://huggingface.co/api/models/stabilityai/stable-audio-3-small-sfx) (gated auto, license other, file list), [small-music](https://huggingface.co/api/models/stabilityai/stable-audio-3-small-music), [medium](https://huggingface.co/api/models/stabilityai/stable-audio-3-medium), [audio-cpp/audio.cpp-gguf](https://huggingface.co/api/models/audio-cpp/audio.cpp-gguf)
- [Stability AI Community License text (2024-07-05)](https://open.windriver.com/info/uni-license-list/licenses/stability-ai-community-2024.html), [stability.ai/license](https://stability.ai/license)
- audio.cpp v0.9.6: [stable_audio spec](https://raw.githubusercontent.com/0xShug0/audio.cpp/v0.9.6/model_specs/stable_audio.json), [docs/models/stable_audio.md](https://raw.githubusercontent.com/0xShug0/audio.cpp/v0.9.6/docs/models/stable_audio.md), [docs/music_generation.md](https://raw.githubusercontent.com/0xShug0/audio.cpp/v0.9.6/docs/music_generation.md), [server api.md](https://raw.githubusercontent.com/0xShug0/audio.cpp/v0.9.6/app/server/api.md), [docs/model_licenses.md](https://raw.githubusercontent.com/0xShug0/audio.cpp/v0.9.6/docs/model_licenses.md)
- Other runtimes: [thepatch/stable-audio-3-small-sfx-GGUF](https://huggingface.co/thepatch/stable-audio-3-small-sfx-GGUF) (sa3.cpp), [SeasonEngine/stable-audio-3-onnx](https://huggingface.co/SeasonEngine/stable-audio-3-onnx); extension: [tts_webui_extension.stable_audio pyproject](https://raw.githubusercontent.com/rsxdalv/tts_webui_extension.stable_audio/main/pyproject.toml)
- Repo: `core/internal/platform/audiocpp/{server.go,generated.go,models.go,modelsearch/catalog.json,models.generated.json}`, `core/internal/platform/onnx/doc.go`, `core/internal/platform/onnx/modelcatalog/tasks.go`, `core/react_ui_backend/gradio.go`, `extensions.json`, `documentation/archive/core-rewrite/AUDIOCPP-ROOT.md`
