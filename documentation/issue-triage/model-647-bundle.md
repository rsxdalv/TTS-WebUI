# Issue triage: #647 (Step-Audio-EditX, Fish Audio S2, SoulX-Singer, "StableAudioX")

| issue | verdict | effort | one line |
|---|---|---|---|
| [#647](https://github.com/rsxdalv/TTS-WebUI/issues/647) | keep (1 of 4 done, unreleased) | SoulX conversion M, EditX M, AudioX M | Fish S2 Pro runs on `main` through audio.cpp; the other three cannot be run from the app. |

Checked 2026-12-09 against `origin/main` (058345ce) and release v1.5.2, which has none of the four. Builds on [the 2026-12-07 research](../archive/core-rewrite/model-requests/647-step-audio-editx-fish-s2-soulx-singer-audiox.md) (sizes, VRAM, licences, routes). Nothing was run or downloaded.

| model | today | licence | size / VRAM | languages | upstream last push | add it? |
|---|---|---|---|---|---|---|
| Fish Audio S2 Pro | Installable, studio at `/audiocpp-ui/fish_audio` | Fish Audio Research (non-commercial) | 6.0 GB Q8 | 80+ | 2026-12-07 | Done |
| SoulX-Singer | Listed in the audio.cpp searcher only | Apache-2.0 | 1.1 to 1.9 GB GGUF | zh, en, yue | 2026-05-29 | Conversion only, if singing is wanted |
| Step-Audio-EditX | Not served; no audio.cpp or ONNX build | Apache-2.0 (code) | about 9.7 GB; 12 to 16 GB VRAM | not rechecked | 2026-04-09 | Not now: needs a Python extension and a large GPU |
| "StableAudioX" (really HKUST AudioX) | Not served; no audio.cpp or ONNX build | CC BY-NC 4.0 (weights) | 6.0 GB | text prompts | 2026-03-10 | No: Stable Audio 3 covers text-to-SFX |

## Evidence

- Fish S2 Pro: `core/internal/platform/audiocpp/models.generated.json:3995`; `documentation/audiocpp-validate/RESULTS.md:114` is a PASS for `tts` (cloud CPU, non-silent output, nobody listened). Cloning was not covered by that pass.
- SoulX-Singer: in `modelsearch/catalog.json` (`soulx_singer`), absent from `models.generated.json`. Singing synthesis needs prepared lyric and note metadata files; conversion needs an `svc` route that does not exist.
- Step-Audio-EditX and AudioX: no spec in [audio.cpp model_specs](https://github.com/0xShug0/audio.cpp/tree/main/model_specs) (checked after v0.9.8, 2026-12-08); nothing in the extension catalogs.
- Unload (asked for in the issue): `POST /api/audiocpp/stop` exists (`core/internal/platform/audiocpp/handler.go:51`), but I found no button for it in `frontend/src`. A button is effort S. The 2026-12-07 note says there is no route; that is out of date.

## Draft reply

> Thanks for the list. Fish Audio S2 Pro is now available on the main branch through the audio.cpp engine (about 6 GB, non-commercial licence); it is not in a release yet. SoulX-Singer has an audio.cpp build but cannot be run from the app yet, because it needs prepared lyric and note files. Step-Audio-EditX and AudioX (the "StableAudioX" link is AudioX, not Stable Audio) would each need a new Python extension, and none is planned right now. For text-to-sound-effects, try Stable Audio 3 small SFX on the same audio.cpp engine.

If Rob wants EditX or AudioX built after all, drop "none is planned right now".

## Outside this issue

`core/internal/serverpy/extcatalog/catalogdata/extensions.json:543` installs TangoFlux from `github.com/rsxdalv/tts_webui_extension.tangoflux`, which returns 404; the root `extensions.json` uses the local `engine-repos/` folder instead.
