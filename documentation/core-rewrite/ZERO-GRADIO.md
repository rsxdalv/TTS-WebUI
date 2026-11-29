# Zero-Gradio: Gradio extension tabs drawn by the frontend

Written 2026-11-28 on `epic/ui-fusion` (shared checkout, no per-task branches). Only Kokoro has been run through it.
Board (lab bin): LAB-65 is the top card; LAB-65.1 the exploration, LAB-65.2 the stage group, LAB-65.4 the shim variant.
To pick the work up from a new session, read this file top to bottom; the backlog is at the end.

A Gradio tab is a description: components (`gr.Textbox(...)`), layout (`with gr.Row():`) and wiring
(`btn.click(fn, inputs, outputs, api_name=...).then(...)`). Gradio serves it as `GET /config` and runs the
functions behind `POST /gradio_api/call/<api_name>`; its Svelte page is one renderer of that description. Zero-Gradio
draws the same tab with the frontend's own components, and optionally takes Gradio out of the Python process too.

## The stages

Each engine has one page per stage, `/zero-gradio/<engine>/<stage>`, and an overview at `/zero-gradio/<engine>`.
The menu is Zero-Gradio > Kokoro > Classic, Mirror, Lite, Custom. The letters 0, A, B, C are shorthand for this document and
the board only; the UI shows the names.

| | Stage | What draws the tab | Python side |
|---|---|---|---|
| 0 | **Classic** | Gradio's own page in a frame | Gradio engine at `/<pkg>` |
| A | **Mirror** | the frontend's renderer, from Gradio's `/config` | Gradio engine at `/<pkg>` |
| B | **Lite** | the same renderer | the shim variant at `/zero-gradio/shim/<pkg>` |
| C | **Custom** | a generated, hand-editable component (`frontend/scripts/zero-gradio/gen-tsx.mjs`) | the shim if it runs, else Gradio |

A stage that cannot be shown right now says why on its page: its backend is not running, or the renderer lacks a
component type the tab uses (`SUPPORTED_TYPES` in `Renderer.tsx`).

## How it works, and where it is

- `frontend/src/zero-gradio/`
  - `registry.ts`: engines, stages, backend addresses, `stageHref`.
  - `engine.ts`: reads a `/config`, keeps component state, runs the wiring against the call API (SSE `progress` / `info` /
    `complete` / `error`).
  - `Renderer.tsx`: the table from component type to a primitive of `components/ui`.
  - `StageView.tsx`: status, Start / Stop, stage links, the Mirror / Lite and Custom views.
  - `stageState.ts`: which stage can be shown and why not. `useBackend.ts`: polls a backend's `/config`.
  - `files.ts` (+ test): a file reference from a backend as a URL on the right base.
  - `runtime.tsx` and `generated/kokoro.tsx`: the Custom stage. Generator: `frontend/scripts/zero-gradio/gen-tsx.mjs`.
- `frontend/src/pages/zero-gradio/`: `index.tsx`, `engine.tsx` (overview), `stage.tsx`. Menu entry: `components/Header.tsx`.
- `tts_webui/zero_gradio/`: `shim/gradio/__init__.py` (stand-ins for `gradio`; they record the components, layout and events
  of an extension's own `ui()` and serve them in the shape of Gradio 5's `/config`; handlers keep running as the
  extension's Python functions), `shim/gradio_iconbutton/`, `shim_harness.py` (`/config`, `/gradio_api/call/...`,
  generated audio by id), `test_shim.py`.
- Go: an engine has variants (`extprocs.VariantShim`). The shim variant is a second process of the same package, started
  with `-m tts_webui.zero_gradio.shim_harness` and `tts_webui/zero_gradio/shim` first on `PYTHONPATH` (so the extension's
  own `import gradio as gr` finds the stand-in), no `GRADIO_ROOT_PATH`, `TTS_WEBUI_UI_VARIANT=shim`, and the route
  `/zero-gradio/shim/<pkg>`. Both variants run at once. `?variant=shim` is accepted by `/api/engines/<pkg>[/open]`,
  `/api/extensions/<pkg>/{stop,logs}` and the go-data engine routes. Stopping or uninstalling an engine stops every variant.
  Files: `core/internal/serverpy/extprocs/` (`extprocs.go`: `VariantShim`, `RoutePrefix`, `entryKey`, `StopVariant`,
  `LinesVariant`, `StopIfRunning`; `limits.go`: `Activity` by route; `api.go`; `variant_test.go`),
  `core/internal/serverpy/engines/engines.go`, `core/react_ui_backend/core_engines.go`, `core_extension_manage.go`.

