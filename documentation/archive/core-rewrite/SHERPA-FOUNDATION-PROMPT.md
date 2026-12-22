# sherpa-onnx round: foundation session

You are the foundation session of a round that wires many sherpa-onnx model families into this app
(GitHub `rsxdalv/TTS-WebUI`). Part 1 is the current setup, read from the code on 2026-12-08: trust it and do
not re-explore; open a file when you change it. Part 2 is your work. About 19 family sessions will start from
the branch you push, so what you write for them (Part 3) matters as much as the code.

First commands:

```
git fetch origin epic/sfx
git checkout -B claude/sherpa-base origin/epic/sfx
```

You may have been started on `main`; the work is based on `epic/sfx`. Push `claude/sherpa-base`. If that
push is refused, push the branch you are allowed to and put its name first in your final report.
There is no `board` command on this machine.

## Part 1: current setup

### Backend, `core/internal/platform/onnx/` (Go 1.27.4, module `github.com/rsxdalv/TTS-WebUI/core`)

| File | Holds |
|---|---|
| `pin.go` | `RuntimeVersion = "v1.13.8"`; `engines` (Windows x64 archives only, v1.13.8 and an unused v2.0.3); `Archive{URL,SHA256,Size}`; `Model{Package,Dir,Title,Kind,Engine,Archive,Files,Voices,Rate,License,Language,User,Layout}`; one pinned model, Kitten nano |
| `onnx.go` | `Options{Root, Env, Runtime *Archive, Engines, Models, Client, ModelPrefixes, Program, Threads, GOOS, GOARCH}`; `Platform` (install, repair, remove, `fetch` = download, check, unpack, probe, rename); `programName()` hard-codes `sherpa-onnx-offline-tts`; `Command` accepts only the logical program `offline-tts`; `modelArgs` compares `l == (Layout{})` |
| `kinds.go` | `Layout{Model,Voices,Tokens,DataDir,Lexicon}`; `kindSpec{engines, voices, speed, discover(dir), args(dir, layout)}`; `kinds` map with `kitten` and `vits`; `discoverCommon` (exactly one top-level `.onnx`, plus `tokens.txt`); `NeedFor(asset)` switch (Kitten, Piper; fp16 refused); `Annotate` (non-TTS = "not built"); `ModelPrefix = "onnx:"`, `PackageFor` |
| `install.go` | `DefaultModelPrefixes` = the `tts-models` release URL only; `maxModelBytes` 1 GB (stated size); `checkSpec` (bare `.tar.bz2` name, sha256 required, URL = prefix + name); `InstallModel` writes `entry.json` last; `dirFor` cuts to 40 characters; `UserModels` skips kinds not in `kinds` |
| `fetch.go` | `download` (sha256 checked); `extractTarBz2` drops the top folder and fails on any link or special file |
| `generate.go` | `Request{Package,Text,Voice,Speed}`; `Generate` runs the program once into `platforms/onnx/tmp/gen-*`, adds `--sid`, the kind's speed option, `--output-filename`, then the text; `--num-threads` comes from `Command` |
| `handler.go` | control API `/api/onnx/` (loopback + token): `engines`, `speech`, `install`, `uninstall`, `uninstall-runtime`, `restore-runtime`, `catalog/...`; `Engine` row struct; JSON bodies capped at 1 MB, unknown fields rejected; `speech` saves with `openai.SaveClip(root, now, "onnx_"+dir, text, title, voice, wav)` |
| `title.go` | `FriendlyTitle`, `FamilyOf`, voice, precision, size, `familyBuilds` |
| `catalog.go` | `CatalogServer()`: nine sherpa release tags plus Hugging Face, cache in `platforms/onnx/catalog/` (not in git), `GITHUB_TOKEN` optional |
| `modelcatalog/` | `github.go` (`SherpaReleases`, `Asset{Name,Size,Digest,URL}`), `parse.go` (`ParseName`), `tasks.go` (task names; `asr-models` also holds the VADs), `server.go` (search routes) |
| tests | `ondemand_test.go` (`newOnDemand` fake releases and program), `real_test.go` (opt-in, `ONNX_REAL_ROOT`), `onnx_test.go`, `handler_test.go`, `title_test.go` |

`ParseName`: `kitten`, `kokoro`, `matcha`, `vits` (sub-family piper, mms, coqui, mimic3, melo) are named kinds.
Anything else: kind = first word, two words after `streaming`, `nemo`, `nemotron` (`streaming-zipformer`,
`nemo-parakeet`); `pocket` becomes `pocket-tts`; a leading `sherpa-onnx-` is dropped; precision tokens are taken out.

### Elsewhere

- Relay for the browser: `core/react_ui_backend/core_onnx.go` (route list, `Privileged`, `LocalOnly`,
  `onnxPaths` map; POSTs go through `requireJSON` and `readBody`, so check the body size limit for audio).
  Tests: `core_onnx_test.go`, `privileged_test.go`.
- Control API is mounted in `core/internal/launcher/serverpy.go` (`onnx.NewHandler`).
- Extensions page: `core/internal/serverpy/extcatalog/onnxplatform.go` (the pinned model only).
- OpenAI API: `core/internal/openaiapi/`; `launcher/openai_api.go` picks the transcription engine (Python
  Whisper only today). MCP: `core/internal/mcp/` (`provider_speech.go`, `provider_audiocpp.go`, no ONNX one).
- An audio-input platform to copy: `core/internal/platform/audiocpp/audiotask.go` (WAV checks, several
  output files saved in the History layout), route `core_audiocpp.go` (`process`, large bodies).
- Cloud validation to copy: `tests/audiocpp-validate/run.sh` (on `origin/claude/audiocpp-validate-base` if
  your checkout does not have it).

