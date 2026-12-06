# MOSS-SoundEffect v2: can we integrate it, and where

**Verdict: integrate with work.** License is clean (Apache-2.0, commercial use fine) and the model is already in our audio.cpp catalog and
downloadable. What is missing is in our own code: the audio.cpp platform only runs the `tts` task, so no sfx model can be installed or run today.
That is the generic "non-TTS tasks" package (C in `AUDIOCPP-ROOT.md`), not anything specific to this model. A Python-extension route is possible
but worse (Python 3.12, torch 2.9, CUDA-oriented, `torch.compile`/Triton) and not needed. No ONNX route exists.

Checked 2026-12-06 (footprint added the same day; real run added 2026-12-07, see Verified). Nothing was built, installed or downloaded; only HTTP reads of public pages and APIs.

## What it is

- OpenMOSS / MOSS AI text-to-sound-effects model, **v2.0**, created on Hugging Face 2026-05-25 (card last modified 2026-11-28). English and Chinese prompts.
- Architecture: Qwen3-1.7B text encoder + 1.3B Diffusion Transformer (flow matching) + DAC VAE (`vae_128d_48k`). **Mono, 48 kHz**, up to **30 s**
  (the DiT always runs on a 30 s latent window; shorter requests only shorten the decoder work).
- v1 was a different architecture (`MossTTSDelay`, discrete tokens, repo `OpenMOSS-Team/MOSS-SoundEffect`); v2.0 replaces it. Do not mix them up:
  `OpenMOSS-Team/MOSS-SoundEffect` is v1, `OpenMOSS-Team/MOSS-SoundEffect-v2.0` is v2 (the id `...-v2` without `.0` does not exist).
- Output covers environments, urban scenes, creatures, human actions, short music-like clips. Training data is not described on the card.

## License