| Commit | What |
|---|---|
| `53bb356` | the menu group and the four stages |
| `5a83540` | each stage is its own route and menu entry; overview page |
| `77e2790` | the backend (shim, harness, tests, `extprocs` variants, `?variant=` on the engine routes, the first version of this doc). It is inside another session's Assistant commit (a shared-index race); the content is right, the message is not |
| `f074a01` | Start / Stop for each backend on the pages |
| `925599e`, and the commit that merged this file | docs |

## Measured (Kokoro, this machine, loopback)

| | 0 Classic | A Mirror | B Lite | C Custom |
|---|---|---|---|---|
| usable, cold / hot (median) | 419 / 112 ms | 128 / 62 | 130 / 64 | 123 / 61 |
| requests, cold | 63 | 6 | 6 | 5 |
| JS decoded | 1141 KB | 330 KB | 330 KB | 334 KB |
| trivial call (median) | 108 ms | 108 ms | 5.3 ms | 5.3 ms |
| `import gradio` | 5.0 s | 5.0 s | 0.14 s | 0.14 s |
| backend ready | 11-13 s | 11-13 s | 7-8 s | 7-8 s |

Mirror helps the browser only. Lite is where the backend gets lighter: about 5 s of imports and 196 MB (the Gradio
package, mostly its web page) are not needed in the shim process. Both variants running means two Python processes and,
if both generate, the model twice: use `MaxRunning` or one stage at a time. React `lazy` + `Suspense` holds a reveal back
about 300 ms; the stage pages avoid it with a plain dynamic import.

How the page-load numbers were taken: a harness page loaded a target in a same-origin iframe, once cold and three times
hot, and counted requests and bytes from the frame's resource timing. Cold = a fresh origin (a port the browser had not
seen), hot = the same origin again, "usable" = the tab's text box exists. A small server mimicked the Go server (hashed
assets `immutable`, gzip) and proxied the backends; Gradio's own page was shown through a pass-through port so the harness
could read the frame. To redo it for the real frontend, build `frontend/out` and serve it as the Go server does; do not
measure the dev server (unbundled modules). The scratch tooling is in `explore/gradio-free/` (untracked, below).

## Adding an engine

1. An entry in `ENGINES` (`frontend/src/zero-gradio/registry.ts`): id, title, package. The menu follows.
2. Open its Mirror page. If a component type is missing from the renderer, the page says which; add it to
   `Renderer.tsx` (one case) and `SUPPORTED_TYPES`.
3. Start its shim variant. If the extension uses something the shim lacks, the process fails at import with
   `gradio shim has no 'X'`; add `X` to `tts_webui/zero_gradio/shim/gradio/__init__.py`.
4. Optional, for a hand-polished tab: `node scripts/zero-gradio/gen-tsx.mjs <config.json> <Name>` writes
   `src/zero-gradio/generated/<id>.tsx`; set `generated` in the entry.

## What the shim does not cover (found by scanning 97 local Python files, builtin extensions and `tts_webui/`)

`gr.State` (7 uses), `Image`, `Gallery`, `Dataframe`, `Timer`, `SelectData`, `gr.skip`, `gr.on`, `gr.themes`, file inputs.
A generator handler keeps only its last `yield`; there is no queue, cancel or concurrency limit. `gr.HTML` content must
never go into the page (see below). The roughly 40 external uv extensions were not looked at.

## Security (see SECURITY-NOTES.md)

- The renderer never inserts HTML. Markdown goes through `SimpleMarkdown`, which builds elements. An extension's
  `gr.HTML` is untrusted: it belongs in a sandboxed iframe with an opaque origin (no `allow-scripts` together with
  `allow-same-origin`), not in this page. Not implemented yet: the renderer shows it as unsupported.
- The shim listens on 127.0.0.1 and is reached through the router, like any engine route. Cross-origin access is off
  unless `TTS_SHIM_CORS_ORIGINS` names origins (development).
- It serves only the api names it recorded and only audio files it wrote (by id, no path parameter).
- Starting a variant is the same request as opening the engine (same Origin, JSON and loopback rules; the engine must be
  an installed catalog engine); stopping is the same stop route.
- Backend addresses set in the page are kept in this browser, must be http(s) or a path, and end up in `fetch` and an
  iframe `src`.

## Verified for real (2026-11-28, integration install, Windows, GTX 1070)

