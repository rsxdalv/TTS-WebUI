# #515 PlayDiffusion (speech editing and cloning)

Checked 2026-12-07. Research only; nothing was downloaded or run for this note.

## 1. Request

- Issue: https://github.com/rsxdalv/TTS-WebUI/issues/515, OPEN, opened 2025-06-03 by Maki9009 ("feature request: new voice cloning and editing, really good PlayDiffusion quality"; they tried the Hugging Face demo).
- Owner reply (2025-06-03): aware, watching; held back by the lack of Windows support and `fairseq2`.
- Related: #593 (Seed-VC; voice conversion).

## 2. Model facts

| | |
|---|---|
| Upstream | https://github.com/playht/PlayDiffusion (538 stars, last push 2026-06-11), weights `PlayHT/PlayDiffusion` |
| What it is | non-autoregressive diffusion model for **speech inpainting**: encode audio to tokens, mask the span to change, denoise it conditioned on the new text, decode with BigVGAN conditioned on the speaker embedding. Also TTS (the pyproject says "speech inpainting and TTS"). Changing a word without re-generating the sentence is the point |
| Language | English (HF tag `en`) |
| License | Apache-2.0 (repo and HF tag) |
| Weights (HF tree) | `last_250k_fixed.pkl` 4.44 GB, `xlsr2_1b_v2_custom.pt` 3.86 GB, `v090_g_01105000` (BigVGAN) 1.67 GB, `voice_encoder` 0.30 GB, `kmeans_10k.npy` 51 MB, tokenizer 1.1 MB: **about 10.3 GB**, pickle/`.pt` files (no safetensors) |
| Python requirements (`pyproject.toml`) | `requires-python ==3.11.*`, `torch==2.6.0`, `fairseq2==0.4.4`, `numpy==1.24.3`, `torchtune==0.6.1`, `torchao==0.11.0`, `huggingface-hub==0.31.4`, `librosa==0.10.1`, `scipy==1.11.4`, `pydantic==2.11.5` |
| Needs word timings | the demo gets ASR and word timings from the OpenAI API (`OPENAI_API_KEY`); README says another source works; the demo extras also list `openai-whisper` and `whisper-timestamped` |
| Model card | gives no VRAM figure (not found) |

## 3. Coverage

**audio.cpp: not covered under this name.** No `playdiffusion` family in the 152 of v0.9.6. The nearest functionality in the catalog:
- `vevo2` (supported; tasks `tts, music, vc, edit, svc, s2s`; GGUF Q8_0 3091 MB / F16 4788 MB / orig 7104 MB, self-contained; English and Chinese). Its `s2s` route `editing` ("Edit source speech into new target text while using the target voice", needs source audio, target text and a target voice) is a speech-editing feature, plus zero-shot TTS and voice conversion. Licence **CC-BY-NC-ND-4.0, non-commercial**, and the docs warn that zero-shot TTS may echo the reference prompt. Different model, not the PlayDiffusion quality the issue asks for; quality unverified.
- Music editing only otherwise (`ace_step` edit routes), not speech.

**ONNX: nothing.** No sherpa-onnx or Hugging Face ONNX export of PlayDiffusion (HF search "playdiffusion": only forks/copies of the checkpoint and `oezi13/PlayDiffusion-nonverbal`, none ONNX). The ONNX platform runs only `kitten`/`vits` TTS kinds anyway.

**Python: the only route, and a hard one.**
- `fairseq2==0.4.4` is not available for Windows (the reason the owner gave); `torch==2.6.0` / `numpy==1.24.3` / Python 3.11 exact pins; the model weights are pickles.
- No `tts_webui_extension.playdiffusion` exists (`gh repo list rsxdalv`).

## 4. Served today?

**NOT SERVED** (as PlayDiffusion). Evidence: `rg -i playdiffusion` over `core`, `frontend`, `documentation`, extension catalogs finds nothing; not in `extensions.json` / `extensions.external.json` / `extensions.broken.json`.
Partial overlap that is **SEARCHABLE ONLY**: audio.cpp `vevo2` (`edit`/`s2s` route) is listed in the searcher but the app runs no `s2s` task (platform runs `tts`, `sfx`, `music`).

## 5. Solution

**Recommended route: Python extension on Linux/WSL first; on Windows only through WSL or Docker**, because audio.cpp and ONNX have no counterpart. Order of preference is therefore audio.cpp (no), ONNX (no), Python.

Instructions for a user today:
- Linux (or WSL2 with an NVIDIA GPU): follow the upstream README: Python 3.11 venv, `pip install '.[demo]'`, set `OPENAI_API_KEY` (or replace it with local Whisper timestamps), `python demo/gradio-demo.py`; or the upstream Dockerfile with `--gpus all`. Needs about 10 GB of weights and a large GPU; the GTX 1070 (8 GB) is probably not enough (unmeasured).
- Windows: no native route (fairseq2). Use WSL2 or the Hugging Face space `PlayHT/PlayDiffusion`.
- In this app, as a lighter substitute for editing a spoken sentence: generate the changed sentence with a cloning TTS (Chatterbox, XTTS, F5) in the same voice; for "edit by text" with the same speaker the app has no equivalent yet. audio.cpp's Vevo2 `editing` route is the closest candidate once voice/edit tasks are runnable, but it is non-commercial and not equal in quality or checked.

Gap and smallest change (for a later wave):
1. Wait or check for upstream: is a pure-PyTorch path without fairseq2 possible? What `fairseq2` is used for is not established in this note (needs reading `src/playdiffusion`); if it is only the XLSR/w2v-BERT frontend, loading `xlsr2_1b_v2_custom.pt` via transformers could remove it. This is the key question before any extension work.
2. If removable: an extension `tts_webui_extension.playdiffusion` in `engine-repos/` following the pattern of `git show --stat 48cc1f62` (pyproject with pinned deps in its own venv, `main.py`, `ui/page.json`, catalog card, route in `ext_pages.go`): ~300-500 lines, high risk (pins conflict with the other extensions, which is why each engine has its own venv), Windows verification needed.
3. If not removable: document as "Linux/WSL only" and add a catalog card with the `broken`/`planned` marker so users stop asking; extend the same card text with the WSL steps above.
4. Independent of PlayDiffusion: a `vc`/`s2s` task in the audio.cpp platform (see #593 note, same change) makes Vevo2's `editing` runnable.

## 6. Verified vs not

- Read: issue, owner reply, upstream README and `pyproject.toml`, HF file listing (sizes), audio.cpp catalog entry for `vevo2` and its docs (`docs/models/vevo2.md`), `model_licenses.md`, our code search.
- Not run: nothing downloaded or executed; the 10.3 GB figure is the sum of the HF file sizes; VRAM need and the role of `fairseq2` in the code are not established.

## 7. Suggested reply to the issue

> Still not supported: PlayDiffusion has no audio.cpp or ONNX version, and the Python package needs `fairseq2` 0.4.4 (no Windows build), torch 2.6, Python 3.11 and about 10 GB of weights. On Linux or WSL you can run the upstream demo or Docker image. We will revisit when the fairseq2 dependency can be dropped. audio.cpp's Vevo2 has a speech-editing route (non-commercial licence) that we plan to make runnable, which would be the in-app option.