### Frontend, `frontend/src/` (Vite, React)

`pages/onnx.tsx` (speak), `pages/onnxSearch.tsx` (catalog, install, uninstall), `pages/onnxOverview.tsx`;
`functions/onnxEngines.ts` (`OnnxEngine`, `useOnnxEngines`, `onnxEngineHref`), `functions/mergedOnnx.ts`;
`routes.tsx` (`/onnx`, `/onnx/:pkg`, `/onnx-search`); `components/Header.tsx` (menu);
`pages/outputs/generationView.ts` (History: `onnx_*` links to `/onnx`);
`pages/audiocppProcess.tsx` and `functions/referenceWav.ts` (file input to WAV in the browser).
Tests: `npx vitest run <file>`; types: `npx tsc --noEmit`.

### The runtime on Linux

The app offers Windows only. For validation use
`https://github.com/k2-fsa/sherpa-onnx/releases/download/v1.13.8/sherpa-onnx-v1.13.8-linux-x64-shared.tar.bz2`,
sha256 `c0bdb7907d3a74bba1d55d22bf4d9fa75586cf1530614ebe88a27b9118e015c4`, passed in as `Options.Runtime`
(no change to `pin.go`). If `extractTarBz2` rejects a link in it, unpack it in the script instead.
Programs in the Windows build of the same release: `sherpa-onnx` (streaming ASR), `-offline`, `-offline-tts`,
`-vad`, `-vad-with-offline-asr`, `-offline-denoiser`, `-online-denoiser`, `-offline-source-separation`,
`-offline-speaker-diarization`, `-offline-audio-tagging`, `-offline-language-identification`,
`-offline-punctuation`, `-online-punctuation`, `-keyword-spotter`. No speaker-verification program.

### Models (catalog of 2026-11-30, 1166 sherpa entries)

Runnable today: Piper (352) and Kitten (4). 210 assets have no GitHub digest. 176 `asr-models` entries are
hardware-only builds (rk35xx, ascend, qnn). `*-tn.tar.bz2` archives are text normalisation, not voices.
Matcha needs a vocoder from the `vocoder-models` release, which the catalog does not list.

## Part 2: your work

1. Check that you can download from `github.com` releases and call `api.github.com` for
   `k2-fsa/sherpa-onnx`. If not, stop and report it: the whole round depends on it.
2. Commit a snapshot of the release asset lists (name, size, digest) under
   `core/internal/platform/onnx/testdata/assets/`, so family sessions test without the API.
3. `tests/sherpa-validate/run.sh <asset>...`: Linux runtime into a scratch root, then each model through the
   app's own install and run code, with a mechanical check of the output; the model is deleted afterwards.
   Add a helper that streams an asset through sha256 without storing it.
4. Commit the `--help` output of every program above to `testdata/help/`.
5. Kind registry: one file per family, `kind_<unit>.go`, registering name, shape, program, asset-name match,
   file discovery, arguments and output parsing. `NeedFor`, `Annotate`, `Command`, the install probe and
   `Generate` read the registry. A family session must be able to add its unit without editing shared files.
6. `Layout` becomes role to file; existing `entry.json` files (old field names) still load.
7. Install: allow the other release prefixes and `vocoder-models`, bare `.onnx` assets, and a model that
   needs a second asset. The sha256 comes from the server's own catalog, or from
   `checksums/<unit>.json` (one file per unit) for assets with no digest, never from the request.
8. Catalog: hide hardware-only builds and the `*-tn` archives.
9. Five shapes, each with a control route, relay, request and response types, History saving and tests:
   speech (existing, plus optional reference clip, reference text, language), transcribe (audio to text),
   process (audio to audio files), analyze (audio to segments or labels), punctuate (text to text).
10. UI shell for the four new shapes: route, menu entry, a minimal working page file and a typed client.
    Later sessions polish pages; family sessions do not touch the frontend.
11. One worked example for each new shape, run for real: `whisper` (transcribe), `enhancement` (process),
    `vad` (analyze), `punctuation` (text). These four units are then finished. Commit a short 16 kHz WAV of
    a known sentence for transcript checks.
12. `go test ./...` in `core` and `npx vitest run` in `frontend` pass; Piper and Kitten behave as before.

Out of scope: Hugging Face repos, GPU, runtime v2.x, speaker verification, live microphone, offering Linux
to users, and the family units below.

## Part 3: hand over to the family sessions

Write `documentation/archive/core-rewrite/SHERPA-BRIEF.md`, the one file a family session reads before working. It
must save them all exploration:

- Part 1 above, corrected to the code as you leave it.
- The registry interface with one example kind file quoted in full.
- Exact commands: set up Go, run the validation script, run their tests.
- A table of the remaining units, with for each: catalog count, program, argument names (from
  `testdata/help/`), the asset-name match, the smallest asset with a digest, and anything odd you saw.
  Units: other VITS with Piper fp16; kokoro; matcha; zipvoice; supertonic; pocket; NeMo with canary;
  offline zipformer; streaming; moonshine; sense-voice; paraformer; wenet; ASR long tail (dolphin, fire-red,
  funasr-nano, omnilingual, medasr, telespeech, cohere, qwen3, tdnn); source separation; diarization;
  audio tagging; language ID; keyword spotting.
- Rules: branch `claude/sherpa-<unit>` from `claude/sherpa-base`; add only your own files; test one model per
  distinct way of loading, no per-voice tests; a model that does not run on v1.13.8 stays listed with the
  reason and is not chased; run only your package's tests; push and report: unit, models offered, models
  run, what failed, what you did not verify.

Then push, and report: branch, what works for real, what is not verified, and anything a family session
would trip on.
