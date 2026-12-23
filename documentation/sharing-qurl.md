# Sharing with qURL

**Settings > Sharing** opens the running app to people you send a private link
to, using [qURL](https://layerv.ai/) by LayerV. It is off until you turn it on,
and it does not turn itself back on after a restart.

## Using it

1. No qURL account is needed. If you have no `qurl` command-line tool,
   enabling downloads release 4.12.0 into `data/qurl-bin` and checks it against
   the SHA-256 pinned in `core/internal/share/install.go`. Your own install
   (<https://layerv.ai/cli/>) is used instead when there is one.
2. Open Settings > Sharing on the control port (7999), accept LayerV's
   [Terms](https://layerv.ai/terms/) and [Privacy Policy](https://layerv.ai/privacy/),
   and choose **Enable qURL**.
3. Choose **New link**, then send the link. It lasts 15 minutes, 1 hour or 24 hours.
4. **Stop sharing** closes the share port and deletes the shared item.

## What a visitor can do

Anyone with a link can use the app: generate audio, see saved outputs and use
installed extensions, including whatever those extensions can do. Visitors are
refused the control-port actions (installing extensions, server settings) and
everything limited to this computer.

Traffic passes through LayerV's servers: <https://layerv.ai/trust/>.

## How it works

- The app runs `qurl publish http://127.0.0.1:7771 --foreground` as a child
  process and `qurl share` for each link.
- Port 7771 is a separate listener (`core/internal/share`), not the public port.
  Requests from the qURL connector arrive from 127.0.0.1, so this listener marks
  each one as a visitor's before the router sees it.
- qURL's device identity is kept in `data/qurl`.
- `qurl` is not given the app's tokens, keys or passwords from the environment.

| Variable | Meaning |
|---|---|
| `TTS_SHARE_PORT` | Share port (default 7771) |
| `TTS_QURL_BIN` | Path to `qurl` if it is not on PATH or in `~/.local/bin` |

## Not yet verified against the live service

- Publishing without an account, end to end.
- The `Host` and `Origin` headers the connector forwards, including WebSocket
  upgrades from extension pages.
- That links are single-use by default, and that deleting ends them at once.
