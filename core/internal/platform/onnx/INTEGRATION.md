# platform/onnx: the onnx platform (P8)

The design written before the build is in git: `git show 9036666c:documentation/core-rewrite/PLATFORM-DESIGN-ONNX.md`.
Seam: D23 and [platform/INTEGRATION.md](../INTEGRATION.md). This file says what was built, what differs from the design
and what was run. **Windows x64 and CPU only.**

## Why it is built this way

- A platform and not a `uv` entry: sherpa-onnx's `sherpa-onnx-offline-tts` is a native program with onnxruntime inside
  its archive, so no Python, torch or venv is involved. It is run as a child process, not linked (D1, D2).
- The Windows archive is `shared-MT`: small, with the MSVC runtime linked in (not tried on a machine without that
  runtime). The `static` archives are 100 MB to 1 GB.
- Models are installed on demand from a live list because the sherpa-onnx `tts-models` release holds hundreds of
  voices; a pinned catalog entry per model does not scale. Only the curated Kitten nano is pinned.
- Licences: sherpa-onnx and the pinned Kitten nano model are Apache-2.0. The model folder carries `espeak-ng-data/`
  (espeak-ng is GPL-3.0, not verified from the folder); it is downloaded at install and never redistributed.

## What it is

| Piece | Where |
|---|---|
| `platform/onnx` | `Install` (pinned sherpa-onnx **v1.13.8** `win-x64-shared-MT-Release`, sha256 checked, unpacked beside `runtime.new` and swapped, `platform.json` last); `Create` / `Remove` / `EntryStatus` for a pinned model (`models/<dir>`, `entry.json` last; a folder without it is `Partial`); `Command` (`offline-tts`, no shell); `Generate` (one child process per clip, killed on cancel, temporary folder removed always). |
| `handler.go` | Control API `/api/onnx/engines` and `/api/onnx/speech` (loopback + token, like `platform/openai`). The clip is saved by `openai.SaveClip` (P7's exported wrapper in `platform/openai/clip.go`) in the layout History reads. |
| `react_ui_backend/core_onnx.go` | Port 3000 routes `GET /api/go-data/onnx/engines`, `POST /api/go-data/onnx/speech` (switch `core-onnx`). |
| `extcatalog` | `Options.ONNX`; the plan installs the `onnx` platform first (`onnxplatform.go`), installed state of an onnx entry comes from the platform, uninstall removes the model and keeps the platform. |
| Catalog | One entry in `extensions.json`: `tts_webui_onnx.kitten_nano` with `"requires": ["onnx"]`. The model pin (URL, sha256, size) lives in Go (`pin.go`), not in the catalog. |
| Vite | Page `/onnx` (`frontend/src/pages/onnx.tsx`), header link `ONNX`. Install stays on the launcher's Extensions page. Cancel aborts the request. |

## Differences from the design

- **Runtime v1.13.8, not the latest v2.0.3.** In v2.x espeak-ng is gone, and both the Kitten and the Piper packages fail
  there ("No lexicon available" / "phoneme_codepoints is empty"); run on 2026-11-25. Moving to 2.x needs a lexicon or an
  external phonemizer: a later change.
- Voices are numbered 0 to 7 ("Voice 0"). **The count 8 is not verified** (the runtime accepted sid 0 to 99 without
  error) and the numbers are not mapped to speaker names.
- The text goes on the command line: at most 4000 characters, and it may not start with a dash (it would be read as an
  option). Both are refused with a 400, not changed.
- `--kitten-length-scale` is the only speed option passed, so `Generate` is Kitten-only until a second model kind exists.
- The clip's folder name carries `openai_` (`saveGeneration` prefixes the engine name); the metadata says `onnx_kitten-nano`.
- Not built: free-disk and path-length pre-flight (the uv platform has them), uninstalling the platform from the page,
  an Extensions page row for the platform itself (it appears as a requirement, and as ready once installed).
- `platform.Entry` has no model field, so a model is found by the entry's `package_name`.

## Verification (2026-11-25, Windows 10, Go 1.27.4)

| Line | Result |
|---|---|
| Unit tests (fake runtime = the test binary): install, entry, generate, remove; bad checksum (runtime and model) leaves nothing; cancel of a download then install again; cancel of a generation kills the process and leaves no file; request validation; archive path escape refused; handler token, engines, speech saves a clip, cancelled request saves nothing | pass |
| `TestRealInstallAndGenerate` (`ONNX_REAL_ROOT`): real download of runtime and model with checksums, real clip (non-silent), cancel of a long generation, remove | pass (26 s, cold) |
| Real launcher binary in a scratch folder (`%TEMP%\onnx-e2e`, `--start`, Gradio host not installed, no Python anywhere) | `GET /api/ext/list`: the entry says `Requires: onnx: install the onnx platform: ...` |
| Install from the launcher's Extensions page | the Install button of the row was clicked in the browser pane (by script, `button.click()`, not a pointer click); runtime then model downloaded and checked; entry `installed`, requirement `ready` |
| Generate from the Vite page `/onnx` on port 3000 | text set with the page's form input, Generate clicked (pointer); a 4.0 s clip in `outputs/`, `<audio>` loaded with duration 3.95 s, waveform image loaded |
| History | the page `/outputs/outputs` lists the clip with its audio |
| Cancel a generation (long text, request dropped after 2 s through port 3000) | log `generation cancelled`; no `sherpa` process; no new folder in `outputs/`; `platforms/onnx/tmp` empty (done with `curl -m 2`, not the Cancel button) |
| Remove the entry through the launcher API | model folder gone, platform still `ready` |
| Cancel an install during the model download (client dropped after 1.5 s), then install again | listed not installed, log `Cancelled: ... install again to continue`; the second install completed |
| Pre-existing check `TestRealCatalogRequires` | updated to expect one `onnx` entry |

`gofmt`, `go vet ./...`, `go test ./...` pass in `core`; `tsc -b` shows one error that was there before
(`src/pages/extensions/[name].tsx`, missing generated `extensions/link`); `node build-static.js` built.

## Not run

- Linux, WSL, macOS: the pin refuses them ("Windows x64 only in this version"). Not run.
- GPU runtimes (CUDA, DirectML): not built, not run.
- A wrong checksum against the real downloads: run on 2026-11-26 on Linux through a remapped pin (not run on Windows).
- The Cancel button of the `/onnx` page (the same request abort was done with `curl`).
- The Generate button was not tried with a speed value, and voices other than 0 were only run from the command line
  (sid 0, 3, 7, 8, 15, 99 gave clips).
- A real install that is interrupted while the runtime (not the model) downloads, through the page.
- The espeak-ng data licence (GPL?) was not verified from the model folder.
- Shared files edited here (also touched by other sessions): `extensions.json` (one entry), `extcatalog` (`catalog.go`,
  `install.go`, `installed.go`, `requires.go`, `uvplatform.go`), `launcher/extensions.go`, `launcher/serverpy.go`,
  `frontend/src/routes.tsx`, `frontend/src/components/Header.tsx`.

## After the merge with main (P0-P7), 2026-11-25

Main's side was taken for every conflicted file and the onnx additions were re-applied by hand (launcher `extensions.go`,
`serverpy.go`, `extcatalog` `catalog.go`, `install.go`, `installed.go`, `requires.go`, `uvplatform.go`, `Header.tsx`, `routes.tsx`).
Re-run on a fresh scratch folder from the merged tree (Windows, launcher `--start --no-browser`, no Python installed by hand):
onnx install through the launcher API, generate (4.5 s clip, listed by History), cancel (no process, no clip), remove (platform kept);
audio.cpp: Pocket TTS CPU installed and a 3.0 s clip generated; Kokoro (P6 own-venv engine, CPU row): installed and `open` started it,
and its Gradio config answered through the router on port 7770. A Kokoro clip was **not** generated (the model download was not run).
The page clicks were not repeated after the merge; the API calls the page makes were.

