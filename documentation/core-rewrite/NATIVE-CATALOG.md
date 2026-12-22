# Native extension catalog

Before stage 2, the Extension Catalog page (`/tools/extension-catalog`) showed the online catalog
(https://rsxdalv.github.io/tts-webui-extension-catalog/, a Next.js app) in an iframe and took the
`install-extension` message it posted. The goal: the app has its own catalog, from a Go-held copy of the catalog's
data, drawn in our UI, with no iframe and no internet needed to browse. Later the engine searchers (ONNX, audio.cpp)
join it in the "one ui" search (`Chatterbox ONNX`, `Chatterbox AudioCPP` find the extension and each engine's model).

Stages: 1. the data is in the source (done, below). 2. the three pieces (done 2026-11-30: backend `5bf56330`, behavior
`25cdd4b7`, page `d23f17be`; the page reads `GET /api/go-data/extensions/catalog`). 2b. the fetch from GitHub (done 2026-11-30, below). 3. the one-ui search (not started; do not touch
`onnxSearch.tsx` or `audiocppSearch.tsx`).

## What is in the source now

`core/internal/serverpy/extcatalog/catalogdata/` is a download of `lib/` from `rsxdalv/tts-webui-extension-catalog`
(branch `main`, 2026-11-30), edited here since (entries and keys the app needed):

| File | Bytes | Holds |
|---|---|---|
| `extensions.json` | 56738 | `tabsInGroups` (9 groups: extensions, settings, text-to-speech, audio-music-generation, audio-conversion, outputs, tools, conversational-ai, tutorials; `extensions` holds the built-in entries the web catalog hides), `decorators`, `example_extension`, `tabs_not_recomended` |
| `extensions.external.json` | 6637 | `tabsInGroups` the catalog's own additions; the web catalog merges it over the base |
| `extensions.broken.json` | 833 | `tabsInGroups.broken`: entries known not to work (not shown by the web catalog) |

An entry with `"hidden": true` stays in the data but the page does not list, count or search it; `findExtension` still
finds it by package name. It is used for entries whose repository no longer exists.

Entry shape (the catalog's `lib/types.ts`): `package_name, name, requirements, description, extension_type
("interface"|"decorator"), extension_class, author, extension_author, license, website, extension_website,
extension_platform_version`, optional `recommended`, `featured`, `proxy` (`"native"` = own venv).

The binary embeds these files (`catalogdata.go`). They are the last fallback, behind a fetched copy and a clone on disk
(see "The fetch (2b)").

## What already reads a catalog

`core/internal/serverpy/extcatalog/catalog.go`: `Store.load` reads `extensions.json` (base, in the project root),
`data/extensions-catalog/lib/extensions.json` (`catalogFile`: a git clone of the web catalog's repo that the old
launcher made; gitignored as `/data/extensions-catalog/`; missing on a fresh install) and `extensions.external.json`;
`Interface()` and `Decorators()` merge external > catalog > base and de-duplicate by `package_name`. **The app decides how an entry runs:** the keys of `appFields` (`proxy`, `ui_stage`, `python`, `openai_model` and so on) come from the base `extensions.json` whenever it says one, whichever layer the entry came
from (`appfields.go`); in every other key the two lists must agree (`lists_test.go`). The web catalog does not know which engines this app runs in their own environment; without this, once the catalog layer was
embedded and fetched, Kokoro, MMS and about forty other engines lost `"proxy": "native"`: not installed, no engine page. That is what
Installed, install-by-name and `Resolve` use. See the package documentation of `core/internal/serverpy/extcatalog` (`Store.Resolve`, `Installs.Of`).

Frontend: `frontend/src/pages/tools/extension_catalog.tsx` (the iframe plus Add from JSON via
`components/ExtensionJsonPanel`), `pages/tools/installed.tsx`, the menu in `components/Header.tsx`, routes in
`routes.tsx`. The web catalog's own UI is in its repo: `app/page.tsx` (search, categories, grid/list, hide built-ins,
URL params `search`, `category`, `browse`, `extension`), `components/ExtensionCard.tsx`,
`ExtensionDetailModal.tsx`, `FeaturedExtensionsGrid.tsx`, `SearchResultsContent.tsx`.

## The three pieces

Rules for all: work in the main checkout on `epic/flat-ui`, edit only your files, commit each finished step (private
index; `git diff --stat BASE..NEW` lists only your files). If a file of yours changed that you did not change, pause
and ask. No screenshots unless asked; no full test suites. Do not edit `Header.tsx`, `routes.tsx` or `tools.tsx`:
say in your report what route or menu change you need.

### 1. Backend: serve the catalog from Go

Files: `core/internal/serverpy/extcatalog/` (new `catalogdata.go`, `catalog.go`), a new route file in
`core/react_ui_backend/` (pattern: `core_extensions.go`).
- Step 1: `go:embed` the three files; `Store` uses the embedded copy when `data/extensions-catalog/lib/extensions.json`
  is missing (the file on disk, if there, wins). Tests: a root with no clone now lists the embedded entries; the
  existing tests' expectations hold or are changed on purpose.
- Step 2: `GET /api/go-data/extensions/catalog` answers the catalog document (merged like the web catalog's
  `extensions-data.ts`, broken ones listed apart, each entry with `installed`/`version` from the state the Installed
  page uses). Public on the normal port (it is data); installing stays behind the existing privileged routes.
- Step 3 (later, asked first): fetch the three files from
  `https://raw.githubusercontent.com/rsxdalv/tts-webui-extension-catalog/main/lib/` into
  `data/extensions-catalog/lib/` on demand and on a timer, validate before replacing, keep the embedded copy as the
  fallback, show the fetch time and source in the answer.

### 2. Reproduce the catalog (behavior)

Files: new `frontend/src/catalog/` (pure code, no UI markup): types, loading the document from the endpoint, flatten,
category filter, search (name, description, class, author; lower-case contains, as the web catalog), hide built-ins
(`package_name` starts `extensions.builtin.`), featured (first 3 with `featured`), the URL params above, the install
hand-off to `ExtensionJsonPanel` (what the iframe's `install-extension` message did). Tests next to it (vitest, only
these files). Until step 2 of the backend lands, read the embedded copy through a fetch of the same path with a stub.

### 3. Match our UI (the page)

Files: `frontend/src/pages/tools/extension_catalog.tsx` and new components under `frontend/src/catalog/ui/`. Draw
the catalog with our components (cards, badges, the Installed page's look: `pages/tools/installed.tsx`), from piece 2's
code: search box, category tabs, grid/list, featured row, detail view with the install button, installed state on each
card, the broken list collapsed at the bottom. Remove the iframe, `useFramedPage` and the cross-origin message code
from the page; keep Add from JSON and its `ADD_FROM_JSON_ID`. Keep an "open the online catalog" link.

## The fetch (2b)

- `POST /api/extcatalog/refresh` (core; front port: `POST /api/go-data/extensions/catalog/refresh`, local-only like the
  ONNX catalog refresh) fetches the three files from `DefaultCatalogURL` (raw.githubusercontent.com, `main/lib/`,
  `Options.CatalogURL` overrides it). Each must be a JSON object under 4 MB, and `extensions.json` must list at least one
  extension; nothing is written unless all three pass, so a failed fetch leaves what was in use. 502 with the reason
  when the fetch fails, 409 while another runs.
- Kept in `data/extensions-catalog-fetched/` (gitignored; never in the clone, which is a git checkout), with
  `fetched.json` (time, URL). Per file the order is fetched > clone on disk > embedded. `source` in the catalog answer
  is `fetched`, `disk`, `embedded` or `mixed`; `fetched_at` says when.
- At start the launcher calls `RefreshIfStale(24h)` in the background (`withCatalogFetch`, only in the app supervisor,
  not in tests). `TTS_WEBUI_NO_CATALOG_FETCH=1` turns it off. A failure is logged only.
- The page has "Update from GitHub" (and shows when the copy was fetched).
- Found on the way: the claim in `core_extensions.go` never sent `/extensions/catalog` to its handler (it went to the
  kind list and answered 404); fixed, with a test through the front port.
