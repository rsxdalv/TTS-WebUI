# TTS WebUI core (Go)

A single exe that sets up and runs TTS WebUI: it serves the app's own pages on a control port
(the Launcher page: install steps (download, pre-flight, update), starting and stopping the app; the Extension Installer page: the uv platform and the engines),
then starts and stops the app. There is no micromamba env any more; an old `installer_files/` is not used and can be deleted.

**Rule: pure Go, `CGO_ENABLED=0`. Third-party dependencies need a recorded decision** (so far: `golang.org/x/sys`; the official MCP SDK, D22; and the audio encoders `mewkiz/flac` and `thesyncim/gopus`, D23, see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)).

## Run

```sh
tts-webui launch            # the control port, http://127.0.0.1:7999; uses the exe's folder as the install root
tts-webui launch --root D:\tts --port 7999 --no-browser   # --port overrides config.json proxy.control_port
tts-webui --version
tts-webui mcp               # MCP server on stdio, see below
```

## MCP server

`tts-webui mcp` lets an MCP client (Claude Desktop, an IDE, an agent) list models and generate speech. It calls the
OpenAI-compatible API, so start that extension first (default `http://127.0.0.1:7778/v1`; change it with
`--backend URL` or `TTS_MCP_BACKEND`).

stdio, for a client that starts the server itself:

```json
{ "mcpServers": { "tts-webui": { "command": "/path/to/tts-webui", "args": ["mcp"] } } }
```

HTTP, opt-in, loopback only, bearer token required (at least 16 characters):

```sh
TTS_MCP_TOKEN=<your secret> tts-webui mcp --http 127.0.0.1:7779
```

The client then connects to `http://127.0.0.1:7779/` with `Authorization: Bearer <your secret>`.

## Build and test (from `core/`)

```sh
go vet ./...
go test ./...
test -z "$(gofmt -l .)"
CGO_ENABLED=0 go build -trimpath -o bin/tts-webui ./cmd/tts-webui
```

One package: `go test ./internal/serverpy/extcatalog`; one test: add `-run TestName`. The whole suite takes a few
minutes. Set `TTS_WEBUI_NO_CATALOG_FETCH=1` to keep tests from fetching the extension catalog. On Windows, a `GOTMPDIR`
must be written with backslashes: with forward slashes some path tests fail.

## Release builds

A release exe carries the app's files (web pages, Python files, sample voices) and writes them into its install folder on the first run and whenever the exe changes, so it needs no installer zip. It never writes into a git clone. To build one (from `core/`, with the web pages built from the current commit):

```sh
(cd ../frontend && npm install && npm run build:static)
go run ./internal/bundle/mkpayload
go build -tags bundled ./cmd/tts-webui
```

A release exe updates itself by downloading the newer exe: it reads `tts-webui-latest.json` from the `v0.0.0` release (`TTS_UPDATE_URL` to point elsewhere), which the `Release core (tts-webui.exe)` workflow writes. An exe installed with winget is updated with `winget upgrade TTS-WebUI.Ignition`. Plain builds, and so installs from the zip, still update from the zip.

## Development

Two loops, run side by side:

```sh
# Go: rebuild and restart the launcher on every Go change (control port 7999, install root = the repo).
pwsh -NoProfile -File core/scripts/dev.ps1                    # finds a Go new enough for go.mod, installs air if missing, runs it

# The pages, launcher pages included, are the React UI: cd frontend && npm run dev (below).
```

A downloaded install starts the app with the launcher, as `--start` does (the Launcher page stays closed; `--no-autostart` keeps the app for the Launcher page, and a folder that is not downloaded yet opens the control port, which offers the download). With `--dev` (air) the launcher starts only the React UI, so `frontend/`'s dev server has an API right away. `--start` starts the whole app in any case, `--no-react` leaves the React UI out (the router, engines and the OpenAI API still run). There is no Gradio server of the app's own any more; `--share` is accepted and ignored.

The React UI is served by the router on the public port (`server_port` of `config.json`, 7770): `/` is the UI and its API, engines and extension pages stay at `/<package>`. The two-port layout, the React UI on its own port 3000 (`REACT_UI_PORT`) and a page that points at it at `/`, is still there with `TTS_FRONT_IN_ROUTER=0`.

