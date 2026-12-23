# Sharing with qURL

**Settings > Sharing** opens the running app to people you send a private link
to, using [qURL](https://layerv.ai/) by LayerV. It is off until you turn it on,
and it does not turn itself back on after a restart.

## Using it

1. Open Settings > Sharing on the control port (7999) and accept LayerV's
   [Terms](https://layerv.ai/terms/) and [Privacy Policy](https://layerv.ai/privacy/).
   No qURL account is needed.
2. **Download qurl** (only when you have none): fetches release 4.12.0 into
   `data/qurl-bin` and checks it against the SHA-256 pinned in
   `core/internal/share/install.go`. Your own install
   (<https://layerv.ai/cli/>) is used instead when there is one. Then choose
   **Enable qURL**. Downloading never starts sharing, and enabling never
   downloads.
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

## Test steps

Use a fresh copy of the app: visitors can see saved outputs and use installed
extensions. Never put an access link in a log, issue or chat.

1. **Download qurl** installs the tool and leaves sharing off.
2. **Enable qURL** starts sharing with no account.
3. A 15-minute link opens on a phone over mobile data.
4. Generating and playing audio works through the link.
5. Installed extension pages load and update live.
6. Through the link, installing extensions and changing settings are refused.
7. A used single-use link fails the second time.
8. After **Stop sharing**, an unused link does not open and no `qurl` process is left.
9. Quitting the app while sharing also ends `qurl` and the link.

## Not yet verified against the live service

- Publishing without an account, end to end.
- The `Host` and `Origin` headers the connector forwards, including WebSocket
  upgrades from extension pages.
- That links are single-use by default, and that deleting ends them at once.
