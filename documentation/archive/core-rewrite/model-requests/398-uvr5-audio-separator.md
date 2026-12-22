# #398 Add UVR5 again (extension_audio_separator)

Researched 2026-12-07 (wave 1). Sibling note: [596-karafan.md](596-karafan.md). The combined stem-separation recommendation lives here.

## 1. Request

- Issue: https://github.com/rsxdalv/TTS-WebUI/issues/398, OPEN, opened 2024-10-20 by rsxdalv (the maintainer, a reminder to himself). No body, no comments.
- Meaning: bring back UVR5-style vocal/instrument separation as a working page. "Again" because the old Gradio app had a UVR5 tab; today the only trace is the `Audio Separator` extension (wraps `python-audio-separator`, which runs UVR's MDX-Net, VR, Demucs and MDXC/RoFormer models).
- Related: #596 (KaraFan, same job), `documentation/archive/core-rewrite/ABOUT-FINDINGS.md` ("audio_separator: main.py is mostly a copy of the Parler-TTS extension").

## 2. Model facts

UVR5 is not one model but a model zoo (Ultimate Vocal Remover by Anjok07 / aufr33). Relevant members: MDX-Net ONNX (28 to 63 MB each: `UVR-MDX-NET-Inst_HQ_1..5`, `UVR-MDX-NET-Voc_FT`, `UVR_MDXNET_KARA_2`, `Kim_Vocal_2`...), MDX23C `.ckpt`, VR-arch `.pth`, Demucs, and (newer) BS/Mel-Band RoFormer checkpoints. `python-audio-separator` (nomadkaraoke) is the maintained wrapper: MIT, 1536 stars, last push 2026-12-01, `requires-python >=3.10`, extras `[cpu]` (onnxruntime), `[gpu]` (onnxruntime-gpu, CUDA 11.8/12.2), `[dml]` (DirectML, experimental, Windows AMD/Intel); CoreML/MPS on Apple Silicon. Model weights are downloaded on first use (GitHub releases / HF), per-model licences vary (many UVR models are MIT, not all documented).

## 3. Coverage

| Route | What exists | Runnable in this app today? |
|---|---|---|
| audio.cpp | Task `sep` families (catalog.json, v0.9.6): `htdemucs` (q8 59 MB, f16 80 MB; vocals/drums/bass/other), `htdemucs_6stems` (q8 40 MB, f16 52 MB; + guitar, piano), `bs_roformer` (q8 164 MB; vocals + derived instrumental), `mel_band_roformer` (q8 240 MB, f16 435 MB; weights from `mlx-community/mel-roformer-mlx`, MIT), `mossformer2` (speech separation, 212 MB), `tf_gridnet` (31 MB, WSJ0-2mix, speaker separation, licence not stated). Also `s2s` cleaners: `voice_isolator`, `sidon`, `universr`, `apollo`. All GGUF, 44.1 kHz input for the music ones. The audio.cpp server runs them through `POST /v1/tasks/run` ("Run another audio task ... including separation and enhancement", server README line 777; example config `{"id":"sep","package_id":"htdemucs_q8_0","task":"sep"}`). | **No: searchable only.** `models.generated.json` has 62 families, all `tts`/`sfx`/`music`; `Model.Task` is tts, sfx or music (AUDIOCPP-ROOT.md section 5 "Not done on purpose": the other task kinds are searchable, not installable). |
| ONNX | sherpa-onnx tag `source-separation-models` (listed by `modelcatalog/github.go`, task "separation"): Spleeter 2 stems (fp16 33 MB, int8 46 MB, fp32 71 MB) and 20-odd raw UVR MDX-Net ONNX files (`UVR-MDX-NET-Inst_1..3`, `Inst_HQ_1..5`, `Inst_Main`, `Voc_FT`, `Crowd_HQ_1`, `UVR_MDXNET_1_9703/2_9682/3_9662/9482/Main/KARA/KARA_2`; 28 to 63 MB). | **No.** `core/internal/platform/onnx/kinds.go` has only `kitten` and `vits` (TTS) kinds; the catalog page can list a separation model but cannot install-and-run it. Also not verified: whether the pinned sherpa-onnx runtime (v1.13.8) ships a separation CLI/API; I only saw the release asset list. |
| Python | `python-audio-separator` (above). Extension `tts_webui_extension.audio_separator` (rsxdalv, MIT) exists in the extension catalog (`core/internal/serverpy/extcatalog/catalogdata/extensions.json` ~line 688), family card `audio-separator` in `frontend/src/data/families.ts:102`. Demucs has its own working extension (`tts_webui_extension.demucs`, 4 stems, Bundled React page `frontend/examples/ext-page-demucs-react`, route `POST /api/gradio/demucs_stems`). | Installable, **but unusable** (section 4). |

## 4. Served today? **INSTALLABLE, NOT USABLE** (Demucs alone: SERVED)

> **Update 2026-12-07 (wave 2): audio.cpp `sep` is SERVED and was run** (HTDemucs Q8, 6-stem, BS-RoFormer with a `weight_type=f32` fix on Vulkan, Mel-Band RoFormer, TF-GridNet) through `POST process` and the page `/audiocpp-process`. The Python `audio_separator` extension below is unchanged (still a stub); exact UVR MDX/VR models still need it.

Evidence (read from the extension repo, not run):
- `tts_webui_extension.audio_separator/main.py` is a Parler-TTS copy: imports `transformers.AutoFeatureExtractor` and calls `AutoFeatureExtractor.from_pretrained("parler-tts/parler-tts-mini-v1")` at import (a Hugging Face download and a `transformers` dependency the package does not declare), then `main_ui()` just prints "This extension is not yet available as an UI, it can only be used with command line ... run it inside of tts-generation-webui/installer_scripts/conda_env_cmd.bat: `audio-separator file.mp3 --model_filename UVR-MDX-NET-Inst_HQ_3.onnx`" and returns. That conda helper no longer exists in this app.
- The package has no `ui/` folder (no `extension.json`/`page.json`), so no page in the flat UI. Demucs, in contrast, has `ui/{extension,page,views}.json` and a `ui-src/page.tsx`.
- `pyproject.toml` pins `onnxruntime-gpu==1.18.1` and `protobuf==4.25.3` (2024-era pins) next to an unpinned `audio-separator`, whose current release wants `torch>=2.3`, `onnx2torch-py313`, `rotary-embedding-torch`. Whether pip resolves is unverified; the GPU pin also has no CPU variant.
- Zero-Gradio inventory (`ZERO-GRADIO.md` line 247) counts audio_separator among the "no gap" engines only because its tab is a markdown block.

Also true: "UVR5 again" is not delivered by any in-app path today. Only Demucs works for stem separation (4 stems, note ABOUT-FINDINGS: it keeps the left channel only).

## 5. Solution

Combined stem-separation recommendation (applies to #596 as well):

1. **Now, no code (stems, quality "good"):** install **Demucs** from the Extensions page and use its page (`/python/demucs`, Bundled view). 4 stems, 44.1 kHz, CPU or GPU. Known flaw: mono stems.
2. **Recommended end state, audio.cpp first:** make the platform run `sep` families. Offer `htdemucs_q8_0` (59 MB), `mel_band_roformer_q8_0` (240 MB) and `bs_roformer_q8_0` (164 MB) as the default separation trio (Roformers are the current state of the art for vocals, better than the old MDX-Net models; GGUF, Vulkan/CPU, no Python venv, small downloads). Smallest change that closes the gap (a later wave; the sfx work is the template since it already posts `/v1/tasks/run`):
   - `models.generated.json` + generator: add `sep` to `-add-family` (htdemucs, htdemucs_6stems, bs_roformer, mel_band_roformer) with `-also-offer`; `Model.Task = "sep"`, server config `"task": "sep"` (as `"gen"` for sfx).
   - `server.go`: a `Separate` call: audio in as a Base64 artifact (`artifacts: [{id, kind, payload}]` in the `/v1/tasks/run` request, doc `docs/usage.md` line 122 and `app/server/api.md#post-v1tasksrun`) and N named stem WAVs out. **The exact artifact kind/ids and the answer shape must be read from api.md and tried against a real server; I did not.**
   - `react_ui_backend/core_audiocpp.go`: route `POST separate` (input up to the 8 MiB limit or a path in the history), answer a list of `{stem, audio}`; reuse the Demucs "history items" shape (`demucs_stems`).
   - Frontend: a small page (audio input, model select, stems as players); simplest is a UI-only extension page in `frontend/examples/` like `ext-page-audiocpp`. Rough size: 400 to 600 lines of Go + 250 TS, 1 to 2 days with real-server verification. Risk: 44.1 kHz WAV-only input (resample client-side, `referenceWav.ts` already does the decode), long tracks (GTX 1070 / Vulkan speed unknown, `bs_roformer.num_overlap` session option trades quality for speed), licence of BS-RoFormer ep368 checkpoint "not documented" (audio.cpp's own table; `commercial: Unclear`), `htdemucs_6stems` likely non-commercial per ABOUT-FINDINGS.
3. **For exact UVR models (MDX-Net, Kim_Vocal, Reverb/De-echo, VR arch) use Python:** fix the `audio_separator` extension: delete the Parler code, depend on `audio-separator[cpu]` or `[gpu]` unpinned, give it `ui/page.json` (input audio, model dropdown filled from `Separator.list_supported_model_files()`, output dir), `main.py` calling `Separator(output_dir=..., output_format="WAV")`, `.load_model(name)`, `.separate(path)` and returning the stem files as history items. Copy the Demucs extension's layout. Size: one small Python file + three JSON files, about half a day; the models download on first use.
4. **ONNX is not worth it for this** unless the ONNX platform grows a "separation" kind; the raw UVR ONNX files need an STFT front end, which is what `audio-separator` and sherpa-onnx's own code provide. Revisit only if a no-Python UVR path is wanted.

Instructions for a user today (read from code, not run):
- Stems: Extensions page, install "Demucs", open it from the engine page's Bundled view, upload a track, "Separate".
- UVR5: not possible from the UI. Workaround: install the "Audio Separator" extension, then run `audio-separator song.mp3 --model_filename UVR-MDX-NET-Inst_HQ_3.onnx` inside that engine's own virtual environment (the one the Extensions page created; the extension's `main.py` will fail at import on the Parler download unless fixed first, so treat even this as untested).

## 6. Verified vs not

Read only: GitHub issue, audio.cpp v0.9.6 specs/docs/licence table, sherpa-onnx release asset list, extension repos' `main.py`/`pyproject.toml`, this repo's `kinds.go`, `catalog.json`, `models.generated.json`, extcatalog. **Nothing was downloaded or run**; no `sep` request was sent to an audio.cpp server, so the `/v1/tasks/run` shape for separation is unverified. Sherpa-onnx's separation runtime support and the `audio-separator` extension's install result are unverified.

## 7. Suggested reply to the issue

> Status: the old UVR5 tab is gone; the Audio Separator extension is currently a CLI-only stub (and imports Parler-TTS code by mistake). Plan: (1) a real page for `python-audio-separator` (all UVR MDX-Net / MDXC models), (2) audio.cpp has GGUF Demucs, BS-RoFormer and Mel-Band-RoFormer separation models (59 to 240 MB) that we will wire into the audio.cpp platform for a no-Python option. Until then Demucs (4 stems) works from the Extensions page.
