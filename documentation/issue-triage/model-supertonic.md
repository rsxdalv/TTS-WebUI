# Issue triage: Supertonic (2026-12-09)

| issue | verdict | effort | one line |
|---|---|---|---|
| [#627](https://github.com/rsxdalv/TTS-WebUI/issues/627) | close-fixed | none | Supertonic 3 runs through audio.cpp on `main`; not in the latest release (v1.5.2) yet |

## #627 add supertonic model

The issue is a bare link to `Supertone/supertonic` (v1, English). Earlier research and a real run: [627-supertonic.md](../archive/core-rewrite/model-requests/627-supertonic.md).

**Evidence (checked `epic/sfx` and `origin/main`; nothing run today)**
- `core/internal/platform/audiocpp/models.generated.json`: family `supertonic`, status supported, 31 languages, `voice_id` M1-M5 / F1-F5, `speed`, `seed`, `num_inference_steps`.
- `frontend/src/audiocpp-ui/families/supertonic.tsx`: its own page with a voice picker, speed and quality presets; present on `origin/main`.
- `documentation/audiocpp-validate/RESULTS.md:151`: `audiocpp_supertonic_3_orig` PASS.
- Weights come from `audio-cpp/audio.cpp-gguf` on Hugging Face, so Supertone's archiving does not break the download. File listed there today, hash `ceede067...901b09`, 433 MB.
- Release v1.5.2 (2026-08-31) has no `core/internal/platform/audiocpp`, so release users do not have it.
- No Python extension for it in `extensions.json`; none needed.

**Model facts**
- Licence: code MIT, weights BigScience OpenRAIL-M (commercial use allowed, with use restrictions).
- Size: 433 MB (`orig`, `q8_0`), 298 MB (`f16`). VRAM not measured.
- Upstream: [archived](https://github.com/supertone-oss-archive/supertonic), development ended. No newer versions will come.
- v1 and v2 are not served; v3 supersedes them. Not worth adding.
- Not verified: pronunciation in any language, expression tags, speed claims.

**Side note:** sections 5 and 7 of the older note still say voice choice is not exposed. That is out of date; use the reply below instead.

**Draft reply**
> Supertonic is now supported on `main` through audio.cpp, without Python. Install "Supertonic 3" (about 433 MB) from the Extensions page: it has 10 preset voices, speed and quality settings, and 31 languages. It is not in v1.5.2, so it needs a build from `main` or the next release. Supertone has since archived the project, so v3 is the final version; we are not adding v1 or v2.
