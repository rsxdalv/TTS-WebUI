# platform/audiocpp: the audiocpp platform

The audio.cpp server binary, pinned and checksummed, and its models as catalog entries ([D2](../../../../documentation/core-rewrite/DECISIONS.md)).
Nothing here is Python. Everything it installs is under `platforms/audiocpp/`.

## What it is

| Piece | Where |
|---|---|
| Pins | `pin.go`: release `v0.9.6`, a CPU and a Vulkan build ("rows") for `windows/amd64` only. Linux and macOS builds are not pinned because nobody ran them, so they are refused with a sentence, never offered. |
| Platform install | `audiocpp.go`: download, check, unpack beside `bin/` (`bin.new`), check `audiocpp_server(.exe)` is in it, swap, write `platform.json` last. Repair is the same install again. |
| Models | `models.go`, `generated.go`, `entry.go`: one folder per model under `models/<dir>/`, `model.json` written last. |
| Server | `server.go`: one `audiocpp_server` per install folder, with a generated `server/server.json`. |
| Control API | `handler.go`, `/api/audiocpp/`. |
| Browser routes | `react_ui_backend/core_audiocpp.go`, switch `core-audiocpp`. |
| Install | The Extensions pages: a platform row for audio.cpp and the `audio.cpp models` group. The build is chosen at install and sent as `audiocpp_row` (`cpu`, the default, or `vulkan`). The platform is installed before a model; removing it is refused while a model needs it. |
| Page | `frontend/src/pages/audiocpp.tsx`: `/audiocpp` lists the installed models, `/audiocpp/<id>` generates (model, voice or reference clip, text, Generate, Cancel, the clip, a link to History). |

Clips are saved by `openai.SaveClip` in the `outputs/` layout History reads.

## Downloads

- Every file has a fixed URL, size and sha256 in the source tree. Model files come from a fixed Hugging Face commit, not `main`,
  so a file can change only by a reviewed edit.
- Bytes go to `<name>.part` and get the final name only after the checksum matches, so a cancelled or corrupt download never looks
  complete.
- A model file already there is hashed again, not trusted by its size. A cancelled model install keeps the finished files.
- Unpacking refuses a member with `..`, one that would land outside the folder, and a link.
- A platform install that is cancelled or fails the check leaves no installed state.
- The sha256 values come from the same publisher that serves the files: they catch a corrupt or swapped download, not a compromised
  release. There is no signature check.

## Server

- Started by the first generation, loopback only, on a free port. `lazy_load`, `max_loaded_models: 1` (a second model swaps the first
  out of memory), `log_request_body: false`.
- One process serves every installed model. When the set of installed models changes it is restarted at the next generation.
- Stopped before a model, the runtime or the platform is removed, and with the app; on Windows the job object also ends it when the
  launcher is killed. There is no idle stop.
- One generation at a time: a second one is refused as busy.

**Removing the runtime** (`RemoveRuntime`) deletes `bin/`, `server/` and `platform.json` and keeps the models. It leaves
`runtime-removed.json`, from which `RestoreRuntime` downloads the same row again (at the version the app pins now).

## Control API

Loopback and header `X-TTS-Core-Token`, otherwise 403. POST bodies that are read must be `application/json` without unknown fields.

| Route | What |
|---|---|
| `GET status` | the platform, every model (installed or not) and the server |
| `POST speech` | `{model, input, voice?, reference?, reference_text?}`: generate and save to `outputs/`. Text at most 20000 characters, body at most 8 MiB. 409 when busy or cancelled (`cancelled: true`), 502 when generation fails |
| `POST cancel` | stop the running generation; says whether the server had to be stopped |
| `POST stop` | stop the server |
| `POST uninstall` | `{id}`: delete a model's files; 404 for an unknown or not installed model |
| `POST uninstall-runtime` | delete the runtime, keep the models |
| `POST restore-runtime` | install the removed runtime again; streams progress as NDJSON |

## Browser routes

`/api/go-data/audiocpp/` forwards `status`, `speech`, `cancel`, `uninstall`, `uninstall-runtime` and `restore-runtime`.

