# #626 [FEATURE] add vibevoice-realtime 0.5B model

## 1. Request
- Issue: <https://github.com/rsxdalv/TTS-WebUI/issues/626>, OPEN, opened 2025-12-05 by `nmorgowicz`. Asks to add `microsoft/VibeVoice-Realtime-0.5B` (single speaker, English, realtime) "to the existing vibevoice plugin since the other models are pretty large". No comments.
- Related: #590 (VibeVoice-1.5B via API), #559 (FlashAttention2 error), #562 (download stuck): other VibeVoice issues, handled by other forks / not this file.

## 2. Model facts
| | |
|---|---|
| Upstream | github.com/microsoft/VibeVoice (MIT, last push 2026-10-08), doc `docs/vibevoice-realtime-0.5b.md` |
| Weights | HF `microsoft/VibeVoice-Realtime-0.5B`: one `model.safetensors`, **2.04 GB**, MIT, ~80k downloads |
| Architecture | Qwen2.5-0.5B based, acoustic tokenizer only (no semantic tokenizer), 4-layer diffusion head, 7.5 Hz; streaming text input, ~200-300 ms to first audio, 8k context, ~10 min of speech |
| Voices | **Fixed embedded presets** (no zero-shot cloning, the maker withholds that on purpose): `.pt` files in the repo under `demo/voices/streaming_model/` (26 files: en Carter/Davis/Emma/Frank/Grace/Mike, plus de fr it jp kr nl pl pt sp experimental voices) |
| Languages | English; nine more (de fr it ja ko nl pl pt es) are "explored", not tested |
| Software | needs the `vibevoice` package from the Microsoft repo (`pip install -e .[streamingtts]`), which pins `transformers>=4.51.3,<5.0.0`; classes `VibeVoiceStreamingForConditionalGenerationInference`, `VibeVoiceStreamingProcessor`. Not in Hugging Face `transformers` yet (their TODO says so; transformers 5.x has only `vibevoice`, `vibevoice_acoustic_tokenizer`, `vibevoice_asr` model dirs) |
| Runs on | T4 / Mac M4 Pro are "real time" per Microsoft; 2 GB weights fit an 8 GB GTX 1070 (not run) |

## 3. Coverage
- **audio.cpp: NO for the 0.5B.** Family `vibevoice` covers only **VibeVoice-1.5B** (`vibevoice_1_5b_q8_0` 3075 MB default, `vibevoice_1_5b_bf16` 5168 MB) and **VibeVoice-7B** (`vibevoice_7b_q8_0` 10091 MB, repo `audio-cpp/VibeVoice-7B-GGUF`). No realtime / 0.5B package at tag v0.9.6, on `main`, or in the v0.9.7 release notes (I found no issue about it on the audio.cpp repo either; GitHub search for "vibevoice realtime" returned nothing). The spec (long-form, multi-speaker, `voice_samples`, semantic tokenizer) is a different graph from the realtime model. Related families that exist: `vibevoice_asr`, `vibevoice_asr_streaming` (speech-to-text, not this).
- There **is** a GGUF of this exact model: `cstr/vibevoice-realtime-0.5b-GGUF` (MIT, 2026-08, q4_k 699 MB / q8_0 1.2 GB / f16 2.0 GB, plus 26 voice GGUFs). It is made for **CrispASR** (github.com/CrispStrobe/CrispASR), a different runtime. I did not check whether audio.cpp can load it; I assume **not** (not an audio.cpp package, no audio.cpp family for the architecture).
- **ONNX: community only, not runnable here.** `elbruno/VibeVoice-Realtime-0.5B-ONNX` (MIT, 2026-02, ~51 downloads): `lm_with_kv`, `text_encoder`, `acoustic_decoder`, `prediction_head`, ... with its own `example_inference.py` (onnxruntime, diffusion loop written by hand). Not a sherpa-onnx model, so our ONNX platform (kinds `kitten`, `vits` only) cannot run it.
- **Python: yes.** Microsoft's code runs it (PyTorch). Our extension `tts_webui_extension.vibevoice` (catalog card "VibeVoice (Early Access)", `extensions.json` in `core/internal/serverpy/extcatalog/catalogdata/`) installs `vibevoice @ git+https://github.com/rsxdalv/vibevoice@stable`, a **fork frozen in 2025-09-09** (pyproject 0.2.2, last extension push 2025-10-03). I listed the fork's `stable` tree: no streaming/realtime files. Its code uses `VibeVoiceForConditionalGenerationInference` (the 1.5B/Large class). So the extension **cannot** load the 0.5B model.

