# platform/audiocpp: the audiocpp platform (P7)

> **2026-11-29: the Gradio host and the micromamba installer in this record have since been removed** ([D24](../../../../documentation/core-rewrite/DECISIONS.md)). It stays as
> what was run and seen then.

Plan: [PLAN.md](../../../../documentation/core-rewrite/PLAN.md) item P7, decisions D2, D23, D27. The platform is the audio.cpp
server binary, pinned and checksummed, plus its models as catalog entries. Nothing here is Python. This file says what was
built, what Rob decided, what was run and what was not.

Decisions Rob made for this item (2026-11-25): pin audio.cpp **v0.9.6** with a **CPU row and a Vulkan row**; the demo model is a
small one (**Pocket TTS English, q8 GGUF**); **try the stream disconnect first and stop the process as the fallback** for
cancel; **Windows only**, plus a **Vite page of its own**.

## What it is

| Piece | Where |
|---|---|
| Pins | `pin.go`: release `v0.9.6`, the `windows/amd64` CPU and Vulkan zips with the sha256 the release API lists (the CPU zip was also downloaded and hashed to the same value). Linux and macOS are **not pinned**: nobody ran them, so they are refused with a sentence, never offered. `models.go`: Pocket TTS English q8 (GGUF 121 MiB, three voice embeddings of 5.9 MiB), each file with size and sha256, from `audio-cpp/audio.cpp-gguf` at a **fixed revision** (`047ec541...`), not `main`. |
| Install | `audiocpp.go`: download to `audio.zip.part`, rename only when the sha256 matches, unpack beside `bin/` (`bin.new`), check `audiocpp_server(.exe)` is in it, swap, write `platforms/audiocpp/platform.json` **last**. A cancel or a mismatch leaves no `bin/`, no zip and no state. |
| Models | `entry.go`: one folder per model under `platforms/audiocpp/models/<dir>/`, each file checked against its sha256 (a file gets its final name only after the check, so a cancelled install keeps what finished), `model.json` last. |
| Server | `server.go`: one `audiocpp_server` per install folder, started by the first generation, with a generated `server.json` (loopback only, `lazy_load`, one model loaded, every model in streaming mode). It is restarted when the set of installed models changes, stopped before a model or the platform is removed, and stopped with the app. |
| Generate and cancel | `Server.Speak` asks for `POST /v1/audio/speech` with `response_format: pcm, stream_format: sse`, collects the PCM and wraps it in a WAV. **Cancel closes the stream**; then a probe request with `busy_timeout_ms: 1000` checks the server went idle, and if it is still busy after 8 s the process is stopped (the next generation starts it again). |
| Control API | `handler.go`, `/api/audiocpp/` (loopback, token): `GET status`, `POST speech`, `POST cancel`, `POST stop`. Clips are saved by `openai.SaveClip` (a small exported wrapper added to the `openai` package) in the layout History reads. |
| Browser routes | `react_ui_backend/core_audiocpp.go`, switch `core-audiocpp`: `GET /api/go-data/audiocpp/status`, `POST .../speech`, `POST .../cancel`. No route installs, removes or stops anything. |
| Install UI | The launcher's Extensions page (D30): a `Platforms` row for audio.cpp, an `audio.cpp models` group, a **build select** (CPU 34 MB / Vulkan 84 MB) that is sent as `audiocpp_row`. Install order is platform, then model; removing the platform is refused while a model needs it. |
| Vite page | `frontend/src/pages/audiocpp.tsx`, route `/audiocpp`, top-level menu entry (it stays visible without the Gradio host): model and voice, text, Generate, **Cancel**, the clip, a link to History. |

## Cancel: what the server really does

Measured on 2026-11-25 against `audiocpp_server` v0.9.6 (CPU build, Windows), not read from the docs:

| Case | Result |
|---|---|
| Model in `offline` mode, plain JSON request, client closes after 3 s | **The run is not cancelled.** A short request sent right after got no answer in 60 s; the long run kept going and finished on its own (server log: started 15:51:29, last chunk 15:52:56), and the next short request was answered in 0.7 s. |
| Model in `streaming` mode, SSE request, client closes after 3 s | **The run stops.** A short request right after was answered in 1.25 s. |
| `GET /health` and `GET /v1/models` while a run is busy | answer at once, so they say nothing about busy. `busy_timeout_ms` on a request does: 503 `server_busy` while busy. |