The launcher built from `HEAD` started both variants of Kokoro through `POST /api/go-data/engines/<pkg>/open[?variant=shim]`:
both `ready` in 11 s, as children of the launcher (`proxy_harness` and `shim_harness`, each with its venv python).
Through the router on the public port: `/tts_webui_extension.kokoro/config` (Gradio 5.49.1, 36 components) and
`/zero-gradio/shim/tts_webui_extension.kokoro/config` (shim, 29 components); a `kokoro` call on each produced audio and the
generated file was fetched back through the same prefix (200, `audio/wav`); the shim streamed `progress` and `info`.
Stopping the shim left the Gradio engine `ready` and the other way round, and each restarted on its own. The four stage
pages on the dev frontend, pointed at those two addresses, each rendered and (except Classic) generated audio.

Not verified:

- Other extensions, the Windows process-tree stop of the second process after a crash, `MaxRunning` with real GPU memory,
  an uninstall with both running (covered by a Go test with a fake Python, not run for real).
- The stage pages served by the installed app itself: the integration install's built frontend predates them, so they were
  opened from the dev frontend with `?gradio=` and `?shim=` set to the app's addresses (the shim's CORS list was set for
  that origin with `TTS_SHIM_CORS_ORIGINS`; same-origin pages need nothing).
- The audio itself was checked by length and tokens, not listened to.
- Dropping Gradio from an engine's venv: `fastapi` and `uvicorn` come in through Gradio today and the shim harness needs
  them; how engine venvs get their dependencies was not looked at.

## Run and check

Go, from `core/`, with a Go new enough for `go.mod` (the Go on PATH is 1.12 and rewrites `go.mod`/`go.sum`):

```powershell
$env:GOROOT = 'C:\Program Files\Go'; $env:PATH = "C:\Program Files\Go\bin;$env:PATH"; $env:GOFLAGS = '-mod=readonly'
cd core; gofmt -l .; go vet ./...; go test ./internal/serverpy/extprocs/ ./internal/serverpy/engines/ ./react_ui_backend/
```

`go test ./...` currently has one failure that is not ours: `TestMainEnvIsNamedOnlyByLegacyEnvAndTheInstallerStep` trips on
the word "micromamba" in a comment of another session's untracked `core/internal/vramsrc/`.

Python, from the repo root, with a Python that has numpy (the Kokoro venv in the integration install does; the system one
skips two cases): `python -m unittest tts_webui.zero_gradio.test_shim`.

Frontend, from `frontend/`: `./node_modules/.bin/tsc --noEmit -p tsconfig.json` and
`./node_modules/.bin/vitest run src/zero-gradio`.

The pages, on the dev frontend: `http://127.0.0.1:7770/zero-gradio/kokoro`. Their default backends are the router paths of
the page's own origin. Pointed at the integration app instead (the dev frontend and the app are different origins):

```
http://127.0.0.1:7770/zero-gradio/kokoro/lite?gradio=http://127.0.0.1:8121/tts_webui_extension.kokoro&shim=http://127.0.0.1:8121/zero-gradio/shim/tts_webui_extension.kokoro
```

The addresses are then kept in that browser (field "Backend addresses" on the page). For a cross-origin shim set
`TTS_SHIM_CORS_ORIGINS=http://127.0.0.1:7770` in the launcher's environment; same-origin pages need nothing.

