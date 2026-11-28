# Zero-Gradio: picking it up from a new session

Written 2026-11-28 at the end of the first session. Read [ZERO-GRADIO.md](ZERO-GRADIO.md) first (what it is, the
stages, the measurements, security notes). This file is the rest: where everything is, how to run and check it, what
bites, and what to do next.

Epic branch `epic/ui-fusion` (shared checkout, no per-task branches). Board (lab bin): LAB-65 is the top card;
LAB-65.1 the exploration, LAB-65.2 the stage group, LAB-65.4 the shim variant.

## Where it stands

Kokoro is shown in four stages at `/zero-gradio/kokoro/{classic,mirror,lite,custom}` (menu: Zero-Gradio > Kokoro >
0 Classic, A Mirror, B Lite, C Custom). Both Python variants exist as separate engine processes: the Gradio engine at
`/<pkg>` and the shim at `/zero-gradio/shim/<pkg>`, started and stopped from the pages. Run for real in the integration
install, Kokoro only. Nothing else uses it yet.

| Commit | What |
|---|---|
| `53bb356` | the menu group and the four stages (frontend `src/zero-gradio`, `pages/zero-gradio`) |
| `5a83540` | each stage is its own route and menu entry; overview page |
| `77e2790` | the backend: `tts_webui/zero_gradio` (shim, harness, tests), `extprocs` variants, `?variant=` on the engine routes, `ZERO-GRADIO.md`. It is inside another session's Assistant commit (a shared-index race); the content is right, the message is not |
| `f074a01` | Start / Stop for each backend on the pages |
| `925599e` and the commit of this file | docs |

## Map

- `frontend/src/zero-gradio/`: `registry.ts` (engines, stages, backend addresses, `stageHref`), `engine.ts` (the interpreter
  of a `/config`), `Renderer.tsx` (type -> primitive; `SUPPORTED_TYPES`), `StageView.tsx` (status, Start/Stop, stage links,
  Rendered / Custom), `stageState.ts` (which stage can be shown and why not), `useBackend.ts` (polls `/config`), `files.ts`
  (+ test), `runtime.tsx` and `generated/kokoro.tsx` (Custom). Generator: `frontend/scripts/zero-gradio/gen-tsx.mjs`.
- `frontend/src/pages/zero-gradio/`: `index.tsx`, `engine.tsx` (overview), `stage.tsx`. Menu entry: `components/Header.tsx`.
- `tts_webui/zero_gradio/`: `shim/gradio/__init__.py` (the fake gradio), `shim/gradio_iconbutton/`, `shim_harness.py`,
  `test_shim.py`.
- Go: `core/internal/serverpy/extprocs/` (`extprocs.go`: `VariantShim`, `RoutePrefix`, `entryKey`, `StopVariant`,
  `LinesVariant`, `StopIfRunning` for every variant; `limits.go`: `Activity` by route; `api.go`; `variant_test.go`),
  `core/internal/serverpy/engines/engines.go`, `core/react_ui_backend/core_engines.go`, `core_extension_manage.go`.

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

## Redeploying the integration install (ask first: it replaces the exe under every session)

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

## What is still running from the first session

- The integration install runs the `HEAD` build of that day with both Kokoro variants up.
- My private demo processes: the real Gradio harness on :9101, the shim on :9102, a Vite on :3399, a production-like
  server on :3398 and fresh-origin ports 3431-3439 and 3421-3424. Stop by port only
  (`Get-NetTCPConnection -LocalPort N -State Listen | % { Stop-Process -Id $_.OwningProcess }`).
- `explore/gradio-free/` (untracked scratch): `README.md` (the first findings), `harness.html` + `serve-prod.mjs` (the
  page-load bench, below), `call.py` (call a `/gradio_api/call` endpoint from the shell), `run-backend.sh` (start the
  Gradio harness or the shim by hand on private ports, against the integration install's venv and HF cache, read-only,
  offline), `ui/` (the first demo page; `ui/node_modules` is a junction to `frontend/node_modules`: remove it with
  `cmd /c rmdir`, never `rm -r`), an older copy of the shim and the generator. Everything useful in it is now in the
  repo; delete the folder when it is no longer wanted.

## How the page-load numbers were taken

`harness.html` loads a target in a same-origin iframe, once cold and three times hot, and counts requests and bytes from
the frame's resource timing. Cold = a fresh origin (a port the browser has not seen), hot = the same origin again.
"Usable" = the tab's text box exists. `serve-prod.mjs` mimics the Go server (hashed assets `immutable`, gzip) and proxies
the two backends. Gradio's own page was shown through a pass-through port so the harness could read the frame. To redo it
for the real frontend, build `frontend/out` and serve it the way the Go server does; do not measure the dev server
(unbundled modules). Do not use `React.lazy` + `Suspense` on the first view: it holds the reveal back about 300 ms.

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
   Gradio features each one uses that `SUPPORTED_TYPES` / the shim lack. Local scan so far (97 files): `gr.State`,
   `Image`, `Gallery`, `Dataframe`, `Timer`, `SelectData`, `gr.skip`, `gr.on`, `gr.themes`, file inputs, streaming `yield`,
   `gr.HTML`. The external uv extensions were not looked at. This sizes everything below.
2. **Cover the gaps the inventory finds**, smallest first: `State`, file/image inputs, streaming yields (the shim keeps only
   the last), then `Dataframe` / `Gallery`. `gr.HTML` goes in a sandboxed iframe with an opaque origin, never into the page.
3. **A second engine in `ENGINES`** (one registry entry; the menu follows), and its stages.
4. **Automatic gates** for promoting an engine: no unsupported types, the shim's `/config` equals Gradio's (type, props,
   wiring; ignoring Gradio's `form` wrappers), a golden call on both returns the same shape.
5. **Dropping Gradio from an engine's venv**: `fastapi` and `uvicorn` come in through Gradio today and the shim harness needs
   them. Look at how engine venvs get their dependencies first (`core/internal/serverpy/extcatalog`, the uv platform).
6. **Memory**: two Python processes per engine, and the model twice if both generate. `MaxRunning` covers it today; a
   "one at a time" mode (switching stage restarts the engine) is the alternative.
7. Loose ends: an uninstall with both variants running (Go test only, not run for real), the Windows cleanup of the second
   process tree after a crash, the `(shim)` label in the GPU-memory list, and the integration install's frontend build.