- No route installs the platform or a model: that is the Extensions pages.
- `uninstall` and `uninstall-runtime` work from this computer only; `restore-runtime` downloads a program, so it is on the control port
  only, like an install.
- Cancel is open to whoever can generate (they can already tie the server up). `stop` is not offered to the browser.

## Cancel: what the server really does

Measured against `audiocpp_server` v0.9.6 (CPU build, Windows), not read from its docs:

| Case | Result |
|---|---|
| `offline` mode, plain JSON request, client closes | **The run is not cancelled**: it finishes on its own and the server answers nothing else until then |
| `streaming` mode, SSE request, client closes | **The run stops**: the next short request is answered in about a second |
| `GET /health`, `GET /v1/models` while busy | answer at once, so they say nothing about busy. A request with `busy_timeout_ms` does: 503 `server_busy` |

So cancel closes the stream, then probes with `busy_timeout_ms: 1000`; if the server is still busy after 8 s (`settle`) the process is
stopped and the next generation starts it again. An `offline` model has no other cancel than that stop.

## Models

`Models` is `handModels` (`models.go`) followed by the offered packages of the generated list. A model is known by `package_name`; an
entry pasted by hand for a model not in the list cannot be installed.

Hand-written models are the ones somebody ran in this app (`Verified: true`): they carry voices, load options, sample rate and eSpeak,
and `Source` names the generated package they replace.

- **Pocket TTS English q8** (`audiocpp_pocket_tts_en`): needs the load option `language`.
- **Kokoro 82M q8** (`audiocpp_kokoro_82m`): the voice prefix picks the language (`af`/`am` American English, `bf`/`bm` British,
  `ef`/`em` Spanish, `ff` French, `hf`/`hm` Hindi, `if`/`im` Italian, `pf`/`pm` Brazilian Portuguese, `zf`/`zm` Mandarin). The Japanese
  voices are left out: Japanese also needs MeCab and UniDic, which only the 889 MiB multilingual GGUF carries. Voice blends
  (`af_heart+af_bella`), which audio.cpp supports, are refused.

**eSpeak.** Every Kokoro language here except Chinese is phonemized by eSpeak NG. The release zip does not contain it, and Kokoro in
v0.9.6 has no session option for its path: it loads `espeak-ng.dll` by name. So the model carries a `Bundle`, the espeakng-loader 0.2.4
Windows wheel from PyPI (sha256 checked), of which only `espeak-ng.dll` and `espeak-ng-data/` are kept, in the model's `espeak/` folder.
The server is started with that folder first on `PATH` and as `ESPEAK_DATA_PATH`. **eSpeak NG is GPL-3.0-or-later**: the DLL is a
separate file the server loads, not linked into anything here, but whoever redistributes that folder has the GPL's source obligations.

## The generated model list

A hand entry per model does not scale, so `models.generated.json` (embedded by `generated.go`, written by `core/cmd/audiocpp-models`)
lists every TTS family of audio.cpp's `model_specs`, from `audio-cpp/audio.cpp-gguf` and from other Hugging Face repositories (community
and vendor), each package with its repository and commit, files with url, size and sha256, voices, languages, modes, upstream status,
licence and commercial use.

Regenerate (needs the network, a few minutes; it retries a rate limit and writes nothing if a request still failed):

```
cd core
go run ./cmd/audiocpp-models -tag v0.9.6 -rev <hf commit of audio-cpp/audio.cpp-gguf> -tasks tts -third-party -pin-file internal/platform/audiocpp/modelsearch/catalog.json -out internal/platform/audiocpp/models.generated.json
```

