# #593 Seed-VC (RVC alternative)

Checked 2026-12-07. Research only; nothing was downloaded or run for this note.

## 1. Request

- Issue: https://github.com/rsxdalv/TTS-WebUI/issues/593, OPEN, opened 2025-10-09 by HuntingSuccubus.
- Ask: "add support for seed-vc"; zero-shot voice cloning from audio samples, no fine-tuning.
- Owner reply (2025-10-12): use Chatterbox voice conversion for now; Seed-VC would need converting to a Python library, fixing broken packages and a UI.
- Related: #515 (PlayDiffusion, speech editing, same "VC / editing" area), #228 and #124 (RVC training, not a model request).

## 2. Model facts

| | |
|---|---|
| Upstream | https://github.com/Plachtaa/seed-vc (3.9k stars, last push 2025-04-20), weights `Plachta/Seed-VC` on Hugging Face |
| Task | zero-shot voice conversion (`vc`) and singing voice conversion (`svc`); source audio + target-voice reference |
| Versions | V1 (Whisper + BigVGAN, XLSR + HiFT), V1 singing with F0, V2 (AR + CFM, separate intelligibility/similarity guidance, voice anonymization) |
| License | GPL-3.0 (upstream repo; audio.cpp's `docs/model_licenses.md` says GPL-3.0, "Copyleft", commercial use Yes). The HF model card itself states no license in the API (not checked further) |
| Python deps (upstream `requirements.txt`) | `torch==2.4.0`, `transformers==4.46.3`, `gradio==5.23.0`, `funasr`, `modelscope`, `descript-audio-codec`, `numpy==1.26.4`, `librosa==0.10.2`; README suggests Python 3.10 on Windows/Mac/Linux |
| Size (audio.cpp GGUF) | Q8_0 2976 MB (default), F16 3461 MB, original dtype 6678 MB |

## 3. Coverage

**audio.cpp: covered.** Family `seed_vc` (status `supported`, tasks `vc`, `svc`, offline).

| package id | format | size | offered by our platform |
|---|---|---|---|
| `seed_vc_mlx_q8_0` (default) | GGUF, single file `SeedVC-MLX-GGUF/seed-vc-mlx-q8_0.gguf` | 2976 MB | no (see below) |
| `seed_vc_mlx_f16` | GGUF | 3461 MB | no (variant) |
| `seed_vc_mlx_orig` | GGUF | 6678 MB | no (variant) |
| `seed_vc_mlx_safetensors` | safetensors, repo `mlx-community/SeedVC-MLX` | 6674 MB | no (not GGUF) |

- "MLX" is only the name of the converted package (the model directory in the docs is `models/SeedVC-MLX`). The GGUF files are normal audio.cpp GGUF and the docs run them with `--backend cuda`; they are not Apple-only. **Not run here** on Vulkan; a run on the GTX 1070 (8 GB) is the first thing to verify.
- Routes (`task_route`): `v2_vc` (default for vc), `v1_whisper_bigvgan_vc`, `v1_xlsr_hift_vc`, `v1_svc` (default for svc, F0/pitch controls). Options: `num_inference_steps` (30), `seed`, `duration_scale`, `inference_guidance_scale`, `intelligibility_guidance_scale`, `similarity_guidance_scale`, `voice_anonymization`, `f0_condition`, `semitone_shift`, `auto_f0` ...
- Input: source WAV (`audio`) + target voice WAV (`voice_ref`). The server's `POST /v1/tasks/run` takes both inline: `request.audio_base64` and `request.voice_ref = {type: base64, data}` (docs `app/server/api.md`; `voice_ref` up to 5 MiB, "for example the target speaker of a voice conversion").
- Other audio.cpp `vc` families in the catalog, same gap: `rvc` (F16 GGUF 1201 MB, experimental, MIT base models, packaged voices of unclear licence), `meanvc2` (Q4_K 326 MB / F32 1553 MB, Apache-2.0, streaming zero-shot VC, supported), `tone_color_vc` (OpenVoice V2 converter, F16 62 MB / F32 124 MB, MIT, experimental), `chatterbox` (`vc` task, Q8_0 1991 MB, MIT), `vevo2` (CC-BY-NC-ND, non-commercial).

**ONNX: nothing usable.** No sherpa-onnx voice-conversion model; Hugging Face has only odd fine-tune exports (`neocia/tetragrammaton-piper-seedvc`, 26 downloads) and an MLX port. The ONNX platform (`core/internal/platform/onnx/kinds.go`) runs only the `kitten` and `vits` TTS kinds; its catalog lists voice conversion (task `audio-convert`) as search-only.

**Python: possible, nobody has built it.** No `tts_webui_extension.seed_vc` exists (`gh repo list rsxdalv`: only `rvc`, `chatterbox`, `openvoice`, `openvoice_v2`, `xtts_rvc_ui`, ...). The owner's own plan in the issue is a new extension with pinned deps.

## 4. Served today?

> **Update 2026-12-07 (wave 2): INSTALLABLE, not run.** The `vc` task exists end to end (`POST process`, page `/audiocpp-process`, `seed_vc_mlx_q8_0` 3 GB offered) and was run for real with MiocCodec and Tone Color VC (pitch moved to the reference's). Seed-VC itself was not downloaded: its route (`v2_vc`?) and Vulkan speed are open. See `README.md`.


**SEARCHABLE ONLY** (audio.cpp searcher shows `seed_vc`, packages are not installable) **for Seed-VC itself.** Evidence: `rg seed.?vc` finds nothing outside `catalog.json`; `models.generated.json` has 62 TTS families and no `seed_vc`; the platform runs only `tts`, `sfx`, `music` (`Model.Task`, `server.go:437`, AUDIOCPP-ROOT section 8).

What users get **today** instead of Seed-VC (the "RVC alternative" they asked for):
- RVC: INSTALLABLE as the Python extension `tts_webui_extension.rvc` (catalog `extensions.json`; React page via the Bundled view, routes `/api/gradio/rvc*` in `core/react_ui_backend/ext_pages.go`, `gradio.go:1020`). Needs a trained RVC model per target voice.
- Chatterbox voice conversion: INSTALLABLE via `tts_webui_extension.chatterbox` (`chatterbox_vc()` tab in its `gradio_app.py`, `ChatterboxVC.from_pretrained`). Zero-shot, like Seed-VC; this is what the owner pointed to in the issue. Read from the extension source only; not run here.
- OpenVoice V2 tone-color conversion: `tts_webui_extension.openvoice_v2` (also zero-shot).

## 5. Solution

**Recommended route: audio.cpp** (single self-contained GGUF, no Python env, no pinned torch 2.4 / gradio 5.23 / funasr stack, same server and downloader as the other models). Python stays the fallback if Vulkan/CUDA runs of the GGUF turn out bad.

For the user today (until the gap below is closed):
1. Zero-shot, no training: open Extensions, install **Chatterbox**, use its "Voice conversion" tab (source clip + target-voice clip). Or **OpenVoice V2**.
2. A trained voice: install **RVC**, put the `.pth` (and `.index`) into `data/models/rvc/checkpoints`, convert on the RVC page.
3. Seed-VC itself: pick it in the **audio.cpp searcher**, family `seed_vc`; it can be read but not installed yet. Outside the app, `audiocpp_cli --task vc --family seed_vc --model models/SeedVC-MLX ... --audio source.wav --voice-ref target.wav` works with a downloaded model (not verified by us).

**Gap and smallest change (for a later wave).** Add a `vc` task to the audio.cpp platform, which covers `seed_vc`, `meanvc2`, `tone_color_vc`, `rvc` and Chatterbox `vc` at once:
- `core/internal/platform/audiocpp/models.go`: `Model.Task` accepts `vc` (and `svc`); `serverTask()` returns the right `server.json` task (docs say `vc`/`svc`, not `gen`; the exact `server.json` task name for vc models is unverified).
- `server.go`/`gen.go` (the sfx path already posts to `/v1/tasks/run`): a `vc` branch that posts `{"model", "request": {"audio_base64": <source>, "voice_ref": {"type":"base64","data": <target>}, "task_route": ..., options}}` and returns the answer's WAV; refuse text. Options from the spec (the sfx code already reads `options.request`).
- Generator `core/cmd/audiocpp-models`: add `-add-family seed_vc,meanvc2,tone_color_vc,rvc` and `-also-offer seed_vc_mlx_q8_0` (the family's default package is already the Q8_0); regenerate with the pin file; catalog cards come from `extcatalog/audiocpp.go` automatically.
- `POST speech` route + `frontend/src/pages/audiocpp.tsx`: second audio input "source audio" (reuse `referenceWav.ts`: decode, cut, 16-bit WAV, base64; note the 5 MiB inline limit and the 30 s cut it applies, which is too short for a source clip, so a longer limit is needed for source audio).
- Size: roughly 150-250 lines of Go plus tests and one page field; risk is moderate (unverified Vulkan speed for a 3 GB diffusion model; V2 does 30 CFM steps per request; 8 GB GPU).
- Licence: GPL-3.0 weights/code; shown on the card from the generator's licence column, flag "copyleft" in the card text.

## 6. Verified vs not

- Read: issue + comment, audio.cpp `seed_vc.json`, `docs/models/seed_vc.md`, `docs/audio_tools.md`, `app/server/api.md` (`/v1/tasks/run`), `model_licenses.md`, our `catalog.json` and `models.generated.json`, `kinds.go`, extension catalog, upstream `requirements.txt`, HF listings.
- Not run: no Seed-VC download or run (3 GB), no run of the Chatterbox VC or RVC extension in this note.
- Unverified: that a Vulkan build runs the Seed-VC GGUF at a usable speed on the GTX 1070; the exact `server.json` task name for vc.

## 7. Suggested reply to the issue

> Seed-VC is now covered by audio.cpp (Q8_0 GGUF, about 3 GB, no Python environment). It is listed in the audio.cpp searcher, but the app cannot install or run voice-conversion models yet; that is the next step. Until then, Chatterbox voice conversion and OpenVoice V2 (both zero-shot) and RVC (trained voices) are installable from Extensions.
