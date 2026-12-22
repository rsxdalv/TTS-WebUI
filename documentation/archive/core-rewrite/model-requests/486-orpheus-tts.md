# #486: Orpheus TTS

Researched 2026-12-07. Everything below was read (GitHub, Hugging Face API, PyPI, this checkout); nothing was downloaded or run.

## 1. Request

- Issue: https://github.com/rsxdalv/TTS-WebUI/issues/486, open, opened 2025-04-25. Title "Add Orpheus TTS". Body: link to `canopyai/Orpheus-TTS`. One comment (from the reporter): "Could this repo be incorporated? https://github.com/prakharsr/Orpheus-TTS-FastAPI". No maintainer reply, nothing done since.
- The linked FastAPI repo is an OpenAI-compatible server (Apache-2.0, 31 stars, last pushed 2025-11-15) built on the official `orpheus-speech` package, which needs **vLLM** (bf16 by default). Not a fit for a Windows install (vLLM does not run natively on Windows); we would not "incorporate" it, we would run the model ourselves (section 5).
- Related: #615 (Maya1, another Llama-3B + SNAC model; handled by another fork), #626/#590 (VibeVoice).

## 2. Model facts

| | |
|---|---|
| What | Orpheus TTS 0.1: Llama-3.2-3B backbone (3.78 B parameters) that writes SNAC 24 kHz audio tokens (7 tokens a frame over 3 codebooks, decoded by the `snac` package, MIT) |
| Weights | `canopylabs/orpheus-3b-0.1-ft` (the "finetune-prod" model, 8 named voices) and `-pretrained` (base, can be conditioned on text/speech pairs); safetensors, bf16, about 7.6 GB. Hugging Face lists both as **gated "auto"** (you accept the terms with a logged-in account, no manual approval) |
| Licence | Apache-2.0 on the cards and the repo (Llama-3.2 base; the card does not show the Llama licence text, so check the model page before commercial use) |
| Voices | tara, leah, jess, leo, dan, mia, zac, zoe (English); prompt is `{voice}: text`. Emotion tags `<laugh> <chuckle> <sigh> <cough> <sniffle> <groan> <yawn> <gasp>` |
| Languages | English; research-preview multilingual set `canopylabs/3b-{fr,de,ko,zh,hi,es_it}-{ft,pretrain}-research_release` |
| Cloning | the base model can continue a voice from a few text+speech pairs in the prompt (weak, as the README says); the `ft` model has no clone path |
| Speed | README: about 200 ms streaming latency (vLLM, big GPU) |
| Sampling | `repetition_penalty >= 1.1` is required for stable output |
| Quantised copies | `unsloth/orpheus-3b-0.1-ft-GGUF` (not gated, Apache-2.0): Q4_K_M 2.09 GB, Q5_K_M 2.40 GB, Q8_0 3.52 GB, F16 6.61 GB; `lex-au/Orpheus-3b-*-Q8_0.gguf` incl. language models (FR, DE, KO, ZH, HI, IT/ES) |

## 3. Coverage

**audio.cpp** (v0.9.6 in our catalog, v0.9.7 released 2026-11-30): **no Orpheus family** (searched all 152 spec names/descriptions/weight sources and the v0.9.7 spec list; code search on the upstream repo for "orpheus" finds nothing). audio.cpp's README says a llama.cpp GGUF "is not automatically compatible" with it (tensor names must be mapped to a family implementation), so the community Orpheus GGUFs cannot just be pointed at its server.
The nearest thing is the **`maya1` family** (Maya Research Maya1: also a Llama-3B + SNAC 24 kHz model, Apache-2.0, supported, `tts` + `design`): package `maya1_orig` 6.37 GB (offered default), `maya1_q8_0` 3.85 GB (a variant, searchable, not offered). It is **not** Orpheus: different weights, and it needs an `instruct` voice description (natural language) instead of a named voice. Whether it could load Orpheus weights is untested and unlikely (different prompt format; do not claim).

**ONNX:** `onnx-community/orpheus-3b-0.1-ft-ONNX` exists (and a few others), meant for transformers.js / onnxruntime-genai. Our ONNX platform runs only sherpa-onnx `kitten` and `vits` kinds (`core/internal/platform/onnx/kinds.go`), and sherpa-onnx has no Orpheus. **Not servable.**

