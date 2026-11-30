# Extension-served pages: untrusted pages with sandboxed logic

Written 2026-11-30 on `feat/ext-sandbox-b` (worktree `../tts-webui-golang-extb`). Board: LAB-85. Builds on lane A (the schema
renderer, `frontend/src/schema-ui`), lane B (the sandbox, `frontend/src/sandbox`, EXT-B-SANDBOX.md) and the manifest file of lane C
(EXTENSION-MODULES.md). Code: `frontend/src/ext-pages/`, `core/react_ui_backend/ext_pages.go`.

An **add-on module** (lane C) is trusted code that runs with the app's privileges. An **extension page** is the other kind: a
page the host draws from data and checks itself (lane A), whose logic, if it has any, runs in a sandbox with no network (lane B).
It is meant for pages from a marketplace or an extension the user does not fully trust, for example a UI for audio.cpp that is only a JSON
file and a script.

## What an extension brings

A folder with two files, `page.json` (schema 1, built with `@tts-webui/ui-json`) and optionally `logic.js` (calls
`tts.define`), and a **record** in `<install root>/extensions.frontend.json`, under `"pages"` (the modules' list keeps its own key):

```json
{"pages":[{"id":"ext-hello","name":"Hello","dir":"extensions-ui/ext-hello","page":"page.json","logic":"logic.js",
           "pkg":"tts_webui_extension.hello",
           "ext":{"generate":{"url":"/tts_webui_extension.hello/generate","method":"POST","omit":["use_random_seed"]},
                  "privileges":{"url":"/api/go-data/privileges","method":"GET"}},
           "permissions":{"host":["history.add"],"logic":["ext.call"]}}]}
```

**The record is what the user approved at install time.** The page file never names a URL, a capability or a file; it names functions
(`ext:generate`, `host:history.add`, `logic:greet`), and the record says what each means:

| The page uses | Allowed only if |
|---|---|
| `ext:<fn>` | the record has `ext.<fn>`, and its URL is under the extension's own mount `/<pkg>/…` or is one of the host's listed routes (`extPageHostEndpoints` in Go, today only `GET /api/go-data/privileges`). `/api/…` is never an extension's mount. |
| `host:<cap>` | `<cap>` is in `permissions.host` (and in the host's own list, `HOST_CAPABILITIES`) |
| `logic:<fn>` | the record has a `logic` file; the sandbox is started with `permissions.logic` as the only capabilities its code may ask for (today `ext.call`, which reaches only the page's own `ext:` functions) |

Go checks the record before it answers `/ext-page/manifest.json`: a bad id, a folder outside the root (symlinks included), a page file
that is not `.json`, a logic file that is not `.js`, a file over 256 KiB, an endpoint outside the rules above (`//host`, `https:`, dot
segments, `%2e`, query strings, a method other than GET/POST, `pkg` = `api`) or a bad permission name leaves the **whole entry** out.
A record that does not hold is not run in part, and one bad entry hides nobody else. Only the two named files are served
(`/ext-page/files/<id>/<file>`), not the rest of the folder.

The frontend (`ext-pages/prepare.ts`) then checks the page with the compiler's own `checkPageJson` as **untrusted** (no `url(`, no
`fixed` or `z-*` over the host's UI, same-origin links only), and refuses it, drawing nothing and starting no sandbox, when:

- its id is not the record's (the id names its saved state and history);
- its `history` is not its own (`<id>` or `<id>.…`): otherwise a page could read another page's saved items, Chatterbox's say;
- it uses a `host:` capability the record does not list, an `ext:` function the record has no endpoint for, or `logic:` calls with no logic file.

Its saved state is `localStorage` key `ext-page.<id>`, never another page's. Logic code is fetched only from `/ext-page/files/`.

## Where it shows

- `/tools/extension-pages` (menu: Tools > Extension pages): each installed page, ready or why not, and **what it can do**, in the words
  of the install prompt (`ext-pages/describe.ts`).
- `/react/ext-page/<id>`: the page in the app's usual frame, with "What this page is allowed to do" under it.

## The installer step

`frontend/examples/install-page.mjs` (`npm run example:page`, or `--list`, `--remove <id>`) is what the installer does for an extension page:
it builds `page.tsx` as untrusted, refuses a page that needs more than its `extension.json` lists, **prints what the page will be able to do
and asks**, and only on a yes copies `page.json` and `logic.js` to `<root>/extensions-ui/<id>/` and adds the record, keeping the modules. The
wording is the app's own (`describe.ts`), so the prompt and the list say the same. `examples/ext-page-hello/` is the example.

## What was run (2026-11-30)

- `go test ./react_ui_backend -run ExtPages`: 9 tests (listing, empty/bad manifest, only the two files, bad entries, 14 endpoint cases,
  permission names, size limit, a symlink out, modules and pages in one file).
- `vitest src/ext-pages`: 15 tests (the checks above, the approval text, loading: not JSON, missing file, a URL outside
  `/ext-page/files/`, oversize, an absent manifest).
- In Chromium (worktree's `gosrv` on a scratch install root + `vite --port 3092`): the installer declined and then installed the
  example; the list showed it ready with its approval text; the page's `logic:greet` ran in the sandbox (`$logic.count` counted, the answer
  patched the page's state); `ext:privileges` went to the URL in the record (404 in this setup only because the worktree's server lacks
  `privileges.go`, which was uncommitted on the shared checkout). Three bad pages (wrong id, someone else's history, `fixed inset-0 z-50`)
  were listed as rejected with the reason and drew nothing, no sandbox started; a fourth, whose record mapped `ext:` to
  `/api/extensions/uninstall`, was not listed at all.

## Not done, and open

- ~~The control port~~ done: the two `ext-page` patterns are `NormalOnly` (lane C's guard): the control port answers 403 `{blocked:true}` unless
  `proxy.block_add_ons_on_control` is off (`ext_pages_guard_test.go`). On the control port the page list reads as empty, because the loader treats a
  403 like no manifest.
- **The Extension Installer page** (the launcher's UI) does not know pages exist. It should show `describeApproval` and write the record after
  the user's yes; today only the script does.
- **Where pages come from.** A catalog entry that carries a page (instead of a folder the script made), and an update that shows what changed in
  the record (new endpoint, new permission) before it applies.
- **Capabilities.** `ext.call` is the only one. audio.cpp needs its own (`audiocpp.*`, the model list, outputs) and the host decides which a
  page may be granted; they would be added to the list in `extPageHostEndpoints` or as sandbox capabilities.
- **A page served by a running engine** (`GET /<pkg>/ui/page.json`) instead of a folder: the record would name the URL under `/<pkg>/` and the
  host would fetch it; nothing in the checks changes.
- A broken manifest answer or a network error shows "There is no extension page" on the page's route (the list is empty); it could say the
  list could not be read.
- Nav entries for individual pages (the registry of lane C does this for modules).
