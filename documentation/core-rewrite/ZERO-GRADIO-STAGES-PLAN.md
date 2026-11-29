# Plan: each engine starts on its highest verified stage

Written 2026-11-29 on `epic/flat-ui`, for an implementing session. Read [ZERO-GRADIO.md](ZERO-GRADIO.md) first
(stages, shim, where things are) and the working rules in the session brief (shared checkout, private index, air).
Board: card LAB-65.9.1 (child of LAB-65.9, the Zero-Gradio root); claim it with `board claim LAB-65.9.1`. Rob agreed to the design below; the open points
at the end are the implementer's to settle and report.

## The idea

A record per engine says the highest stage it is verified for. The engine starts on that stage by default: the
process the stage needs, and the view the stage draws. The other stages stay reachable as explicit choices.

| `ui_stage` | Process started by default | View opened by default | Needs Gradio |
|---|---|---|---|
| `classic` (also: missing, unknown value) | Gradio (`variant ""`) | Gradio's page in a frame | yes |
| `mirror` | Gradio | the renderer (`Rendered`) | yes |
| `lite` | shim (`variant "shim"`) | the renderer | no |
| `custom` | shim | the generated component | no |

`custom` counts only when the frontend has a generated tab for the engine (`EngineDef.generated`); otherwise the
frontend shows `lite`. Go does not know about generated tabs: for Go, `custom` behaves exactly like `lite`.

## Where the record lives

1. **Catalog:** a field `"ui_stage"` on an engine entry in `extensions.json` (entries with `"proxy": "native"`;
   ignore it on others). Missing means `classic`. Rob sets it by hand.
2. **Local override:** `config.json`, section `extensions`, key `ui_stage`, an object from package name to stage:
   `"extensions": {"ui_stage": {"tts_webui_extension.kokoro": "classic"}}`. It wins over the catalog in both
   directions (lowering for a misbehaving engine, raising to try a stage before it goes into the catalog). The
   `extensions` section is already read by `core/internal/serverpy/appconfig/lists.go` (disabled, autostart); add
   the map next to them. No UI for it in this round; editing `config.json` is enough.
3. **Kokoro:** set `"ui_stage": "custom"` on `tts_webui_extension.kokoro` in `extensions.json` (verified on the
   integration install on 2026-11-28, all four stages). This changes what every install with Kokoro starts.

## Go

### 1. Resolve the stage

- `core/internal/serverpy/extcatalog`: `func (s *Store) UIStage(pkg string) string` returning one of the four
  values: the override from the config source if set and valid, else the entry's `ui_stage` if valid, else
  `classic`. Use `s.find(pkg)` and `Str("ui_stage")` as `Engine()` in `engine.go` does. Get the override through
  the same config source `Resolve` uses (`ConfigSource` in `resolve.go`, `Options.Config` in `catalog.go`); extend
  that interface rather than reading `config.json` a second way.
- A helper (in `extprocs`, next to `VariantShim`): `func DefaultVariant(stage string) string`: `lite`/`custom` ->
  `VariantShim`, anything else -> `""`.

### 2. "Default" versus an explicit backend in the routes

Today no `?variant` means the Gradio engine. It must now mean "the engine's default", so the Gradio engine needs an
explicit name:

- `?variant=gradio` = the Gradio engine, `?variant=shim` = the shim, no `?variant` = the default from the stage.
  Normalise `gradio` to `""` at the route edge; `extprocs` keeps `""` for Gradio internally (`entryKey`,
  `RoutePrefix` and the tests stay as they are). Accept `gradio` in `ValidateVariant` or parse it before; either
  way an unknown value is still 400.
- Routes to change:
  - `core/internal/serverpy/engines/engines.go` (`/api/engines/{pkg}` and `/open`): with no variant, `open`
    starts `DefaultVariant(UIStage(pkg))` with fallback on (below); `GET` answers the variant that runs (the default
    one if it runs, else the other if it runs, else the default with state `stopped`). Add `Catalog.UIStage` to its
    `Catalog` interface.
  - `core/react_ui_backend/core_engines.go`: pass `gradio` through like `shim` (it forwards to the above).
  - `core/internal/serverpy/extprocs/api.go` (`/api/extensions/{pkg}/start|stop|logs`, token-only): leave stop and
    logs as they are (no variant = Gradio, `shim` = shim; add `gradio` as an accepted alias). Find who calls
    `start` without a variant (autostart of native engines; search the Python side, `tts_webui/`, for the
    control-API start call, and `core/`) and decide per caller whether it should get the default; autostart
    should.
- `Answer` in `engines.go` gets `ui_stage` (the resolved stage) and `fallback` (below). `Variant` stays `""` /
  `"shim"` in the JSON, as today.

### 3. Fallback to Gradio

When the shim was started *as the default* and fails before it is ready (any reason: `gradio shim has no 'X'`, a
missing module, a crash), start the Gradio engine with the same request and remember why.

- `StartRequest` gets `FallbackToGradio bool` (`json:"-"` is fine; only Go sets it). Keep the request on the
  `entry`.
- In `Manager.watch` (`extprocs.go`), after the state is set: if the entry is the shim, its state is
  `StateFailed`, it was started with `FallbackToGradio`, and it was not being stopped, then record
  `m.fallback[pkg] = reason` and start the Gradio variant with the same `OpenAIProxyHost` (outside the lock; `Start`
  takes it). `reason`: the last output line containing `gradio shim has no`, else the entry's error message.
- While `m.fallback[pkg]` is set, a default start of that package goes straight to Gradio (no second slow failed
  try). Clear it when the package is stopped by the user, uninstalled or updated (`StopIfRunning` / the uninstall
  and install paths call into the manager; a plain `Stop` from the page is enough to allow a retry). In memory only
  for this round.
