# Extension-served pages: untrusted pages with sandboxed logic

Written 2026-11-30 on `feat/ext-sandbox-b` (worktree `../tts-webui-golang-extb`). Board: LAB-85. Builds on lane A (the schema
renderer, `frontend/src/schema-ui`), lane B (the sandbox, `frontend/src/sandbox`, EXT-B-SANDBOX.md) and the manifest file of lane C
(EXTENSION-MODULES.md). Code: `frontend/src/ext-pages/`, `core/react_ui_backend/extui/ext_pages.go`.

An **add-on module** (lane C) is trusted code that runs with the app's privileges. An **extension page** is the other kind: a
page the host draws from data and checks itself (lane A), whose logic, if it has any, runs in a sandbox with no network (lane B).
It is meant for pages from a marketplace or an extension the user does not fully trust, for example a UI for audio.cpp that is only a JSON
file and a script.

## What an extension brings

A folder with two files, `page.json` (schema 1, built with `@tts-webui/ui-json`) and optionally `logic.js` (calls
`tts.define`), and a **record** in `<install root>/extensions.frontend.json`, under `"pages"` (the modules' list keeps its own key):

```json
{"pages":[{"id":"ext-hello","name":"Hello","dir":"extensions-pages/ext-hello","page":"page.json","logic":"logic.js",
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

- **The sidebar and the command palette**, in the category the record names: `"nav": {"group": "Text-to-Speech"}` (the text of a top-level entry), tagged like the other
  providers in a category ("Python · ...", "audio.cpp · ..."): **`Extension · <name>`**. A page that names no category, or one the menu lacks, goes under **Tools**.
  `nav` is placement, not a permission (it is not in the install prompt); Go refuses a group over 60 characters or with control characters. The entries come from
  `/ext-page/manifest.json` (read when the menu loads and when the window gets focus), so a page that fails its check still has an entry: opening it says why.
  Nothing shows on the control port, which runs no extension pages. The placement is done by the add-on menu code (`ext-host/menu.ts`); `ext-pages/menu.ts` only
  turns records into entries.
- `/tools/add-ons`, section "Extension pages" (menu: Extensions > Add-ons): each installed page, ready or why not, and **what it can do**, in the words of the install prompt
  (`ext-pages/describe.ts`).
- `/react/ext-page/<id>`: the page in the app's usual frame, with "What this page is allowed to do" under it.

## Installing

Installed pages live in `<root>/extensions-pages/<id>/` (not the add-ons' `extensions-ui`: a page and an add-on may share an id). The source is a
**built folder**: `page.json`, `extension.json` (the record: id, name, pkg, ext, permissions; unknown keys are refused, so a typo like
`permisions` cannot read as "asks for nothing") and optionally `logic.js`.

**The Add-ons page's install box** (`/tools/add-ons`, control port, section "Extension pages", `ext-pages/ExtPagesManager.tsx`):

1. *Check* sends the folder's path to `POST /api/go-data/ext-pages/preview`. Go reads the three files (plain files only, no links, 256 KiB each), checks the
   record (the rules above, with a message per fault) and the page header, and answers with the record, the page and a **digest** of all three files.
2. The page runs `prepareExtPage` on that answer, the same function the app uses at load, so a page that would be refused when it loads is refused here, before
   anything is written. The user sees what the page **will be able to do** (`describe.ts`): each endpoint with its method and URL, each `host:` capability, and
   whether code runs. A folder with problems lists them, says "none of it is allowed", and offers no install.
3. *Install with these permissions* sends the digest back to `POST .../install`. Go reads the folder again and installs only if the digest is the same (a folder
   changed after the check is refused: "check it again"), writing the **bytes it hashed**, not a second read, and only those two files. The record is added under
   `"pages"`, keeping the file's other keys. An existing page with the same id is replaced.
4. *Remove…* asks again, then `POST .../remove` unlists the page and deletes `extensions-pages/<id>` only when that is the folder the installer made.

`GET /api/go-data/ext-pages` lists every entry with why one is not served. Check, install and remove are Privileged (the control port); the list is open, like the
add-ons'. The pages themselves stay `NormalOnly`: the control port installs them and does not run them, so its list page says so
(`listProblem`: blocked, or "could not be read (status)", instead of "None installed").

`frontend/examples/install-page.mjs` (`npm run example:page`) is the same from a script, for an author: it builds `page.tsx` as untrusted, prints the prompt and
asks (`--yes` skips it), or `--out DIR` makes the built folder for the installer page, `--list` and `--remove <id>`. `examples/ext-page-hello/` is the example.

## The audio.cpp page: a UI with no backend of its own

`frontend/examples/ext-page-audiocpp/` (`node examples/install-page.mjs audiocpp`, or `--out DIR` for the Add-ons page) is a page for audio.cpp made of
three files and no process: `page.tsx`, `logic.js` and the record `extension.json`. It is the case the design was for: something published as a file.

- **What it reaches** is three routes the host lists for pages (`extPageHostEndpoints`): `GET /api/go-data/audiocpp/status`, `POST .../speech`, `POST .../cancel` (they
  are open to anyone who can reach the app already). The record maps `ext:status`, `ext:speech` and `ext:cancel` to them and lists `host:history.add` and the logic
  capability `ext.call`. The install prompt says exactly that: each route with its method, "may call ... from its code", the one host capability, and that the code runs in a
  sandbox with no network and may call the endpoints above itself.
- **The page** is a model select, a voice select, a text box, Generate and Cancel, the player and the history. It holds no model list: the **logic** asks the host for
  the status when the page opens (`init`), offers the *installed* models as `$logic.models` and each model's voices as `$logic.voicesByModel` (so a model and voice
  kept from the last visit still have their menus), picks a model's default voice, and on Generate calls `speech`, then answers with the clip's address, an info line and a
  history item. `working` is logic state, so Generate is disabled and Cancel enabled while a clip is made.
- **Menus come from the backend, not the file:** a model installed tomorrow shows up with no change to the page.
- **A cancelled clip answers `history: null`.** The page's `host:history.add` takes the whole answer as the item when the answer has no `history` key, so without it a cancelled
  run added a junk entry (found in the browser, pinned in `prelude.test.ts`).

What this needed from the platform, all small: the three routes on the host's list; `ext.call` bounded by the **record's** endpoints (what the user approved), not by what the
page's markup names, since here only the logic calls them; the host's error text passed through `ext.call` (`"cancelled"` is how the logic knows); an `init` hook in the
guest runtime; and the call watchdog and capability timeout described in EXT-B-SANDBOX.md. The prompt now words each endpoint by who calls it ("Calls ... with the
values of the page's settings" for a function the page itself uses, "May call ... from its code" for one only the logic can).

`frontend/packages/ui-json/examples/audiocpp-tts.tsx` (lane A's sketch, with invented `host:audiocpp.*` names) is still refused by the host on purpose and is not this page.

## The Tortoise page: a UI bundled for an engine, in the lightest tier

`frontend/examples/ext-page-tortoise/` (`node examples/install-page.mjs tortoise`, or `--out DIR`) is the built-in Tortoise page written as a page file, with
the same fields and ranges: model, speaker (menus from the engine), the four presets, the autoregressive and diffusion sliders, seed, candidates, Generate and the
history. It is **page.json and a record only: no `logic.js`, no sandbox.** That is the tier an engine's own bundled UI wants: it is data the host draws and checks, and the
record says what it may reach. It is the "bundled" choice for `/python/tortoise_tts` (id `tortoise-tts`, `pkg` `tts_webui_extension.tortoise_tts`, placed under Text-to-Speech).

**Bundled, the fifth view of an engine page.** `/python/<name>` shows Gradio tab, Mirror, Lite, Custom and now **Bundled** (`?stage=bundled`): the installed extension page whose
record's `pkg` is the engine's package, checked like any extension page (`useStageState`, `Bundled` in `zero-gradio/StageView.tsx`). The view says why it cannot be shown: no page
installed, the page was refused (with the reasons), the control port (extension pages run on the normal port only), or no backend running. It needs the engine running, because the
page's menus and Generate go through the engine; Start starts the shim, as Custom does. The record, not the engine, names which page is the engine's, so installing the page is
what makes the view appear. **Not done:** choosing it as the engine's own landing view (the Go `ui_stage` values are classic, mirror, lite, custom), an extension setting to override
the manifest's preferred UI, and a manifest field that says which backend (Gradio, shim or custom) a bundled UI wants.

- **What it reaches:** the host's one-call routes `POST /api/gradio/tortoise`, `tortoise_refresh_voices`, `tortoise_refresh_models` and `tortoise_unload_model`
  (now on `extPageHostEndpoints`). The engine's own mount `/<pkg>/…` is Gradio's two-step call API (POST, then an event stream), which one `ext:` call cannot make; the
  host route does both steps, and answers the same whether the Gradio engine or the Gradio-free shim is behind it.
- **A list answer** from `ext:generate` (Tortoise answers one entry per chunk) is now added to the history entry by entry, in order (`runtime.tsx`, `addHistory`).
- **The record omits `refresh`** on the two menus: the Refresh button bumps that counter (the `<Data>` deps), and the engine's client refuses a key it does not know.
  Unload sends `args: {}` for the same reason.
- **History is `tortoise-tts`**, not `tortoise`: an untrusted page may only use `<id>` or `<id>.…`, so it cannot read the built-in page's items.
- **Laid out like the built-in page** (same two columns, `cell` boxes, vertical sliders, inline preset icons), with the pieces the first version lacked: the **tokenizer upload**
  (`<FileInput accept=".json">` is now an upload of any file, the host's `SingleFileUpload`, and holds the file's address; without `accept` it is still the audio input), the
  **folder buttons** for models and voices (`ext:open_folder`, the host's confined `POST /api/gradio/open_folder`, now on the list), refresh and unload as icon buttons, the
  preset icons (five more lucide names in `ICONS`), the generation name, and **"Split prompt into lines by length"**, which is a new local host capability, `host:text.split`
  (`args.field`: the app's own splitter writes the lines back into that field). The prompt's "optimal length" note is the TextArea's `info`.
- **Not carried over:** the live character counter under the prompt.
- Tests: `src/ext-pages/tortoise.test.ts` builds the real folder as the installer does and runs `prepareExtPage`, the presets, the menus, Generate with a list answer and Unload.
  **Not run:** a real generation, and the page against the live app.
- In Chromium (Vite on a stand-in host that answers the manifest, the engine list, the four routes and a one-second clip; the Gradio base pointed at it with `?gradio=`):
  `/python/tortoise_tts?stage=bundled` drew the page with the menus from the engine; Standard set samples 256, diffusion 200 and cond free; Generate sent the settings with a
  resolved random seed and without `refresh` or `use_random_seed`; the two chunks of the answer became two history items in order.

## Shipped with an engine: the page lives in the extension's package

A Python extension carries its UI as data inside its own package, and the host finds it. Nothing is installed or approved separately: installing the extension (which runs
Python on this computer) is the consent, and its page is the less powerful thing, checked by the same rules as any page.

```
tts_webui_extension/tortoise_tts/ui/        (inside the extension's package, so inside its environment's site-packages)
    extension.json   the record: id, name, nav, ext, permissions  (the installer folder's format; `pkg` may be left out)
    page.json        the page, built from the .tsx
    logic.js         optional, sandboxed
    views.json       optional: which views of the engine's page it supports and prefers (ZERO-GRADIO.md, "Supported and preferred views")
```

- **Discovery** (`ext_pages_bundled.go`): for each environment in `<root>/.venvs/<pkg>/`, `site-packages/<pkg as a path>/ui/extension.json`. The host serves the page and the
  logic from there (not the record), so **updating the extension updates its page**. The entry is in `/ext-page/manifest.json` and in the installer's list with `bundled: true`.
- **What is forced:** `pkg` is the environment's own package whatever the file says (a record that names another is dropped, so a page cannot claim another extension's
  mount); the endpoints are checked as for any page (the extension's own `/<pkg>/…` mount or the host's list); an unknown key drops the entry; `"bundled"` in the list file is
  ignored (only discovery sets it).
- **Override:** a page installed by hand with the same id wins over the bundled one (the user's own choice, and the way to try a changed page without touching the package).
- **Where it shows:** in the engine's page as the Bundled view (matched by `pkg`), and at `/react/ext-page/<id>`. It has **no sidebar entry of its own** (`ext-pages/menu.ts`
  skips `bundled`): the engine's entry (Python · Engine) is how you reach it. The installer's list says "comes with <pkg>" and has no Remove (uninstall the extension).
- **Packing it, for the extension's repo:** build into the package, `node examples/install-page.mjs tortoise --out <repo>/tts_webui_extension/tortoise_tts/ui`, and make sure
  the build ships it as package data (setuptools: `[tool.setuptools.package-data]` with `ui/*.json` and `ui/*.js`, or the repo's equivalent). The source (`page.tsx`, built with
  `@tts-webui/ui-json`) lives in `frontend/examples/ext-page-tortoise/` until it moves into the extension's repo.
- **Not done:** the extension's own repo has not been changed (the local test copy is in `.venvs/tts_webui_extension.tortoise_tts/…/ui/`, and goes with a reinstall); the page
  works only against a host that lists the routes it names (it is for this app); a manifest field for the preferred view (and landing on Bundled by default, `ui_stage`);
  a disabled extension still lists its page.
- **The user's override of the view** (done): Settings on `/python/<name>` has **Opens on** (extension's choice, or any of the five views; one the extension is not set up
  for is labelled so). It writes `config.json` `"extensions": {"ui_stage": {"<pkg>": "<view>"}}` through `POST /api/go-data/extension-config/ui-stage`
  `{package_name, ui_stage}` (Privileged, JSON, loopback only, like enable and autostart; `""` clears it; a value outside the five views is refused) and the core's
  `extension-ui-stage` op (`appconfig.SetExtensionUIStage`). The override is read first by the resolver of the preferred views, so it wins in both directions, and a view
  that cannot be shown falls through to the next one.

## Ejecting an engine's UI to a Bundled page

`frontend/scripts/zero-gradio/eject-page.mjs <config.json> --pkg <package> --id <id> --name <title> --out <dir>` turns the UI an engine serves (its Gradio `/config`,
the one Mirror and Lite draw) into the four files of a Bundled page, which are yours to edit from then on: `page.tsx` (the layout and inputs in the page format),
`logic.js` (one function per button), `extension.json` (the record) and `views.json`. `examples/ext-page-kokoro/` is Kokoro ejected; build it like any page
(`node examples/install-page.mjs kokoro --out DIR`, or into the extension's `ui/`).

- **How it reaches the engine: Gradio's own one-call route**, `POST /<pkg>/gradio_api/run/<api_name>` with `{"data": [...]}` answering `{"data": [...]}`. It is under the
  extension's own mount, so the host's rules for pages already allow it: **no host change was needed**. The page needs the Gradio engine running, like every Bundled page.
- **Mapping.** Containers (row, column, group, accordion, tabs) become layout tags; textbox, number, slider, checkbox, dropdown and radio become `TextInput`/`TextArea`,
  `NumberInput`, `Slider`, `Toggle`, `Select`, `Radio`; markdown stays markdown; an audio output is `AudioOutput`. Each component the page keeps gets a state field named from its
  label (or its accordion's). A button's click, and what Gradio runs after it (`.then`), becomes one function in `logic.js`: its steps call the engine in order, the inputs come
  from the fields (and from earlier steps: Kokoro's Generate randomizes the seed, then generates with it), the outputs go into fields. A choice whose values are not text
  (Kokoro's Hardware: true/false) is held as text and converted back. A file answer becomes an address on this origin. A button that only changes its own label while it works is dropped.
  An audio result also becomes a history item (`host:history.add`). `$logic.working` turns the buttons off while a call runs, and on again after a failure.
- **Not ejected, and said so** (on the console, and as a note in `page.tsx`): an event other than a button's click (a `change`, a load), a component with no tag in the page
  format (a gallery), a file or audio **input** (the engine needs a file only the host can hand over), streaming and progress (the answer is the final one), and choices that
  change at run time (the page keeps the `/config`'s list).
- **Checked** (`src/ext-pages/eject.test.ts`, from Kokoro's real `/config` and a real answer, both in `scripts/zero-gradio/fixtures/`): no diagnostics for Kokoro; the record names
  only the engine's own routes; the page builds as an untrusted page and passes `prepareExtPage`; Generate calls `randomize_seed` then `kokoro` with the right data and puts the
  answers in the right fields; a failing call still turns the buttons on; Tokenize and Unload are one call each. In Chromium, against the live Kokoro engine (the page's files from a
  folder, the engine through the live app, nothing installed): Generate randomized the seed, made a clip that loads as `audio/wav` and added a history item; Tokenize filled
  the read-only tokens field; Unload ran with no error. **Not done:** installing the ejected page into the Kokoro extension's package, and ejecting MMS, Tortoise or any other engine
  (each will show its own diagnostics); the generator writes its preferred views as classic then bundled, which the author should set.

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

Installer page, in Chromium (the worktree's `gosrv` on a fresh root + `vite --port 3092`): a folder whose record maps `ext:` to `/api/extensions/uninstall`
was refused with the reason and no install button; the good folder showed its prompt; after the folder's `logic.js` was changed on disk the install was refused
("check it again") and nothing was written; the real install listed the page in the installer and in `/ext-page/manifest.json`; Keep/Remove worked and left an empty
list and no folder. A faked 403 and a faked 500 on the manifest showed the control-port sentence and "could not be read (500 Server Error)" on the list and on a page's
route. Go: 12 more tests (preview problems, digest, install keeps the other keys and copies two files, replace, remove only its own folder, the routes on both ports);
frontend: 8 more (the prompt and when install is offered).

The audio.cpp page, in Chromium (`gosrv` on a fresh root, `vite --port 3092`, and a small stand-in for the host that passes `status` through to the **running app** and fakes
`speech` and `cancel` with a clip that is one second of silence: no model was loaded and nothing was written to the outputs): installed through the Add-ons page's Extension pages section;
the model menu listed the models installed in the live app; picking Kokoro put `af_heart` in the voice select; Generate disabled itself and enabled Cancel with the note, then
showed the info line, the waveform player and one history item; the host received exactly `{model, input, voice}`; Cancel gave "Cancelled. Nothing was saved." and left the
history alone; after a reload the model and voice were still there with their menus; a clip that took 7.5 s (past the 5 s call watchdog) finished with the sandbox still alive.
**Not run: a real generation** (it would load a model and write to your outputs). Node: `prelude.test.ts` runs the real guest runtime and the real `logic.js` against the
real shape of the status answer (offers installed models only, why there is nothing to pick, default voices, the clip and history item, cancel, only `ext.call` with
`status`/`speech`/`cancel`).

## Not done, and open

- ~~The control port~~ done: the two `ext-page` patterns are `NormalOnly` (lane C's guard): the control port answers 403 `{blocked:true}` unless
  `proxy.block_add_ons_on_control` is off (`ext_pages_guard_test.go`). On the control port the page list reads as empty, because the loader treats a
  403 like no manifest.
- **Where pages come from.** The installer takes a folder path. A catalog entry that carries a page, or a zip, is not built. An *update* (same id, a changed
  record) replaces without comparing: it should show what is new (a new endpoint or permission) and ask again.
- **The path is typed.** There is no folder picker in the section (the Model Location setting has one in Go: `/api/go-data/folders`).
- **The installer's own list of extensions** (engines) and this section are separate; an extension that is both an engine and brings a page installs twice.
- **Capabilities.** `ext.call` is the only one. audio.cpp needs its own (`audiocpp.*`, the model list, outputs) and the host decides which a
  page may be granted; they would be added to the list in `extPageHostEndpoints` or as sandbox capabilities.
- **A page served by a running engine** (`GET /<pkg>/ui/page.json`) instead of a folder: the record would name the URL under `/<pkg>/` and the
  host would fetch it; nothing in the checks changes.

## Kokoro's React page as an extension page (examples/ext-page-kokoro-react)

- The built-in `/react/text-to-speech/kokoro` page written in the page format (no logic.js): `ext:generate` is the host's `POST /api/gradio/kokoro_generate` (now on `extPageHostEndpoints`), with `use_random_seed` omitted as the built-in page does. State names are the route's metadata keys (`text, voice, speed, model_name, use_gpu, seed`), so "use parameters" round-trips. Test: `src/ext-pages/kokoro.test.ts`.
- `<History labelKey="text">` labels a card with the first 40 characters of that metadata field (default stays "History n").
- Page id and history are `kokoro-tts` (a clean start; the old `kokoroParams.v4` and `kokoroGenerationHistory` do not carry over). It replaces the ejected page of the same id.
- Packaged: commit `f72df12` on branch `react-slot-page` of a local clone of rsxdalv/tts_webui_extension.kokoro (0.4.0: `ui/page.json`, `extension.json`, `views.json`, `package-data`, the page source in `ui-src/`); a built wheel lists the three files. The local install under `.venvs/tts_webui_extension.kokoro` has the same files. Not pushed.
- Retargeted: `sendToKokoro`, "Start with Kokoro" and the family's React variant open `/python/kokoro?stage=bundled`; Kokoro is `disabled` in data/models.ts (the old page stays at its address).

### MMS (examples/ext-page-mms-react)

Same move as Kokoro: the built-in `/react/text-to-speech/mms` page in the page format, `ext:generate` = `POST /api/gradio/mms` (`use_random_seed` omitted), id and history `mms-tts`, test `src/ext-pages/mms.test.ts`. Against the ejected page it adds the generation controls (iterations, Stop), Favorite and "use parameters" history items, Reset and the description; it keeps Unload Model through a new host route `POST /api/gradio/mms_unload_model` (on `extPageHostEndpoints`). It loses the searchable language box (a plain list of 1143 languages). Shipped in `tts_webui_extension.mms` 0.2.0 (`ui/page.json`, `ui/extension.json`, `ui/views.json`; source in `ui-src/page.tsx`), pushed to the repo's main. `sendToMMS` opens `/python/mms?stage=bundled`, and MMS is `disabled` in data/models.ts (the old React page stays at its address).

## VALL-E X's React page as an extension page (examples/ext-page-vallex-react)

- The built-in `/react/text-to-speech/vallex` page in the page format (no logic.js): `ext:generate` is `POST /api/gradio/vall_e_x_generate`; the two Preview buttons call `vall_e_x_tokenize` and `vall_e_x_split_text_into_sentences` (all three on `extPageHostEndpoints`). The record omits `use_random_seed`, `tokens` and `split_text` from the Generate request. Test: `src/ext-pages/vallex.test.ts`.
- **`result` in a chain:** an action after the first in a list, or in `then`, may read `result`, the answer of the action before it (`[ext:tokenize, host:state.patch {tokens: result.tokens}]`). The first action of a chain has no `result` (a state field of that name stays readable there).
- Page id and history `vall-e-x` (clean start). Packaged: rsxdalv/tts_webui_extension.vall_e_x `main` (0.2.0, `ui/*.json` as package data, source in `ui-src/`). Retargeted: `sendToVallex` opens `/python/vall_e_x?stage=bundled`; VALL-E X is `disabled` in data/models.ts (the old page stays at its address).

## Musicgen's React page as an extension page (examples/ext-page-musicgen-react)

- The built-in Musicgen page in the page format: `ext:generate` is `POST /api/gradio/musicgen` (on `extPageHostEndpoints`), `use_random_seed` omitted. The built-in page's Size / Stereo / Melody switches only pick a model name, so the page has one Model menu with the eleven names. The melody is a `<FileInput>` (audio); the route now takes the `local_cache_file` it holds (`musicgenMelody`).
- The answer's metadata names the model `model`, the request `model_name`: the route adds `model_name` to the metadata (`musicgenAnswerModelName`), so "use parameters" restores the model. The record omits the other metadata keys ("use parameters" copies them into the state, and the engine refuses a key it does not know).
- **Shipped as its own extension.** Musicgen and MAGNeT were both in `tts_webui_extension.audiocraft`, and a package has one `ui/` folder, so one Bundled page. They are now two packages and two processes: `tts_webui_extension.musicgen` (page id `musicgen-tts`) and `tts_webui_extension.magnet` (`magnet-music`), each with its Gradio tab, its page in `ui/` and a README (repos rsxdalv/tts_webui_extension.musicgen and .magnet). The audiocraft repo (0.0.7) only keeps the old tabs and says so; the catalog lists the two new ones, `engineOwners` sends `musicgen` and `magnet` to them, and older generations that name audiocraft still find their page (`SPLIT_PACKAGES`). `sendToMusicgen` writes the melody into the page's saved state (`ext-page.musicgen-tts`) and opens `/python/musicgen?stage=bundled`.

## ACE-Step's React page as an extension page (examples/ext-page-ace-step-react)

- The built-in `/react/audio-music-generation/ace-step` page in the page format, no logic.js: `ext:generate` is `POST /api/gradio/ace_step_infer` (on `extPageHostEndpoints`), with `use_random_seed` omitted. State names are the route's field names and the metadata keys of its answer. Test: `src/ext-pages/ace-step.test.ts`.
- The route now (`gradio_acestep.go`) does what the built-in page does in the browser: empty `manual_seeds` takes the request's `seed`, and a `local_cache_file` reference audio is read by its path.
- Page id and history `ace-step` (a clean start; `aceStepParams.v1` and the old history do not carry over). History cards are labelled by `tags`. Not carried over: the tag chips with a delete button.
- Packaged and pushed to main of rsxdalv/tts_webui_extension.ace_step (0.5.0: `ui/*.json`, `ui-src/page.tsx`, `package-data`). `sendToAceStep` opens `/python/ace_step?stage=bundled`; the old entry is `disabled` in data/models.ts.

## Vocos' two React pages as one extension page (examples/ext-page-vocos-react)

- **One page, two tabs, no package split.** The built-in Vocos Wav (`/react/audio-conversion/vocos_wav`) and Vocos NPZ (`/react/text-to-speech/bark/vocos_npz`) pages are both in `tts_webui_extension.vocos`, which has one `ui/` folder, so one Bundled page (`vocos-tts`) with `<Tabs bind="tab">`: Wav, and NPZ (Bark). Both are the same small engine, so splitting the package (as Musicgen/MAGNeT were) would cost two processes for no gain.
- **Routes:** `ext:generate` is `POST /api/gradio/vocos_wav`; `ext:npz` is `vocos_npz` and `ext:encodec` is `encodec_decode` (all three on `extPageHostEndpoints`). They answer a bare audio file with no metadata, so the page keeps each result in its own state (`wav_output`, `npz_output`, `encodec_output`) with `host:state.patch` after the call (`result` is the call's answer) and shows it with `<AudioOutput value=...>`, as the built-in pages do. There is no history, as in the built-in pages.
- **NPZ input:** the page's `<FileInput accept=".npz">` holds the file's address, a string; the NPZ routes (`gradio_vocos.go`, `vocosNpzFile`) turn it into the `local_cache_file` the built-in page sends. The buttons wait for a file (`disabled="!npz_file"`).
- Send-to: `sendToVocos` writes the audio into the page's saved state (`ext-page.vocos-tts`) and opens `/python/vocos?stage=bundled`; `sendToVocosNPZ` does the same for the NPZ tab. Both old menu entries are `disabled`. The workflow pipeline keeps using the old `vocos_wav-tab` settings and the same routes.
- Test: `src/ext-pages/vocos.test.ts` (starts from `portBaseline`). Not run live: Vocos is not installed locally.

## Demucs's React page as an extension page (examples/ext-page-demucs-react)

- The built-in `/react/audio-conversion/demucs` page in the page format (no logic.js): an audio input (`<FileInput>`, a local cache file as in the built-in page) and a "Split with Demucs" button that is `ext:generate` then `host:history.add` (a `<Button>` chain: `ext:` calls do not file the answer by themselves, only `generate()` from the generation controls does).
- **New host route `POST /api/gradio/demucs_stems`** (`gradio_demucs.go`, on `extPageHostEndpoints`): the `demucs` route with the engine's four files named by position (drums, bass, other, vocals) as `{audio, typeName}` items. A list answer is filed entry by entry, so a split adds the four items the built-in page files, in the same order. `/api/gradio/demucs` stays raw for the built-in page and the workflow graph.
- **Gap in the page format:** no tag draws several outputs at once. The built-in page shows the four newest stems side by side; the new page shows the newest (drums) in `<AudioOutput>` and the others in `<History>`, labelled by `typeName` (`labelKey` now falls back to a field of the item itself when its metadata lacks the key).
- Id and history `demucs-tts` (a clean start). Send-to Demucs saves the file under `ext-page.demucs-tts` and opens `/python/demucs?stage=bundled`; the old entry is `disabled`. Packaged as a clone commit (`react-slot-page` branch of tts_webui_extension.demucs, 0.1.0), not pushed. Demucs is not installed here, so the page was not run live.
## RVC's React page as an extension page (examples/ext-page-rvc-react)

- The built-in `/react/audio-conversion/rvc` page in the page format (no logic.js), id and history `rvc-tts`. `ext:generate` is `POST /api/gradio/rvc`; the model and index menus are `rvc_model_reload` and `rvc_index_reload`, the folder buttons `rvc_model_open` and `rvc_index_open` (all on `extPageHostEndpoints`).
- **The route** (`gradio_rvc.go`): the audio input holds a `local_cache_file`, which `rvcAudio` unwraps; and the answer's metadata also says the request's names (`pitch_up_key`, `index`, `model`, ...) next to the engine's own (`f0up_key`, `index_path`, ...), because "use parameters" of a page copies the metadata keys that are its settings (the built-in page translates by hand). The engine's own keys stay.
- Differences: the host's Generate controls are the Convert button; the semitone shift starts as the number 0 (a slider needs a number); no Unload (the host has no route for it, and the built-in page's call goes nowhere). Not on the page's side: `sendToRvc` is in no audio menu today (the name exists only as a filter), so send-to into RVC was already missing.
- Packaged for rsxdalv/tts_webui_extension.rvc as commit `4238bcb` on branch `react-slot-page` of a scratchpad clone (0.1.0: `ui/page.json`, `extension.json`, `views.json`, `package-data`, source in `ui-src/`); not pushed. Retargeted: `sendToRVCGeneration` opens `/python/rvc?stage=bundled`; RVC is `disabled` in data/models.ts.
- Test: `src/ext-pages/rvc.test.ts` (starts from `portBaseline`) and `gradio_rvc_test.go`. Not run live: RVC is not installed here.

## Bark's four React pages as one extension page (examples/ext-page-bark-react)

- **One page, four tabs, no package split.** The built-in Generate, Voice Generation, Voices and Settings pages (`/react/text-to-speech/bark/...`) are all in `tts_webui_extension.bark`, which has one `ui/` folder, so one Bundled page (`bark-tts`) with `<Tabs bind="tab">`. The pages share state (a voice made on one tab is a history prompt on another), which a split would have lost. No logic.js.
- **Generate** is `POST /api/gradio/bark`, the route the built-in page and the workflow graphs use, so a history item has the same shape (`{audio, npz, metadata, folder_root}`). The state names are the built-in page's own (`BarkGenerationParams`); the other tabs' fields are prefixed (`vg_` for Voice Generation, `voice_` for the picker) so no metadata key can overwrite them. `use_random_seed` and every page-only field are in the record's `omit`.
- **"Use parameters"**: the answer's metadata names the prompt, burn-in text and voices one way (`prompt`, `coarse_prompt`, `semantic_prompt`, `history_prompt_npz`), the request another. `barkAnswerStateNames` (`gradio_bark.go`) adds the request's names to the metadata, the engine's own keys staying, except `history_prompt`, which takes the value of `history_prompt_npz` (the built-in page's `useParametersTest` does the same by hand). A voice the engine did not report becomes `""`.
- **Voice menus** (`ext:npz_list` = `reload_old_generation_dropdown`, loaded with no body; the Refresh button bumps `refresh`) with the built-in buttons: refresh, clear, **Play as Audio** (`encodec_decode`, shown in a player under the menus) and **Save to Voices** (`POST /api/go-data/outputs-save-voice`, now on `extPageHostEndpoints`). The route `encodec_decode` now takes a generation name (`voices/a.npz` or `voices\Alice.npz`, as the menus list them on Windows; `outputs/<folder>/<folder>.npz`, `favorites/`, `collections/`) and reads it from the app's own `/api/webui-generations/` (`vocosNpzFile`, `isGenerationName`: no `..`, `\`, `?` or `#`); the Vocos page's uploads are left as they were.
- **The voice picker** (language, speaker, V2) patches `history_prompt` with an expression, `v2/en_speaker_0` as the built-in picker makes it.
- **Voice Generation**: tokenizer menu (changing it calls `bark_voice_tokenizer_load`), GPU toggle, audio input, **Generate Bark Voice** (`bark_voice_generate`; the answer's filename and preview are kept in `vg_filename` and `vg_preview`), and a **Use as voice** button (new: the built-in page has it in the preview's menu) that sets both history prompts and opens Generate.
- **Voices** lists `GET /api/go-data/bark-voices` (on the list); each card has the file name, **Listen** and **Run** (both history prompts, then Generate).
- **Settings**: seven toggles; each change saves all seven (`save_config_bark`, one body, as the built-in page) and shows the answer. The built-in page also read the saved settings when it opened; a page has no on-open action, so the toggles start from the page's saved state and **Load the saved settings** (`get_config_bark`) reads them back.
- **Not carried over:** the Voices cards' image and cleaned-up title and metadata `<details>` (no `replace` in the expression language, no collapsible-from-data), the "Download" button of the menus (a link needs an `<a>`), the "Chosen voice ... Gender" line of the picker, and the history items' "use as history prompt" / "use as semantic prompt" actions (the menus take any generation's file instead). `long_prompt_radio` is not reset by "use parameters" (the built-in page sets it to the short prompt).
- Send-to: `sendToBarkAsVoice` and `sendToBarkVoiceGeneration` write `ext-page.bark-tts` (`initialBarkPageState` for a page never opened, checked equal to the page's declared state) and open `/python/bark?stage=bundled`. The Bark entry in `models.ts` is `disabled` (it has no menu links of its own; the "More Voices" link was removed); the old pages stay at their addresses.
- Tests: `src/ext-pages/bark.test.ts` (starts from `portBaseline`; tabs, route fields, picker, menus, Voice Generation, Voices, Settings, the allowlist), `bark.render.test.tsx` (each tab is drawn, not rejected), `gradio_bark_test.go`, `gradio_vocos_test.go`, `ext_pages_test.go`. **Not run:** the page against the live app, and a real generation (Bark is not installed locally). Shipped in `tts_webui_extension.bark` 1.3.0 (`ui/page.json`, `extension.json`, `views.json`, `package-data`, source in `ui-src/`; a built wheel lists the three files), pushed to the repo's main as `5827848`. The engine did not start with it or with 1.2.0: `bark_tab.py` imported `tts_webui.history_tab`, which the Go-core app no longer has; 1.3.1 (`history_compat.py`, pushed to the repo's main as `9642c71`) takes both helpers from there if it exists and else from the core's history bridge and a local function. With 1.3.1 installed the engine starts, the menus and settings routes answer, and the page draws. A `Select` leaves out an option whose value is empty (the engine's menu list carries a "No prompt" entry; `selectOptions` in `NodeRenderer.tsx`). Uploads now keep the file's own name (`uploadName`: the upload used to call every file `blob`, and an engine's file input checks the extension). The file proxy no longer throws on a null output (the original read `.url` of every output; `encodec_decode` answers `[audio, null]`): it passes the null on (`TestGradioNullOutputPassesThrough`, LAB-147). Play as Audio then plays the voice in the page (checked in Chromium: the decode answers 200 and the proxied wav loads); Listen on the Voices tab calls the same route and was not clicked. No generation was run (it would download Bark's models).

## The host's own model pages are gone (2026-12-02)

The 14 models that had a built-in React page (Kokoro, Chatterbox, Bark, Tortoise, Maha TTS, MMS, VALL-E X, Musicgen, MAGNeT, Stable Audio, ACE-Step, RVC, Demucs, Vocos) now have **only** the page their extension ships (`ui/` in the package, checked on each repo's `main`). Removed from the app: the 19 page files under `frontend/src/pages/{text-to-speech,audio-music-generation,audio-conversion}`, the `disabled` flag of `data/models.ts` and its handling in `merged.ts`, Engines > **React page** (`/react` now redirects to `/python`), and the input components and `ui/table` only those pages used. `data/models.ts` points each model at its engine page (`/python/<name>`); Vocos Wav and Vocos NPZ are one "Vocos" entry (one page, two tabs).
The old addresses still work: `functions/legacyModelPages.ts` maps each `/react/<group>/<model>` (and the pre-`/react` form) to `/python/<name>?stage=bundled`, used by the router and by the History card's source link (`sourceOf`). Kept on purpose: the `tabs/*Params` and `functions/generateWith*` modules (the workflow pipeline and the send-to menus use them), the `/api/gradio/*` routes the shipped pages call, and the MiniMax page.
**Not on `main` yet / not run live:** Kokoro, Demucs and RVC pages were recorded above as "not pushed" at the time; the repos now carry them (checked 2026-12-02), but only Kokoro, Chatterbox, Bark, Tortoise, MMS, VALL-E X, Musicgen, MAGNeT and ACE-Step are installed here with their `ui/`; the page of Maha TTS, Stable Audio, RVC, Demucs and Vocos was not opened against a live engine.
