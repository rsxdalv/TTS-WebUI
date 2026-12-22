# #627 add supertonic model

## 1. Request
- Issue: <https://github.com/rsxdalv/TTS-WebUI/issues/627>, OPEN, opened 2025-12-06 by `llIllIllllIIIlllllll`. Body is only the link `https://huggingface.co/Supertone/supertonic` (Supertonic v1, English only). No comments.
- Since then Supertone shipped Supertonic 2 (2026-01, en/ko/es/pt/fr) and **Supertonic 3** (2026-05-18, 31 languages). Supertone has **archived** the project (the GitHub README says development and support ended; the weights moved to the HF namespace `supertone-oss-archive/*`; `Supertone/supertonic-3` still answers). Read 2026-12-07.

## 2. Model facts
| | |
|---|---|
| Upstream | github.com/supertone-oss-archive/supertonic (archived), PyPI `supertonic` 1.3.1 (ONNX Runtime, has `supertonic serve` with an OpenAI-compatible `/v1/audio/speech`) |
| Weights | HF `Supertone/supertonic-3` (also `-2`, v1 `Supertone/supertonic`): ONNX files `duration_predictor`, `text_encoder`, `vector_estimator`, `vocoder` + 10 preset voice styles (`M1`-`M5`, `F1`-`F5`) |
| Size | 99M parameters; audio.cpp GGUF is 433 MB (q8_0 and orig are the same size, f16 298 MB); the sherpa-onnx int8 archive is 129 MB |
| Languages | Supertonic 3: 31 (en ko ja ar bg cs da de el es et fi fr hi hr hu id it lt lv nl pl pt ro ru sk sl sv tr uk vi, plus `na` = language-agnostic). v1: English only |
| Output | 44.1 kHz 16-bit mono; 10 inline expression tags (`<laugh>`, `<breath>`, ...) |
| Licence | BigScience OpenRAIL-M (HF tag `openrail`), commercial use allowed with the RAIL use restrictions. No voice cloning (preset voices only) |
| Speed | "10 hours of audio in 3 minutes on an RTX 5090" is audio.cpp's README claim (not checked here) |

## 3. Coverage
- **audio.cpp: yes.** Family `supertonic` (status `supported`, tasks `tts`, modes offline + streaming). Packages in `catalog.json`: `supertonic_3_orig` (433 MB, default, offered), `supertonic_3_q8_0` (433 MB), `supertonic_3_f16` (298 MB), `supertonic_3_safetensors` (381 MB, `mlx-community/supertonic-3-mlx`, not GGUF, not installable). Hosted in `audio-cpp/audio.cpp-gguf` (`Supertonic-3-GGUF/`), sha256 pinned. It is in `models.generated.json` as the offered default `supertonic_3_orig`. Only Supertonic **3** is covered (not v1 or v2).
- **ONNX: exists, not runnable here.** sherpa-onnx `tts-models` has `sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2` (129 MB) and `sherpa-onnx-supertonic-tts-int8-2026-03-06.tar.bz2` (85 MB). Our ONNX platform runs only the `kitten` and `vits`(Piper) kinds (`core/internal/platform/onnx/kinds.go`, `NeedFor`), so `supertonic` shows in the ONNX searcher as "supertonic models are not wired yet". The official HF repos are plain onnxruntime files with no sherpa wrapper.
- **Python:** the `supertonic` PyPI package (onnxruntime only, no torch). No extension for it exists in this repo, in `extensions.json`, or on rsxdalv's GitHub (`gh search repos supertonic --owner rsxdalv` is empty).

## 4. Served today?

> **Update 2026-12-07 (wave 2): SERVED, run through the app's routes.** Both gaps below are closed or moot: the voices are the `voice_id` option (F1 183 Hz vs M1 121 Hz measured on the clips), `seed`, `speed` and `num_inference_steps` are page options; there is no language option in the spec, the language follows the text (Spanish, Russian and Japanese text produced clips; pronunciation not judged). 433 MB, 5.7 s clip in 0.7 s warm. See `README.md`.

**INSTALLABLE (audio.cpp, Supertonic 3), with two small gaps.** It is a card in the Extensions page (`audiocpp_supertonic_3_orig`, from `core/internal/serverpy/extcatalog/audiocpp.go`) and runs on the audio.cpp page. Gaps: (a) the page cannot pick a voice, (b) language is not sent (see section 5). Supertonic v1/v2 are not served; v3 supersedes them (same architecture family, more languages), so there is no reason to add them.

## 5. Solution
**Route: audio.cpp** (smallest, fastest, already in the app, ONNX would need a new runner kind, Python would need a new extension).

User instructions (this app):
1. Extensions page, search "Supertonic", install `Supertonic 3 Original-Dtype GGUF` (433 MB). The platform downloads it from Hugging Face and checks the sha256.
2. Open the audio.cpp page, choose the model, type the text, Generate. The result is a 44.1 kHz WAV.
3. No reference clip: Supertonic uses preset voices only.
4. Smaller: `supertonic_3_f16` (298 MB) is searchable in the audio.cpp searcher but not offered (family default only).

Gaps and the smallest change that closes each (for a later wave):
- **Voices.** The audio.cpp spec has no `ui.builtin_voices`; the 10 voices are the enum values of the request option `voice_id` (`options.request[name=voice_id].values`, default `M1`). The generator (`core/cmd/audiocpp-models/main.go:64`, field `builtin_voices`) therefore writes no `voices`, and the platform refuses any voice for the model (`server.go`: "has no built-in voices"). Result: only the default voice `M1` can be heard. Fix: in the generator, fall back to the `voice_id` enum when `builtin_voices` is absent, regenerate `models.generated.json` (about 20 lines + regeneration; the same fallback probably helps other families that expose voices as an option; not checked which).
- **Language.** audio.cpp's CLI takes `--language` (`en`, ..., `na`); the platform's `POST speech` has no language field and `LoadOptions` is empty for generated models. I did not find out what the HTTP server assumes when none is given (the clip below was English text). Non-English use is unverified. Fix: a `language` request/load option passed through for families that list one.
- Optional: ONNX route via a sherpa-onnx `supertonic` kind (new `kindSpec` with `discover`/`args`, needs a sherpa-onnx engine version that supports it, `v1.13.8` pinned today predates the 2026-03 archives, check). Not worth it while the audio.cpp route works.

## 6. Verified vs not
- **Ran it myself** (2026-12-07, GTX 1070 box, `go test ./internal/platform/audiocpp -run TestRealModelsSpeak` with `AUDIOCPP_REAL_MODELS=audiocpp_supertonic_3_orig`): download of 433 MB, checksum `ceede067...901b09` matched, installed, `Speak` returned a **3.88 s** clip, 342330 bytes (that is 44.1 kHz 16-bit mono), 2.4 s for the call (after server start, which is in the 167 s total with the download). The model folder was removed afterwards by the test; Rob's installed models are untouched. **Nobody listened to the clip**, voice quality, language handling and the tags are not checked.
- Only read, not run: all of the Hugging Face / PyPI / sherpa-onnx facts, the speed claim, other languages, `na`, expression tags, the f16 and q8 packages, the ONNX route.

## 7. Suggested reply to the issue
> Supertonic is available in the new app through audio.cpp: install "Supertonic 3 Original-Dtype GGUF" (433 MB, 31 languages, 44.1 kHz) from the Extensions page and use it on the audio.cpp page. It runs on CPU/GPU without Python. Note Supertone has archived the project, so v3 (which includes everything in the v1 you linked) is the version that is supported. Voice choice (M1-M5, F1-F5) is not exposed in the page yet; that is tracked as a follow-up.