So the platform configures every model in streaming mode and asks for SSE; a model that cannot stream has no cancel except
stopping the process, which is what the fallback does. The fallback was only run against a fake server (below).

The manifest field `cancel` of PLATFORM-DESIGN section 2 was **not added**: nothing reads it. Cancel is code in this platform.

## Verification (2026-11-25)

Windows 10, Go 1.27.4, a scratch copy of `git archive HEAD` in `%TEMP%\p7fresh` with no Python, no micromamba, no git or Node on the
launcher's path needs; `frontend/out` built from this branch; launcher on port 18930, router on 18940, UI on 3000. `--no-browser --start`.
Driven through the real launcher page and the real Vite page in the browser pane (the pane was hidden, so by DOM events on the
real pages, as in P5). Cold downloads from GitHub and Hugging Face.

| Line | Result |
|---|---|
| `gofmt`, `go vet ./...`, `go test ./...` in `core` | pass (Windows) |
| Install from the launcher page: Install on the Pocket TTS entry, CPU build: the platform first (34 MB, "Checksum matches 9f4d9956..."), then four model files, each "Checksum matches" | pass |
| A wrong checksum is refused with a real download: `TestRealWrongChecksumIsRefused` (real v0.9.6 zip, pin set to zeros): `checksum mismatch ... got 9f4d9956..., want 0000...`, no `bin/`, no zip, no state | pass |
| Generate from `/audiocpp` (cold server start included): 7.7 s clip in about 6 s; WAV 24 kHz mono 16 bit, 368684 bytes; the player URL answers 200 `audio/wav`; `/api/go-data/outputs/outputs` (what History reads) lists it with the metadata | pass |
| Cancel mid-generation from the page: 40 sentences, Cancel pressed at 4 s while the server was busy; answered in 119 ms; the page said "Cancelled. Nothing was saved."; History still had 1 clip; the **server process was the same** (no kill needed); the next generation answered in 2.1 s | pass |
| Platform removal while a model needs it: "cannot remove audiocpp: required by audiocpp_pocket_tts_en" | pass |
| Remove the model, then the platform, from the page: files gone, `platforms/audiocpp` gone, the clips in `outputs/` kept. Run again with the **server running**: it was stopped first and removal worked | pass |
| Vulkan row chosen in the page's select: 84 MB, "Checksum matches 94c6e1df...", `/health` says `"backend":"vulkan"`, a 3.8 s clip generated | pass (this machine; no check that it was faster) |
| Cancel the model install at 30% of the 121 MiB file, then Install again | the cancel left no `.part` and no `model.json`; the page said "Cancelled"; the second install downloaded all four files and completed |
| App stop (`POST /api/app/stop`) with the server running: no `audiocpp_server` left. Launcher process killed hard with the server running: no `audiocpp_server` left (job object) | pass |

### Only in tests, not run for real

- **The stop-the-process fallback of cancel** (`TestCancelStopsTheServerWhenTheRunDoesNotStop`): a fake server that ignores a closed stream. No real
  model in offline mode was run.
- Install checks with a fake archive over TLS (a bad checksum, an archive with no server, a name with `..`, a cancel during the download, a
  repeat that downloads nothing); the catalog flow with a fake model (`extcatalog/audiocpp_test.go`); the browser routes (`core_audiocpp_test.go`).

### Also checked (Linux, 2026-11-26)

A wrong checksum of the zip and of each model file with real downloads, a 404, a cut-off and a truncated download, each with a retry:
[CHECKSUM-CHECKS.md](../../../../documentation/core-rewrite/CHECKSUM-CHECKS.md). A kept model file is now hashed again, not trusted by its size.

### Not run

- **Linux, WSL and macOS** (Rob: Windows only for P7). Their builds are not pinned.
- CUDA builds (not pinned: they need the separate `cudart` zip), ROCm, Windows arm64.
- A second device on the LAN; the page from another machine.
- Other models, other languages, voice cloning, `voice_ref`, the other audio.cpp routes (ASR, music).
- Disk-space and Windows path-length pre-flight (the uv platform has them; this one does not). The scratch folder was short.
- Vulkan on a machine without a Vulkan driver (what the page says is untested).
- The sha256 values come from the release API of the same publisher that serves the zip: they catch a corrupt or swapped download, not a
  compromised release. There is no signature check.

## Kokoro 82M (added 2026-11-29, LAB-65.16)

