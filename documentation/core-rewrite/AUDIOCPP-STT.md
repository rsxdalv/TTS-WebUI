# audio.cpp speech-to-text: brief for the session that builds it

Read this whole file, then work. It holds what earlier sessions established, so do not rediscover it; check a fact only if a change depends on it.

## What Rob asked for (2026-12-08)

A session that researches and sets up the basics for speech-to-text with the audio.cpp models, **then splits into up to 38 forks, one for each group of STT**.
STT must also be **available on MCP, and maybe on the OpenAI-style API**. Work in the main checkout, as the earlier audio.cpp sessions did.

"Neat UI along the lines of Kokoro/Chatterbox" was the bar for the speech studios. Same here.

## Where and how to work

- Folder `C:\Users\admin\Desktop\tts-webui-golang`, branch `epic/sfx`, **shared with other running sessions**. `epic/sfx` is ahead of origin and is not pushed: do not push without asking.
- Other sessions have **uncommitted edits right now** (`git status`: among others `frontend/src/routes.tsx`, `components/Header.tsx`, `pages/tools.tsx`, `package.json`,
  `core/internal/daw/history/history.go`). Never `git add -A`, stash, reset or checkout. For your own new or untouched files:
  `git add <files> && git commit -m "..." -- <files>` (retry on `index.lock` or a ref lock). For a file that also holds someone else's hunks, commit from a private index:
  `BASE=$(git rev-parse HEAD)` once, `GIT_INDEX_FILE=<scratch>/idx git read-tree $BASE`, build the file as `git show $BASE:path` plus your edit (`hash-object -w`, `update-index --cacheinfo`),
  `write-tree`, `commit-tree -p $BASE`, check `git diff --stat $BASE $NEW` lists only your files, `update-ref refs/heads/epic/sfx $NEW $BASE`, then `git reset -q HEAD -- <your paths>`.
