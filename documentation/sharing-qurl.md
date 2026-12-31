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
refused the control-port actions (such as installing extensions), your server
settings (they can neither read nor change them) and everything limited to this
computer. Their pages say they are on a shared link, and they do not get your
welcome box, release notes or control-port links.

They are also refused what describes your machine: the logs, the disk and
storage pages (folder paths and the Hugging Face cache), the model locations,
the Python package list and the OpenAI TTS API with its settings. The MiniMax
and OpenAI-style endpoint pages still generate for them, without telling them
the addresses, or why a call to one failed.

This does not hide everything. Visitors can still see your graphics card, and
which engines, models, extensions and add-ons are installed and running.

Traffic passes through LayerV's servers: <https://layerv.ai/trust/>.

## How it works

- The app runs `qurl publish http://127.0.0.1:7771 --foreground` as a child
  process and `qurl share` for each link.
- Port 7771 is a separate listener (`core/internal/share`), not the public port.
  Requests from the qURL connector arrive from 127.0.0.1, so this listener marks
  each one as a visitor's before the router sees it.
- qURL's device identity is kept in a folder of this install's own: on Windows
  `%USERPROFILE%\.tts-webui-qurl-<code made from the install path>`, elsewhere
  `data/qurl` in the install. The app only names it; `qurl` creates it.
- The visitor's browser is on one host name (`q-….qurl.site`) and the connector
  forwards another (`c-….qurl.site`), which Gradio writes into file addresses.
  In what a visitor gets from an extension or engine (pages, API answers, live
  updates), the router strips the forwarded host from those addresses, so they
  load from the host the page is on. Files themselves are not changed.
- `qurl` is not given the app's tokens, keys or passwords from the environment.

| Variable | Meaning |
|---|---|
| `TTS_SHARE_PORT` | Share port (default 7771) |
| `TTS_QURL_BIN` | Path to `qurl` if it is not on PATH or in `~/.local/bin` |

## The state folder on Windows

`qurl` accepts its state folder only when it made it: owned by you, with its own
access list (nothing inherited), and no folder above it that lets another account
delete it or change its permissions. That is why it sits directly in your
profile and not in the install, which is often on a drive where every signed-in
user may modify folders, or in `%LOCALAPPDATA%`, which fails the check on some
machines. `qurl` never repairs a folder, so do not create or copy it yourself.

- If Enable qURL reports *insecure agent state permissions* for that folder,
  stop sharing, delete the folder and enable again. A new identity is made.
- If it reports them for a folder above it (your profile, `C:\Users` or the
  drive), sharing cannot start until that folder's permissions are fixed.
- An empty `data\qurl` left by an earlier build is removed. One with files in it
  holds an old identity: it is left alone and no longer used.
- Deleting or moving the install leaves its folder in your profile; delete it by
  hand.

## Test steps

Use a fresh copy of the app: visitors can see saved outputs and use installed
extensions. Never put an access link in a log, issue or chat.

1. **Download qurl** installs the tool and leaves sharing off.
2. **Enable qURL** starts sharing with no account.
3. A 15-minute link opens on a phone over mobile data.
4. Generating and playing audio works through the link.
5. Installed extension pages load and update live.
6. Through the link, installing extensions and changing settings are refused,
   the page says it is a shared link, and no welcome box or control-port link
   shows.
7. A used single-use link fails the second time.
8. After **Stop sharing**, an unused link does not open and no `qurl` process is left.
9. Quitting the app while sharing also ends `qurl` and the link.

## Not yet verified against the live service

- Publishing with the state folder in the profile. `qurl`'s permission check on
  such a folder was run on its own on Windows 11; `qurl publish` was not.
- Audio on extension pages through a real link. It was checked against a
  stand-in connector that forwards a different host name.
- The `Origin` header the connector forwards, including WebSocket upgrades from
  extension pages.
- That links are single-use by default, and that deleting ends them at once.