**Python:** the official `orpheus-speech` 0.1.0 (deps `snac`, `vllm`) is Linux/CUDA only in practice. Upstream also documents `orpheus-cpp` (PyPI 0.0.3, MIT, 351 stars, last pushed 2025-04-10: stale but small): `llama-cpp-python` with GGUF files from Hugging Face + the SNAC decoder through onnxruntime (`onnx-community/snac_24khz-ONNX`), `n_gpu_layers` option, English plus es/ko/fr models, deps `onnxruntime`, `transformers`, `huggingface-hub`, `numpy>=2`. No vLLM, so it works on Windows (CPU wheels documented; a CUDA build of llama-cpp-python is a separate step). Third option: plain `transformers` + `snac` (7.6 GB bf16, too big for 8 GB cards without 4-bit).
There is **no extension** for Orpheus in this repo or on rsxdalv's GitHub (checked `engine-repos/`, `extensions.json`, extcatalog data, `gh repo list rsxdalv`).

## 4. Served today?

**NOT SERVED.** No audio.cpp or ONNX route; the Python route has no extension yet.
Evidence: no match for "orpheus" in `core/`, `frontend/`, `extensions.json`, `engine-repos/`; `catalog.json` has no Orpheus family; `kinds.go` has two kinds.

## 5. Solution

**Today, without new code:** the closest served models are
- **Maya1** through audio.cpp: Extensions page, install the audio.cpp "maya1" card (6.4 GB; generated entry from `models.generated.json`), then the audio.cpp page; describe the voice in the `instruct` field and use `<laugh>`, `<sigh>` etc. in the text. Never run on this machine (AUDIOCPP-ROOT: most offered models have not been run); speed on a GTX 1070 unknown.
- Other expressive-tag models already in the app (Chatterbox, Higgs, Dia in the extension list) if what the reporter wants is "emotional, human-sounding" rather than Orpheus itself.

**To serve Orpheus: a new Python extension `tts_webui_extension.orpheus`** (smallest change; follow `tts_webui_extension.tangoflux`, see commit `48cc1f62` for the 5 touch points: `engine-repos/<ext>/`, `extensions.json` entry, `engineOwners`, `extPageHostEndpoints`, `families.ts`). Size: medium, one new extension (about 5 files plus ui json), no Go code beyond the registration lines.
- Own venv, backend **llama-cpp-python + GGUF** (not vLLM): deps `llama-cpp-python`, `snac` (or onnxruntime + the SNAC ONNX decoder as `orpheus-cpp` does), `numpy`, `soundfile`.
- Model file: `unsloth/orpheus-3b-0.1-ft-GGUF` Q4_K_M (2.09 GB) as the default, Q8_0 (3.52 GB) as the quality choice; no login needed. This fits an 8 GB card.
- Do not depend on `orpheus-cpp` as a package (stale since April 2025); copy its approach and the official `decoder.py` token mapping (7 tokens a frame, codes 0, 1 and 2 split as frame[0]; frame[1], frame[4]; frame[2], frame[3], frame[5], frame[6]; SNAC range check 0 to 4096) and take the sampling defaults from the Orpheus README (only `repetition_penalty >= 1.1` is stated there; other values must be tuned).
- UI: text, voice dropdown (8 names), emotion tag buttons, temperature, rep. penalty; a language selector pointing at the `lex-au` GGUFs for FR/DE/KO/ZH/HI/IT-ES as an opt-in.
- Risks: the CUDA build of llama-cpp-python on Windows (prebuilt CUDA wheels are not guaranteed for the venv's Python/CUDA; CPU wheels exist and are slow for a 3B model), SNAC decode needs care on chunk boundaries for streaming (do offline first), the GGUF repos are third-party.
Ask audio.cpp upstream for an `orpheus` family instead if Rob prefers (audio.cpp already has a SNAC decoder and a Llama-style generator for `maya1`, which might make it less work for them, but no request or promise exists).

**Recommendation:** Python extension on llama-cpp-python + unsloth GGUF as the one concrete path; offer Maya1 as the already-installable relative in the meantime. Licence line on the card: Apache-2.0 (base Llama-3.2 terms apply; point to the model page).

## 6. Verified vs not

Read, not run: READMEs, `decoder.py`, PyPI metadata, HF file lists (sizes quoted from the HF API), our catalog and platform files. Not verified: that `llama-cpp-python` installs with CUDA into our uv venv on Windows, that the unsloth GGUFs produce valid audio tokens (they are llama.cpp conversions of the `ft` model, which is the same setup `orpheus-cpp` and Orpheus-FastAPI use), VRAM and real-time factor on the GTX 1070, voice quality.

## 7. Suggested reply to the issue

> Orpheus isn't in the app yet and there is no audio.cpp/ONNX build of it. The plan is a Python extension that runs the GGUF quantisations (Q4_K_M is 2.1 GB) with llama.cpp and the SNAC decoder, so no vLLM is needed. Meanwhile Maya1 (same design: Llama-3B plus SNAC, emotion tags) is available through the audio.cpp engine. The FastAPI repo linked here needs vLLM, which doesn't run on Windows, so we won't incorporate it directly.
