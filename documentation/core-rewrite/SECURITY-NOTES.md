# Security notes: same-origin trust, roles, untrusted content

Written 2026-11-28 while the launcher, the React frontend and the Gradio tabs
were being pulled closer together. These are things to keep in mind, not
decisions.

## What we accept

- An installed extension is trusted code: a Gradio extension runs arbitrary
  Python with the user's rights. Installing one is already remote code
  execution by design. The installer and the extension manager are therefore the
  most sensitive surface of the app.
- The frontend already calls Gradio (the wrapped tabs are iframes of it), and the
  plan is to move more into the frontend. Keeping the extension manager out of
  the frontend's *page* does not remove the link: once frontend and Gradio meet
  in one origin, a script in either can reach the other.

## Where things stand (one port)

Since the router serves the React UI at `/` and the engines' pages (their own
Gradio apps) and extension pages at `/<package>` on the public port (7770), they all share one
origin. (There is no Gradio host any more, so no `/gradio-legacy/`.) A script in an extension's page or in an engine's Gradio page can reach the
frontend's storage and its API (and the other way round). The control port (7999 by
default, the launcher's pages and API) is its own origin with its own token. The React UI's Host/Origin guards use
the public port; its LAN mode and allowed host names still apply (`TTS_GO_PROXY_LISTEN`,
`TTS_GO_PROXY_ALLOWED_HOSTS`). `TTS_FRONT_IN_ROUTER=0` restores the two-port layout.

## What does and does not protect

- A token held in page memory (an inline `<script>token=…</script>`, a meta tag)
  stops other origins, `curl`, other local processes and LAN peers. It does **not**
  stop script that runs in the same origin: it can read globals, re-import the
  API module, wrap `fetch`, fetch the page again and parse the token out, or just
  click the real buttons. Same-origin XSS has the full power of that origin.
- What limits same-origin XSS: a separate origin for anything with admin power, a
  strict CSP (no inline script; a token in an inline script then needs a nonce),
  untrusted content in sandboxed iframes, few dependencies in the code that holds
  admin power (the frontend has hundreds of npm packages that run same-origin: a
  compromised one counts as XSS).
- Login alone does not stop XSS either: a script in a logged-in admin's origin
  acts as the admin. Dangerous actions (install, uninstall, update, enabling an
  extension) want a step-up (password again, or a confirmation in a separate
  admin origin).

## Rules to follow when merging things

1. **Roles are enforced on the server, on every admin route.** The UI hiding a
   button is not a check. Add a test that a non-admin gets 403 on each admin
   route. (Open WebUI's gates were bypassed more than once by a route that
   missed the check: CVE-2026-45395 workspace tools, CVE-2026-45672 code execute.)
2. **Never give user-supplied content `allow-scripts` together with
   `allow-same-origin`.** That combination defeats the sandbox (Open WebUI
   CVE-2026-45303, CVE-2026-70486). Chain previews, outputs, extension-rendered
   HTML and anything a model or a dropped workflow file produces go in a sandboxed
   iframe with an opaque origin.
3. **Treat dropped chain/workflow files as untrusted data**, not as code or
   markup.
4. **Binding follows exposure.** The launcher stays loopback-only. Turning on LAN
   mode for the app must not expose install/update/uninstall; with roles, LAN
   mode requires an admin password.
5. **Separate origins are cheap on one port only for loopback names**
   (`127.0.0.1` vs `localhost` are different origins). On a LAN, hosts are
   usually bare IPs, so the split would need another port or real host names.
6. The unauthenticated `/api/health` may carry a per-start id; it must never
   carry or be derived from the token.

## Folder browsing (Settings folder picker)

`GET /api/go-data/folders?path=` (`react_ui_backend/go_folders.go`) lists the
sub-folders of a folder so a path can be picked instead of typed. It is
read-only and returns folder names only (no files, sizes or contents), and it
answers only a client whose address is loopback: with LAN mode on, another
device gets 403 and types the path instead (rule 4). Behind a port mapping
(Docker) the client is not loopback either, so the picker is off there. It still
sits on the shared origin, so a script in an extension page or Gradio can call
it and learn folder names; that is the same exposure those scripts already
have through the model-location and server-settings routes. When roles exist it
needs the same admin check as they do (rule 1).

## The control port and privileged routes

Two ports serve the same UI. The **normal port** (7770, `server_port`) is for
everyone. The **control port** (7999 by default) is for what changes the machine:
installing and removing extensions, starting and stopping their processes,
changing the server settings. They are different origins, so a script in an
extension page on the normal port cannot call the control port's API, and the
control port can stay on this computer while the normal one is open to the
network. Two Settings > Server settings choices, both on by default
(`config.json` `proxy`; they apply when the launcher starts):

- `control_loopback_only` (true): the control port binds 127.0.0.1 and ::1.
  Off: it binds every interface, and then anything that can reach it has the
  installer's power (rule 4).