## Models on demand, several engines (2026-11-30)

A model no longer has to be declared in advance. The Onnx searcher page (`/onnx-search`, standalone catalog server
`core/cmd/onnx-models`) lists the `tts-models` release; **Install** on a row calls `POST /api/go-data/onnx/install`
(`{name, url, sha256, size}`, answers one JSON object per line) and `Platform.InstallModel` does the rest:

- The request is checked (`checkSpec`): the URL must be exactly `<prefix>/<name>` for a prefix in `DefaultModelPrefixes`
  (the sherpa-onnx `tts-models` release), the sha256 is **required** (80 assets list none: they are refused), no pinned
  model is installed a second time, and `NeedFor(name)` must say the kind runs. The kind and engine come from the name,
  never from the request.
- The engine the model needs is installed first when it is missing (`InstallEngine`). Engines live side by side: the
  default (`RuntimeVersion`, v1.13.8) in `runtime/` as before, any other in `runtimes/<version>/` with an `engine.json`
  written last. `engines` in `pin.go` pins v1.13.8 and v2.0.3 (v2.0.3 was **not downloaded or run**: no kind lists it).
- The files are found in the archive (`kinds.go`: `discover`), not hard-coded: Piper's model is `<voice>.onnx`, Kitten
  micro/mini's is `model.onnx`. What was found (`Layout`) goes into `entry.json` with the whole `Model`, written last; the
  package id is `onnx:<archive name without .tar.bz2>`. A restart reads the manifests back (`UserModels`).