Start and stop a variant (what the page's buttons call; JSON body, `Origin` of the app):

```
POST /api/go-data/engines/tts_webui_extension.kokoro/open            the Gradio engine
POST /api/go-data/engines/tts_webui_extension.kokoro/open?variant=shim
POST /api/go-data/engines/tts_webui_extension.kokoro/stop[?variant=shim]
GET  /api/go-data/engines/tts_webui_extension.kokoro[?variant=shim]   state, for polling
```

### Redeploying the integration install (ask first: it replaces the exe under every session)

`C:\Users\admin\Desktop\tts-webui-dev` (launcher :8190, app :8121) has the real Kokoro venv. Do not `git pull` or reset
there. What worked on 2026-11-28:

1. Build from a clean archive of `HEAD` (so other sessions' uncommitted code does not ship):
   `git archive HEAD core | tar -x -C <scratch>`, then in `<scratch>/core`
   `CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o $env:TEMP\tts-webui-new.exe ./cmd/tts-webui`.
2. Copy new Python files in if the build needs them (`git archive HEAD tts_webui/zero_gradio | tar -x -C <install>`): new
   files only, the install's tracked files differ from `HEAD` on purpose.
3. Stop the app (`POST /api/app/stop` with the cookie from `GET /`), stop :8190 by port, copy the exe over
   `tts-webui.exe`.
4. Relaunch hidden with `HF_HOME=<install>\hf-home`: `tts-webui.exe launch -no-browser -port 8190`.
5. `POST /api/app/start`, then open the variants as above.

The install's built frontend (`frontend/out`) predates the Zero-Gradio pages. Building it there means touching installed
state: ask.

## Things that bit

- The shared checkout: use a private index and one pinned base for commits (memory note
  `partial-staging-shared-checkout`). A `git add` followed by a commit let another session's commit take my staged files
  (`77e2790`); stage nothing in the shared index.
- Air rebuilds the launcher on every Go save and stops on a build error, taking the shared dev launcher down. Develop
  Go in a scratch copy of `core/` (no `ui`, no `.tmp`), run vet and tests there, then copy the finished files in at once.
- Python on Windows writes CRLF unless `open(..., newline="\n")`; the repo is LF (`eol=lf`). It broke `routes.tsx` and
  `Header.tsx` once; check `git ls-files --eol` on a shared file after scripting it.
- Big heredocs with nested quotes break the Bash tool; write the script with the Write tool and run it.
- The browser pane keeps one console history per tab: open a fresh tab to see only new errors.
- `vramsrc` (another session, uncommitted) will want a `(shim)` label for a variant's process in the GPU-memory list:
  `Status.Variant` is there; the one-line change in `launcher/serverpy.go` was left out because it sits on their code.

## Decisions already made (do not reopen without a reason)

- Names: 0 Classic, A Mirror, B Lite, C Custom; each is a page of its own, not a switch.
- Two processes, not a mode: the Gradio engine and the shim run beside each other (the shim shadows `gradio` for its
  process only, through `PYTHONPATH`, so it cannot share one).
- The shim speaks Gradio's `/config` and call API, so one renderer serves Mirror and Lite, and Custom works on either
  (it prefers the shim).
- The generated tab (Custom) is an escape hatch for polish, not a migration step; hand polish otherwise belongs in the
  renderer as per-extension overrides (not built yet).
- Backend addresses are per browser, http(s) or a path only; Start / Stop only at the router addresses.

## Next, in this order

1. **Inventory.** Run Mirror and the shim over the other installed or local engines and list which component types and
   Gradio features each one uses that `SUPPORTED_TYPES` / the shim lack (the local scan above is the start; the external
   uv extensions were not looked at). This sizes everything below.
2. **Cover the gaps the inventory finds**, smallest first: `State`, file/image inputs, streaming yields (the shim keeps only
   the last), then `Dataframe` / `Gallery`. `gr.HTML` goes in a sandboxed iframe with an opaque origin, never into the page.
3. **A second engine in `ENGINES`** (one registry entry; the menu follows), and its stages.
4. **Automatic gates** for promoting an engine: no unsupported types, the shim's `/config` equals Gradio's (type, props,
   wiring; ignoring Gradio's `form` wrappers), a golden call on both returns the same shape.
5. **Dropping Gradio from an engine's venv**: look at how engine venvs get their dependencies first
   (`core/internal/serverpy/extcatalog`, the uv platform); the shim harness needs `fastapi` and `uvicorn`.
6. **Memory**: two Python processes per engine, and the model twice if both generate. `MaxRunning` covers it today; a
   "one at a time" mode (switching stage restarts the engine) is the alternative.
7. Loose ends: an uninstall with both variants running (Go test only), the Windows cleanup of the second process tree after
   a crash, the `(shim)` label in the GPU-memory list, and the integration install's frontend build.

## State at the end of the first session

- The integration install runs the `HEAD` build of that day with both Kokoro variants up.
- My private demo processes: the real Gradio harness on :9101, the shim on :9102, a Vite on :3399, a production-like
  server on :3398 and fresh-origin ports 3431-3439 and 3421-3424. Stop by port only
  (`Get-NetTCPConnection -LocalPort N -State Listen | % { Stop-Process -Id $_.OwningProcess }`).
- `explore/gradio-free/` (untracked scratch): `README.md` (the first findings), `harness.html` + `serve-prod.mjs` (the
  page-load bench), `call.py` (call a `/gradio_api/call` endpoint from the shell), `run-backend.sh` (start the Gradio
  harness or the shim by hand on private ports, against the integration install's venv and HF cache, read-only, offline),
  `ui/` (the first demo page; `ui/node_modules` is a junction to `frontend/node_modules`: remove it with
  `cmd /c rmdir`, never `rm -r`), an older copy of the shim and the generator. Everything useful in it is now in the repo;
  delete the folder when it is no longer wanted.
