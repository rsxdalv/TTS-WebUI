# #541: Kyutai TTS (longform, voice cloning)

Researched 2026-12-07. Everything below was read (GitHub, Hugging Face API, this checkout); nothing was downloaded or run.

## 1. Request

- Issue: https://github.com/rsxdalv/TTS-WebUI/issues/541, open, opened 2025-07-03. Title: "Please add new SOTA in longform and voice cloning kyutai TTS". Body is two links: `kyutai/tts-1.6b-en_fr` and `kyutai-labs/delayed-streams-modeling`.
- One comment, from the maintainer: will look next week, perhaps the next TTS after Chatterbox. Nothing was done since.
- The issue asks for two things: the model, and **voice cloning** with it. Item two is the catch (section 2).
- Related: none open. Kyutai's other model, Pocket TTS, is a different thing (section 3) and is what this app already serves.

## 2. Model facts

| | Kyutai TTS 1.6B (`kyutai/tts-1.6b-en_fr`) | Kyutai TTS 0.75B (`kyutai/tts-0.75b-en-public`) |
|---|---|---|
| Architecture | Delayed Streams Modeling: 1B backbone + 600M depth transformer (1.8B parameters in fact), Mimi codec, 12.5 Hz, 32 tokens a frame | same family, smaller |
| Weights | `dsm_tts_1e68beda@240.safetensors` 3.68 GB + Mimi tokenizer 385 MB | 1.56 GB + 385 MB |
| Languages | English, French | English |
| Licence | weights CC-BY-4.0 (commercial use OK with attribution); code Apache-2.0 | CC-BY-4.0 |
| Gated | no | no |
| Use | streaming text in, audio out as the first words arrive; dialogues; ~75x real time batched on a big GPU (card) | |

**Voice cloning is not available from audio.** The model card says Kyutai deliberately "restricted the voice cloning ability to the use of pre-computed voice embeddings": you pick a voice from `kyutai/tts-voices` (folders `alba-mackenna`, `cml-tts`, `ears`, `expresso`, `unmute-prod-website`, `vctk`, `voice-donations`, `voice-zero`), each a `.wav` plus a pre-computed `.safetensors` embedding. The embedding encoder is not released. So "clone my voice from a 10 s clip" cannot be done with this model.
Upstream runtimes (repo last pushed 2026-01-26): PyTorch (`scripts/tts_pytorch.py`, `tts_pytorch_streaming.py`, Colab), a Rust `moshi-server` (needs `cargo install --features cuda`), MLX for Macs. PyPI `moshi` 0.2.13: Python 3.10 to 3.14, `torch>=2.2,<2.10`, `bitsandbytes` only on Linux.

## 3. Coverage

**audio.cpp (0xShug0/audio.cpp v0.9.6 in our catalog; v0.9.7 released 2026-11-30)**
- The DSM TTS model itself is **not** a family: no spec in v0.9.6 (152) or v0.9.7 (158; the six new ones are `dettato`, `ditto`, `fluid_speech`, `foundation_1`, `kale_tts`, `talkinghead`). Searching the repo for "kyutai" finds only Pocket TTS and Phonon. No open audio.cpp issue asks for it (first 100 issues scanned).
- Kyutai-family models that **are** there:

| Family | Packages (size) | Tasks | In our platform |
|---|---|---|---|
| `pocket_tts` (Kyutai PocketTTS, 100M, CC-BY-4.0) | English q8 127 MB (default, offered), bf16 214 MB; French, German, Italian, Portuguese, Spanish q8 about 121 to 128 MB each (searchable); safetensors 362 MB (gated tag, not installable) | tts, clone (takes a reference clip) | English: **hand-written, Verified entry** `audiocpp_pocket_tts_en` (3 voices); the other languages: catalogued but "not offered" (variants of the default) |
| `pocket_tts_small` (18M/7M/2M, experimental, English) | 110 MB (18M ReFL f32, offered), 64 MB, 45 MB | tts, clone | generated entry `audiocpp_pocket_tts_small_english_18m_refl_f32`, run on this machine through the speech route |
| `gradium_phonon` (a descendant of Pocket, Apache-2.0, English) | 81 MB q8 (offered) | tts, 1 voice | generated entry, never run |
| `personaplex` (NVIDIA Moshi-style speech-to-speech, 7B) | q4_k 7.5 GB, q8 10.4 GB | s2s | searchable only (the platform runs tts, sfx, music) |

