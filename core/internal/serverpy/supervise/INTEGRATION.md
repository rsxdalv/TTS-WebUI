# supervise

The launcher's app supervisor. One run is the Go side (router, control API, engine processes) and the React UI
front that Go serves from the static export (`frontend/out`). The package starts no child processes for them: the
front is an in-process server or router route, and a stand-in runner holds its place in the status until Stop.

`supervise` does not import `launcher`. The launcher plugs in through `Config` in
`core/internal/launcher/app_supervisor.go`.

## A start

`Start` runs these in order; an error stops it, and whatever had started is closed.

1. `Prepare` returns a `Plan` of overrides for this run. The launcher checks the `TTS_GO_*` switches here, before
   anything runs, so a typo never starts a build or a process. It also sweeps orphans, takes the public port, TLS and
   `inbrowser` from `config.json` and the React port from `REACT_UI_PORT`, and sets the control port.
2. `PrepareFront` runs before the front starts. The launcher builds the export there, unless the React UI is off or
   comes from a Vite dev server (`FrontDevURL`).
3. `StartGoSide` comes before the front, which may be mounted on its router. Its `Close` runs once. The supervisor
   puts the control API's URL and token into the shared `Core` and clears them when the side closes.
4. The front starts, then `OnStarted` is called. `OnStopped` follows every Stop.

`StartParts` accepts only `react-ui`; on a run that is up it starts what is not alive. `ErrAlreadyRunning` means
everything asked for is alive. Its text, `app already running`, is compared by the launcher (409 on its start API),
so do not reword it. Starts are serialized, so two requests cannot both bind the ports. The run lives under the
supervisor's own context, never a request's, which would stop the app when the handler returned. `StopPart` is
`Stop`, and there is no auto-restart.

## Ports and switches

- Public port: 7770, or the one in the plan. Without `FrontInRouter` the front has its own port, 3000 by default.
- `FrontInRouter` serves the front at `/` of the router on the public port. The launcher turns it on unless
  `TTS_FRONT_IN_ROUTER=0` or the React UI is off.
- `New` refuses equal public and React ports unless `NoReact`.
- `NoReact`: the Go side runs alone, counts as running, and the status shows `react-ui` as `disabled`.
- `SystemPython` replaces the platform with python, npm and uv from `PATH` (Docker, Colab).
- With a `ControlPort`, `BlockPrivilegedOnMain` makes the normal port refuse the privileged routes. Without one it
  does nothing, as there would be nowhere to send the user.

## Status

`Statuses` and `SubscribeStatus` give JSON `[{name,running,state,port}]` with one entry, `react-ui`; the Go side is
not listed. A failed entry also has `error`. A subscriber that reads slowly misses snapshots.

- `ready` means the front's port accepts a TCP connection on 127.0.0.1.
- `failed` means it did not within `ReadyTimeout` (10 minutes). Nothing is stopped.
- `AppLink` returns the public URL only for a 2xx or 3xx answer, because the router answers 502 while the front is
  still starting. Over TLS it does not verify the certificate: it asks our own router on 127.0.0.1, by a name the
  certificate usually does not cover.
- With `OpenBrowser`, the front's URL opens once it is ready (`inbrowser` in `config.json`, and no `--no-browser`).

## Known gaps

Left over from when the parts were child processes:

- `SubscribeLogs` always returns `ok=false`, so a headless start copies no front output.
- `pid`, `exit_code`, `log_tail` and the `exited` state do not occur.
- `OnStarted` receives no processes, so the launcher's orphan record lists none.

Not covered by tests: opening a real browser (`Opener` is faked).
