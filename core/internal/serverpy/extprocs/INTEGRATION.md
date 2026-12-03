# extprocs: the extension processes

Go runs each proxy extension as its own Python process: it spawns it, waits for its port, registers its route on
the router and stops it. The launcher builds one `Manager` per run (`launcher/serverpy.go`). The engine page
(`serverpy/engines`), autostart, the OpenAI API and uninstall call it from Go.

## API (control API: loopback, header `X-TTS-Core-Token`)

| Call | Body or query | Answer |
|---|---|---|
| `GET /api/extensions` | | `[{package, variant?, port, pid, state, error?, exit_code?, fallback?}]` |
| `POST /api/extensions/{pkg}/start` | `{port?, openai_proxy_host?, variant?}` | `{port, pid, already_running?, variant?}` |
| `POST /api/extensions/{pkg}/stop` | `?variant=` | `{stopped: true}` |
| `GET /api/extensions/{pkg}/logs` | `?tail=N`, `?variant=` | `{lines: [...]}` |

- `state` is `starting`, `ready`, `exited` or `failed`.
- 403: not loopback, wrong token, or no token configured. 415: a POST that is not `application/json`. 400: bad
  package or variant. 404 from `stop` and `logs`: never started. Other start failures, the cap included, are 500.
  A start body is limited to 1 MiB.
- A package name is `[A-Za-z0-9_][A-Za-z0-9_.-]*` without `..`, because it names the venv folder and the route.
- `start` returns when the process is spawned, not when it listens.
- A requested port is used only if it is 1024-65535 and free; otherwise Go picks one.
- `bridge.extensions` (`tts_webui/core_bridge/extensions.py`) is a Python client for this API; only its tests
  call it.

## Process and environment

- Python from `.venvs/<pkg>` if there is one, else the main env's. The working directory is the install root; the
  module is `tts_webui.extensions_loader.proxy_harness`.
- The environment, later entries winning:
  1. the platform's command environment (launcher environment, `.env`, `.env.user`);
  2. `Options.ExtraEnv`: values Go computes. The launcher passes the resolved decorators
     (`TTS_WEBUI_DECORATORS`) this way, because extension processes have no control token to ask with;
  3. `Options.PackageEnv`: the `env` of the package's catalog entry.
  If 2 or 3 fails, the extension is not started.
- `TTS_CORE_TOKEN` and `TTS_CORE_URL` are then removed: the control token must never reach third-party code.
- Last, Go sets `GRADIO_SERVER_PORT`, `GRADIO_ROOT_PATH=/<pkg>`, `TTS_WEBUI_EXTENSION_PACKAGE` and, if the start
  names one, `OPENAI_PROXY_HOST`.

## Ready, stop and limits

- Ready means the port accepts TCP. Go then adds the route `/<pkg>` and only then reports `ready`. The route goes
  when the process is stopped or exits, and comes back on the next start.
- After `ReadyTimeout` (120 s) the state is `failed`, but the process keeps running and being probed; if it comes
  up later it turns `ready` and is routed.
- Stop is a graceful signal (CTRL_BREAK on Windows), then a kill of the process tree after 5 s (`procs`).
- `TTS_ENGINE_MAX_RUNNING` (default 4, `0` is no cap): a start at the cap stops the least recently used idle
  engine, and fails if all are busy. `TTS_ENGINE_IDLE_MINUTES` (default off) stops a ready engine that has had no
  request for that long.

## Variants

- `""` or `gradio` is the Gradio engine at `/<pkg>`. `shim` is a second process of the same package without
  Gradio (`tts_webui.zero_gradio.shim_harness`) at `/zero-gradio/shim/<pkg>`; both can run at once.
- The shim gets no `GRADIO_ROOT_PATH`, gets `TTS_WEBUI_UI_VARIANT=shim`, and has `tts_webui/zero_gradio/shim`
  first on `PYTHONPATH`, so that `import gradio` finds the stand-in.
- For a `lite` package the default start is the shim. If it exits before it is ready, the Gradio engine starts
  instead (`fallback` says why) and stays the default until the package is stopped or the app restarts.
- `Stop` stops the Gradio engine, `StopVariant` the one named, `StopIfRunning` all of them (an uninstall needs
  every one gone).

See [ZERO-GRADIO.md](../../../../documentation/core-rewrite/ZERO-GRADIO.md).

## Not verified

- Engine processes have not been run on macOS.
