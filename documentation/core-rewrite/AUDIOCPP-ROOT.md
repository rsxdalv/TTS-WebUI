# audio.cpp models: root prompt (read all of it, then stop and wait)

You are the root session for the "every audio.cpp model, searchable and installable" work in this repository
(`C:\Users\admin\Desktop\tts-webui-golang`, branch `epic/flat-ui`, shared checkout with other sessions running at the same time). This session will be
forked: each fork gets one work package from the list at the end. **Do not start any package yourself.** Verify the state (section 9), answer in
five lines with what you found, and wait. This file holds everything done so far, so do not dig it up again; check a fact only if a package depends on it.

How the user (Rob) wants you to work: act on your own judgement, no go-ahead stops, report when the work is mostly done; keep the process proportional to
the change; effort "medium" unless a package needs more. The board rules of `~/.claude/CLAUDE.md` apply (`board` is installed, bin `lab`): the card of the
work described here is **LAB-93** (in Review; earlier card LAB-65.25). Each fork makes its own top card for its package (same milestone as LAB-93, if it has one).

## 1. What this is

audio.cpp (https://github.com/0xShug0/audio.cpp, a C++ runtime for speech models, GGUF files) is installed in this app as the `audiocpp` platform: a pinned
release zip (v0.9.6) with `audiocpp_server.exe`, run on loopback, one model loaded at a time. Models are downloaded from Hugging Face into
`platforms/audiocpp/models/<dir>/` with every file checked against a sha256. It has **152 model families** in its `model_specs/*.json` (18 tasks: tts 63, clone, asr 40, s2s, music,
design, sep, vc, sfx, vad, ...) and **479 packages** (quantisations and variants). Handwriting one entry per model does not scale, so the models are **generated**.

Rob's goals: all models available; tags (not hard limits) so a UI can filter out "test model", "broken", "third party" and so on; not only TTS; no arbitrary
size limit; several GGUF files per model; an "audio.cpp searcher" in the sidebar; later a dynamic, cached, ephemeral list for searching, where whatever is installed
joins an installed list.

## 2. State at the end of this work (all committed on `epic/flat-ui`, nothing pushed)

| Commit | What |
|---|---|
| `747af6e` | (LAB-65.25, earlier) the generated list: 39 TTS families from the audio.cpp repo only, Pocket and Kokoro stay hand-written |
| `d111841a` | the generator `-all` mode (every family and task, tags) and the searcher (a standalone server then) |
| `671e10c8` | the platform installs packages from other Hugging Face repos (per-package `repo` and `revision`) and models with several GGUF files; no 3 GB limit; `-pin-file` |
| `14ad01de` | reference clip for voice cloning: `reference` and `reference_text` on `POST speech`, the page's file input, family flags from the generator |
| the commit after it | the searcher merged into the main Go server (route, package, page), the standalone cmd removed, stale html removed, this file |

## 3. Where things are

| Path | What |
|---|---|
| `core/cmd/audiocpp-models/main.go` | **the generator** (package main). Reads the specs at a tag from GitHub, Hugging Face listings at a fixed commit, `docs/model_licenses.md`; writes JSON |
| `core/internal/platform/audiocpp/models.generated.json` | generated, embedded: **62 TTS families, 212 packages, 62 offered** (one default package per family). Input of the platform |
| `core/internal/platform/audiocpp/modelsearch/` | the searcher package (`search.go`, tests) with `catalog.json` embedded: **152 families, 479 packages, every task**. Generated with `-all` |
| `core/internal/platform/audiocpp/{generated,models,entry,server,handler,fetch}.go` | the platform: loader (`generated.go`, `modelsFromJSON`), `Model` struct and hand-written Pocket and Kokoro (`models.go`), install/status/remove (`entry.go`), the audio.cpp server process and `Speak` (`server.go`), the control API (`handler.go`) |
| `core/internal/platform/audiocpp` (`go doc -all`) | the platform's own notes: overview in `audiocpp.go`; the model list and its regeneration command on `generatedJSON` (`generated.go`); several GGUF files and other repositories on `Model.GGUFs` / `Model.Repo` (`models.go`); reference clips on `SpeakRequest` (`server.go`), `Model.Clone` / `ReferenceText` (`models.go`) |
| `core/internal/serverpy/extcatalog/audiocpp.go` | `audioDerived`: one catalog card per generated model, shown in the launcher's Extensions page |
| `core/react_ui_backend/core_audiocpp.go` | routes `GET status`, `POST speech`, `POST cancel` under `/api/go-data/audiocpp/` (proxy to the control API; the speech route allows 8 MiB) |
| `core/react_ui_backend/core_audiocpp_search.go` | routes `GET /api/go-data/audiocpp-search/{models, models/{family}, facets}` (switch `core-audiocpp-search`, on by default, same origin, read-only) |
| `frontend/src/pages/audiocpp.tsx` | the audio.cpp page (model select, voice, text, reference clip, generate, cancel) |
| `frontend/src/pages/audiocppSearch.tsx` | the searcher page (route `/audiocpp-search`, sidebar entry "audio.cpp searcher" in `components/Header.tsx`) |
| `frontend/src/functions/referenceWav.ts` | browser side of the reference clip: decode any audio, cut to 30 s, mono 24 kHz, 16-bit WAV, base64 |
| `core/internal/platform/audiocpp/real_install_test.go` | opt-in real run (section 7) |
| `core/internal/platform/audiocpp/audiotask.go` | **vc and sep (wave 2, 2026-12-07):** `Server.Process` (audio in, one file or several stems out), input checks and resampling, `needs_reference`, the docs of what audio.cpp's server wants (header comment) |
| `core/react_ui_backend/core_audiocpp.go` | now also `POST /api/go-data/audiocpp/process` (80 MiB body) |
| `frontend/src/pages/audiocppProcess.tsx` | the convert-and-separate page (route `/audiocpp-process`, menu Tools > Convert and separate); `/audiocpp/<id>` of a vc/sep model redirects to it; History clips made by it link back to it (`audiocpp_proc_<id>` label) |

## 4. The data: generator, files, tags

Regenerate (needs the network, about 2 minutes per file; the Hugging Face API rate-limits bursts, so `get` retries 429/5xx with pauses and the tool **refuses to write** a file after a request that still failed):

```
cd core
# the searcher's catalog: everything
go run ./cmd/audiocpp-models -all -tag v0.9.6 -rev 047ec541cc3f7e50c583acd56e0177ae286c4078 -pin-file internal/platform/audiocpp/modelsearch/catalog.json -out internal/platform/audiocpp/modelsearch/catalog.json
# the platform's list: TTS families, GGUF, other repos included
go run ./cmd/audiocpp-models -tag v0.9.6 -rev 047ec541cc3f7e50c583acd56e0177ae286c4078 -tasks tts -third-party -add-family moss_soundeffect,stable_audio -also-offer stable_audio_3_small_sfx_q8_0,stable_audio_3_small_music_q8_0 -pin-file internal/platform/audiocpp/modelsearch/catalog.json -out internal/platform/audiocpp/models.generated.json
```

(When `-out` is the same file as `-pin-file` it is fine: the pin file is read first; diff the result.) `-rev` is the commit of `audio-cpp/audio.cpp-gguf`; every other repo's commit is
written into each package (`repo`, `revision`) and reproduced with `-pin-file` (or `-pin repo@commit`). Without a pin a repo is read at its main branch of that day.
Moving to a new audio.cpp release = new tag, new commits, new server pin in `pin.go`, read the diff.

What the generator decides, per package: `files` (rel, path, size, sha256: LFS files from the listing, files under 10 MB that the listing has no sha256 for are downloaded and hashed at the pinned commit),
`gguf` (the main GGUF = the first `.gguf` of the spec's file list: backbone / language model / GPT) and `ggufs` (all of them, when several), `size_mb`, `offer`, `why_not`, `tags`.
`offer` means "the **current platform** can install and run it with no more knowledge than the file list": the family's **default** package, a GGUF package, no broken file; `-max-mb` default 0 = no size limit.
Per family: `tasks`, `modes` (`streaming` or `offline`), `languages`, `voices` (spec `ui.builtin_voices`), `reference` (takes a reference clip: the `clone` task or the `speaker_reference` capability; 44 of the 62 TTS families),
`reference_text` (`optional` or `required`: the spec lists a `reference_text` request option; 24 families, `f5_tts`, `glm_tts`, `zipvoice` require it), `license` and `commercial_use` (from audio.cpp's docs), `status`, `spec` (URL), `tags`.

Tags (the UI filters on them):
- package: `third-party` (repo not under `audio-cpp/`; 140), `broken` (a file is missing from its repo or cannot be hashed; 3: `chatterbox_turbo_f16`, `reuse_f16`, `reuse_q8_0`), `gated` (needs a Hugging Face login; 4: Stable Audio 3 x3, Pocket safetensors; their sizes/hashes are unknown, files listed without sha256),
  `unsupported` (audio.cpp marks the download unsupported; 9), `not-gguf` + `safetensors`/`rknn` (39), `multi-gguf` (32), `tiny` (under 10 MB: real tiny models exist, VAD and wake-word detectors, so this is information, not "test"), `test-model` (spec status `testing` or the words test/demo/toy/dummy/smoke in its name or description; 2, both `chatterbox_turbo`).
- family: its status (`supported` 80, `experimental` 40, `community` 30, `testing`, `wip`), licence class (`noncommercial` 26, `commercial-conditional` 13, `commercial-unknown` 13), `no-package` (2: `mira_tts`, `builtin_audio_utils`), plus the package tags above (some = any package has it; `broken`/`test-model` = every package has it).
- The searcher's filters: a tag some package has filters packages, any other tag filters families; `no_tag` hides.

Numbers worth knowing: of the 62 offered TTS defaults, 19 are 1 GB or less, 39 are 3 GB or less, 23 are over 3 GB (DramaBox 18 GB, Fish Drama 3 23 GB, MiniMax H3 31 GB); 23 are hosted outside `audio-cpp/audio.cpp-gguf`; 6 have several GGUF files (LFM2.5-Audio 4, LFM3-Audio 2, XTTS v2 2, ZONOS2 3, ZONOS3 3, MiniMax H3 4).

## 5. How the platform handles the new cases (decisions, with the reason)

- **Other repos:** a package with `repo` and `revision` downloads from `https://huggingface.co/<repo>/resolve/<revision>/<path>`; `Model.Repo` names it; the card says it is not hosted by audio.cpp. sha256 is checked either way. The hashes come from the same publisher that serves the files: they catch corruption, not a compromised repo.
- **Several GGUF files:** the server gets the **main** GGUF as `path`; audio.cpp finds the others next to it (ZONOS2/3 docs: "pass the backbone file itself"; the server docs call `path` "an existing GGUF file or the complete package directory"). `EntryStatus` is "installed" only when every GGUF is there. The first-listed-is-main rule was checked on the spec lists of all multi-file TTS families and run on two.
- **Reference clip:** `POST speech` takes `reference` (WAV, base64 or data URI, at most 5 MiB = the server's inline limit) and optional `reference_text`; `Server.Speak` sends `voice_ref: {type: base64, data}` and **omits `voice`** (a reference replaces the voice). `reference_text` is sent **only** to a model whose `Model.ReferenceText` is set, because XTTS v2 answers HTTP 500 "unknown request option: reference_text" otherwise. A reference also goes with the one-word sample-rate probe.
- **Offline vs streaming:** about half the families have no stream; `Server.whole` asks for a WAV and reads the sample rate from the header; streaming models with an unknown rate get a one-word probe once. (Piper is 22050 Hz: a fixed 24000 would have played it too fast.)
- **Voices:** a model with no `builtin_voices` takes none (a voice is refused). `Model.Clone` (from `reference`) is what the page uses to show the file input.
- **Cards:** every generated model gets a catalog card saying plainly it is "Not checked in this app" with its upstream status, licence and commercial use; hand-written entries (Pocket, Kokoro: `Verified: true`, `Source` names the generated package they replace) win.
- **Sound effects and music (added by the non-TTS fork, package C, sfx first):** `Model.Task` is `sfx` or `music` for the families named by the generator's `-add-family` (MOSS-SoundEffect v2, Stable Audio 3; `-also-offer` adds the small SFX and Small Music packages, so four are offered: MOSS q8, SA3 small-sfx q8, small-music q8, medium q8). `server.json` gets `"task": "gen"` for them (docs/models: "Task `sfx` (`gen` route)"); `Server.Speak` posts `{"model", "request": {"text": <prompt>, "options": {...}}}` to `/v1/tasks/run` and takes the answer's `audio` (Base64 WAV) as it is (any rate, mono or stereo). The request options come from the spec (`Model.Options`, written into the generated file); `POST speech` takes `options`, refuses unknown names and out-of-range values with HTTP 400 (`RequestError`), refuses a voice or reference clip, and `GET status` lists `task` and `options` per model, from which the page builds its fields. A cancelled run stops the server (an offline run is not cancelled by closing the request). **Not verified against a real server:** the exact shape of the run route's answer (read from the stream route's docs: `audio` Base64 WAV, `sample_rate`) and whether the Vulkan build runs these models at a usable speed on the GTX 1070; nothing was downloaded (smallest model is 1.6 GB). MOSS's licence line comes from a generator override (docs/model_licenses.md has no row for it).
- **Request options for speech models (wave 2):** the generator writes `options` for every offered family (71 of 76), minus ones a browser cannot fill (`path`, `audio_path`, `*_file`, lists, `reference_text`, which has its own field). `POST speech` takes them in `options`, `checkOptions` validates them and refuses a missing **required** one with HTTP 400 naming it (Maya1 `instruct`: seen on the real route with the model not installed), `SpeakRequest.extra` sends them in the `options` object of `/v1/audio/speech`; the page shows a field per option, a red `*` and a disabled Generate until the required ones are filled. Supertonic's voices are the enum option `voice_id` (the `voice` field is refused for it).
- **vc and sep (wave 2):** `Model.Task` `vc` (voice conversion) and `sep` (stem separation), server task `vc`/`sep`, always offline. `POST /api/audiocpp/process {model, audio, reference?, reference_text?, options?}` (relay `/api/go-data/audiocpp/process`) answers `{folder, model, task, seconds, files:[{name, wav, seconds}]}`; the main file (vocals, converted voice) is saved in the History layout, other stems beside it as `<folder>__<stem>.wav`; label `audiocpp_proc_<id>`. Input must be 16-bit WAV (the page converts), at most 48 MiB; HTDemucs and the RoFormers get 44.1 kHz (resampled by the platform), **Tone Color VC gets clip and reference at 22.05 kHz** (its server refuses other rates without libsoxr), MiocCodec/TF-GridNet resample inside. **BS-RoFormer Q8_0 on Vulkan (GTX 1070) gives full-scale noise; the platform sets the session option `weight_type=f32` for it** (`Model.sessionOptions`; the CLI shows the same fault, so it is audio.cpp's). `server.json` `max_request_body_bytes` is 96 MiB (it was 1 MiB: reference clips over about 16 s did not fit). Path-typed options are refused from requests (RVC `voice_model_path`).
- **Not done on purpose:** no load options for generated models (`load_options` empty; Pocket needs `language`), eSpeak only for Kokoro and the five families of `espeakFamilies` (`models.go`), from the app's one shared copy (`core/internal/platform/espeak`, Windows x64; run with Piper only), the other 12 task kinds (asr, s2s, vad, midi, svc ...) are searchable, not installable; `voice_isolator` (s2s), Chatterbox's `vc` (a second task of a TTS package), `vevo2` and `soulx_singer` (need extra inputs) are not offered as vc/sep.

## 6. Verified, and not

Verified by automated tests (`go test ./internal/platform/audiocpp/... ./internal/serverpy/extcatalog ./react_ui_backend`; `npx vitest run src/functions/referenceWav.test.ts`): per-package URLs, several-GGUF install/status/config, reference + transcript with a fake audio.cpp server (`TestMain` in `server_test.go` re-executes the test binary as the fake), the speech route with the reference, the searcher's filters and the merged routes.

Real runs on this machine (Windows, GTX 1070, Vulkan build; the length of the clip was checked, **nobody listened to any of them**):
- Pocket TTS Small (110 MB), Piper Lessac (59 MB, offline, 22050 Hz): earlier (LAB-65.25), through the app's speech route.
- LFM2.5-Audio Q8_0: 4 GGUF files from `LiquidAI/LFM2.5-Audio-1.5B-GGUF`, 1.7 GB, all checksums matched, 3.52 s clip.
- ZONOS3-Mini PTQ: 3 files from `Zyphra/ZONOS3-Mini`, 1.1 GB, 3.47 s clip.
- XTTS v2 Q8_0 (541 MB; 2 GGUF + `mel_norms.bin`, `onicubag/xTTSv2-GGUF`): installs; without a clip the server says "voice cloning requires a reference WAV"; **not re-run with a clip after the transcript fix**.
- Pocket TTS Small cloned from a 5.6 s Kokoro clip: accepted, 3.52 s out; whether the voice follows the reference is **not checked**.
- The searcher merged route was checked against a real `gosrv` and the page in the browser (152 families, filters work). The audio.cpp page's reference input was **only type-checked**, never clicked; the main app was not run end to end.
- **Wave 2 (2026-12-07), through the real routes** (control API + relay, scratch install root, Vulkan GTX 1070, i5-4690K; clips made with Kokoro/Piper; nobody listened, checks are numeric): HTDemucs Q8_0 (59 MB) 8 s stereo mix -> 4 stems 44.1 kHz stereo, 2.4 s first run with server start, 1.5 s mono input (mono is accepted, stems mono), 60 s in 10 s (RTF 0.17, server working set 580 MB), stems sum to the input within 0.4 % power error; HTDemucs 6 stems Q8_0 (40 MB) 6 stems, 1.6 % error; BS-RoFormer Q8_0 (164 MB) vocals + derived instrumental: garbage without the fix, with `weight_type=f32` vocals rms 0.0356 (HTDemucs vocals 0.0367), 8 s in 32 s including load; MelBand-RoFormer Q8_0 (240 MB) fine without it (CLI, RTF 0.8, not run through the route); TF-GridNet (31 MB) two speakers out at 8 kHz mono, 13 s; MiocCodec Q8_0 (285 MB) vc: male clip (f0 117 Hz) with a female reference (195 Hz) -> 194 Hz, 7.92 s kept, 2.3 s; Tone Color VC F32 (124 MB) the same pair -> 185 Hz (partial), 0.7-1.3 s; Supertonic 3 (433 MB) speech with `voice_id` F1 (f0 183 Hz) vs M1 (121 Hz), `seed`/`speed` accepted, 5.7 s clip in 0.7 s warm (RTF 0.13); Spanish/Russian/Japanese text gives clips with no language option (the language is not a request option; correct pronunciation not judged). The convert-and-separate page was driven in the browser pane (model select, file inputs, run, one player and download link per stem, `/audiocpp/<id>` redirect) for HTDemucs and Tone Color VC.
- **Not run in wave 2:** Seed-VC (3 GB, which route the server picks is open), RVC (1.2 GB), MeanVC2 (1.5 GB), ZONOS2, Fish, Maya1 (refusal path only), ACE-Step (offered Q8 5.9 GB), memory of the larger models, cancel on a long run, CPU backend for BS-RoFormer (a CPU CLI run was started and not waited for).
- **Most of the 62 offered models have never been run.** Some will need a load option, a reference clip, or data they are not given.

## 7. How to run things (this machine)

- Install root with a working platform: the repo root itself (`platforms/audiocpp/` is gitignored): audio.cpp 0.9.6 Vulkan build; installed models: `kokoro-82m-q8`, `piper_lessac_medium_orig`, `pocket-en-q8`, `pocket_tts_small_english_18m_refl_f32`. **Do not delete these.**
- Opt-in real run (downloads, starts the server, speaks, **removes the model folder afterwards unless `AUDIOCPP_REAL_KEEP=1`** — set KEEP for a model that was already installed, and do not re-download big models in a loop):
  `AUDIOCPP_REAL_INSTALL=<repo root> AUDIOCPP_REAL_MODELS=audiocpp_<package id>[,..] [AUDIOCPP_REAL_REFERENCE=<wav> | AUDIOCPP_REAL_REFERENCE_MODEL=kokoro-82m] [AUDIOCPP_REAL_KEEP=1] go test ./internal/platform/audiocpp -run TestRealModelsSpeak -v -timeout 40m` (package ids are in the JSON as `id`; the package name is `audiocpp_<id>`).
- The merged server for a browser check: `go build -o <scratch>/gosrv.exe ./react_ui_backend/cmd/gosrv` then `gosrv -root <repo root> -port 7790` (add `-core-url`/`-core-token` for routes that need the control API, like `status` and `speech`); Vite: `cd frontend; VITE_API_PROXY=http://127.0.0.1:7790 npx vite --port 3012` (port 3002 is somebody else's dev server; leave it). Kill only your own processes.
- Gotchas: on this machine `go build`/`go test` sometimes fails with "openfdat ... too many levels of symbolic links": set `GOTMPDIR` to a scratch folder (but then `react_ui_backend`'s `TestFoldersTildeIsTheHomeFolder` fails on path separators: run that package with the default temp dir). `gofmt -l` also lists `cmd/tts-webui/main.go` (not ours). Python on Windows writes CRLF unless `newline=''`. Double backslashes collapse in bash/python heredocs (use the Edit/Write tools, or `chr(92)`). A `rm` inside `sh -c` is blocked by the safety check; delete single files directly.
- **Committing in the shared checkout:** other sessions have uncommitted edits in files you also touch (`Header.tsx`, `routes.tsx`, `core_onnx.go`, others). Commit from a private index: pin `BASE=$(git rev-parse HEAD)` once, `GIT_INDEX_FILE=<scratch>/idx`, `git read-tree $BASE`, `update-index --add` your whole files, for a mixed file build `git show $BASE:path` plus your edit and `hash-object -w` + `update-index --cacheinfo`, `write-tree`, `commit-tree -p $BASE`, check `git diff --stat $BASE $NEW` lists only your files, `update-ref refs/heads/epic/flat-ui $NEW $BASE`, then `git reset -q HEAD -- <your paths>` and never leave staged changes in the shared index (do not `git rm --cached`, `git add`, or `git stash` there). Commit messages end with the Co-Authored-By line the harness gives.
- Other sessions working now: a **sandboxed UI extension platform** in the frontend (`frontend/src/ext-host`, `schema-ui`, `frontend/examples/ext-page-audiocpp/` — a UI-only audio.cpp page that calls the host's `status/speech/cancel` routes; the speech route now accepts a reference, which that page does not send yet) and the **ONNX searcher**, which was merged into the server at `3ff7c87a`: the onnx platform builds a live catalog (`Platform.CatalogServer`, nine sherpa-onnx releases and Hugging Face, cached under `platforms/onnx/catalog/`),
the control API serves it at `/api/onnx/catalog/` behind the token, port 3000 relays it at `/api/go-data/onnx/catalog/` (refresh is local-only), and its page has an Install action; `cmd/onnx-models` stays as the same catalog standalone.
**That is the shape package D should copy** (read `core/internal/platform/onnx/catalog.go`, `handler.go`, `modelcatalog/`, `doc.go`). Keep out of other sessions' files; add, do not rewrite.

## 8. Known problems and decisions still open

- Disk space: 23 offered models are over 3 GB, up to 31 GB, and the platform has no free-space check before downloading (Rob said the 3 GB limit was arbitrary, so it is gone; a check is still missing).
- Nothing says which of the 62 work, which need load options (`language`...), a reference clip, or eSpeak data; no overlay file exists yet (the planned `models.overlay.json`: sample rate, load options, verification tier, hand voices). The `Verified` flag is Go code only.
- The platform runs `tts`, `sfx`, `music`, `vc` and `sep`; the other task kinds (asr, s2s, svc, midi, vad ...) are searchable but not installable. Packages that are not GGUF (34 safetensors, 5 rknn) and gated ones are not installable.
- The searcher is read-only and static (embedded snapshot of audio.cpp v0.9.6 and its Hugging Face commits). The generator is `package main`, so the runtime cannot refresh the list; the installed list does not know about it.
- The audio.cpp page lists every installed model in a select; with 62 possible models it needs grouping by family and a variants view (q8/bf16), which the "Folded" pages sessions did for other families.
- Wave 2 loose ends: `ext_pages.go` has an allow-list of routes extension pages may call and it does not include `process` (left alone on purpose); the relay's client times out after 10 minutes, so a longer run is a 502; Seed-VC's route (`route` has no spec default; docs say `v2_vc`) and RVC's input rate are unchecked; `TestRealCatalogRequires` counts the tracked entries (uv=45) and fails in a checkout that has a fetched catalog cache (`data/extensions-catalog-fetched/` makes it 49).
- Nothing is pushed; no PR.

## 9. First thing you do (root session)

Check, in this order, and report in five lines: `git log --oneline -8` (the commits of section 2 are there), `git status --short | grep -i "audiocpp\|referenceWav"` (nothing of ours uncommitted), `go test ./internal/platform/audiocpp/... ./react_ui_backend` from `core/` (green; use a scratch `GOTMPDIR` for the first, the default for the second), `board task view LAB-93` (Review, with the summary). Then stop and wait for your fork's package.

## 10. Work packages (one per fork; each is independent unless noted)

A. **Smoke-test the offered models.** Install and speak with every offered TTS default of 1 GB or less (19; the clone-free ones first: `chatterbox_turbo`, `gradium_phonon`, `inflect_v2`, `kitten_tts`, `supertonic`, `soprano_tts`, `sanotts`, `tiny_voca`, then the cloning ones with `AUDIOCPP_REAL_REFERENCE_MODEL=kokoro-82m`), keep the ones that were installed before, remove the rest. Record per model: runs / error text / needs (load option, reference, transcript, data). Output: a small committed table and a hand overlay for what is learned (sample rate, `load_options`, `Verified`), plus tags `needs-reference`/`needs-load-option` if worth it. Mind the downloads: small ones only, one install at a time.
B. **Disk-space check and "download anyway".** Free space of the models folder before `Create`; refuse with a clear message, or ask (UI) for models over a threshold; show size on the card (it is already in the description). Platform + page + card.
C. **Non-TTS tasks.** Make `modelConf.Task` per model (asr, music, s2s, sep, vad ...), the routes and the page for at least ASR (`/v1/audio/transcriptions`) and one more, install of those families' default packages. Needs a decision on which pages exist.
D. **Dynamic searcher.** Turn the generator's logic into a package the server can call (with a cache file and TTL, like `internal/platform/onnx/modelcatalog`), `POST refresh`, keep the embedded snapshot as the fallback; mark which catalog entries are installed (join with the platform's models) and let an installed model join the "installed" list; an Install action from the searcher (calls the existing install path of the Extensions page). The ONNX platform already did this (`3ff7c87a`, see section 7): copy its shape (live catalog in the platform, control API behind the token, relay on port 3000, Install action), do not invent another.
E. **Gated repositories.** A Hugging Face token setting and use it for listing, hashing and downloading gated packages (Stable Audio 3, Pocket safetensors); never log or echo the token.
F. **audio.cpp page UI.** Click through and fix the reference-clip input in a real browser against a running app; group models by family with variants (q8/bf16, other languages) and tags (hide broken/test/third-party), reuse the searcher's data; coordinate with the UI-only audio.cpp extension page under `frontend/examples/ext-page-audiocpp/` (it must send `reference` too, or be told it cannot).
G. **Several-GGUF and cloning families beyond what ran.** Run ZONOS2 (8.4 GB), LFM3-Audio, MiniMax H3 only if Rob agrees to the download; check the "first GGUF is main" rule on each; check XTTS v2 with a clip (541 MB, installed per run: use KEEP).
H. **Docs and housekeeping.** Push the branch and open a PR when Rob says so (then use the ccd_pr tools).

Each fork: make your own board card, keep changes to your package, commit from a private index, and report with the numbers and what you did not verify.
