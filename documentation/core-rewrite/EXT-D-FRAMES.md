# Lane D: sandboxed frames for extensions

Written 2026-11-30 on `feat/ext-sandbox-d` (board LAB-83). Code: `frontend/src/frame/`, demo page
`/tools/frame-demo`. This is the free-form, **untrusted** lane of the extension plan: an extension (or a one-file
marketplace entry) brings an HTML page; the host shows it in a frame that can compute and draw but can reach nothing
except what its manifest asks for and the user accepted.

## The frame

```
<iframe sandbox="allow-scripts allow-downloads" referrerpolicy="no-referrer" srcdoc="...">
```

- **Opaque origin.** `sandbox` without `allow-same-origin`: the frame cannot read the host page, its storage or its
  cookies, has no `localStorage` of its own, and its requests carry `Origin: null`, which the app's guards already
  refuse (`react_ui_backend/proxy.go` `validOrigin`, `server.go`; `proxy_lan_test.go` pins `Origin: null` to 403 on
  `/api/upload`). **Never add `allow-same-origin`** (SECURITY-NOTES rule 2), `allow-top-navigation`,
  `allow-popups` or `allow-modals`.
- **No network from inside.** The document starts with a CSP meta the author cannot precede:
  `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:;
  font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'`. Scripts run, but nothing can be fetched,
  framed, beaconed or opened by a socket. So a page is **one HTML file**: scripts and styles inline, media as `data:`.
- **Srcdoc, not a URL.** The host builds the document (policy, theme variables, SDK, then the author's HTML as it is).
  An engine's own page is never navigated to in the frame; if an engine serves HTML for it, the host fetches the text
  and passes it as `html`.
- **Cannot walk away.** The page loads once; a second `load` (the frame navigated itself) removes the frame and
  closes the channel, because `sandbox` does not stop a frame from navigating itself.

## The bridge

A frame's page finds `window.tts` (injected SDK). The handshake is: the frame posts `{tts:"hello", v:1}` to its parent
(retrying until answered); the host accepts it only from **this iframe's own window**, once, and answers with
`{tts:"port", v:1, theme}` plus one end of a fresh `MessageChannel`. Everything after that is on the private port,
so other windows cannot inject. Requests are `{id, method, params}`; answers `{id, ok, result|error}`. Every message is
checked as data (`parseRequest`: known method own-property only, plain-object params, 4 MB cap).

| Method (SDK) | Permission | What the host does |
|---|---|---|
| `ui.resize` (`tts.resize`, automatic) | none | sets the frame height, clamped 40-6000 px |
| `ui.toast` (`tts.toast`) | `toast` | a line under the frame, with the frame's title, 8 s |
| `audio.play` (`tts.playAudio`) | `audio` | `data:audio/*;base64` (64 MB cap) or a path under the frame's engine |
| `engine.fetch` (`tts.fetch`) | `engine` | host `fetch` of `/<engine>/...` only: GET/POST, `content-type`/`accept` headers only, 2 MB body, 32 MB response, `credentials: "omit"`, `redirect: "error"`; `text`, `json` or `dataUrl` |
| `nav.go` (`tts.go`) | `nav` | `navigate()` to `/`, `/react`, `/tools`, `/extensions`, `/zero-gradio`, `/outputs` pages only |
| `storage.get/set` (`tts.storage`) | `storage` | the frame's own 256 KB store, `localStorage` key `tts-frame:<id>`, null-prototype records |

The frame **does not get a network**: `engine.fetch` is the one way to its engine, and the host checks the path, so the
engine's CORS and `Origin: null` problems never arise. The engine package must be dotted (`tts_webui_extension.kokoro`),
so a bare word such as `api` can never become a prefix. `enginePath` refuses dot segments, encoded `/ . \`, `//`,
fragments, control characters and anything not exactly under `/<pkg>/`.

Theme: the host's shadcn variables (`--background`, `--foreground`, `--primary`, ..., `--radius`) and `dark` class are
sent at the start and again when the host's `<html class>` changes; the page is transparent with the host's font, so
a frame sits in the page like a part of it. Tailwind classes are not available inside a frame (no stylesheet to load);
the variables are the styling contract. A frame can ship its own inline CSS.

## The manifest

```json
{ "id": "my-ui", "title": "My UI", "permissions": ["toast", "engine", "storage"], "engine": "tts_webui_extension.kokoro" }
```

Unknown permissions, a bad id, or `engine` permission without an `engine` package are refused (not ignored). The frame
shows a caption naming what it may do ("may use toast, engine"): it is someone else's code.

## Tested

- 30 unit tests (`bridge.test.ts`, `frameDocument.test.ts`): request and manifest parsing, every permission refused
  without the grant, the engine path escapes (dot segments, encoded separators, scheme-relative, backslash, prefix
  lookalike), method/header/body limits, response caps, network errors without details, nav targets, audio URLs,
  storage quota and `__proto__` keys, CSP placement and theme-value injection. It caught one real bug: `storage.get`
  returned `Object.prototype` members for keys like `__proto__`.
- In a browser (`/tools/frame-demo`, light and dark): `parent.document`, `parent.localStorage`, own `localStorage`,
  `document.cookie`, `top.location`, `window.open`, `fetch` (host and external), `XMLHttpRequest`, `WebSocket` and an image
  load are all blocked; handshake, resize, storage round trip, toast, refused `nav.go` / `engine.fetch` without the
  grant, a frame navigating itself away, and theme following the host all work.

## Not done

- **Loading frames from anywhere.** Nothing yet reads a manifest/HTML from an extension, a marketplace file or an
  engine route; `SandboxFrame` takes them as props. How `extensions.frontend.json` (lane C) and lane A's schema
  pages reference a frame is open.
- **Positive `engine.fetch` against a real engine** was only tested with an injected `fetch`, not against a running
  extension.
- **Install-time consent.** Permissions are shown as a caption; there is no prompt to grant or deny them.
- **`history.add` / send-to / per-frame cross-page features**: they need the page chrome lane A is building; add them
  as bridge methods with their own permissions then.
- **`nav.go` has no user-gesture check** (`allow-top-navigation` is off, but a frame can still ask the host to go to an
  app page on load). Tighten if a frame ever abuses it.
- **Server side.** The router could also answer iframe navigations of `/<pkg>` pages with `Content-Security-Policy:
  sandbox allow-scripts`, so an engine page opened in some other frame is sandboxed regardless of the host. Not built;
  today only `SandboxFrame` frames are protected.
- **The app has no toaster** (`use-toast` is not mounted anywhere), which is why toasts are an inline line.