- `Status` gets `Fallback string \`json:"fallback,omitempty"\`` on the Gradio entry that replaced a failed shim, so
  every list and route can show it.
- `MaxRunning` (`limits.go`): a fallback start replaces a dead shim, so it should not evict another engine; check
  that `makeRoomLocked` does not count the dead entry.

### 4. The OpenAI API

`engineAPI.Ensure` (`core/internal/launcher/openai_api.go`) starts `StartRequest{OpenAIProxyHost: ...}` and then
waits for `st.Variant == ""`. Make it start the default (stage + fallback) and wait for whichever variant of the
package becomes ready (the shim, or Gradio after a fallback). The shim harness runs the extension's own tab
function, which is where Kokoro calls `register()`, so registration should work from the shim; check that the
OpenAI harness import inside `register()` does not need real Gradio (if it does, the shim fails and falls back,
which is correct but slow: note it).

### 5. Tests (Go)

Only where behaviour is likely to break; the fake Python in `extprocs/testdata/fakepy` and `variant_test.go` show how:

- `UIStage`: catalog value, override wins both ways, unknown value -> `classic`, non-native entry -> `classic`.
- default start: `lite` starts the shim; `classic` starts Gradio; `?variant=gradio` starts Gradio even on a `lite`
  engine; `?variant=bogus` is 400.
- fallback: a shim that exits before ready starts Gradio, `Status.Fallback` carries the reason, the next default
  start goes to Gradio directly, a stop clears it.

## Frontend

The other Zero-Gradio session has been editing `frontend/src/zero-gradio/*` and `pages/zero-gradio/*` (StageDock,
stage names). Check `git log -5 -- frontend/src/zero-gradio` before starting and keep their changes.

1. **Explicit backends.** `StageView.tsx` (`BackendControl`) builds `?variant=shim` for the shim and nothing for
   Gradio: send `?variant=gradio` for Gradio, for `open`, `stop` and the status poll.
2. **The engine page** (`frontend/src/pages/engines/engine.tsx`) opens the engine with no variant (the default). When
   the answer's `ui_stage` is above `classic` and the engine has stage pages, navigate (replace) to
   `stageHref(id, stage)`, using `lite` when the stage is `custom` and there is no generated tab. When the answer
   says `fallback`, the engine runs on Gradio: show the Gradio page as today, with a one-line note.
3. **Stage pages for any engine.** Today only engines in `ENGINES` (`registry.ts`) have stage pages. Look up a def by
   id or by package; for an installed engine that is not in `ENGINES`, build one from the engine list
   (`/api/go-data/engine-list`: package, name) with `id = pkg` and no `generated`. `ENGINES` stays the place for
   a short id, a title and a generated tab. The sidebar menu (`components/Header.tsx`) stays on `ENGINES` in this
   round (another session owns that file; say so in the report).
4. **Overview and stage pages** (`pages/zero-gradio/engine.tsx`, `stage.tsx`): mark the default stage ("starts
   here"), and show the fallback note ("fell back to Gradio: shim has no 'X'") where the shim's state is shown.
   `useStageState` needs the engine answer (`ui_stage`, `fallback`); poll it with the existing backend polling or
   one `GET /api/go-data/engines/<pkg>`.
5. Types: add `ui_stage` and `fallback` to wherever the engine answer is typed.

## Docs

ZERO-GRADIO.md: a short section "Default stage" (the table above, the record, the override, the fallback, the routes'
`?variant=` meanings), the commit table, and remove backlog item 6 ("Memory") as far as one-process-by-default
settles it. OPENAI-API.md: one line that an engine on `lite`/`custom` serves the API from its shim process.

## Order and commits

1. Go: stage resolution and routes (with tests); commit.
2. Go: fallback and the OpenAI `Ensure` change (with tests); commit.
3. Frontend: explicit backends, engine page, stage pages for any engine, notes; commit.
4. `extensions.json` (Kokoro `custom`) and docs; commit.

Develop the Go part in a scratch copy of `core/` (air rebuilds the shared launcher on every save and stops on a
build error), then copy the finished files in at once. Before each commit: `gofmt -l .`, `go vet ./...`,
`go test ./...` in `core`; `npx tsc --noEmit` and `npm test` in `frontend`.

## How to check it

- Here (no engines installed; Gradio host may or may not be installed by now): the routes with a fake or with the
  Go tests; the pages render the "not running" states, the Gradio buttons send `?variant=gradio` (network panel).
- For real, on the integration install (`C:\Users\admin\Desktop\tts-webui-dev`, launcher :8190, app :8121, has the
  Kokoro venv): **ask Rob before redeploying** (it replaces the exe under every session; steps in ZERO-GRADIO.md
  "Redeploying"). Then: opening Kokoro starts the shim only (one process, `GET /api/go-data/engines/<pkg>` says
  `variant: shim`, `ui_stage: custom`); the engine page lands on the Custom stage and generates audio; with a
  `config.json` override of `classic` it starts Gradio and stays on the frame; a broken shim (temporarily rename an
  attribute the Kokoro tab uses in the shim, in a scratch copy, not committed) falls back to Gradio with the note;
  an OpenAI `kokoro` request with Kokoro stopped starts the shim and returns audio (needs Kokoro's adapter and
  `openai_model`; if the catalog entry has no `openai_model` yet, say so and skip).

## Open points for the implementer (decide, then report)

- Whether `GET` with no variant should prefer a running non-default variant (proposed: yes, so a page shows what runs).
- Whether the fallback memory should survive a launcher restart (proposed: not in this round; it is cheap to add
  to the config folder later).
- Anything in the autostart path that cannot take "default" without a larger change: leave it on Gradio and report.
