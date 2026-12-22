# Model-request issues: what is served, and the route

Wave 1 (2026-12-07): the 19 open model-request issues of github.com/rsxdalv/TTS-WebUI, each checked against audio.cpp first, then ONNX, then Python. One note per issue in this folder (coverage, evidence, user instructions, gap, suggested reply). Research only: nothing was posted to GitHub; the forks ran no models and downloaded nothing, except #627 (Supertonic), which has an earlier real run (3.88 s clip, nobody listened).

Order of preference: audio.cpp, then ONNX, then Python.

## Verdicts

| Issue | Model | Verdict | Route | Gap to close |
|---|---|---|---|---|
| [#627](627-supertonic.md) | Supertonic | **SERVED, run through the app's route** (433 MB, 2026-12-07) | audio.cpp | none: `voice_id` is an option (F1 vs M1: 183 vs 121 Hz), `seed`/`speed` work; there is no language option (31 languages, chosen from the text; Spanish, Russian, Japanese text gave clips, pronunciation not judged) |
| [#451](451-zonos.md) | Zonos | ZONOS3-Mini / ZONOS2 INSTALLABLE; v0.1 NOT SERVED | audio.cpp (new models); Python for v0.1 | v0.1 needs a Python extension (own venv, tangoflux shape) |
| [#615](615-maya1.md) | Maya1 | INSTALLABLE; options now flow; **not run** (3.8 GB Q8 now offered) | audio.cpp | none known: a missing `instruct` is refused with HTTP 400 naming it (checked on the real route); a real Maya1 run is still to do |
| [#590](590-vibevoice-1.5b-api.md) | VibeVoice 1.5B via API | UI served (Python ext), API not | Python ext + OpenAI adapter | adapter (~80 lines); #559 default `sdpa`; #562 is a slow download, not a hang |
| [#626](626-vibevoice-realtime-0.5b.md) | VibeVoice-Realtime 0.5B | NOT SERVED | new Python ext (own venv) | ~150 lines + page JSON |
| [#647](647-step-audio-editx-fish-s2-soulx-singer-audiox.md) | Step-Audio-EditX / Fish S2 / SoulX-Singer / "StableAudioX" | Fish S2 INSTALLABLE; SoulX SEARCHABLE ONLY; the others NOT SERVED | audio.cpp / Python | unload button; `svc` route; two Python extensions. "StableAudioX" is HKUST AudioX (non-commercial), not Stable Audio 3 |
| [#541](541-kyutai-tts.md) | Kyutai TTS 1.6B | NOT SERVED (Pocket TTS, same lab, is) | Python (`moshi`) | extension; the request for cloning cannot be met, the model has none |
| [#486](486-orpheus-tts.md) | Orpheus | NOT SERVED | Python (`llama-cpp-python` + SNAC) | extension; Windows CUDA build is the risk |
| [#593](593-seed-vc.md) | Seed-VC | **INSTALLABLE** (3 GB Q8 offered, `vc` task, page); **not run** | audio.cpp | the `vc` path is real-run for MiocCodec and Tone Color VC; Seed-VC's own route (`v2_vc`?) and Vulkan speed are open |
| [#515](515-playdiffusion.md) | PlayDiffusion | NOT SERVED | Python (hard: py3.11, fairseq2, 10 GB) | settle whether fairseq2 can be dropped first |
| [#398](398-uvr5-audio-separator.md) | UVR5 | audio.cpp `sep` **SERVED, run** (HTDemucs, BS-RoFormer, Mel-Band, TF-GridNet); the Python `audio_separator` extension is still a stub | audio.cpp | exact UVR MDX/VR models stay Python (ext rewrite, half a day) |
| [#596](596-karafan.md) | KaraFan | NOT SERVED as such; the same stems come from `sep` (run) | do not port; use `sep` | none beyond #398 |
| [#498](498-yue.md) | YuE | SEARCHABLE ONLY (`yue2`; wave 2 did not add it) | audio.cpp | add family, companion VAE package rule, hide server-path options |
| [#554](554-music-ai-studio.md) | Music AI Studio | not a model request; ACE-Step (audio.cpp) now offered, Q8 5.9 GB, **not run** | n/a | ask for the repo; DAW and music models already exist; ACE-Step's edit routes (`cover`, `repaint`) need audio input the music path cannot send |
| [#500](500-ultrasinger.md) | UltraSinger | NOT SERVED | upstream install/Docker | needs torch 2.8 vs our pinned 2.11; low priority |
| [#499](499-basic-pitch.md) | basic-pitch | NOT SERVED | small Python ext on the ONNX model | no torch-free install row exists |
| [#422](422-silero.md) | Silero v3 TTS | NOT SERVED, non-commercial | Piper ru voices (ONNX) meanwhile | optional Python ext |
| [#191](191-piper-audiobook.md) | Piper + audiobook export | Piper SERVED 3 ways; audiobook NOT SERVED | ONNX for voices | long-text/epub page (~400 lines Go) |
| [#434](434-ideas-for-integration.md) | list of 28 projects | mostly covered by the issues above | see note | do not add rvc-cli, MISST, so-vits-svc, Mangio-RVC-Fork, Harmonify, rvc-trainer |

## Cross-cutting gaps (each unlocks several issues)

1. **Audio-in tasks in the audio.cpp platform: DONE for `vc` and `sep`** (wave 2, committed 2026-12-07, real-run on small models). Still open: `svc`, `s2s` (voice_isolator, vevo2), `midi`, `asr`. SoulX-Singer's conversion and Chatterbox's `vc` are not offered yet.
2. **Request options for TTS families: DONE** (generator, `Speak`, page, required options refused with HTTP 400). Still open: options that name a file on the server (VibeVoice `voice_samples`, ACE-Step `reference_audio`, Fish `multi_reference_cond`) are dropped from the page, so those features need an upload route.
3. **audio.cpp models are not reachable from the OpenAI listener** (7778): the audio.cpp server uses a random loopback port. Any "via API" request hits this.
4. **Torch-free / alternative-torch install rows** for Python extensions: blocks #499 (no torch) and #500 (torch 2.8).
5. **Catalog is on audio.cpp v0.9.6**; v0.9.7 (2026-11-30) adds six families, none relevant here.
6. Smaller: companion-package rule in the generator (#498), `voice_id` fallback (#627), unload button on the audio.cpp page (#647), Q8 offers for ACE-Step (5.9 GB, the default is 9.6 GB) and Maya1.

## Not verified anywhere in this wave
Any model run other than Supertonic; Vulkan speed of any non-offered family on the GTX 1070; whether the Python extensions here install today under uv; every "suggested reply" is unposted.

Closed model-request issues (IndexTTS-2, Kimi-Audio, OpenVoice, CosyVoice, GPT-SoVITS, F5, seamless, Parler, fish-speech, vall-e-x, Stable Audio, MusicGen stereo, resemble-enhance, AudioSR, tortoise v3 ...) were not examined in this wave.