**ONNX**
- Our ONNX platform only runs two sherpa-onnx kinds, `kitten` and `vits` (`core/internal/platform/onnx/kinds.go`). sherpa-onnx has no DSM/Kyutai TTS (no match in its scripts folder).
- Hugging Face has an ONNX port of Pocket TTS (`TTSBard/kyutai-en-clone-onnx`, int8, 77 downloads, CC-BY-4.0) but nothing for the 1.6B/0.75B models. Not runnable by our ONNX kinds either way, and Pocket is already served via audio.cpp.

**Python**
- `pip install moshi` plus `kyutai/tts-1.6b-en_fr` runs it. There is **no extension for it** in this repo or on rsxdalv's GitHub (checked `engine-repos/`, `extensions.json`, the extcatalog data and `gh repo list rsxdalv`; the only hit for "kyutai" in `extensions.json` is the Pocket card). An extension would be new, in its own venv (torch is pinned below 2.10, like other engines).

## 4. Served today?

**Pocket TTS: SERVED (verified entry, English; cloning supported).** **Kyutai TTS 1.6B / 0.75B (the model named in the issue): NOT SERVED**, and it has no audio.cpp or ONNX route.
Evidence: `extensions.json` (Pocket card, lines ~790), `core/internal/platform/audiocpp/models.generated.json` (the Pocket small, Phonon entries), `core/internal/platform/audiocpp/modelsearch/catalog.json` (no DSM family), `core/internal/platform/onnx/kinds.go` (kitten, vits only).

## 5. Solution

Two requests in one, answered separately.