How the browser gets the files a Gradio call returns (audio, images) is chosen in Settings > Generated files (`config.json`, `proxy.file_mode`; it applies at once). `TTS_GO_FILE_MODE` (process environment or `frontend/.env.local`, read when the launcher starts) overrides it and locks the setting. The choices: `disk` (default; the proxy route, but Go reads the file from Gradio's temp folder or `outputs/` when the path is there, and falls back to fetching it), `proxy` (Go always fetches the file from Gradio and sends it on, `/api/gradio-file-proxy/...`; the old behaviour) or `router` (the result URL points at the router, `/<package>/gradio_api/file=...`, no Go in between). The proxy route's responses carry `X-File-Source: disk|proxy`. See `react_ui_backend/gradio/gradio_file_modes.go`.

With `air` (it runs the launcher with `-dev`) the React UI on http://127.0.0.1:7770/ shows what `npm run dev` in `frontend/` serves (Vite on 3002, `TTS_FRONTEND_DEV_URL` to move it), with hot reload, while its API and uploads stay the server's. No `frontend/out` is needed. Opening Vite's own http://127.0.0.1:3002/ works too, its `/api` goes to 7770.

`dev.ps1` exists because an old Go earlier on PATH, or a stale `GOROOT=C:\Go` in a session that started before the Go upgrade, fails with "package cmp is not in std" and rewrites `go.mod`/`go.sum`; the script puts a matching Go first, resets `GOROOT` and sets `GOFLAGS=-mod=readonly`. On Linux/macOS run `cd core && air` with a current Go.

The React UI has its own dev server: `cd frontend && npm run dev` (port 3002, proxies
`/api` to the Go server on the public port, or `VITE_API_PROXY`).

## What runs

```
public port (config.json server_port, 7770): the router
  /                             React UI and its API, in process (react_ui_backend)
  /<package>                    an engine's own page: a process in .venvs/<package>,
                                running tts_webui.extensions_loader.proxy_harness (Gradio)
  /zero-gradio/shim/<package>   the shim variant of an engine (tts_webui.zero_gradio.shim_harness)
```

Beside it are the control port (7999, below) and the OpenAI-compatible speech API, a Go listener (7778 by default, set on
its Settings page); the other ports (engines, control API, audio.cpp) are loopback and picked automatically. Engines that
are enabled, installed and set to autostart start with the app (`internal/launcher/autostart.go`). Python runs only inside
an engine's venv, which the uv platform makes when the engine is installed.

```mermaid
flowchart LR
  subgraph core["launcher: tts-webui launch (one Go process)"]
    R["router :7770<br/>(server_port)"]
    UI["React UI + API<br/>react_ui_backend"]
    C["control port :7999<br/>(proxy.control_port)<br/>UI + launcher API"]
    O["OpenAI-compatible API :7778<br/>(internal/openaiapi)"]
  end
  E["engine venvs<br/>.venvs/&lt;package&gt;<br/>(loopback, auto port)"]
  A["audio.cpp<br/>audiocpp_server<br/>(loopback, auto port)"]
  X["ONNX<br/>sherpa-onnx programs<br/>(one child process per run)"]

  R -- "/" --> UI
  R -- "/&lt;package&gt;" --> E
  C --> UI
  UI --> A
  UI --> X
  O -- "speech" --> E
  O -- "speech to text" --> A
  O -- "speech, speech to text" --> X
  O -- "speech to text (Whisper engine)" --> E
```

## Layout

- `cmd/tts-webui/` - entry point (`launch`, the default, and `mcp`)
- `cmd/audiocpp-models/` - maintainer tool that makes the audio.cpp model catalog
- `internal/mcp/` - the MCP server: two tools over the OpenAI-compatible API ([spec](../documentation/core-rewrite/MCP.md))
- `internal/assistant/` - the Assistant tab's chat: LLM providers (OpenAI-compatible, Anthropic-compatible, a Demo mirror), the tool loop over the MCP server in process, the stream to the browser; its routes are `react_ui_backend/core_assistant.go` ([notes](../documentation/core-rewrite/ASSISTANT.md))
- `internal/platform/onnx/` - the onnx platform: sherpa-onnx engines (several versions side by side) and ONNX speech models, pinned or installed on demand from the catalog ([notes](internal/platform/onnx/doc.go)); `modelcatalog/` is the live catalog it uses
- `cmd/onnx-models/` - the live model catalog of the Onnx searcher page as a standalone server ([README](cmd/onnx-models/README.md)); the app mounts the same catalog itself
- `internal/launcher/` - the setup steps and the app supervisor
- `internal/serverpy/` - `supervise/` (starts and stops the Go side and the React front), `router/` (path-prefix routing of the public port), `extprocs/` (engine processes: start, stop, variants, logs), `extcatalog/` (the catalog from `extensions.json`, installs)
- `internal/platform/` - the seam to the runtime an entry runs on: `uv/`, `audiocpp/`, `openai/`, `system/`, `onnx/` ([notes](internal/platform/platform.go))
- `react_ui_backend/` - the Go server for the React UI (mounted on the router at `/`; port 3000 only with `TTS_FRONT_IN_ROUTER=0`): serves the static export (`frontend/out`, built by Vite with `npm run build:static`) and answers the API routes (`TTS_GO_ROUTES` picks which; `TTS_GO_PROXY=0` is an error now that Next.js is gone)
  - `react_ui_backend/gradio/` - the client side of the engines' Gradio apps: `/api/gradio/<name>` (the table of names is in `gradio.go`, their engine packages in `gradio_engines.go`), the file proxy and file modes, `open_folder`, and the same calls in process for the MCP server (`audio.go`). The server mounts it in `react_ui_backend/gradio_claims.go`; it does not import `react_ui_backend`, and reaches the launcher through a `gradio.Launcher` function. A name the frontend calls has to be in both tables (`gradio_frontend_test.go`)
  - `react_ui_backend/extui/` - what extensions and add-ons put into the React UI: extension pages (`ext_pages*.go`; the routes a page may call are `extPageHostEndpoints`), add-on modules and frames (`ext_modules*.go`, `ext_frames.go`) and the MCP server's view of the pages (`mcp_pages.go`). The server mounts it in `react_ui_backend/ext_claims.go`, which declares which port serves what; the tests of those rules are in `react_ui_backend`
  - `react_ui_backend/jsjson/` - JSON.parse and JSON.stringify as JavaScript does them, for the answers that must be byte for byte what the Next.js server sent (data pages, `/api/gradio`)
  - `react_ui_backend/apijson/` - the JSON answers and the JSON-only check shared by these packages. No package under `react_ui_backend/` imports `react_ui_backend` itself
- `internal/serverpy/` also: `appconfig/` (`config.json`), `appenv/` (what must be ready before the app starts), `engines/` (the control API of the engine page), `history/` (generation history folders), `logview/` (Settings > Logs), `piplist/`. The name is historic: all of it is Go
- `internal/openaiapi/` - the OpenAI-compatible speech API; `internal/audioenc/` - PCM to wav and other formats
- `internal/httpjson/` - the JSON answers of the control API and the OpenAI API (plain and no-store)
- `internal/cloud/minimax/` - MiniMax Cloud TTS; `internal/daw/` - the DAW's Go side
- `internal/hfcache/` - scan and prune the Hugging Face cache; `internal/vramsrc/` - GPU memory per part of the app; `internal/torchrows/` - the torch table
- `internal/bundle/` - the app files a release exe carries; `internal/uninstall/`; `internal/userfolders/` - where the user finds generated audio
- `internal/testlisten/` - keeps test listeners on this machine; `internal/loopback/` - whether a request's Host names this computer
- `internal/switches/` - the switches that turn the Go ports on
- `internal/server/` - local HTTP server (token, host/origin checks, SSE)
- `internal/procs/` - start, stop and kill a process tree
- `internal/preflight/` - system checks (path with spaces, exFAT, long paths, conda, MSVC)
- `internal/gpu/` - the GPU labels the installer accepts
- `internal/paths/`, `internal/version/` - install-root paths, build info
- `scripts/` - `dev.ps1` (air with a matching Go); `smoke/` has the Windows smoke tests

## The control port

The launcher has one listener, the control port (`config.json` `proxy.control_port`, 7999; there is no port 7700 any more). It serves the React UI, with the privileged routes open, and in front of it the launcher's API (`/api/steps`, `/api/app`, `/api/ext`, `/api/launcher`) behind a per-run token that every page it serves puts in a cookie. It listens on this computer only unless Settings > Server settings says otherwise. A folder that has only a plain build of the exe has no UI yet, so the control port serves a small download page until `frontend/out` exists (a release exe unpacks its own, see Release builds). See `documentation/core-rewrite/SECURITY-NOTES.md`.
