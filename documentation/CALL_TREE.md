# TTS WebUI Call Tree

What starts what, as of 2026-11-29. The earlier version of this page described the micromamba installer
(`init_mamba`, `init_app.js`, a Node log server on :7771) and the Python Gradio host; both are gone
([D24](core-rewrite/DECISIONS.md)). Details of each part are in the `INTEGRATION.md` of its Go package under `core/internal/`.

## Start

```
tts-webui.exe | ./tts-webui [launch] | start_tts_webui.command (macOS double-click)
└── cmd/tts-webui/cmd_launch.go  runLaunch
      ├── launcher        ★ :7700, its own origin (token + Host/Origin guards): setup page, install, update, restart, extension installs
      ├── downloaded install (installer_scripts/ exists), or --start:
      │     └── launcher.StartApp  →  supervise: the Go side + the React UI front
      │           (--no-autostart opens only the launcher page; --dev starts the React UI alone)
      └── otherwise: opens the launcher page, where the download is
```

## The app

```
public port (config.json server_port, 7770)
└── router (internal/serverpy/router)
      ├── /                 React UI (frontend/out, or Vite with --dev) and its API, in process (react_ui_backend)
      ├── /<package>        an engine's own page: a process in .venvs/<package> (internal/serverpy/extprocs)
      │                     running tts_webui.extensions_loader.proxy_harness (Gradio) or tts_webui.zero_gradio.shim_harness
      ├── /_core            extension pages
      └── /zero-gradio/shim/<package>   the shim variant of an engine
OpenAI-compatible speech API   a Go listener (port from its Settings page); engines register with it
engine autostart               internal/launcher/autostart.go: engines that are enabled, installed and set to autostart
```

There is no Gradio server of the app's own. Python runs only inside an engine's venv, made by the uv platform
(`platforms/uv/`, `internal/platform/uv`) when the engine is installed from the Extensions page
(`internal/serverpy/extcatalog`). In Docker the launcher runs `launch --root /app/tts-webui --docker --start --system-python --no-browser`.

## Key files

| File | Role |
|------|------|
| `start_tts_webui.command` | macOS double-click: finds the launcher and runs `launch --start` |
| `core/cmd/tts-webui/cmd_launch.go` | flags, and whether the app starts with the launcher |
| `core/internal/launcher` | the launcher page's API, steps (download, preflight, update), autostart of engines |
| `core/internal/serverpy/supervise` | starts and stops the Go side and the React front |
| `core/internal/serverpy/router` | the public port's path-prefix routing |
| `core/internal/serverpy/extprocs` | engine processes: start, stop, variants, logs |
| `core/internal/platform/uv`, `.../extcatalog` | venvs, installs, the catalog (`extensions.json`) |
| `core/react_ui_backend` | the React UI's API: settings, history, `/api/gradio/<name>` calls to engines, OpenAI API settings |
| `installer_scripts/` | only a marker for a downloaded install, `logs/` and `.gpu` |

## Ports

| Port | Service |
|------|---------|
| 7700 | launcher (setup page, install and update API) |
| 7770 | the app: router, React UI, engine pages |
| 7778 | OpenAI-compatible speech API (default; set in its Settings page) |
| 3002 / 5173 | development only: Vite for `frontend/` and for the setup page (`core/ui`) |
| internal | engine, control API and audio.cpp ports are loopback and picked automatically |
