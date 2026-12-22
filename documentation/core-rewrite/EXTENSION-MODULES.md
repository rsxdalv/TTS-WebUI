# Add-on modules: trusted ES modules built against the host (lane C)

Written 2026-11-30 on `feat/ext-modules-c` (a worktree cut from `epic/flat-ui` at b3bf6363). Board: LAB-82.
Lane C of the extension design. The other lanes: A (declarative tree, JSX subset compiled to data), B (sandboxed
logic that emits A), D (untrusted iframe). This file is only about C, and about the spike that proves it.

An add-on module is **trusted code** (it runs with the app's own privileges, like the Python of an engine already
does). It is built against **one build of the frontend**, like a game mod, and may use the app's own components, hooks
and helpers directly. There is no designed API between the two beyond a small registration call.

## The contract

- **Manifest** `<install root>/extensions.frontend.json`, kept by the installer (nothing writes it yet):

  ```json
  {"modules":[{"id":"hello","name":"Hello add-on","dir":"extensions-ui/hello","entry":"index.js",
               "css":["style.css"],"host_api":1,"build":"b3bf6363"}]}
  ```

  `dir` is relative to the root and must stay inside it (symlinks included). `host_api` is the contract number
  (`HOST_API` in `frontend/src/ext-host/registry.ts`), `build` the commit of the frontend the module was built against
  (the preset writes both into `dist/addon.build.json`).
- **Go** (`core/react_ui_backend/extui/ext_modules.go`, claim `ext-ui`): `GET /ext-ui/manifest.json` lists the usable
  entries with URLs (`?v=` is the file's mtime, so a rebuilt module is a new URL); `GET /ext-ui/files/<id>/<path>`
  serves a file of the module's folder (allowed types only, no dot segments, no hidden files, no symlink out of the
  folder, `nosniff`, `no-cache`). A bad entry is left out of the list; one broken line hides nobody else.
- **The module** exports `register(host)` (or a default function, or `default.register`). `host` has `hostApi`,
  `build`, `id` and `registerPage({path, title, component, nav?: {label, group?}})`. A path under `/api` or one another
  module holds is refused. A registered page is drawn inside the app's `Template` by the last route of the table
  (`path="*"`, `ext-host/RegisteredPage.tsx`); a built-in route always wins. `nav.group` is the text of a top-level
  menu entry (for example `Tools`); none, or an unknown group, puts the entry at the end of the menu.
- **Loading** (`ext-host/loader.ts`) happens after the first paint; all modules start
  together and none blocks another. A module whose `host_api` differs is **not loaded** (`incompatible`). A different `build` loads with a note
  (the barrel is unstable by design, so this is shown, not blocked; `strictBuild` makes it a refusal). A module that throws
  has its pages removed and is shown as `failed`. `/tools/add-ons` lists each module with its state.

## How an add-on shares the app's modules

A second copy of React breaks hooks, a second router breaks `useNavigate`, a second store breaks everything. So an add-on
is built with these left as imports: `react`, `react/jsx-runtime`, `react-dom`, `react-router-dom`, `@tts-webui/host`.
`index.html` carries an **import map** that answers them with the app's own modules:

| | map points at | why one instance |
|---|---|---|
| build | `/_host/react.js`, `.../react-jsx-runtime.js`, `.../react-dom.js`, `.../react-router-dom.js`, `.../sdk.js` | they are extra Rollup entries with fixed names (`vite-host-shared.mts`); the app's own chunks import the same shared chunk, checked in `out/` |
| dev (`vite`) | `/src/ext-host/shared/*.gen.ts`, `/src/ext-host/sdk.ts` | Vite rewrites their `react` import to the same pre-bundled URL the app uses |

`@tts-webui/host` (`ext-host/sdk.ts`) is a barrel over the app's real code: `Template`, the `ui/*` kit, `ParameterSlider`,
`PromptTextArea`, `SeedInput`, `AudioInput`/`AudioOutput`, `GenerationHistory*`, `HyperParameters`, `useLocalStorage`,
`useHistory`, `parseFormChange`, `useSeedHelper`, `favorite`, `goGetJson`/`goSendJson`, `Link`, `Head`, `cn`. Opening
another module up is one line there; the contract is the build id, not the names. The root `tsconfig.json` and the
example's map `@tts-webui/host` to that file, so an add-on author gets the real types.

React and react-dom are CommonJS, so their shims list names explicitly: `node scripts/gen-host-shims.mjs` regenerates
them (run it after a React upgrade).

## Building an add-on