**A. "Voice cloning with Kyutai" today (no code needed): use Pocket TTS.**
1. Open the Extensions page, install **Pocket TTS (English, audio.cpp)** (about 146 MB, needs the audio.cpp platform, which installs with it).
2. Open the **audio.cpp page**, pick Pocket TTS, choose the file input "reference clip", pick a clean 5 to 30 s recording (the page cuts it to 30 s, mono, 24 kHz), type the text, Generate.
3. For other languages (fr, de, it, pt, es), the packages are in the **audio.cpp searcher** page (`/audiocpp-search`, family `pocket_tts`), but the platform lists only the English default today (open item: offer the language variants, a small change in the generator's offer rule or an `-also-offer` list, since each is about 125 MB).
Caveats: Pocket is 100M parameters, English strongest; whether a cloned voice follows the reference closely is **not checked** (OPEN item in AUDIOCPP-ROOT section 6: 3.52 s clip came out, nobody listened). Long text is chunked by audio.cpp itself.

**B. The 1.6B model (longform, streaming, French) as a new Python extension `tts_webui_extension.kyutai_tts`.** Size: small to medium, one new extension in `engine-repos/` following `tts_webui_extension.tangoflux` (pyproject, `main.py`, `infer.py`, `ui/` page), plus an `extensions.json` entry, an `engineOwners` line, an ext-page endpoint entry (the tangoflux commit `48cc1f62` shows exactly these 5 touch points). Steps for the extension:
- deps: `moshi`, `torch`, `huggingface-hub`, `soundfile`; weights `kyutai/tts-1.6b-en_fr` (4.1 GB, no login) with an option for the 0.75B (1.9 GB).
- API: wrap `scripts/tts_pytorch.py` logic (`TTSModel.from_checkpoint_info`, `make_condition_attributes` with a chosen voice from `kyutai/tts-voices`), expose text + voice dropdown (voices listed from the voices repo) + max length. No reference-clip field (it would be dishonest; say why on the page).
- Risks: GTX 1070 (Pascal) has no hardware bf16, so use fp16/fp32 and expect it to be slow or tight at 1.8B; **not tried**. On Windows the PyTorch path should work (`bitsandbytes` is Linux-only and not needed); not tried.
- Licence line on the card: CC-BY-4.0, attribution to Kyutai.
Alternative that costs nothing: ask audio.cpp upstream for a `kyutai_tts` family (the maintainer adds new families every release, six in v0.9.7); then it would arrive through the generator with no code of ours. No promise from them found.

**Recommendation:** answer the issue with route A now (it is what "voice cloning with a Kyutai model" means in practice), and keep B as a low-priority Python extension unless Rob wants the English/French longform model specifically.

## 6. Verified vs not

Read, not run: the model card, the DSM README, the PyPI metadata, the catalog and platform files. Not verified: that `moshi` installs cleanly into our uv venvs on Windows, VRAM and speed on the GTX 1070, voice quality. The Pocket claims rest on AUDIOCPP-ROOT section 6 (installed and run earlier, the cloned output length was checked, nobody listened).

## 7. Built (2026-12-10)

Route B is built: `engine-repos/tts_webui_extension.kyutai_tts` (1.6B English/French with a two-voice dialogue mode, and the 0.75B English model; a voice menu from `kyutai/tts-voices`, no cloning; an OpenAI API adapter, model id `kyutai-tts`), a catalog entry in both `extensions.json` files, the three route lines and the About page. The GitHub repository `rsxdalv/tts_webui_extension.kyutai_tts` that the entry's `requirements` names does not exist yet: it has to be published from the folder, as the other `engine-repos` extensions were.

- **The torch pin.** `moshi` declares `torch<2.10`. Measured: with the 2.11 CPU row in place, `uv pip install moshi` removes it and installs PyPI's torch 2.9.1 with about 3 GB of nvidia packages (CPU-only on Windows). The entry sets `"overrides": ["torch>=2.2"]` (a new generic key: the uv platform passes it to uv as `--override`), so the row's torch stays; moshi generated correctly on torch 2.11 on the CPU, through the app. The same commit adds the other mechanism, `"torch_cap": "2.9"` (`torchrows.Capped`: `cu128-torch2.9`, `cu126-torch2.9`, `cpu-torch2.9`, `pypi-torch2.9`), for an engine that really needs an older torch (Tortoise may); Kyutai does not use it. A GPU run of moshi on torch 2.10 or later is the open risk of the override.
- **`NO_TORCH_COMPILE=1`** (catalog `env`): without it moshi calls `torch.compile`, which needed a C++ compiler even on the CPU here.
- **Licences of the voices differ**: Expresso and EARS are CC BY-NC (the default voice is a CC0 one; upstream's example voice is Expresso).
- **Verified** on Linux, CPU only, through the app's installer and routes: install (row `cpu`, torch 2.11.0+cpu), both models generate, the words transcribe correctly, `/api/gradio/kyutai_tts_generate` and `/v1/audio/speech` answer. **Not verified**: Windows, any GPU, a browser on the page, anyone listening to the voices.
- Found on the way, not touched: on Linux the uv platform can fail its first install because the ffmpeg `.tar.xz` unpack (`extractTarXZ`) needs the platform's Python while the Python install runs in parallel; a second run does not help until Python is there (reproduced; `uv python install 3.10.11` into the platform's folder fixed it).

The 0.75B model card describes voice cloning by prefixing a recording. It is not built (the request was for a picker); it would be a file input on the 0.75B model only.

## 8. Suggested reply to the issue

> Kyutai's 1.6B TTS (DSM) isn't in the app yet. Two notes: (1) Kyutai deliberately did not release voice cloning for that model, only pre-computed voices (kyutai/tts-voices); (2) Kyutai's newer Pocket TTS (100M, English, CC-BY-4.0) does clone from a short clip and is available in the app through the audio.cpp engine: Extensions > "Pocket TTS (English, audio.cpp)", then the audio.cpp page, choose a reference clip. A Python extension for the 1.6B English/French model is possible (pip `moshi`, 4 GB weights); it stays open as a request.
