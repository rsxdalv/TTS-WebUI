# Issue 647: Step-Audio-EditX, Fish Audio S2, SoulX-Singer, "StableAudioX"

Researched 2026-12-07 on `epic/sfx` (HEAD 48cc1f62). Read-only research: nothing downloaded, installed or run. Claims come from the files named, the Hugging Face (HF) file listings, and the upstream READMEs and audio.cpp docs at tag v0.9.6.

## 1. Request

[Issue 647](https://github.com/rsxdalv/TTS-WebUI/issues/647), open, opened 2026-03-23 by `admdev24`, no comments, no labels. It links four ComfyUI wrappers and attaches four requirements files:

| Asked | Link given | Real model |
|---|---|---|
| `Step_Audio_EditX_TTS` | `Saganaki22/ComfyUI-Step_Audio_EditX_TTS` | Step-Audio-EditX (StepFun), voice cloning plus emotion/style/speed editing of speech |
| `FishAudioS2` | `Saganaki22/ComfyUI-FishAudioS2` | Fish Audio S2 Pro (TTS, cloning, inline emotion tags) |
| `SoulX-Singer` | `Saganaki22/ComfyUI-SoulX-Singer` | SoulX-Singer (singing voice synthesis, SVS, and conversion, SVC) |
| `StableAudioX` | `lum3on/ComfyUI-StableAudioX` | **AudioX** (HKUST), not Stable Audio 3 (see 2.4) |

It also says: "If you find video to audio feature in AudioX is unnecessary, just add text to audio" (good for SFX), and "please include a proper method to unload models as in ComfyUI". Related issues: none closed or open that cover these four (#647 is the only one that names them).

## 2. Model facts and coverage

Legend for "served": SERVED / INSTALLABLE / SEARCHABLE ONLY / NOT SERVED (section 3).

### 2.1 Fish Audio S2 Pro

- Upstream: `fishaudio/s2-pro` (HF, 11.0 GB total: two safetensors of 5.0 + 4.1 GB, `codec.pth` 1.9 GB), ~4B params. 80+ languages, inline `[tag]` emotion/prosody control, reference cloning from 10 to 30 s. Paper arXiv 2603.08823.
- License: **Fish Audio Research License**. audio.cpp's table says commercial use "No". Non-commercial; do not show it as commercially usable.
- ComfyUI wrapper needs 24 GB VRAM (bf16), 16 to 18 GB with bitsandbytes NF4/INT8, 20 GB for the FP8 build (README, read not run).
- **audio.cpp: yes.** Family `fish_audio`, status `supported`, tasks `tts` + `clone`, offline and streaming, reference clip supported, `reference_text` optional (`catalog.json`). Packages: `fish_audio_s2_pro_q8_0` **6025 MB, offered by the platform (default)**, `fish_audio_s2_pro_bf16` 9755 MB (variant, not offered). Both hosted at `audio-cpp/audio.cpp-gguf`. The platform's file list has sha256 checked per file (`models.generated.json`). Spec: `model_specs/fish_audio.json`; doc `docs/models/fish_audio.md`.
- audio.cpp extras (doc): multi-reference conditioning (`multi_reference_cond`, a request option the page does not expose), LoRA adapter, `mem_saver`, `weight_type` session options, and a Q6_K/Q4_K recipe "to save up to 1.82 GB VRAM" (a recipe in `docs/proposals`, no such GGUF is in our catalog).
- ONNX: `moonbox-dev/s2-pro-ONNX` exists (21.5 GB, licence "other", 0 downloads, from 2026-11-20). Our ONNX platform runs only sherpa-onnx kinds `kitten` and `vits` (`core/internal/platform/onnx/kinds.go`), so this is not runnable here. Not a route.
- Python: only the ComfyUI wrapper and upstream `fishaudio/fish-speech`. rsxdalv has a `fish-speech` fork (description "Brand new TTS solution"), no `tts_webui_extension.fish*` repo. No extension in `extensions.json`, `catalogdata/extensions.json` or `extensions.external.json`.

### 2.2 SoulX-Singer

- Upstream: `Soul-AILab/SoulX-Singer` (HF 5.6 GB: `model.pt` 2.8 GB for SVS, `model-svc.pt` 2.8 GB for SVC), Apache-2.0 for code and checkpoints. Zh, en, yue. Zero-shot singing from a reference singer, with melody (F0 contour) or score (MIDI notes) control. Paper arXiv 2602.07803. ComfyUI wrapper: ~6.5 GB download (bf16 model 1.5 GB + preprocessors ~5 GB).
- **audio.cpp: yes, but only searchable here.** Family `soulx_singer`, status `supported`, tasks `music` (SVS) and `svc`, offline. Packages (all `audio-cpp/SoulX-Singer-GGUF`, third-party tag): `soulx_singer_svs_q8_0` 1119 MB, `_svs_f16` 1465, `_svc_q8_0` 1520, `_svc_f16` 1865. Not in `models.generated.json` (only `fish`, `stable_audio` etc. are there; `soulx_singer` is not in the generator's `-add-family` list).
- Why it is not a one-click model even if added as `music`: the run needs **`reference_metadata_file` and `target_metadata_file`** (upstream JSON with phonemes, durations, note pitches, F0, times, option type `path` = files on the server's disk) plus a reference singing clip (`docs/models/soulx_singer.md`: "It does not automatically transcribe lyrics, align phonemes or convert MIDI into metadata"). The upstream preprocessing that produces that metadata (lyric transcription, alignment, note extraction, RMVPE) is Python and is the ~5 GB "preprocessors" folder of the ComfyUI wrapper. The platform's `music` path sends a text prompt and spec options (`Model.Options`) to `/v1/tasks/run`; it has no file-path options, no metadata editor, no reference clip for `gen`. SVC (`--task svc`, source vocals + reference clip) is simpler but there is no `svc`/vc route or page at all.
- ONNX: community exports `ailm32442/SoulX-Singer-onnx-fp16` (1.45 GB, Apache-2.0), `pacoloco71/SoulX-Singer-ONNX` (1.42 GB), `...SVC-ONNX` (DirectML-oriented step model). Not sherpa-onnx kinds, so not runnable by our ONNX platform.
- Python: `Soul-AILab/SoulX-Singer` upstream, ComfyUI wrapper; no tts-webui extension exists.

### 2.3 Step-Audio-EditX

- Upstream: `stepfun-ai/Step-Audio-EditX` (HF 8.3 GB: 3B LLM `model-00001.safetensors` 7.1 GB, CosyVoice-300M flow/hift, `speech_tokenizer_v1.onnx`) plus `stepfun-ai/Step-Audio-Tokenizer` (1.4 GB, apache-2.0). Code Apache-2.0 (GitHub). Python >= 3.12, NVIDIA CUDA required, "12 GB is just a critical value, 16 GB safer" (upstream README); the ComfyUI wrapper lists 11 to 14 GB (clone) and 14 to 18 GB (edit) in bf16, 9 to 12 GB with int8. Quantized community builds exist (`stepfun-ai/Step-Audio-EditX-AWQ-4bit`, bnb 4-bit, MLX 8-bit), no GGUF found on HF search.
- **audio.cpp: no.** No `step_audio*` family in `catalog.json` (152 families) and none in `model_specs` on `main` (checked the full list); a `gh search issues` for "step audio" in 0xShug0/audio.cpp finds only an ACE-Step issue. Not in audio.cpp v0.9.7 spec list either (v0.9.7, 2026-11-30, is newer than our pin v0.9.6; only its spec dir was listed on `main`).
- ONNX: no. Only the tokenizer part is an ONNX file; the 3B LLM is not exported.
- Python: the route. No extension exists (no rsxdalv repo, nothing in the catalogs).

### 2.4 "StableAudioX" = AudioX (not Stable Audio 3)

- The linked repo `lum3on/ComfyUI-StableAudioX` is the ComfyUI wrapper of **AudioX** (`ZeyueT/AudioX`, HKUST): a diffusion transformer, "anything-to-audio" (text, video, audio to audio or music), built on a fine-tune of stable-audio-tools. Weights `HKUSTAudio/AudioX` (HF, 6.0 GB, `model.ckpt` 5.96 GB, **cc-by-nc-4.0**), variants `AudioX-MAF` (6.5 GB, needs `synchformer_state_dict.pth`) and `AudioX-MAF-MMDiT`. Code license: GitHub reports NOASSERTION. Wrapper says 16 GB VRAM tested on a 4090, "6 GB+ recommended" in its requirements section (the two statements disagree; not measured). The wrapper repo was last pushed 2025-06-24.
- The name is confusing. **Stable Audio 3** (Stability AI) is a different model and is already in our platform list (section 3). The requester's own words ("add text to audio, great for SFX") fit AudioX text-to-audio, but if they meant Stable Audio, SA3 small-sfx covers it.
- **audio.cpp: no** AudioX family (grep of catalog and `main` spec list; `gh search issues` "audiox" returns nothing). The `stable_audio` family is Stable Audio 3 only.
- ONNX: none found (HF search "audiox" returns the original repos, finetunes `jiviai/audioX-*`, `AEmotionStudio/audiox-models`).
- Python: the route. rsxdalv already has `tts_webui_extension.stable_audio` (Stable Audio Open via stable-audio-tools; in `catalogdata/extensions.json`) and forks `stable-audio-tools` and `tts-webui.foundation1`, so the stable-audio-tools dependency stack is known to him.

## 3. Served today?

| Model | Verdict | Evidence |
|---|---|---|
| Fish Audio S2 Pro | **INSTALLABLE** (audio.cpp, Q8_0, 6.0 GB), not verified on this machine | `models.generated.json` package `fish_audio_s2_pro_q8_0`, `offer: true`; the Extensions page shows one card per generated model (`extcatalog/audiocpp.go` `audioDerived`), page `/audiocpp`. Card says "Not checked in this app". Root doc section 6: "Most of the 62 offered models have never been run"; no fish run is recorded. |
| SoulX-Singer | **SEARCHABLE ONLY** | In `modelsearch/catalog.json` (4 packages, GGUF), shown on `/audiocpp-search`; not in `models.generated.json`; no `music` file-path options, no metadata tooling, no `svc` route. |
| Step-Audio-EditX | **NOT SERVED** | No audio.cpp or ONNX route; no extension in any catalog; `rg -il "step.?audio\|editx"` over `core`, `frontend/src`, `extensions.json`, `documentation` finds nothing. |
| AudioX ("StableAudioX") | **NOT SERVED** | Same search for `audiox`: nothing. (Stable Audio 3 is INSTALLABLE, see below, but it is another model.) |
| (Stable Audio 3, for the name mix-up) | INSTALLABLE; tangoflux/mmaudio notes record it verified on Vulkan and CPU (commit f0a5d217) | `models.generated.json`: `stable_audio_3_small_sfx_q8_0` 1605 MB (task sfx), `_small_music_q8_0` 1605 MB, `_medium_q8_0` 3416 MB. Gated safetensors variants are not installable (no HF token support yet; root doc package E). |

## 4. Solution

Order of preference is audio.cpp, then ONNX, then Python. ONNX is not an option for any of the four (the platform runs only `kitten` and `vits`; the community exports are different graphs).

### 4.1 Fish Audio S2 Pro: use audio.cpp (works today, needs a first real run)

User steps in this app:
1. Open Extensions, find the card "Fish Audio S2 Pro Q8_0 GGUF" (audio.cpp). Installing it installs the audio.cpp platform first (choose the CPU build, 34 MB, or Vulkan, 84 MB; the Vulkan build is the one run on Rob's GTX 1070), then downloads the 6.0 GB GGUF with sha256 checks. Needs about 6 GB free plus VRAM for the weights; the platform has no free-space check yet (root doc package B).
2. Open the audio.cpp page, select the model, type text. For cloning attach a reference clip (browser side cuts it to 30 s, mono 24 kHz); give its transcript in the reference text field (audio.cpp's doc says the transcript is required with inline reference audio, our catalog says optional: unresolved, see 5).
3. Inline tags such as `[laugh]` go in the text; audio.cpp's `--text-chunk-mode tag_aware` suggests tags are text, but the platform does not set that mode (not verified).
4. Licence notice: non-commercial.

VRAM: on an 8 GB GPU the 6 GB Q8 file plus codec and KV cache is tight (unverified); on 6 GB cards use the CPU build or wait for a Q6/Q4 GGUF. The 24 GB figure in the issue's ComfyUI wrapper does not apply to the GGUF route.

Unload (the issue asks for it): the audio.cpp server holds one model and has "no idle stop" (`server.go` line 58 comment); `handler.go` and `pages/audiocpp.tsx` have no unload route or button (grep for unload/idle/stop finds nothing there). Smallest change: a `POST unload` route calling `Server.Stop()` plus a button, about 40 lines Go and 20 lines TSX, low risk.

Gap closure (later wave): one real run (Rob's rule: download once, KEEP) and a note in the card; optional `multi_reference_cond` input; Q4/Q6 GGUF if audio.cpp publishes one.

### 4.2 SoulX-Singer: audio.cpp is the right runtime, the gap is the input

- Today: users can see it in `/audiocpp-search`, but it cannot be installed or run from the app. Manual route for a user who wants it now: install audio.cpp's own release, download `audio-cpp/SoulX-Singer-GGUF` (`soulx-singer-q8_0.gguf`, 1.1 GB), prepare metadata with the upstream project (it ships example JSON), and run `audiocpp_cli --task gen --family soulx_singer ... --voice-ref ref.wav --request-option reference_metadata_file=ref.json --request-option target_metadata_file=target.json --request-option control=score` (from `docs/models/soulx_singer.md`; not run by me).
- In-app, smallest change in two parts. (a) SVC first (about 1 day): add task `svc` to the platform (`Model.Task`, `serverTask`), a source-audio plus reference-clip route (`POST /api/go-data/audiocpp/convert`?) and page fields; package `soulx_singer_svc_q8_0` (1.5 GB) is self-contained (Whisper and RMVPE are inside the GGUF). Needs `SOXR` in the build (doc says F0 preprocessing requires it; unknown whether the pinned Windows zip has it). (b) SVS (larger, several days): needs an authoring step for the metadata (lyrics, phonemes, notes); either a Python helper extension that runs upstream preprocessing and hands JSON to audio.cpp, or skip SVS and offer the Python extension below.
- If the user just wants the model as in ComfyUI (SVS with preprocessors): a Python extension `tts_webui_extension.soulx_singer` wrapping `Soul-AILab/SoulX-Singer` (Apache-2.0, ~6.5 GB). Moderate size; shape follows `engine-repos/tts_webui_extension.tangoflux` (pyproject, `main.py`, `ui/page.json`, entries in `extensions.json`, `catalogdata/extensions.json`, `ext_pages.go`, `gradio.go`, `gradio_engines.go`).

### 4.3 Step-Audio-EditX: Python extension

Only route. Create `engine-repos/tts_webui_extension.step_audio_editx` on the uv platform (own venv; upstream needs Python >= 3.12): two actions, clone and edit (emotion, style, speed, paralinguistics, denoise), weights `stepfun-ai/Step-Audio-EditX` plus `Step-Audio-Tokenizer` (about 9.7 GB), Apache-2.0 (commercial use allowed per the GitHub licence; read the model card before claiming it). Unload via a `keep_model_in_vram` flag and an unload endpoint (the ComfyUI wrapper has the same idea). Hardware: upstream wants 12 to 16 GB VRAM, so not for Rob's 8 GB GTX 1070 without int4 (quality loss; AWQ kernels may not support Pascal, unchecked). Size: about 1 to 2 days (copy tangoflux layout, wrap `tts_infer.py` entry points; upstream is not a pip package, so pin a commit). Risk: medium (Python 3.12, dependency pins, large weights).

### 4.4 AudioX ("StableAudioX"): Python extension, non-commercial

Create `tts_webui_extension.audiox`: `pip install` the `ZeyueT/AudioX` code (stable-audio-tools fork, `audiox` package), weights `HKUSTAudio/AudioX` (6.0 GB). Offer text-to-audio and text-to-music; skip video inputs (the issue allows it); unload endpoint as in `stable_audio_unload_model`. Present it with the CC-BY-NC-4.0 notice, like TangoFlux. The extension would sit next to the existing `stable_audio` one and can reuse its venv knowledge; stable-audio-tools pins differ, so keep a separate venv. Size 1 day, low-medium risk; gap is only the extension itself. For an 8 GB card expect it to be heavy (fp32 checkpoint 5.96 GB; fp16 load would help; unmeasured).

For SFX specifically, tell the requester the simpler path today: Stable Audio 3 small-sfx (audio.cpp, 1.6 GB, verified) or MMAudio / TangoFlux (local Python extensions already verified on the GTX 1070, notes in `sfx-research/`).

## 5. Verified vs not

Verified by reading: the catalog and platform JSON entries, the audio.cpp spec and docs (fish, soulx), the ONNX platform kinds, the extension catalogs, HF listings (sizes, licences), upstream READMEs (VRAM figures are the authors' claims), and that no repo file mentions Step-Audio, AudioX, SoulX-Singer or Fish S2 outside the generated catalogs and `ABOUT-PAGES-PLAN.md` (which lists `fish-audio` as an About row).

Not verified: any run of any of the four models in this app or on this machine; Fish Q8 VRAM on 8 GB; whether the Fish `reference_text` is required or optional (our catalog says optional, audio.cpp doc says required with inline audio); SoulX SOXR availability in the pinned build; Step-Audio-EditX on Pascal; commercial terms of Step-Audio-EditX weights (the HF card had no licence field in the API); AudioX code licence (GitHub: NOASSERTION).

## 6. Suggested reply to the issue

> Thanks for the list. Status of the four: **Fish Audio S2 Pro** is available through the audio.cpp engine (Extensions, "Fish Audio S2 Pro Q8_0 GGUF", 6 GB; non-commercial licence); reference-voice cloning works on the audio.cpp page, and an unload button is a small addition we have not made yet. **SoulX-Singer** also exists as an audio.cpp model, but it needs prepared lyrics and note metadata, so it is listed in the audio.cpp searcher only for now. **Step-Audio-EditX** and **AudioX** (the "StableAudioX" link is AudioX, not Stable Audio) have no audio.cpp or ONNX build, so they need a new Python extension; neither exists yet (AudioX's weights are CC-BY-NC). For text-to-sound-effects today you can already use Stable Audio 3 small-sfx, MMAudio or TangoFlux.