- Kinds that run: `kitten` and `vits` (Piper voices, not fp16), both on v1.13.8 (v2.x breaks them). Each kind owns its
  options and its speed option (`--kitten-length-scale`, `--vits-length-scale`). Kokoro, Matcha, other vits families,
  zh/ja voices with dictionaries, other tasks (speech to text ...) and Hugging Face repos are listed by the catalog with
  the reason they are not offered (`Annotate`).
- The number of voices of an installed model is not known (Kitten: 8 as for nano, unverified; Piper: unknown = 0, the
  page then takes a number). `Uninstall` of a catalog model: `POST /api/go-data/onnx/uninstall {package}`; the engine
  stays. Removing the platform is refused while such a model exists.
- Tests: fake runtime and fake release server (`ondemand_test.go`): engine installed on demand, files discovered, options
  passed per kind, refusals, a bad archive leaves no folder, a second engine side by side, install stream and uninstall.
  **Not run:** a real download and clip of a catalog model (needs the release's files; Piper and Kitten micro/mini);
  Linux/macOS (still Windows x64 only).

### Through the running app (2026-11-30)

A real launcher build in a scratch folder (`--start --dev`, control port 7981, router 7883, a Vite on 5199, no Python):
the Onnx searcher on the **control port** page, search "piper en_US amy low", **Install** on `vits-piper-en_US-amy-low-int8`
(engine v1.13.8 downloaded first, then the voice; progress lines streamed into the page), the row turned to Open and Remove,
the voice appeared under Text-to-Speech in the sidebar, its `/onnx/<id>` page generated a 3.9 s clip (waveform and `<audio>`
loaded, saved under `outputs/`), the page reloaded and the voice was still installed, **Remove** deleted the model and kept
the engine. Found and fixed on the way: the install route was not marked privileged (a LAN peer could have started it on the
normal port); it now answers on the control port only (`core_onnx.go`, `TestOnnxInstallIsPrivileged`), and the page says so
on the normal port (`PrivilegeNotice`). A page reload during an install (a Vite hot reload caused by another session's edit)
cancelled it cleanly: "Cancelled ... install again to continue". Not run: Kitten through the page, other browsers.

### Status after the on-demand work (2026-11-30): what is wired, what is not

Wired into the app's own server (the launcher, the control API and port 3000's routes):
`GET/POST /api/go-data/onnx/{engines,speech,install,uninstall}` (install is a control-port action, uninstall local-only), the
engine list with the user-installed models, the ONNX page and the sidebar (Text-to-Speech group and the ONNX entry), and the
refusal to remove the platform while a catalog model uses it.

**The search is wired too (2026-11-30, later the same day).** The live catalog (`modelcatalog`, README in `cmd/onnx-models/`)
is mounted by the platform: `Platform.CatalogServer()` builds it (the nine sherpa-onnx releases and Hugging Face, lists cached in
`platforms/onnx/catalog/`, `GITHUB_TOKEN`/`HF_TOKEN` read if set), `Handler` serves it at `/api/onnx/catalog/...` behind the
same loopback and token check, and `core_onnx.go` relays `GET /api/go-data/onnx/catalog/{path...}` and `POST .../catalog/refresh`
(local-only). The Onnx searcher page reads `/api/go-data/onnx/catalog` by default; its "Catalog" field can still point at a
standalone `cmd/onnx-models`. Run through a scratch launcher build: 4019 models from the app's own route, Kitten micro found
with "Runs on sherpa-onnx v1.13.8" and an Install button, refresh from loopback worked. Tests: `TestHandlerServesTheCatalog`,
`TestCatalogServerHasEverySource` (onnx), `TestOnnxCatalogRelay`, `TestOnnxCatalogTiers` (react_ui_backend).

### Names and groups in the sidebar (2026-11-30)

A model installed from the catalog has a readable title worked out from its archive name each time the models are listed
(`FriendlyTitle`, `title.go`; `UserModels` overrides the stored title, so models installed earlier get one without a reinstall):
`kitten-mini-en-v0_8` is "Kitten mini 0.8 (en)", `vits-piper-en_US-amy-low-int8` is "Piper en_US, amy, low, int8". The engine list
(`GET engines`) has a `family` ("kitten", "piper", another vits collection, or the kind) next to `language`. The sidebar
(`frontend/src/functions/mergedOnnx.ts`) puts Kitten models in the Kitten TTS entry as variants ("ONNX · Kitten mini 0.8 (en)"),
the voices of any other family into one folder entry ("Piper (ONNX)") with a folder per language, and `/onnx`'s submenu likewise;
a model with no family stays an entry of its own. Checked in the running dev app with the five models installed here.
Not done: the `/merged` page lists a folder's voices flat (fine for a handful, not for hundreds).

Kitten is one family like Piper: the engine list says `size` ("nano 0.8", "micro 0.8", "mini 0.8") for the pinned nano and the catalog
models alike (`sizeOf`, `voiceOf`, `precisionOf` read the archive's name, so a pinned model describes itself the same way); the
sidebar has one "ONNX · Kitten" link (in Kitten TTS) and one "Kitten (3)" under ONNX, and the page picks the size (and the build,
when a size has several). A picker with one choice is not shown. The speech contract is the same for every Kitten model
(`{package, input, voice, speed}`, the kitten options, 8 voices as for nano: not verified for micro and mini).

### What a model is a build of (2026-11-30)

`GET engines` has `build_of`: the extension package of the Python model the engine is another build of (Kitten ->
`tts_webui_extension.kitten_tts`, Piper -> `tts_webui_extension.piper_tts`; `familyBuilds` in `title.go`). The sidebar's one
generic join (`frontend/src/functions/platformBuilds.ts`) puts the model in that entry; a model with none is an entry of its own.

### Removing a runtime from Settings > Storage (2026-11-30)

Settings > Storage > ONNX and > audio.cpp show the runtime (version, size, its programs) above the models, with a **Delete runtime**
button that asks first and lists what it does. `POST /api/go-data/onnx/uninstall-runtime` and `.../audiocpp/uninstall-runtime` (this
computer only; the control API's `/api/onnx/uninstall-runtime` and `/api/audiocpp/uninstall-runtime`) call `Platform.RemoveRuntime`: it
deletes platform.json first, then the runtime (ONNX: `runtime/` and `runtimes/`; audio.cpp: `bin/`, `server/`, and the server is stopped) and
**keeps the models**. Unlike `Uninstall` (the Extensions page: the whole folder, models included, refused while a model needs it), the
models stay on disk and work again after `Install`, which replaces only the runtime folder. While the runtime is missing the ONNX engine
list calls every model not installed (it needs the runtime to run); Storage still lists them from their folders.
Tests: `TestRemoveRuntimeKeepsTheModelsAndInstallRepairsIt` (both platforms), `TestHandlerRemovesTheRuntime`.
**Not run:** a real delete in the running app (it would remove the installed runtimes of this checkout).

**Restore (the undo of a runtime removal).** `RemoveRuntime` first writes `platforms/<name>/runtime-removed.json` (label, build or
engines, size, when). `POST /api/go-data/onnx/restore-runtime` and `.../audiocpp/restore-runtime` call `RestoreRuntime`, which downloads
the same thing again and streams progress like an install (`{"line":..}` ... `{"done":true,"ok":..}`): audio.cpp installs the recorded
build (row) at the version this app pins (it says so when that differs from the removed one); ONNX installs the default engine and every
other engine that was recorded **or that an installed model runs on** (the models are the fallback when the record misses a version).
It downloads a program, so it is a control-port action (Privileged), unlike the removal. The record goes when the runtime is installed
again by any way (also the Extensions page); the disk endpoint (`GET /api/go-data/disk/platforms`) reports it as `removed`, and Storage
shows **Restore runtime** while the runtime is missing and a record exists. Tests: `TestRestoreRuntimeInstallsTheRemovedBuildAgain`
(audio.cpp), `TestRestoreRuntimeInstallsTheEnginesAgain` and `TestHandlerRestoresTheRuntime` (ONNX).
**Not run:** a real restore (a download of about 250 MB for audio.cpp, 65 MB for ONNX); the page flow was run against a faked stream.