- `block_privileged_on_main` (true): the normal port refuses the privileged
  routes, with a 403 that names the control port. Off: the normal port serves
  them to this computer only (see below).
- `control_port` (7999). There is always a control port: it is where the
  launcher is (`tts-webui launch --port N` overrides it for one run).

A route group names its routes in two tiers (`Claim.Privileged`, `Claim.LocalOnly`;
`RegisterClaim` panics on a name it does not serve or in both tiers), wrapped by
`privileged.go` according to the server's `Config.Privileged`:

|                 | Privileged routes | LocalOnly routes |
| --------------- | ----------------- | ---------------- |
| control port    | any client        | any client       |
| normal port, block on | refused (403, with `control_port`) | this computer only |

*Privileged*: the embedded installer (`/api/go-data/ext-installer/*`), extension
install/uninstall/parse/add, extension config and engine stop, server-settings
writes. *LocalOnly*: generated-files, model-location, OpenAI API, Assistant,
MiniMax and OpenAI-endpoint settings (keys), outputs delete and open, Hugging
Face cache delete, model download, logs delete and the folder picker. What a LAN
device needs to use the app (generate, history, upload, play, read lists) is in
neither tier. A new route that changes the machine goes in one; the test
`TestPrivilegedTiersByMode` walks both lists on all three kinds of server.

"This computer only" is a loopback `Host` name **and** a loopback TCP peer
(`RemoteAddr`; `::ffff:127.0.0.1` counts). The name alone proved nothing in LAN
mode: the front accepts the machine's LAN addresses as Host names there, and a
peer can send `Host: 127.0.0.1` itself. The router mounts the handler in
process, so `RemoteAddr` is the real peer. `TTS_GO_PRIVILEGED_REMOTE=1` lifts
the peer condition for installs where the user is local but the peer never is
(Docker with a published port).

How it runs: the launcher (`launcher.StartControl`) starts the control port as its
one listener, before and independent of the app: the React UI
(`react_ui_backend.StartWrapped`, `PrivilegedOpen`) with the launcher's own API
(`/api/steps`, `/api/app`, `/api/ext`, `/api/launcher`, `/api/health`) in front
of it behind the launcher's per-run token. The token is a cookie
(`tts-token-<port>`, SameSite=Strict, HttpOnly) that every document the control
port serves sets; the launcher's API takes the cookie or the `X-TTS-Token`
header, and its Host (loopback names only, even with the control port bound to
the network) and Origin guards still apply. A folder that has only the exe has no
UI (`frontend/out` comes with the download), so a page request gets a small
built-in download page until it does. When the app starts, the supervisor mounts
the normal front on the router: with the control port's number, and in
`PrivilegedBlocked` mode while the block is on. If the normal port equals the
control port the block stays off and the launcher's start fails on the port.
The page asks `GET /api/go-data/privileges` which port it is on. The control
port is only in the router layout (`TTS_FRONT_IN_ROUTER`, the default). It serves
the UI and its API only: extension pages and engine pages (`/<pkg>`) stay on the
normal port, so their scripts never run on the control origin, and those pages
are not available when the app is opened on the control port. An engine's page
(`/python/<name>`) there takes the engine's state from the core
(`/api/go-data/engines/<pkg>`) and links to the same page on the normal port.

Still true: on the control port nothing but the bind address, the launcher's
token and the front's Host/Origin guards limits a caller, and a script in the
frontend's own npm packages runs on both origins. Roles (rule 1) are still to
come; the same admin check belongs on the privileged routes then. The control port
is plain HTTP even when the normal port has HTTPS configured.

### Port 7700 is gone

The launcher used to have a port of its own (7700, its own page in `core/ui`, its
own token in a meta tag). That page, `core/ui`, `internal/webui` and the build and
CI checks around the embedded bundle are deleted; the launcher's pages are the
Launcher and Extension Installer pages of the React UI
(`frontend/src/pages/launcher*`), served on the control port. Same token model, one
origin fewer.

## The installer in the frontend

The Installed page (`/tools/installed`) is a page of the React
UI on the control port. It calls the launcher's own `/api/ext/*` (list, op, enabled,
storage) directly, same origin, with the launcher's token cookie. The normal port
has no `/api/ext/*`, and the page there shows a notice with a link to the control
port. (An earlier version relayed these calls through the app's Go side to the
control API; that surface is gone.) The system checks' fixes (`/api/steps/*`) and
the launcher restart are on the control port the same way.

## Open questions

- One port and one UI: identity (roles) becomes the boundary instead of the port.
  See the discussion of Host-based routing versus path prefixes in the session
  notes; neither is built.
- Whether the admin UI should live in a separate origin even if it looks like one
  UI (embedded, with a narrow `postMessage` interface).