Second model: `audiocpp_kokoro_82m`, family `kokoro_tts`, the q8 GGUF (181 MiB, sha256 `9a4ca617...`, same revision as Pocket) with
49 voices (the five Japanese ones are left out: Japanese also needs MeCab and UniDic, which only the 889 MiB multilingual GGUF carries).
The voice prefix picks the language (`af`/`am` American English, `bf`/`bm` British, `ef`/`em` Spanish, `ff` French, `hf`/`hm` Hindi,
`if`/`im` Italian, `pf`/`pm` Brazilian Portuguese, `zf`/`zm` Mandarin).

**eSpeak.** English, Spanish, French, Hindi, Italian and Portuguese are phonemized by eSpeak NG, which the release zip does not
contain, and Kokoro in v0.9.6 has no session option for its path (`kokoro_tts.espeak_library_path` is "unknown"); it loads
`espeak-ng.dll` by name. So the model carries a `Bundle`: the espeakng-loader 0.2.4 Windows wheel from PyPI (9 MB, sha256 checked,
the same files the Gradio Kokoro engine uses), of which only `espeak-ng.dll` and `espeak-ng-data/` are kept, in
`models/kokoro-82m-q8/espeak/`. The server is started with that folder first on `PATH` and as `ESPEAK_DATA_PATH` (the folder that
*contains* `espeak-ng-data`). Chinese needs none of it. eSpeak NG is GPL-3.0-or-later: the DLL is a separate file the server loads,
not linked into anything here, but anyone redistributing this folder has the GPL's source obligations for it.

Checked by hand on 2026-11-29 (Windows, GTX 1070, Vulkan build): CLI (`audiocpp_cli`, CPU) Chinese 3.83 s and English 3.88 s clips;
no eSpeak on the path gives "Could not load eSpeak-ng". Then through the app: install from the Extensions page (the log shows both
checksums), `/audiocpp` with Kokoro, voice `af_heart`: 4.83 s clip; `zf_xiaobei` with a Chinese sentence: 3.83 s clip; both in
`outputs/` with a clip length and level that fit the text (not listened to). Pocket TTS still generates after Kokoro (one server, two
models, `max_loaded_models` 1). Tests: `bundle_test.go` (what a bundle keeps, no second download, wrong checksum, a lost member,
`..`, the environment).

Not checked: voices other than the two above, the other languages, Kokoro on the CPU row through the server, cancel with Kokoro, a
removal with the eSpeak folder in use, the 889 MiB multilingual GGUF (it may carry its own eSpeak data), Japanese. The page does not
accept voice blends (`af_heart+af_bella`), which audio.cpp supports.

## The generated model list (added 2026-11-29, LAB-65.25)

Writing a Go entry and a catalog entry per model does not scale (audio.cpp has 152 specs and 476 packages). So the models come from
two places, merged in `models.go` (`Models`):

| File | What | Who writes it |
|---|---|---|
| `models.go` (`handModels`) | models somebody ran in this app: voices, load options, sample rate, eSpeak. `Verified: true`, and `Source` names the generated package it replaces | by hand |
| `models.generated.json` (embedded by `generated.go`) | every TTS family of audio.cpp's `model_specs` that has GGUF packages, in the `audio-cpp/audio.cpp-gguf` repo or in another Hugging Face repository (community and vendor repos, each package with its own `repo` and `revision`): files with url, size and sha256, voices (`ui.builtin_voices`), languages, modes, upstream status, licence and commercial use (from `docs/model_licenses.md`) | `core/cmd/audiocpp-models` |

Regenerate with (needs the network; GitHub raw files and the Hugging Face tree API, about 2 minutes; it retries on a rate limit and refuses to
write a file after a request that still failed):

```
cd core
go run ./cmd/audiocpp-models -tag v0.9.6 -rev <hf commit of audio-cpp/audio.cpp-gguf> -tasks tts -third-party -pin-file internal/platform/audiocpp/modelsearch/catalog.json -out internal/platform/audiocpp/models.generated.json
```