## 4. Served today?
**NOT SERVED.** The two VibeVoice routes in the app (audio.cpp family `vibevoice` 1.5B/7B; Python extension 1.5B/Large) both lack the Realtime 0.5B.

## 5. Solution
Preference order audio.cpp, ONNX, Python gives: audio.cpp blocked on upstream, ONNX not wired, so **Python**.

**For the user now** (works outside the app, per Microsoft's doc; I did not run it):
```
git clone https://github.com/microsoft/VibeVoice.git
cd VibeVoice
pip install -e .[streamingtts]
python demo/realtime_model_inference_from_file.py --model_path microsoft/VibeVoice-Realtime-0.5B --txt_path demo/text_examples/1p_vibevoice.txt --speaker_name Carter
```
Use a separate venv (the package wants `transformers<5`). If the user only needs "a small VibeVoice": the 1.5B Q8_0 audio.cpp package (3.1 GB) is available in the app today, with multi-speaker and reference voices, but it is not the realtime model.

**For us (what a later wave would build; none of it exists):**
1. *Cheapest, recommended:* a small Python extension `tts_webui_extension.vibevoice_realtime` (own venv, like the sfx extensions in `git show --stat 48cc1f62`: `pyproject.toml` with `vibevoice @ git+https://github.com/microsoft/VibeVoice@<pinned commit>[streamingtts]`, `main.py`, `ui/` page.json). Model: `microsoft/VibeVoice-Realtime-0.5B` (2 GB) downloaded to the HF cache; voices: the `.pt` presets from the Microsoft repo (fetch at install, 26 files, list them in a dropdown). Needs a single function `generate(text, voice, cfg_scale, steps)` around the streaming class. Estimated 150 lines + page JSON, one day including a real run on the GTX 1070. Risks: `transformers<5` pin vs the shared env (separate venv solves it), flash-attn is optional (`attn_implementation="sdpa"`), Windows not documented by Microsoft.
2. Do **not** patch the old extension: its fork is frozen and its requirement of 1.5B classes differs; adding a 0.5B toggle means re-basing the fork on Microsoft's current code, which is more work than a new extension.
3. *Later / better:* ask audio.cpp upstream for a `vibevoice_realtime` family (the model is tiny, streaming-text-in fits their streaming server) and watch `cstr`'s GGUF as a starting point. If it lands, it goes in with `generate` for free (family `tts`, offered by the generator).

## 6. Verified vs not
- Read and counted (2026-12-07): audio.cpp spec v0.9.6 + main (three vibevoice packages), catalog and generated JSON, HF model pages (sizes, files, licences), Microsoft repo tree (26 voice files, pyproject, demo scripts), the extension's pyproject and backend code, the fork's `stable` tree.
- **Not run:** nothing of the 0.5B (no download, no inference), the demo commands above, whether 2 GB fits and is real-time on the GTX 1070, whether `transformers<5` conflicts with the extension venv, whether the CrispASR GGUF loads in audio.cpp (assumed not).

## 7. Suggested reply to the issue
> The Realtime-0.5B is not in the app yet. audio.cpp has VibeVoice 1.5B and 7B only (different architecture), and the current vibevoice extension is pinned to an older fork that has no streaming model class. Until an extension for it exists, you can run Microsoft's own demo (`pip install -e .[streamingtts]` in a separate venv, then `demo/vibevoice_realtime_demo.py --model_path microsoft/VibeVoice-Realtime-0.5B`). A small dedicated extension is planned; voices will be the fixed presets (the model does not clone voices).