- Commit messages end with the Co-Authored-By line your harness gives.
- **Do not run or download models on this computer** (Rob's instruction for the current audio.cpp work). Go tests, `npx tsc --noEmit -p .` and vitest are fine. Models are validated on cloud machines (below).
- Rob's installed models under `platforms/audiocpp/models/` stay.
- Rob's way: act on your own judgement, no go-ahead stops, report when mostly done. Never message other sessions. Hand wide fact-finding to a `sonnet` subagent.
- Board (`board`, bin `lab`): make one top card for this goal; **no cards for forks**. Related cards: LAB-93 (audio.cpp models), LAB-174 (studios), LAB-175 (platform gaps), LAB-182 (cloud validation).

## Forks

The way that worked for 76 speech studios: you build the shared base first (platform, routes, studio kit support, MCP, OpenAI), commit it, **then** fork with the Agent tool
(`subagent_type: "fork"`, so each inherits your research). One fork per family, up to 38; the app refuses more than **20 concurrent subagents**, so launch in waves.
Forks work in the main checkout, own only their own files, commit them, run **no** tests, type-check, servers or browser, download nothing, and answer in at most 6 lines (what was made, what is wrong or missing).
Type-check once yourself after the last fork (all 76 studio files passed first time that way), then check the pages in a browser if you want: faking the server answers in the page
(`window.fetch` for `/api/go-data/audiocpp/status` and the POST routes) checks every page with no model installed. Watch out: a page reload drops the fake.

## State of STT today

None. audio.cpp's catalog (`core/internal/platform/audiocpp/modelsearch/catalog.json`, 152 families) has **40 with `asr`** (35 asr only). 38 have an offered default package; `audio8_asr` and `edda_asr`
have only downloads audio.cpp marks unsupported. They show in the searcher (`/audiocpp-search`) and cannot be installed. The platform has no transcription code at all.
Four installable families also list `asr` and are only used for speech today: `firered_audio`, `lfm2_audio`, `lfm3_audio`, `ming3_audio`.

## The platform (what an `asr` task has to touch)

| Path | What |
|---|---|
| `core/cmd/audiocpp-models/main.go` | The generator. `-tasks` (default `tts`), `-match all|any`, `-add-family` (families run as another task, a `task` per package), `-also-offer`, `-pin-file` |
| `core/internal/platform/audiocpp/models.generated.json` | The installable list (generated, embedded): TTS families plus sfx, music, vc, sep. ASR families are not in it |
| `generated.go` | Loads it (`modelsFromJSON`); `p.Task` of `sfx|music|vc|sep` becomes `Model.Task`; `fixups()` (MiniMax-H3, MioTTS); `espeakFamilies` |
| `models.go` | `Model` (Task, Options, Languages, SessionFiles, Espeak), `serverTask()` (what `server.json` gets), `mode()`, hand-written Pocket and Kokoro |
| `server.go`, `audiotask.go`, `gen.go` | The server process, `Speak`, `Process` (vc, sep: audio in), option checks (`checkOptions`, `RequestError`). One server holds every installed model, lazy, one loaded at a time |
| `handler.go`, `audiotask_handler.go` | Control API `/api/audiocpp/{status,speech,process,cancel,...}`; status lists each model's task, options, languages |
| `core/react_ui_backend/core_audiocpp.go` | Relay `/api/go-data/audiocpp/...` with per-route body limits (speech 8 MiB, process 80 MiB); a 10 minute timeout |
| `core/internal/serverpy/extcatalog/audiocpp.go` | One catalog card per generated model (the Extensions page installs them) |
| `internal/platform/espeak` | The app's shared eSpeak (since `46bb0b0d`) |

Regenerate the installable list (needs the network, about 2 minutes). The commands recorded in `AUDIOCPP-ROOT.md` and `generated.go` are **stale**: they omit the vc and sep families.
This one is reconstructed from what the current file holds and was **not run**, so run it unchanged first and expect no diff, then add ASR:

```
cd core
go run ./cmd/audiocpp-models -tag v0.9.6 -rev 047ec541cc3f7e50c583acd56e0177ae286c4078 -tasks tts -third-party -add-family ace_step,bs_roformer,htdemucs,htdemucs_6stems,meanvc2,mel_band_roformer,miocodec,moss_soundeffect,mossformer2,rvc,seed_vc,stable_audio,tf_gridnet,tone_color_vc -also-offer stable_audio_3_small_sfx_q8_0,stable_audio_3_small_music_q8_0,maya1_q8_0,ace_step_turbo_q8_0 -pin-file internal/platform/audiocpp/modelsearch/catalog.json -out internal/platform/audiocpp/models.generated.json
```

An `asr` model needs a `task` written per package (as vc and sep got) and mapped in `generated.go`; `-add-family` documents only sfx, music, vc and sep today.
The searcher catalog carries no request options; the generator writes them for installable families.
Careful with the 4 families that do both: adding `asr` must not turn their speech entry into a transcription one.

## Frontend

- Studios: `frontend/src/audiocpp-ui/`. `types.ts` (`FamilyUi`, `UiGroup`), `registry.ts` (every `families/<family>.tsx` is found by itself), `useRun.ts` (inputs, one run, takes; knows speech and process only),
  `kit.tsx` (`Studio`, `Panel`, `InputPanel`, `AudioDrop`, `LanguagePicker`, option controls, `MoreOptions`, `GenerateBar`, `OutputPanel`, `Takes`), `FamilyPage.tsx`, `Gallery.tsx` (its `GROUPS` list needs an STT section), `shared/<group>.tsx`.
  Routes `/audiocpp-ui` and `/audiocpp-ui/:family`; `families/kokoro_tts.tsx` is the reference studio. STT needs a transcribe path in `useRun` and a transcript panel in the kit, done by you before forking.
- `/audiocpp/<id>` redirects to the family's studio (`pages/audiocpp.tsx`). The menu: `functions/audioCppModels.ts` (`audioCppModelHref`, tasks), `functions/merged.ts` and `platformBuilds.ts` (which group a model is listed in), `components/Header.tsx`.
- Audio input helpers: `functions/audioInput.ts` (16-bit WAV, 32 MiB cap in the browser), `components/AudioComponents.tsx` (`AudioPlayer`, `AudioInput`). The audio player code belongs to another effort: use it, do not change it.
- The running dev app on `http://localhost:7770` serves this checkout.

## Machine gotchas

- Go tests: set `GOTMPDIR` to a scratch folder, or they fail on temp-folder cleanup. `react_ui_backend`'s `TestFoldersTildeIsTheHomeFolder` then fails on path separators: run that package with the default temp dir.
- `extcatalog`'s `TestRealCatalogRequires` fails here because of a fetched catalog cache. Not yours.
- `gofmt -l` also lists files that merely have CRLF line endings.
- A `\\n` typed inside a bash or python heredoc reaches the file as a real newline: edit code with the Edit and Write tools.
- The Go app needs a restart to pick up platform changes.

## Validation (cloud, not this computer)

`tests/audiocpp-validate/` runs models on Linux x64 CPU cloud machines (`README.md`, `run.sh`, `ORCHESTRATOR.md`, and `core/internal/platform/audiocpp/validate_test.go`); speech, sep and MioTTS passed there.
Another session orchestrates the existing 75 models: leave its batches and branches alone. For STT, add an `asr` branch to `validate_test.go` (transcribe the clip `pocket_tts_small` already makes, compare with the known sentence)
so STT models can be batched later. Do not start cloud sessions unless Rob asks.

## The 38 families (default package, smallest first)

| # | family | name | default package | MB | status | modes | languages | commercial | hosted | other tasks |
|---|---|---|---|---:|---|---|---|---|---|---|
| 1 | `citrinet_asr` | Citrinet ASR | `citrinet_asr_q8_0` | 38 | supported | off | en | Yes |  |  |
| 2 | `moonshine_asr` | Moonshine Streaming ASR | `moonshine_streaming_tiny_q8_0` | 57 | experimental | off+stream | en | Yes |  |  |
| 3 | `kroko_asr` | Kroko Community ASR | `kroko_asr_community_q8_0` | 159 | community | off+stream | 10 languages | Yes |  |  |
| 4 | `samsone` | SAMSONE | `samsone_99m_bf16` | 191 | supported | off | en | Unclear |  |  |
| 5 | `whistle_asr` | Whistle ASR | `whistle_asr_f32` | 210 | experimental | off | 7 languages | Yes |  |  |
| 6 | `sense_asr` | SenseVoice-Small | `sensevoice_small_q8` | 242 | community | off+stream | 23 languages | Yes | third-party |  |
| 7 | `niagara_asr` | Niagara ASR | `niagara_19m_f32` | 243 | supported | off | en | Conditional |  |  |
| 8 | `owsm` | OWSM | `owsm_v4_base_102m_f32` | 316 | supported | off+stream | 151 languages | Yes |  |  |
| 9 | `gigaam_asr` | GigaAM ASR | `gigaam_v3_ctc_f16` | 421 | supported | off | 5 languages | Yes |  |  |
| 10 | `granite5asr` | Granite Speech 5.0 470M TurboCTC | `granite5asr_q8_0` | 481 | supported | off+stream | 7 languages | Yes |  |  |
| 11 | `canary_asr` | Canary 180M Flash | `canary_180m_flash_f32` | 722 | supported | off | en, de, es, fr | Yes |  |  |
| 12 | `haas_asr` | Haas-ja-v1.0 | `haas_ja_v1_q8_0` | 839 | community | off+stream | ja | Yes |  |  |
| 13 | `parakeet_tdt` | Parakeet-TDT 0.6B v3 | `parakeet_tdt_q8_0` | 873 | community | off+stream | 25 languages | Yes |  |  |
| 14 | `nemotron_asr` | Nemotron 3.5 ASR | `nemotron_asr_q8_0` | 887 | supported | off+stream | 40 languages | Yes |  |  |
| 15 | `fun_asr_nano` | Fun-ASR-Nano | `fun_asr_nano_2512_q8_0` | 996 | wip | off | auto, zh, en, ja | Yes | third-party |  |
| 16 | `phonon2_asr` | Phonon-2 | `phonon2_asr_q8_0` | 1128 | community | off+stream | en | Yes |  |  |
| 17 | `underdog_bark3` | Underdog Bark 3 | `underdog_bark3_standard_f16` | 1241 | community | off+stream | en | Yes |  |  |
| 18 | `vibeasr` | VibeVoice-ASR-BitNet | `vibeasr_bitnet_i2_s` | 1624 | community | off | 7 languages | Yes | third-party |  |
| 19 | `crisperwhisper` | CrisperWhisper 2.0 | `crisperwhisper_2_large_q8_0` | 1636 | supported | off+stream | 99 languages | No |  | align |
| 20 | `lfm2_audio` | LFM2.5-Audio | `lfm2_audio_1_5b_q8_0` | 1737 | experimental | off+stream | en, ja | Conditional | third-party | tts s2s |
| 21 | `moss_transcribe_diarize` | MOSS-Transcribe-Diarize | `moss_transcribe_diarize_bf16` | 1748 | supported | off+stream | auto, 50+ languages | Yes |  |  |
| 22 | `lfm3_audio` | LFM3-Audio | `lfm3_audio_2b_q8_0` | 2082 | experimental | off+stream | 18 languages | Conditional | third-party | tts s2s |
| 23 | `hviske_asr` | Hviske ASR | `hviske_asr_q8_0` | 2323 | supported | off | 15 languages | No | third-party |  |
| 24 | `qwen3_asr` | Qwen3-ASR | `qwen3_asr_1_7b_q8_0` | 2358 | supported | off+stream | 31 languages | Yes |  |  |
| 25 | `confucius4_r2t2` | Confucius4-R2T2 | `confucius4_r2t2_q8_0` | 2362 | community | off+stream | 30 languages | Conditional | third-party |  |
| 26 | `hviske_asr_v6` | Hviske v6 | `hviske_asr_v6_bf16` | 2673 | supported | off | da | No |  |  |
| 27 | `higgs_audio_stt` | Higgs Audio v3 STT | `higgs_audio_stt_q8_0` | 3011 | supported | off+stream | en | Yes |  |  |
| 28 | `granite_speech5` | Granite Speech 5.0 2B | `granite_speech5_2b_q8_0` | 3144 | community | off | 6 languages | Yes |  |  |
| 29 | `owsm_ctc` | OWSM-CTC | `owsm_ctc_v4_1b_f32` | 3859 | supported | off+stream | 151 languages | Yes |  |  |
| 30 | `cohere_asr` | Cohere Transcribe | `cohere_transcribe_bf16` | 3943 | supported | off | 14 languages | Yes |  |  |
| 31 | `voxtral_realtime` | Voxtral Mini 4B Realtime | `voxtral_realtime_q8_0` | 4868 | supported | off+stream | 13 languages | Yes |  |  |
| 32 | `index_echo` | Index-Echo-S2TT | `index_echo_s2tt_2b_orig` | 4869 | experimental | off | zh, en, es, ja | Yes |  |  |
| 33 | `audio_flamingo` | Audio Flamingo 3 / Next / Music Flamingo | `audio_flamingo_next_q4_k` | 5202 | supported | off | en | No |  |  |
| 34 | `vibevoice_asr` | VibeVoice ASR | `vibevoice_asr_q8_0` | 9401 | supported | off | auto, 51 languages | Yes |  |  |
| 35 | `vibevoice_asr_streaming` | VibeVoice ASR Streaming | `vibevoice_asr_streaming_7b_q8_0` | 9401 | supported | off+stream | 10 languages | Yes |  |  |
| 36 | `firered_audio` | FireRedAudio | `firered_audio_q8_0` | 13327 | experimental | off | zh, en | Yes |  | tts clone design edit |
| 37 | `ming3_audio` | Ming 3.0 Audio Tiny | `ming3_audio_tiny_bf16` | 19242 | experimental | off | zh, en | Yes |  | s2s tts clone |
| 38 | `nemotron_transcribe` | NVIDIA Nemotron 3.5 Transcribe 30B-A4B | `nemotron_transcribe_iq4_nl` | 21019 | experimental | off | auto | Yes | third-party |  |

Sizes are download sizes; 15 are under 1 GB and 6 over 5 GB. `status`, languages and licence are audio.cpp's claims. None has been run here.

## MCP, OpenAI API, existing STT and the audio.cpp server's transcription API

**This section is still being written** by the session that started you (a fact-finding subagent was running) and is committed a few minutes after you start.
Do the platform work first and re-read this section before touching MCP or the API. If it is still this placeholder by then, gather the facts yourself with a `sonnet` subagent
(start from `documentation/core-rewrite/MCP.md` and `OPENAI-API.md`).
