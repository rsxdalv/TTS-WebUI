# Issue triage: Maya1 (2026-12-09)

| issue | verdict | effort | one line |
|---|---|---|---|
| [#615](https://github.com/rsxdalv/TTS-WebUI/issues/615) Maya1-TTS integration | close-fixed (on `main`, not in a release yet) | none (OpenAI speech API for audio.cpp: M, separate) | Served by audio.cpp with its own studio page; not in v1.5.2; not reachable from the OpenAI speech endpoint. |

## #615

Checked `origin/main` (Go rewrite, through #802) and `epic/sfx`. Nothing was installed or run for this triage.

- Offered in two sizes: original 6373 MiB and Q8_0 3853 MiB (`core/internal/platform/audiocpp/models.generated.json:8954-9080`).
- Studio page with voice description, emotion tags and sampling controls (`frontend/src/audiocpp-ui/families/maya1.tsx`, present on `origin/main`).
- Both packages passed a cloud CPU smoke run on 2026-12-08 (`documentation/audiocpp-validate/RESULTS.md:131-132`). A pass means non-silent audio; nobody listened, and speed and quality were not judged.
- Not released: the latest release, v1.5.2 (2026-08-31), has no audio.cpp code.
- The request also mentions SillyTavern. `core/internal/openaiapi` has no audio.cpp speech backend (only speech to text, `core/internal/launcher/openai_stt_audiocpp.go`), so that part is not served.
- No Python Maya1 extension exists, and one is not worth building next to the audio.cpp route.

Model: Apache-2.0 (SNAC codec MIT), English only, no voice cloning, 24 kHz. Weights last changed 2026-10-13, not gated ([Hugging Face](https://huggingface.co/maya-research/maya1)). Secondary sources quote 16 GB VRAM as the recommendation for the full model ([Marktechpost](https://www.marktechpost.com/2025/11/11/maya1-a-new-open-source-3b-voice-model-for-expressive-text-to-speech-on-a-single-gpu/)); VRAM and speed of the GGUF files on audio.cpp are unmeasured. The issue's "2 GB VRAM" figure is unconfirmed, and its `MayaResearch/maya1-fastapi` link now returns 404.

Upstream is active: [maya2-native](https://huggingface.co/maya-research/maya2-native) (Apache-2.0, streaming Indic + English, October 2026) is newer. Its audio.cpp support was not checked.

`documentation/archive/core-rewrite/model-requests/615-maya1.md` and its README still say Maya1 was never run; the validation report supersedes that.

Draft reply:

> Maya1 is now in the development version of TTS-WebUI through the audio.cpp engine: install the audio.cpp platform and the Maya1 model (about 3.9 GB for Q8, 6.4 GB for original precision), then describe the voice in plain words and put tags such as `<laugh>` or `<whisper>` in the text. It is not in the 1.5.2 release; it will come with the next one. It is not available through the OpenAI-compatible speech endpoint yet, so SillyTavern cannot use it for now. Thanks for the request, and sorry it took longer than the estimate above.
