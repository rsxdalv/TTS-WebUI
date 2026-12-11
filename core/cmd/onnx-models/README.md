# onnx-models: a live catalog of ONNX speech and audio models

The catalog behind the app's *Onnx searcher* page (`/onnx-search`, `frontend/src/pages/onnxSearch.tsx`). **Inside the app**
it is mounted by the onnx platform (`Platform.CatalogServer`, `onnx.CatalogPrefix`): the control API serves it at
`/api/onnx/catalog/...` (loopback and token like the rest) and port 3000's routes relay it at
`/api/go-data/onnx/catalog/...`, which is where the page reads by default; the lists are cached under
`platforms/onnx/catalog/`. This command runs the **same catalog standalone** (`go run ./cmd/onnx-models`, in `core/`;
`127.0.0.1:8099`, CORS open to GET) for trying it without the app: type its address into the page's catalog field.
Installing a model is not done by the catalog: the app does it (`POST /api/go-data/onnx/install`, see
the comments in `core/internal/platform/onnx/install.go`); the catalog only lists.

Code: `core/internal/platform/onnx/modelcatalog/` (the listing, parsing, search and HTTP handler, no dependency on the
app) and `core/cmd/onnx-models/main.go` (flags and wiring, plus `onnx.Annotate`, the one place it knows the app).

## Where the data comes from

Two public sources, no login. Both are cached in memory and on disk (`-cache-dir`, default under the user cache folder),
and a failed refresh serves the older copy marked `stale`; one source being down does not hide the others.

| Source | What | Notes |
|---|---|---|
| sherpa-onnx GitHub releases (`k2-fsa/sherpa-onnx`) | the nine model releases: `tts-models`, `asr-models`, speaker segmentation and recognition, punctuation, speech enhancement, source separation, keyword spotting, audio tagging | one API call per release returns every asset with its size and sha256 (`digest`); a 304 on the ETag does not count against the rate limit (60 requests/hour without `GITHUB_TOKEN`). 80 assets list no digest. GitHub stops at 1000 assets per release (none is that long yet: the page warns). |
| Hugging Face model search | models with the `onnx` tag, one query per audio pipeline (text-to-speech, speech recognition, voice activity, text-to-audio = music and sound generation, audio-to-audio = voice conversion and the like, audio classification) | top 1000 by downloads per pipeline, with license, downloads and likes. `/models?live=true` also asks Hugging Face's own search for the typed words (3+ letters, one request per pipeline, answers cached 10 minutes); Hugging Face matches repo ids only, so "german" finds nothing there. |

Every entry gets a `task` (`tts`, `stt`, `vad`, `audio-gen`, `audio-convert`, `enhancement`, `separation`, `speaker`,
`punctuation`, `kws`, `tagging`), an `origin` and, for sherpa-onnx names, a parsed `kind`, `family`, `language`, `voice`,
`quality` and `precision` (`parse.go`, from the asset name: the names are the only metadata the release has).

## API

```
GET  /                      a bare search page
GET  /models?q=&task=&origin=&family=&kind=&lang=&license=&precision=&quality=&max_mb=&min_mb=&pinned=&runnable=&stack=&live=&sort=&limit=&offset=
GET  /model?name=           one entry          (names go in the query: a Hugging Face id has a slash)
GET  /pin?name=             the start of a pin.go entry (sherpa-onnx files)
GET  /files?name=           a Hugging Face repo's files with sizes and sha256 (only for repos the catalog lists)
GET  /facets                counts by task, origin, family, kind, language, precision, license
POST /refresh               ask the sources now
```

`runnable=true` keeps only what the app has an engine for. `stack=true` answers one item per model, its builds (size,
quality, precision…) in `variants`; `total`, `limit` and `offset` then count those items and `total_models` the builds.
Every entry carries `title`, `stack_key` and `variant_label`, split from its name.

GET answers carry `Access-Control-Allow-Origin: *` (the list is public data; it matters for the standalone server, the
app's route is same-origin). `POST /refresh` does not. Through the app, the reads are open and the refresh is local-only (it
makes the server ask GitHub and Hugging Face). Sort: `name`, `downloads`, `likes`, `size`, `-size`, `updated`. An entry of unknown size (every
Hugging Face repo) is left out by `max_mb` or `min_mb` and sorts last by size.

## What the app adds (`onnx.Annotate`)

The catalog cannot know what the app can run, so the app annotates each entry: `package` (the id once installed,
`onnx:<archive name>`), `engine` (the sherpa-onnx version it needs, e.g. `sherpa-onnx v1.13.8`), `runnable` and `run_note`
(why it cannot run). Today only sherpa-onnx text-to-speech of the **Kitten** and **Piper (not fp16)** kinds are runnable;
the rest is listed with its reason. Entries whose archive is already pinned in `pin.go` are marked `pinned`.

## Flags (the standalone command; inside the app the defaults apply: every release, Hugging Face, 1 h)

`-addr`, `-ttl` (default 1 h), `-cache-dir`, `-releases` (comma separated tags; `""` = none), `-no-hf`, `-hf-limit`.
`GITHUB_TOKEN` and `HF_TOKEN` raise the rate limits; nothing is sent to either besides the query.

## Curating

Check per model: its license (the catalog shows Hugging Face's `license:` tag; sherpa-onnx lists none, read the model
card; the espeak-ng data's license is still unverified here), its size (a Hugging Face repo's real size is in `/files`),
and that it runs on the engine it names. A model is listed because it exists, not because it was heard.

## Tests

`go test ./internal/platform/onnx/modelcatalog` (fake GitHub and Hugging Face servers: parsing, cache and ETag, stale
fallback, disk cache, search and filters, live search and its cache, failing sources, `/files`, CORS).