`frontend/ext-sdk/vite-preset.mjs` (`defineAddon({id, root})`): Vite library mode, ES, the externals above, the
automatic JSX runtime, `@tailwindcss/vite`; output `dist/index.js`, `dist/style.css`, `dist/addon.build.json`.
`frontend/examples/ext-hello` is a complete one (a page with a counter in `useLocalStorage`, host `Button`/`Card`, the
router's `useNavigate`, a `goGetJson` call, and a class (`bg-fuchsia-500`) that exists only in its own stylesheet). Its
bundle is 1.9 kB because nothing shared is inside it.

Tailwind only generates the classes it saw when the host was built, so an add-on that uses a class the host never used
ships its own utilities (`@import "tailwindcss/utilities.css"; @source "./";`). That stylesheet is global and can restyle
the host; that is acceptable for trusted code.

## Installing and removing

The step that turns a built add-on folder into a listed, served add-on (`core/react_ui_backend/extui/ext_modules_install.go`):

- `InstallAddOn(root, folder)` reads `addon.build.json` (id, name, `host_api`, `build`, `entry`), checks the id and the
  entry, copies the files a module is served as (`.js .mjs .css .map .json`, images, fonts, wasm; no hidden files, no
  sources) into `<root>/extensions-ui/<id>/` through a temporary folder, and adds or replaces the entry in
  `extensions.frontend.json`. A symlink anywhere in the folder, a bad id, an entry that is not a module inside the
  folder, a missing `host_api` or more than 64 MB refuses the install and leaves nothing behind. The list file is
  rewritten whole but keeps its other keys and entries as they were.
- `RemoveAddOn(root, id)` unlists it and deletes `extensions-ui/<id>`; an entry that points somewhere else is only
  unlisted, never deleted.
- Routes (claim `ext-ui-manage`): `GET /api/go-data/add-ons` (open; each entry says if it is served, and why not),
  `POST /api/go-data/add-ons/install {"dir": "<absolute folder>"}` and `POST .../remove {"id"}` are **Privileged**, so
  the control port (or this computer when there is none) does them and the normal port refuses. That fits the other
  setting: the control port manages add-ons and does not load them; the normal port loads them and cannot change them.
- The Add-ons page (`/tools/add-ons`) lists what is installed with each add-on's state in this page, a Remove
  button, and an "Install a built add-on" field for the folder path. `npm run example:hello` in `frontend/` does the
  same from a shell.

## Security

Same origin, same cookies, no sandbox: a module can do whatever the app can. That is the point of lane C and the
reason it is only for add-ons the user installs deliberately. Two consequences:

- **Normal port only, by a setting that is on by default.** Module scripts must not run on the control origin
  (`SECURITY-NOTES.md`: extension scripts never run on the control origin). The `ext-ui` claim lists its routes as
  `Claim.NormalOnly`; a server that is the control port (`Privileged == PrivilegedOpen`) answers them 403
  `{"blocked": true, "control_port": N}` unless `Config.AllowNormalOnlyOnControl` is set. The launcher sets that from
  `config.json` `proxy.block_add_ons_on_control` (default **true**; Server settings: "The control port does not load
  add-ons"; read at launch, like the other control-port settings). The page then knows it is on the control port
  (`manifest: "blocked"`) and says so. `/_host/*` is static and harmless.
- **The list is trusted.** Whoever can write `extensions.frontend.json` or a module folder can run code in the UI, as
  whoever can write an extension's Python can run code in the engine. A signature or sha256 per module is the next
  step if modules ever come from a catalog; the folder checks above only stop a path from escaping.

## What was run (2026-11-30)

- `go test ./react_ui_backend -run "ExtModules|ExtUI|AddOn|BlockAddOns"`: manifest, missing file, bad entries (id, `..`, absolute dir, missing or
  wrong-type entry, dot segment, duplicate id), served files and refused ones (hidden file, `.txt`, encoded `..`, wrong
  id), a symlink out of the root. All pass. (The full package has one failure, `TestFoldersTildeIsTheHomeFolder`, from
  my forward-slash `GOTMPDIR`, not from this change.)
- `vitest src/ext-host`: 10 tests (registry, loader, menu). `tsc --noEmit` clean.
- In a browser, **production build** served by `gosrv` and **`vite --port 3012`** proxying to it: the add-on loads, its
  page and sidebar entry appear under Tools, the counter works through the app's `useLocalStorage`, `useNavigate`
  changes the page without a reload (so one router), its own CSS applies, and `goGetJson` reaches the host.
- A manifest with a throwing module, a `host_api: 0` module and a `build` mismatch showed `failed`, `incompatible` and
  `loaded` with a note, and the good module still loaded.

## Not done, and open

- **The installer step** exists for a built add-on folder (above); an *extension package that ships an add-on* does not
  install it yet: that needs a convention (where in the package the built folder lives, and a catalog field) and a
  hook in the extension install and uninstall flow.
- **Policy for a `build` mismatch.** Loose now. With a fast-moving frontend most add-ons will show the note; whether to
  block, or to ask the user once, is a product decision.
- **A generated barrel.** `sdk.ts` is a hand-kept list. A script that re-exports every component, hook and function
  under `src/` would give the "no preemptive API" ideal, at the price of a bigger `sdk.js` and a larger surface to
  break. Types for authors outside this repo (a `.d.ts` emitted from `sdk.ts`) are not produced either.
- **Dev loop for an add-on author:** `vite build --watch` into the install's folder works (the URL changes with the
  mtime); hot reload does not. Nothing is documented for the first-party vs third-party split.
- **More extension points** than pages: settings panels, send-to targets, model-list entries, history views. The same
  `HostApi` grows a method for each; the engine pages that name Tortoise and the others in `Header.tsx`,
  `data/models.ts` and `pipeline.tsx` would use them first.
- **Cleaning up:** unregistering a module at runtime (the registry supports it; the loader does not unload).
- The edits to shared files are small: `routes.tsx` (a lazy `Add-ons` page, one `*` route), `components/Header.tsx`
  (`withExtPages`, an `Add-ons` entry under Tools), `main.tsx` (one call), `vite.config.mts` (the plugin, an `/ext-ui`
  dev proxy), `tsconfig.json` (one path). Everything else is new files under `src/ext-host/`, `ext-sdk/`, `examples/`.
