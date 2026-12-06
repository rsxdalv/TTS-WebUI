# MOSS-SoundEffect v2: can we integrate it, and where

**Verdict: integrate with work.** License is clean (Apache-2.0, commercial use fine) and the model is already in our audio.cpp catalog and
downloadable. What is missing is in our own code: the audio.cpp platform only runs the `tts` task, so no sfx model can be installed or run today.
That is the generic "non-TTS tasks" package (C in `AUDIOCPP-ROOT.md`), not anything specific to this model. A Python-extension route is possible
but worse (Python 3.12, torch 2.9, CUDA-oriented, `torch.compile`/Triton) and not needed. No ONNX route exists.

Checked 2026-12-06. Nothing was built, installed or downloaded; only HTTP reads of public pages and APIs.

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
| Upstream safetensors (diffusers layout: `text_encoder` 2 shards, `transformer`, `vae`) | several GB (not summed) | n/a | n/a |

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