| Piece | License | Source |
|---|---|---|
| Weights `OpenMOSS-Team/MOSS-SoundEffect-v2.0` | **Apache-2.0** (card metadata `license: apache-2.0`, not gated) | HF API / card |
| Code `OpenMOSS/MOSS-TTS` (`moss_soundeffect_v2/`) | **Apache-2.0** (GitHub license API) | GitHub |
| Text encoder base `Qwen/Qwen3-1.7B` | Apache-2.0 (card lists it as `base_model`, fine-tuned copy ships inside the repo) | HF card |
| DAC VAE | shipped inside the same repo and covered by its Apache-2.0 declaration; audio.cpp's doc says "the upstream repository and checkpoint are distributed under Apache-2.0" | audio.cpp `docs/models/moss_soundeffect.md` |
| GGUF repack `audio-cpp/audio.cpp-gguf` | HF metadata says `license: other` for the whole repo (one repo holds ~100 models' conversions); not gated. The conversion's own terms follow the upstream model | HF API |

Commercial use: allowed under Apache-2.0 (keep the license/notice; no revenue threshold, no attribution banner, unlike Stable Audio's Community License).
**Not verified:** I did not read a separate LICENSE file in the HF repo or the training-data terms (the card gives none); the claim rests on the card
metadata, the GitHub license, and audio.cpp's note.

**Repo gap on this:** our catalog tags the family `commercial-unknown` (`core/internal/platform/audiocpp/modelsearch/catalog.json`, family
`moss_soundeffect`, ~line 8890) because audio.cpp's `docs/model_licenses.md` at v0.9.6 has **no row** for `moss_soundeffect` (it has rows for the other MOSS
families: all Apache-2.0, "Yes" commercial). Our generator reads that file, so the tag is an artifact of a missing row, not a real unknown. Fix = a licence
override in the generator (or wait for audio.cpp to add the row) so the UI does not hide it behind a "commercial unknown" filter.

## Weights

| Package | Size | In catalog | Offered |
|---|---|---|---|
| `moss_soundeffect_q8_0` (`moss-soundeffect-v2-q8_0.gguf`) | 3,815 MB (4,001,175,520 B), sha256 present | yes | **yes** (default) |
| `moss_soundeffect_bf16` | 6,320 MB, sha256 present | yes | no ("variant of the family's default") |
| Upstream repo (diffusers layout: `text_encoder` 2 shards, `transformer`, `vae`) | 10,710 MiB (10.46 GiB), see Footprint | n/a | n/a |

Single GGUF holds text encoder, DiT, DAC decoder, tokenizer and config. Repo `audio-cpp/audio.cpp-gguf`, not gated, so no token needed. Also community
conversions exist (MLX `mlx-community/MOSS-SoundEffect-v2.0-bf16`/`-4bit`, `ilintar/moss-soundeffect-gguf`), irrelevant to us.

## Fit per engine

| Engine | Fit | Detail |
|---|---|---|
| **audio.cpp (GGUF)** | **Best.** Family `moss_soundeffect`, status `supported`, task `sfx`, mode `offline`, languages en/zh | Runs through `audiocpp_cli --task gen --family moss_soundeffect`; for the server the generic `POST /v1/tasks/run` takes `{"model": id, "request": {"text", "duration_sec", ...}}`. Backends in audio.cpp: CPU, CUDA, Vulkan, Metal (and HIP, WebGPU, SYCL); the model doc has specific CUDA (BF16 FP16 projection path) and Vulkan (BF16 matrix cores need a recent `glslc`) notes. No Python. |
| ONNX platform (`platforms/onnx`) | No | No ONNX export exists; the model is a flow-matching DiT with a custom DAC decoder. Not worth an export. |
| Python extension via uv | Possible, not recommended | Upstream needs its own env: Python 3.12, `numpy==1.26`, `transformers==4.57`, `torch==2.9`, cu128 wheel index, `MossSoundEffectPipeline` (repo `OpenMOSS/MOSS-TTS/moss_soundeffect_v2`, not on PyPI), `torch.compile` + Triton CUDA graphs on first call (minutes; `TORCHDYNAMO_DISABLE=1` workaround; Triton is awkward on Windows). Card examples are CUDA/bf16 only. A `tts_webui_extension.moss_soundeffect` would be a large venv with heavy deps for a model audio.cpp already runs natively. |

### Request options (audio.cpp spec `model_specs/moss_soundeffect.json`, v0.9.6)

`duration_sec` (0.1 to 30, default 10), `num_steps` (default 100), `guidance_scale` (4), `sigma_shift` (5), `seed` (0), `negative_prompt`,
`append_duration_suffix` (true). Session options: `weight_type`, `fused_epilogues`, `attention` (`auto|flash|eager`). Text limit 512 tokens.
All of these are exposed in the spec, so a page can be generated from the spec's `options.request` rather than hardcoded.

### Speed caveat for Rob's machine

The dev box has an NVIDIA GTX 1070 (Pascal, no tensor cores) and our platform config selects only `cpu` or `vulkan` (`Platform.config`,
`core/internal/platform/audiocpp/server.go` ~line 163: `backend := "cpu"`, `vulkan` if the row is Vulkan). 100 Euler steps with CFG (two DiT passes per step) on a
1.3B DiT is slow on CPU; Vulkan on Pascal has no BF16 matrix-core path. No timing was measured (research only), so expect "works, slow" and lower `num_steps`
(the option exists) for previews. Do not promise the "CPU or low-end GPU" line from the table for this model: that line fits Stable Audio 3 small-sfx, not this
1.3B DiT.

## Footprint

Sizes are the sums of the Hugging Face file listings (`/api/models/<repo>/tree/main?recursive=true`, LFS sizes), read 2026-12-06, nothing downloaded.
GiB = 2^30 bytes. The catalog's `size_mb` is MiB (3815 = 3.73 GiB).

### Disk

| What | Bytes | GiB | Note |
|---|---:|---:|---|
| GGUF `moss-soundeffect-v2-q8_0.gguf` (offered default) | 4,001,175,520 | 3.73 | Q8_0 matrices, F16 embeddings, F32 DAC decoder. One file: text encoder + DiT + decoder + tokenizer |
| GGUF `moss-soundeffect-v2-bf16.gguf` | 6,627,551,200 | 6.17 | BF16 matrices, F32 decoder |
| Upstream `OpenMOSS-Team/MOSS-SoundEffect-v2.0` (all files) | 11,230,170,555 | 10.46 | `transformer` 5,664,274,560 (about 1.4B params at fp32), `text_encoder` 4,063,515,592 (two shards), `vae/vae_128d_48k.pth` 1,486,465,965 (encoder too; the GGUF keeps only the decoder), tokenizer 15,881,072, small configs |
| The whole GGUF repo `audio-cpp/audio.cpp-gguf` | not summed | n/a | one repo for about 100 models; the installer fetches only the one file, so ignore it |

Disk for the app is the GGUF only: **3.73 GiB (Q8_0)**. The upstream repo is only needed to convert or to run the Python pipeline.

### Memory and speed

| Item | Value | Status |
|---|---|---|
| Peak VRAM, audio.cpp Q8_0, CUDA, 10 s, 100 steps | **8,853 MiB** (8.65 GiB) | **published** (GGUF repo README, RTX 5090, observed process memory, so it includes the CUDA context) |
| Peak VRAM, audio.cpp BF16 | **11,347 MiB** (11.08 GiB) | published (same test) |
| Peak VRAM, official Python BF16 eager | 18,586 MiB (18.15 GiB) | published (same test) |
| RTF (seconds of compute per second of audio; lower is faster), 10 s clip, 100 steps, guidance 4 | audio.cpp **Q8_0 0.849**, BF16 0.999, Python BF16 0.692 | published (same test: RTX 5090, CUDA, 8 CPU threads, mean of two clips, after a short warmup) |
| System RAM needed | not stated | audio.cpp doc and card give no number |
| RTF on other hardware (CPU, Vulkan, older GPUs, Metal) | not stated | no published number |

How the 30 s window matters (from `docs/models/moss_soundeffect.md`): the DiT always denoises the trained **30 s latent window** and the result is cropped; only the
DAC decoder work shrinks for shorter clips. So cost is nearly flat in the requested duration. My arithmetic from the published point: a 10 s clip took about
8.5 s on the 5090, so the same denoising for a 30 s clip is about 0.28 RTF, and a 2 s clip still costs most of those 8.5 s (RTF of roughly 3 to 4). These are my
estimates from the published figure, not measured. `num_steps` is the main lever (compute is about linear in steps; 100 is the default, guidance above 1 runs a negative branch, so
`guidance_scale=1` should roughly halve the work: estimate, from the option's description "one disables the negative branch").

### Does it fit Rob's box (GTX 1070 8 GB, i5-4690K 4 cores, 23.9 GB RAM, read from the machine)

| Case | Fits? | Reasoning |
|---|---|---|
| Q8_0 fully on the GPU (CUDA) | **No, marginal.** | Published peak 8,853 MiB is above the card's 8,192 MiB; that figure is from a 5090 with a larger CUDA context and may shrink a little on a smaller card, but there is no margin, and Windows reserves VRAM for the desktop. Estimate: it would fail or spill. Also, our platform has no CUDA row (see `server.go` `config()`: `cpu` or `vulkan`). |
| BF16 on the GPU | **No.** | 11,347 MiB peak, plus the file is 6.17 GiB. |
| Q8_0 on Vulkan | **No for the same reason**; and Pascal has no tensor-core or BF16 path, which the model doc says the fast Vulkan BF16 projections rely on | not measured |
| Q8_0 on CPU | **Runs** (24 GB RAM; see Verified below) | **Verified: very slow.** 4 steps for a 3 s clip took 3 min 50 s end to end. At the default 100 steps this is roughly an hour or more per clip (extrapolation, not measured). |
| BF16 on CPU | Fits in RAM (6.17 GiB weights) | Slower than Q8_0 on this CPU (no BF16 instructions); estimate only. Do not offer it here. |

So on this machine MOSS-SoundEffect v2 is a "runs, but slowly" model: use Q8_0, few steps (say 20 to 30, quality not checked) and `guidance_scale=1` for drafts. It is a poor
fit for the "low-end hardware" use case; Stable Audio 3 small-sfx (433M, the table says CPU capable) is the better pick for that box. A real measurement is step 6 of the list below.

## Verified on Rob's box (2026-12-06/07, real run)

What ran: the app's own platform code on branch `epic/sfx` (commit `85672c96`), package `audiocpp_moss_soundeffect_q8_0`, in a scratch install root (a copy of the
installed audio.cpp v0.9.6 runtime with `platform.json` row set to `cpu`, so `server.json` says `backend: cpu`; Rob's own `platforms/audiocpp/models` untouched). The server
route was `POST /v1/tasks/run` with task `gen`, called through `ServerFor(root).Speak` from a throwaway test (not committed). Run under the shared lock (`sfx-run.lock`), nothing else
of mine running.

| Measure | Value | Status |
|---|---|---|
| Install | 3,815 MB file, sha256 matched the pin (`99feab80...63a1`) | **verified** |
| Server `task` name for sfx | `gen` (the platform writes it; the server loaded the model and answered) | **verified** |
| `/v1/tasks/run` answer | the platform's parser accepted it and returned a WAV | **verified** |
| Output format | **48,000 Hz, mono, 16-bit PCM**, 3.00 s, 288,044 bytes | **verified** |
| Audio level | peak 0.0157 (-36 dBFS), RMS 0.0011: not silent, but very quiet | **verified**; whether it is a dog bark or noise was not judged (4 steps is far below the default 100) |
| Time, 4 steps, guidance 1, 3 s clip, CPU, first call (includes model load) | **230 s** (3 m 50 s) | **verified** |
| RTF of that run | 230 / 3 = **76.8** (total, including load, not a steady-state figure) | **verified**, but load time is not separated |
| Per-step cost | not measured; if load were 30 s, about 50 s per step | estimate |
| 100 steps, guidance 4 (the defaults) | estimate: a bit over an hour with guidance 1 and about twice that with guidance 4 (the DiT always runs on the 30 s window, so clip length hardly matters) | **extrapolation, not run** |
| Peak RAM, GPU use | not measured | not stated |

Notes on the run:
- The runtime is the Vulkan build, and its log still lists the GTX 1070 as a Vulkan device even with `backend: cpu` ("audio.cpp is optimized for CUDA. The cpu server backend is intended
  for portability and testing"). I did not verify that no work went to the GPU; the time (about 1 min per step) points to CPU.
- The platform's own downloader ran at about 0.6 MB/s twice (35 % and 45 % in 40 min, my test's cap) while a plain `curl` to the same URL did about 2.9 MB/s; other sessions were
  downloading at the same time, so I do not call it a bug. The file was finished with resumable `curl` and then accepted by the platform's checksum check ("already there, checksum matches").
- Only the 4-step run was done; a 12-step run could not get the lock (held by another session's long download phase) and was dropped.
- No platform or page fix was needed: the sfx path of `85672c96` worked on the first real run.

**Verdict on hardware:** on a 4-core Haswell CPU (and a GTX 1070 not used) MOSS-SoundEffect v2 is unusable at its defaults and only a curiosity at a few steps (minutes for a 3 s clip of
unknown quality). The minimum for a good experience is a CUDA card with **at least 10 to 12 GB VRAM** (the published Q8_0 peak is 8.65 GiB on CUDA; a 12 GB card has margin), where the published RTF is about
0.85 at 10 s. For Rob's machine, use Stable Audio 3 small-sfx instead; keep this model for a bigger GPU.

## What is in the repo today (verified by reading code)

1. `modelsearch/catalog.json` has the family and both packages with sha256 and sizes (found, lines ~8870 to 8925). The searcher can list it with `task=sfx`.
2. `models.generated.json` has **zero** `moss_soundeffect` entries: it was generated with `-tasks tts` (see `AUDIOCPP-ROOT.md` section 3). So it is **not installable**
   from the app. (The only `sfx` text in that file is the experimental `minimax_h3` TTS-tagged family.)
3. `generated.go` turns each offered package into a `Model` (`Package: "audiocpp_<id>"`, `ID`, files, `Mode`, `Clone`...) with no task field.
4. `server.go` `config()` writes `"task": "tts"` for **every** model (line ~185) and the only synthesis routes call `/v1/audio/speech`
   (lines ~489, 587, 695). An sfx model written into `server.json` with `task: "tts"` would not run as sfx; also no code uses `/v1/tasks/run`.
5. `Model.SampleRate` is 0 ("read from the first clip's header"), so the 48 kHz mono output is not a problem in principle; mono 48 kHz needs no special handling in
   the wav path, but the page/DAW should be checked for non-24 kHz playback (not verified).
6. `AUDIOCPP-ROOT.md` section 8 names this exact gap: "the platform runs only `tts`; the other 14 task kinds are searchable but not installable" (package C).

## What is missing, in order

1. **Generator**: add a licence override for `moss_soundeffect` (Apache-2.0, commercial yes) or add the row upstream; regenerate with `-tasks tts,sfx` (or `-tasks sfx`) so the family lands in
   `models.generated.json`. Keep Rob's installed models (Kokoro, Piper, Pocket x2) untouched (`AUDIOCPP_REAL_KEEP=1` in tests).
2. **Platform task per model**: add `Task` to `Model` (from the family's first task, mapped: audio.cpp's config/CLI call the sfx route `gen`; the exact value for `server.json`
   `"task"` (`sfx` vs `gen`) is **not verified**, read `app/server/README.md` config section or try on a tiny model first) and use it in `config()` instead of the fixed `"tts"`.
3. **Run route**: a `GenerateSound`-style method posting `POST /v1/tasks/run` with `{model, request:{text, duration_sec, num_steps, guidance_scale, seed, negative_prompt}}`
   and decoding the returned audio. **Not verified**: the exact shape of the audio in the `/v1/tasks/run` result (read `app/server/api.md` result section; it has `artifacts` and `timing`).
4. **HTTP route and page**: a route in the Go server and a small "Sound effects" page (prompt, duration, steps, seed, negative prompt; options generated from the spec) and the "Send to DAW" path
   (DAW work is paused by Rob, ask before touching it; just keep the output a normal saved wav so the DAW can import it later).
5. **Install UX**: 3.8 GB download via the existing per-package installer (multi-GB is fine, no size limit; sha256 present). Do not download in tests (see `audiocpp-models-handoff`: XTTS was downloaded three times by mistake); use a fake small file or the mock server.
6. **Smoke test** once, by hand, on the real machine, to get a speed number on the GTX 1070 (Vulkan vs CPU) and confirm the sfx task name.

Steps 2 to 4 are shared with every other audio.cpp sfx/music model (Stable Audio 3 small-sfx, ControlFoley, MiDashengLM-Gen), so do them once, generically, and MOSS-SoundEffect v2 comes along.

## Sources

- Model card and metadata: https://huggingface.co/OpenMOSS-Team/MOSS-SoundEffect-v2.0 (API: https://huggingface.co/api/models/OpenMOSS-Team/MOSS-SoundEffect-v2.0)
- Upstream code and README: https://github.com/OpenMOSS/MOSS-TTS/tree/main/moss_soundeffect_v2
- v1 (different architecture): https://huggingface.co/OpenMOSS-Team/MOSS-SoundEffect
- audio.cpp model doc: https://github.com/0xShug0/audio.cpp/blob/v0.9.6/docs/models/moss_soundeffect.md
- audio.cpp spec: https://github.com/0xShug0/audio.cpp/blob/v0.9.6/model_specs/moss_soundeffect.json
- audio.cpp licenses table (no row for this family): https://github.com/0xShug0/audio.cpp/blob/v0.9.6/docs/model_licenses.md
- audio.cpp server API (`/v1/tasks/run`): https://github.com/0xShug0/audio.cpp/blob/v0.9.6/app/server/api.md
- GGUF repo: https://huggingface.co/audio-cpp/audio.cpp-gguf
- audio.cpp README (backends, model table): https://github.com/0xShug0/audio.cpp