`-pin-file` takes the commit of every other repository from an earlier output (here the searcher's catalog, so both files agree);
without it each is read at its main branch of that day and the commit is written into the file (`-pin repo@commit` also works). Nothing
is resolved at run time and the output has no timestamps, so a rerun with the same arguments changes nothing. A new audio.cpp release
means a new tag, a new commit, a new pin in `pin.go` and a read of the diff.

The same tool with `-all` writes the searcher's catalog (`modelsearch/catalog.json`), served at
`/api/go-data/audiocpp-search/` (switch `core-audiocpp-search`) for the "audio.cpp searcher" page.

**What is offered.** One package per family at most gets a catalog card (`offer: true`): the default package (if the spec does not name
exactly one, the `q8_0` one, else the first), in GGUF format, every file with a sha256 (the generator hashes small files the listing has
none for), and within `-max-mb` (default 0, no limit: the card shows the size, some are tens of GB). The rest stay in the file with
`why_not` and `tags`. Offered does not mean usable: nobody has run most of them.

**Catalog cards.** `extcatalog` (`audioDerived`) makes a card for each model that `extensions.json` has no entry for; a hand-written
entry wins on `package_name`. A card for an unverified model says "Not checked in this app", with upstream status and licence.

**What a generated model does differently**

- Mode: `streaming` if the spec lists it, else `offline`. An offline model has no SSE stream: `Server.whole` asks for a WAV and reads the
  rate from its header.
- Sample rate: no spec has it. A streaming model without a pinned rate is asked once for a one-word WAV (`Server.rateOf`, kept per
  process; 24000 if that fails). Reading it matters: Piper Lessac (an offline model) is 22050 Hz and would play too fast at an assumed
  24000.
- Voices: a model without built-in voices takes none, and a request naming one is refused.
- No load options. A family that needs one fails until a hand entry adds it.

### Several GGUF files and other repositories

`Model.GGUF` is the main file (the first `.gguf` of the spec's list) and `Model.GGUFs` all of them. The server gets the main file as
`path` and finds the others next to it, so all must be in the model's folder, and `EntryStatus` is installed only when every one is
there. A package from another repository is downloaded from `huggingface.co/<repo>/resolve/<revision>/` and checked like any other;
`Model.Repo` names it (empty for the main one) and the card says it is not audio.cpp's own.

### Reference clips

Many families clone a voice from a reference clip (`Model.Clone`: the spec's `clone` task or `speaker_reference` capability).

- `reference` is a WAV as base64 or a `data:` URI, at most 5 MiB (the server's limit for an inline clip). It replaces `voice`, and is
  sent to the server as `voice_ref: {type: "base64", data}`.
- `reference_text`, the transcript, is sent only to a family whose spec lists that option (`Model.ReferenceText`, "optional" or
  "required"). The others refuse a request that has one (XTTS v2 does).
- The page cuts a picked file to 30 s, mono, 24 kHz in the browser (`referenceWav.ts`), about 1.4 MB.
- See the request size limit under "Not verified".

### What a model is a build of

`GET status` says per model what it is another build of, so the frontend has no table of audio.cpp families (`build.go`): `build_of` is
the extension package of the Python model; `group` and `group_title` fold the models of one family into one menu entry (derived from the
family's name, and the id the ONNX platform uses for the same model line); `variant_label` is a short menu name. `familyBuilds` holds only
what the name cannot say. `frontend/src/functions/platformBuilds.ts` joins them.

## Not verified

- Linux, WSL and macOS builds; CUDA, ROCm and Windows arm64 (none pinned).
- The stop-the-process fallback of cancel against a real model (only a fake server); cancel with Kokoro.
- The only generated models that have produced a clip are Pocket TTS Small, Piper Lessac Medium, LFM2.5-Audio 1.5B and ZONOS3-Mini
  (the last two with several GGUF files); XTTS v2 only installed. For the rest, whether they need a load option, a reference clip or
  eSpeak data they do not get is unknown.
- No output has been listened to, including whether a cloned voice follows its reference. XTTS v2 was not run with a reference clip.
- Long reference clips: `server.json` sets `max_request_body_bytes` to 1 MiB, which a WAV over about 16 s (24 kHz mono) exceeds as
  base64, while the page sends up to 30 s and the API accepts 5 MiB. The only real run used a 5.6 s clip.
- Kokoro: voices and languages other than one English and one Mandarin voice; the CPU row through the server; removing it while the
  eSpeak folder is in use.
- Vulkan on a machine without a Vulkan driver; whether Vulkan is faster.
- The page from another machine.
- There is no disk-space or Windows path-length check before an install.