`-pin-file` takes the commit of every other repository from an earlier output (here the searcher's catalog, so both files agree); without it
each other repository is read at its main branch of that day and the commit is written into the file (`-pin repo@commit` also works).
The same tool writes the searcher's catalog (`-all`, `internal/platform/audiocpp/modelsearch/catalog.json`); the main server serves it at `/api/go-data/audiocpp-search/{models,models/{family},facets}` (switch `core-audiocpp-search`, `react_ui_backend/core_audiocpp_search.go`) and the sidebar's "audio.cpp searcher" page reads it.

The tag and the Hugging Face commit are arguments and are written into the file: nothing is resolved at run time and the sha256 of every
file is a reviewed line of a diff. The output has no timestamps, so a rerun with the same arguments changes nothing. Moving to a new
audio.cpp release means a new tag, a new commit, a new server pin in `pin.go`, and a read of the diff.

**What is offered.** A package gets a catalog card (`offer: true`) when it is the family's default package, is a GGUF package whose files are all
listed with a sha256 (small files the listing has no sha256 for are hashed by the generator at the pinned commit), and is at most `-max-mb`
(default 0: no limit; the card shows the size, and the platform has no disk-space check yet). One GGUF file or several. The rest stay in the
file with `why_not` and `tags` (`broken`, `gated`, `third-party`, `not-gguf`, `multi-gguf`, ...). Today: 212 packages in 62 TTS families, one
offered per family (62); `mira_tts` has no package. 23 of the offered ones are hosted outside `audio-cpp/audio.cpp-gguf`, 6 have several GGUF
files (LFM2.5-Audio, LFM3-Audio, XTTS v2, ZONOS2, ZONOS3, MiniMax H3), and 23 are over 3 GB (DramaBox 18 GB, Fish Drama 3 23 GB, MiniMax H3 31 GB).
Offered does not mean usable: cloning-only families need a reference clip the page cannot send yet, and nobody has run most of them.

**Several GGUF files and other repositories.** `Model.GGUF` is the main file (the first `.gguf` of the spec's file list: the backbone, the
language model) and `Model.GGUFs` all of them. The server is given the main file as `path`; audio.cpp finds the others next to it (the ZONOS2 and
ZONOS3 docs say so: "pass the backbone file itself", and the server docs call `path` "an existing GGUF file or the complete package directory").
`EntryStatus` is installed only when every GGUF is there. A package with its own `repo` and `revision` is downloaded from
`https://huggingface.co/<repo>/resolve/<revision>/<path>`, sha256 checked like any other; `Model.Repo` names the repository (empty for the main
one) and the catalog card says it is not audio.cpp's own. Tests: `multi_test.go`; opt-in real run: `real_install_test.go`.

**Catalog cards.** `extcatalog.Store.audioDerived` makes a card for each model in `ModelList()` that `extensions.json` has no entry for
(`Interface()` appends them last, so a hand-written entry wins on `package_name`). The card says plainly that a generated model is
"Not checked in this app", with its upstream status, licence and commercial use.

**What a generated model does differently from a hand-written one**
- `Mode`: `streaming` if the spec lists it, else `offline`. An offline model has no SSE stream: `Server.whole` asks for `response_format: wav` and
  keeps the rate in the header. Cancelling an offline run does not stop it; `settle` stops the server process after 8 s (already the fallback).
- Sample rate: it is in no spec. A streaming model whose rate is not pinned (`SampleRate == 0`) is asked once for a one-word WAV and the rate is
  read from its header (`Server.rateOf`, kept per process). Every model run so far streams 24 kHz.
- Voice: a model with no `builtin_voices` takes none (the request has no `voice`; one is refused). Most families that clone voices need a reference
  clip the audio.cpp page cannot send yet, so they may produce a default voice or an error.
- `load_options` are empty. A family that needs one (Pocket needs `language`) fails until a hand entry adds it.

**Reference clips (voice cloning).** 44 of the 62 TTS families take a reference clip (the spec's `clone` task or its `speaker_reference` capability; the
generated list has `reference: true`, `Model.Clone`). `POST speech` takes `reference` (a WAV, base64 or a `data:` URI, at most 5 MiB: the server's limit for an
inline clip) and `reference_text` (its transcript). `Server.Speak` sends it as `voice_ref: {type: base64, data}` and leaves the voice out. The transcript goes
only to a family whose spec lists a `reference_text` option (24 do, `f5_tts`, `glm_tts` and `zipvoice` require it): XTTS v2 refuses a request that has one
(`reference_text` in the list is `optional` or `required`). The page cuts a picked file to 30 s, mono, 24 kHz in the browser (`referenceWav.ts`), so it is about
1.4 MB. The `react_ui_backend` proxy allows 8 MiB for the speech route (1 MiB for the rest). Tests: `server_test.go` (reference, transcript only where taken),
`handler_reference_test.go`. Real run: Pocket TTS Small cloned from a 5.6 s Kokoro clip (`AUDIOCPP_REAL_REFERENCE_MODEL`), 3.5 s out; the length was checked, nobody listened,
and whether the voice follows the reference is not checked. XTTS v2 refuses without a clip (checked) and was not run with one after the transcript fix.

Checked on 2026-11-30 (Windows, GTX 1070, Vulkan build, `real_install_test.go`): `LFM2.5-Audio-1.5B Q8_0` (4 GGUF files, from `LiquidAI/LFM2.5-Audio-1.5B-GGUF`, 1.7 GB) and
`ZONOS3-Mini PTQ` (3 GGUF files, from `Zyphra/ZONOS3-Mini`, 1.1 GB) were installed from their generated entries with every checksum matching, and each generated a clip through
the audio.cpp server given only the main GGUF (3.52 s and 3.47 s; the length was checked, nobody listened). `XTTS v2 Q8_0` (two GGUF files plus `mel_norms.bin`, from `onicubag/xTTSv2-GGUF`)
installed too, and the server refused to speak: "voice cloning requires a reference WAV", the known reference-clip limit, not a loader problem. The other generated models are untried.

Checked on 2026-11-29 (Windows, GTX 1070, Vulkan build): the catalog lists the 21 generated cards in the launcher's Extensions page; installed
`Pocket TTS Small 18M` (110 MB) from its card (checksums match) and generated a 3.76 s clip, 24 kHz, through the app's speech route, which
used the one-word rate probe. Installed `Piper Lessac Medium` (59 MB, offline mode, no voices) and generated a 3.27 s clip whose WAV header says
**22050 Hz**: the pinned 24000 would have played it too fast, which is why the rate is read from the header. Kokoro and the hand-written Pocket
still generate in the same server (four models loaded by name, one in memory at a time).
Tests: `generated_test.go` (every offered package is complete, https, checksummed, distinct names; a hand-written model is not listed twice),
`server_test.go` (offline WAV and its rate, the probe, no-voice models, `parseWAV`), `extcatalog/audiocpp_test.go` (derived cards, hand entry wins).

Not checked: the other 19 generated models (none was installed or run), whether any of them needs a load option, a reference clip or eSpeak data
it does not get, licences beyond what the table says, and the variants (q8 against bf16, languages).

## Differences from the plan and the design

- No `launch`, `health` or `cancel` manifest field and no `extensions.json` schema change except `requires: ["audiocpp"]` and a new group
  `audiocpp` with one entry. A model is known to the platform by `package_name` (`audiocpp.Models`); a model not in that list cannot be added by
  pasting an entry (the install says the model is not known).
- One server for all installed models, not one process per model: audio.cpp loads models lazily and `max_loaded_models` is 1, so a second
  model swaps the first out of memory instead of using more.
- No idle stop (D31): the server runs until the app stops or a model is removed. The cap on engines is not involved: there is one process.
- The Gradio pages and the `openai_tts_api` extension are not touched. The audio.cpp server also has an OpenAI-style `/v1/audio/speech`; the
  `openai` platform can point at it (`http://127.0.0.1:<port>/v1`) but the port is random and not shown; the Vite page here is the way in.

## Shared files touched (for the merge with P6 and P8)

`core/internal/serverpy/extcatalog/{catalog,requires,install}.go` (one `Options` field, one block in `RequiresGraph`, four small branches in
`install.go`; the rest is in the new `audiocpp.go`), `core/internal/launcher/{extensions,serverpy}.go` (construct the platform, mount the
control API, stop the server on close, list row), `core/internal/platform/requires/requires.go` (the reserved text), `extensions.json` (one
group), `core/internal/platform/openai/{save,clip}.go` (a `Label` and an exported `SaveClip`), `core/ui/src/core-app/ExtensionsView.tsx`
**and the embedded bundle under `core/internal/webui/assets/`** (rebuild it after a merge: `core/scripts/build-webui.*`), `frontend/src/routes.tsx`
and `components/Header.tsx` (one route and one menu entry).

### What a model is a build of (2026-11-30)

`GET status` says per model what it is another build of, so the frontend has no table of audio.cpp families (`build.go`):
`build_of` is the extension package of the Python model (Kokoro, Chatterbox, Kitten, Piper, CosyVoice, VoxCPM); `group` and
`group_title` fold the models of a family with no Python build into one sidebar entry (Pocket TTS, whose group id is also its
About page's id); `variant_label` is a short menu name where the catalog name is long ("English q8"). A new family is a line in
`familyBuilds`; the sidebar joins them in `frontend/src/functions/platformBuilds.ts`.
