# platform/onnx: the onnx platform

Runs ONNX speech models with sherpa-onnx's `sherpa-onnx-offline-tts`, one child process per clip. No Python, torch or
venv. **Windows x64 and CPU only.** The platform seam is described in [platform/INTEGRATION.md](../INTEGRATION.md); the
live model catalog is `modelcatalog/` ([its README](../../../cmd/onnx-models/README.md)).

## Why it is built this way

- A platform and not a `uv` entry: sherpa-onnx is a native program with onnxruntime inside its archive. It is run as a
  child process, not linked ([DECISIONS](../../../../documentation/core-rewrite/DECISIONS.md) D1, D2).
- The pinned runtime is the `shared-MT` archive: small, with the MSVC runtime linked in. The static archives are far
  larger.
- Models are installed on demand from a live list because the sherpa-onnx `tts-models` release holds hundreds of voices;
  a pin per model does not scale. Only Kitten nano is pinned.
- Licences: sherpa-onnx and the pinned Kitten nano model are Apache-2.0. The model folder carries `espeak-ng-data/`
  (espeak-ng is GPL-3.0); it is downloaded at install and never redistributed. A catalog model's licence is not listed:
  the app says to read the model card.

## On disk

```
platforms/onnx/runtime/                 the default engine (bin/sherpa-onnx-offline-tts.exe)
platforms/onnx/platform.json            written last: no file, not installed
platforms/onnx/runtimes/<version>/      other engines, each with engine.json written last
platforms/onnx/models/<dir>/            one folder per model, entry.json written last
platforms/onnx/catalog/                 cached catalog lists
platforms/onnx/tmp/                     the clip being generated
platforms/onnx/runtime-removed.json     what a removed runtime was, for restore
```

The marker files are written last, so a half-done install reads as not installed (a repair of an engine removes its old
marker first); a model folder without `entry.json` is partial. Every install can be run again after a cancel or failure.

**Downloads and archives** (`fetch.go`): the bytes go to a `.part` file and are renamed only when the sha256 matches.
The archive is unpacked into `<target>.new`, checked for the files it must hold, and only then replaces the target, so a
cancel or a bad archive leaves the target as it was. The archive's top folder is dropped. Only regular files and folders
are written; a path that leaves the target, a link or a special file fails the install.

## Engines

Engines are pinned in `pin.go` with their sha256: another release is a reviewed change of that file, never "latest".
The default (`RuntimeVersion`, v1.13.8) is the platform itself; others install side by side under `runtimes/`.

v2.x dropped espeak-ng, and the Kitten and Piper packages fail on it ("No lexicon available"), so both kinds run on
v1.13.8. v2.0.3 is pinned but no model kind lists it. Moving to 2.x needs a lexicon or an external phonemizer.

## Models

**Pinned:** the catalog entry `tts_webui_onnx.kitten_nano` (`extensions.json`, `"requires": ["onnx"]`); URL, sha256 and
size live in `pin.go`, not in the catalog. It is installed on the Extensions page. `platform.Entry` has no model field,
so a model is found by the entry's `package_name`.

**From the catalog** (`InstallModel`, the Onnx searcher page `/onnx-search`): the request is `{name, url, sha256, size}`
and is untrusted.

- `name` is a `.tar.bz2` file name with no path separator and no leading dot.
- `url` must be exactly `<prefix><name>` for a prefix in `DefaultModelPrefixes` (the sherpa-onnx `tts-models` release).
- The sha256 is **required**: an asset that lists none is not installed.
- A stated size over 1 GB is refused. Only the stated size is checked, not the bytes downloaded or unpacked.
- A pinned model is not installed a second time.
- The kind and the engine come from the name (`NeedFor`), never from the request.

The engine the model needs is installed first when missing. The model's files are found in the archive (`kinds.go`):
exactly one `.onnx` file and `tokens.txt`; Kitten also needs `voices.bin` and `espeak-ng-data`. What was found, with the
whole `Model`, goes into `entry.json`; the package id is `onnx:<archive name without .tar.bz2>`. A restart reads these
manifests back (`UserModels`), skipping one with an unknown kind or in a folder other than the one it names.

The folder is the archive name without `vits-`, cut to 40 characters (Windows path length). Two models whose names agree
that far share a folder, and installing the second replaces the first.

| Kind | Speed option | Voices of a catalog model |
|---|---|---|
| `kitten` | `--kitten-length-scale` | 8, as for nano |
| `vits`, Piper voices only | `--vits-length-scale` | unknown (0): the page takes a number |

fp16 builds are refused. Everything else the catalog lists (other TTS kinds and vits families, other tasks such as
speech to text, Hugging Face repos) is shown with the reason it is not offered (`Annotate`).

## Generating

The runtime is started without a shell, with `--num-threads=2` unless `Options.Threads` says otherwise. Cancelling the
request kills the process; the temporary folder is removed in every case, so no clip is left behind.

Requests are refused, never altered:

- The text must be non-empty valid UTF-8 without NUL, at most 4000 characters (it goes on the command line) and must not
  start with a dash (the program would read it as an option).
- `voice` is 0 or more, and below the model's voice count when that is known.
- `speed` is 0 (normal) or 0.25 to 4; the runtime gets a length scale of 1/speed.

The clip is saved with `openai.SaveClip`, in the layout History reads, under the label `onnx_<model dir>` (folder name
and `endpoint` in the metadata); History links it to `/onnx`. The metadata records speed 1 whatever speed was asked.

## Control API

`/api/onnx/`, loopback and header `X-TTS-Core-Token` only (otherwise 403). POST bodies of `speech`, `install` and
`uninstall` are `application/json`, at most 1 MB, with no unknown fields.

| Route | Body | Answer |
|---|---|---|
| `GET engines` | | one row per pinned and installed model, below |
| `POST speech` | `{package, input, voice, speed}` | `{folder, wav, png, json, seconds, bytes}`; 400 bad request, 499 cancelled, 502 runtime or not installed, 500 save failed |
| `POST install` | `{name, url, sha256, size}` | NDJSON `{"line"}`, then `{"done", "ok", "package"}`; 400 before anything streams |
| `POST uninstall` | `{package}` | catalog models only (a pinned one: 400; unknown: 404); the engine stays |
| `POST uninstall-runtime` | | `{removed: true}`; 404 with no runtime |
| `POST restore-runtime` | | NDJSON `{"line"}`, then `{"done", "ok"}`; 404 with nothing to restore |
| `catalog/...` | | `GET models`, `model`, `pin`, `files`, `facets`; `POST refresh` |

`install`, `uninstall`, `uninstall-runtime` and `restore-runtime` share one lock in the handler (409 while it is held).
The Extensions page installs through `extcatalog` with its own lock, so this one does not cover it.

A `GET engines` row has `package`, `name`, `installed` (the model and its engine), `platform_ready`, `detail`, `voices`,
`language`, `license`, `kind`, `engine`, `user` (installed from the catalog), `dir`, and what the pages group by:
`family` (`kitten`, `piper`, another vits collection, or the kind), `voice`, `precision`, `size` (Kitten: `nano 0.8`)
and `build_of` (the Python extension the model is another build of: `tts_webui_extension.kitten_tts` or
`...piper_tts`). Names and groups are read from the archive name (`title.go`) on every listing, so models installed
earlier get them without a reinstall.

**Port 3000** (`react_ui_backend/core_onnx.go`, switch `core-onnx`) relays these as `/api/go-data/onnx/...`. `install`
and `restore-runtime` download programs, so they are privileged: allowed on the control port, refused on the normal port
by default. `uninstall`, `uninstall-runtime` and `catalog/refresh` (it makes the server ask GitHub and Hugging Face) are
local-only.

**Catalog** (`CatalogServer`): the sherpa-onnx model releases and Hugging Face, trusted for an hour and cached on disk
so a restart or no network still has a list. `GITHUB_TOKEN` and `HF_TOKEN` are read if set (higher rate limits).

## Removing

- **A model:** its folder goes, the platform stays.
- **The platform** (its row on the Extensions page): all of `platforms/onnx`, models included. `extcatalog` refuses it
  while an installed entry requires it, or while a catalog model exists: those are in no catalog entry and would be
  deleted silently.
- **The runtime only** (Settings > Storage, `RemoveRuntime`): writes `runtime-removed.json`, deletes `platform.json`,
  then `runtime/` and `runtimes/`. Models and the catalog cache are kept; models read as not installed until the runtime
  is back.
- **Restore** (`RestoreRuntime`): installs the default engine and every other engine that was recorded or that an
  installed model runs on. The record goes when all are in, or whenever the default engine is installed by any route.
  `GET /api/go-data/disk/platforms` reports it as `removed`.

## Not built

- No free-disk or path-length pre-flight before a download.

## Not verified

- Linux, WSL and macOS have no pin and are refused. GPU runtimes (CUDA, DirectML) are neither built nor run.
- The `shared-MT` runtime on a machine without the MSVC runtime.
- The Kitten voice count of 8 (the runtime accepted sid 0 to 99), also for micro and mini. Voice numbers are not mapped
  to speaker names.
- The licence of the espeak-ng data, from the model folder itself.
- v2.0.3: never downloaded or run.
- A wrong checksum against the real downloads on Windows.
- A clip from Kitten micro or mini installed from the catalog.
- On the `/onnx` page: Cancel, and Generate with a speed.
- Interrupting the runtime download from a page; deleting and restoring a runtime in the running app.

Opt-in tests against the real downloads (`real_test.go`): `ONNX_REAL_ROOT`, `ONNX_REAL_PINS`, `ONNX_REAL_CATALOG`.
