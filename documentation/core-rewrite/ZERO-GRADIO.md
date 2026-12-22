# Zero-Gradio: Gradio extension tabs drawn by the frontend

Written 2026-11-28 on `epic/ui-fusion` (shared checkout, no per-task branches). Only Kokoro has been run through it.
Board (lab bin): LAB-65 is the top card; LAB-65.1 the exploration, LAB-65.2 the stage group, LAB-65.4 the shim variant.
To pick the work up from a new session, read this file top to bottom; the backlog is at the end.

A Gradio tab is a description: components (`gr.Textbox(...)`), layout (`with gr.Row():`) and wiring
(`btn.click(fn, inputs, outputs, api_name=...).then(...)`). Gradio serves it as `GET /config` and runs the
functions behind `POST /gradio_api/call/<api_name>`; its Svelte page is one renderer of that description. Zero-Gradio
draws the same tab with the frontend's own components, and optionally takes Gradio out of the Python process too.

## The stages

> **Custom is retired (2026-12-01).** It was Lite with a frozen, hand-editable copy of the UI, and measured no different from Mirror or Lite (the table
> below). A hand-made UI is the extension's **Bundled** page now (shown as **React**, EXT-PAGES.md). An old `ui_stage` / `ui_stage` override of
> `custom` reads as `lite`; Kokoro's and MMS's generated tabs are deleted. The generator stays as an **ejection tool** (see "Adding an engine", step 4).
> The sections below that describe Custom, and the measurements and checks that include it, are what was true when they were written.

Each engine has one page, `/python/<name>`: a status bar with the extension's manager and the two backends behind it, and
below it the engine's tab, shown as Gradio's own page (Classic, "the Gradio tab") or drawn by this app (Mirror, Lite,
Custom). `?stage=<id>` picks the view, the engine's own `ui_stage` is the default, and the views in the header switch (a
view that cannot be shown right now is dimmed). Nothing opens an engine by
itself: it starts when Start is pressed (or with the app, when "Start with WebUI" is on).
The menu is Zero-Gradio > Kokoro > Classic, Mirror, Lite, Custom. The letters 0, A, B, C are shorthand for this document and
the board only; the UI shows the names.

| | Stage | What draws the tab | Python side |
|---|---|---|---|
| 0 | **Classic** | Gradio's own page in a frame | Gradio engine at `/<pkg>` |
| A | **Mirror** | the frontend's renderer, from Gradio's `/config` | Gradio engine at `/<pkg>` |
| B | **Lite** | the same renderer | the shim variant at `/zero-gradio/shim/<pkg>` |
| C | ~~Custom~~ | retired: a generated, hand-editable component; `gen-tsx.mjs` now ejects code to start a Bundled page from | |

A stage that cannot be shown right now says why on its page: its backend is not running, or the renderer lacks a
component type the tab uses (`SUPPORTED_TYPES` in `ConfigRenderer.tsx`).

**`iconbutton` and `file` (Tortoise).** Real Gradio sends `gradio_iconbutton` as type `iconbutton` whose `value` is the name of its icon
(`refresh`, `folder_open`): the renderer draws it as an icon button (a table of Material names to lucide icons; an unknown name is shown as text).
`file` is an upload: `Engine.upload` posts the file to the backend's own `POST /gradio_api/upload` and the component holds the FileData it
gets back (`{path, orig_name, size, mime_type, meta: {_type: "gradio.FileData"}}`, which the call API takes as an input); `file_types` become the
input's `accept`, and a read-only `file` (an output) links to the file. **The shim has both now**: `gr.File` (in `/config` with `file_count`), `POST /gradio_api/upload`
(multipart `files` -> the paths it stored, under a folder of the process, the name reduced to a plain file name, 200 MB cap), and a call's FileData input
turned into the path the function takes (a list for `file_count="multiple"`) **only when the path is one the route stored** (`gr.upload_check`), so a call cannot name any other file on the machine.
Before this a tab with `gr.File` (Tortoise's tokenizer) did not build under the shim and the Lite stage failed to start. Uploads need `python-multipart` (Gradio's install has it).

## Default stage: an engine starts on its highest verified stage

A record per engine says the highest stage it is verified for, and the engine starts on that stage by default: the
process the stage needs and the view the stage draws. The other stages stay reachable as explicit choices.

| `ui_stage` | Process started by default | View opened by default | Needs Gradio |
|---|---|---|---|
| `classic` (also: missing, unknown value) | Gradio | Gradio's page in a frame (`/python/<name>?stage=classic`) | yes |
| `mirror` | Gradio | the renderer on Gradio (Mirror page) | yes |
| `lite` | shim | the renderer on the shim (Lite page) | no |
| `bundled` | Gradio | the extension's own page (React, EXT-PAGES.md) | yes (its routes go through the engine) |

`custom` (retired) is read as `lite`, in the entry, the override and a `views.json`.

- **The record.** `"ui_stage"` on a catalog entry with `"proxy": "native"` in `extensions.json` (ignored on others),
  set by hand. A local override wins in both directions: `config.json`, `"extensions": {"ui_stage":
  {"<package>": "classic"}}` (lower an engine that misbehaves, or raise one to try a stage before it is in the
  catalog). No UI for it yet. Kokoro and MMS are `lite` (they were `custom`).
  `extcatalog.Store.UIStage(pkg)` resolves it; `appconfig.ExtensionLists.UIStage` reads the override (a wrong type is
  ignored, it must not stop the other lists from loading).
- **Supported and preferred views (the extension's own manifest).** An extension says, in its package, which views it is verified for and which it wants to
  open on, in order: `ui/views.json` in its own environment (next to its bundled page, `tts_webui_extension/<name>/ui/views.json`):

  ```json
  {"supported": ["classic", "mirror", "lite", "bundled"], "preferred": ["classic", "bundled"]}
  ```

  The names are the stages above plus `bundled` (the extension page its package carries, EXT-PAGES.md). `supported` defaults to every view; `preferred` is cut to
  what is supported and defaults to `classic`. **The catalog does not carry this** (it lists what exists; what an extension supports changes with the extension).
  An extension that ships no file keeps what it had: everything supported, and `"ui_stage"` on its entry (the app's own `extensions.json`, set by hand for Kokoro
  and MMS) as the one preference. The local override (`extensions.ui_stage.<pkg>`) goes first in `preferred` and may name a view the extension does not list
  (raise an engine to try a view, or lower one that misbehaves). `extcatalog.Store.UIViews(pkg)` resolves it (file unreadable, over 64 KiB or a link out of the
  package folder: it says nothing), `UIStage` is its first preferred view (the process Go starts), and the engine answer carries `ui_views: {supported, preferred}`.
  The page opens on the **first preferred view that can be shown** (a bundled page that is not installed, or a shim that
  failed, is skipped; classic ends the list: `firstPreferred` in `registry.ts`, `useStageState`). An extension that declared its views shows **only the preferred
  ones** in the choice (the answer says `declared`; one with no `views.json` still shows every view). The other supported views are turned on in the engine's
  Settings, "More views" (kept in this browser: `engine-views.<pkg>` in localStorage, `enabledViews.ts`). The view being looked at is always shown, and a view
  outside `supported` stays reachable by link or override ("not set up for this extension" in "Opens on"). Tooltips say "preferred view number n". On the engine page the views are named **Gradio** (classic), Mirror, Lite, Custom and **React** (bundled); the bar starts with the model's name as the menu has it,
  then the status dot; Settings is a popover (install and the rest, Opens on, More views, Backends), closed until opened. Tortoise (0.2.4 and later) supports classic, mirror,
  lite and bundled, and prefers classic and then bundled; an older install has no file and opens on classic like any extension without one.
- **`?variant=` on the engine routes** (`/api/engines/<pkg>[/open]`, `/api/go-data/engines/<pkg>[/open|/stop]`):
  `gradio` is the Gradio engine, `shim` the shim, **no variant is the engine's default**. `open` with no variant starts the
  default (`extprocs.Manager.StartDefault`); `GET` with no variant answers the default process, or the other one when
  only that runs (so a page shows what is there), else the default's own state (`stopped`, `failed`). The answer carries
  `ui_stage` and `fallback`. `extprocs` still keeps `""` for the Gradio engine inside, and its token-only control API
  (`/api/extensions/<pkg>/start|stop|logs`) is unchanged: no variant there is Gradio, `gradio` is accepted as a
  name. **The autostart now starts the engine's default** (2026-11-29): the Go core does it when the app starts
  (`core/internal/launcher/autostart.go`, whether or not there is a Gradio host), through `extprocs.StartDefault` with the
  OpenAI API listener's address when it runs. The Python autostart (`interface_extensions.py`) is deleted.
- **Fallback.** A shim started as the default that exits before it is ready is replaced by the Gradio engine, with the
  same `OPENAI_PROXY_HOST`. The reason (the last output line containing `gradio shim has no`, else the exit) is kept in
  memory (`Manager.Fallback`, `Status.Fallback` on the Gradio entry, `fallback` in the answer); while it is set the
  default start of that package is Gradio, so a broken shim is not tried again and again. A stop through
  `StopVariant` or `StopIfRunning` (the page's Stop, an uninstall, an update) clears it. It does not survive a
  launcher restart (cheap to add to the config folder later). Only a shim that **exits** is covered: a shim that hangs
  until the ready timeout stays `failed` with its process running, and a shim asked for by name (the Lite page's Start)
  never falls back. The dead shim does not count for `MaxRunning`, so the replacement evicts nothing extra.
- **The page.** `pages/engines/engine.tsx`: a header card with the engine's state, its Stop button, the views as a segmented
  control with an icon each (`StageLinks`) and a Settings toggle; the settings (`ExtensionManager`: install, update, enable,
  start with the app, uninstall; and the two backends with their Start / Stop and addresses) open under it. A view that cannot
  be shown is a card that says why, with the Start button for the backend that view needs. No page redirects to another. The Start / Stop buttons name
  their process. Stage pages take any installed engine: `useEngineDef` finds it in `ENGINES` (short id, title,
  generated tab) or builds one from `/api/go-data/engine-list` with its package as id and no generated tab. The overview
  marks "starts here", the stage links a dot, the shim row the fall back. The sidebar menu is still the `ENGINES`
  registry (`components/Header.tsx`, another session's file), so an engine outside it has stage pages but no menu entry.
  The overview of a dotted id ends in a slash (`engineHref`): the static server takes a last segment with a dot for a
  missing file.
- **The OpenAI API.** `engineAPI.Ensure` starts the default and waits for whichever process of the package is ready
  (the shim, or Gradio after a fallback; a few seconds of grace for the Gradio start that follows a failed shim). An
  engine on `lite` / `custom` serves the API from its shim process: both harnesses run the extension's own tab function,
  which is where an engine calls `register()`. Whether that import of the OpenAI harness works in the shim (Gradio-free)
  was not checked; if it needs real Gradio the shim fails and the request is served after the fallback, which is
  correct but slow.

Checked (2026-11-29, this checkout, dev launcher, Kokoro installed): with `"ui_stage": "custom"` in the catalog,
opening the engine page started only the shim (`GET .../engines/<pkg>` says `variant: shim, ui_stage: custom`, Gradio
`stopped`), and the page landed on the Custom stage; the dock's Stop sent `stop?variant=shim`. Go tests cover the
resolution (override both ways, unknown value, non-native entry), the routes, the default start per stage, and the
fall back (fake Python whose shim exits: reason kept, next default start goes straight to Gradio, a stop clears it,
cap of 1). **Not run:** the fall back with a real broken shim, the `config.json` override live, an OpenAI `kokoro`
request that starts the shim (Kokoro's catalog entry has no `openai_model` yet), the integration install.

## How it works, and where it is

- `frontend/src/zero-gradio/`
  - `registry.ts`: engines, stages, backend addresses, `stageHref`.
  - `engine.ts`: reads a `/config`, keeps component state, runs the wiring against the call API (SSE `progress` / `info` /
    `complete` / `error`).
  - `ConfigRenderer.tsx`: the table from component type to a primitive of `components/ui`.
  - `StageView.tsx`: status, Start / Stop, stage links, the Mirror / Lite and Custom views.
  - `stageState.ts`: which stage can be shown and why not. `useBackend.ts`: polls a backend's `/config`.
  - `files.ts` (+ test): a file reference from a backend as a URL on the right base.
  - `runtime.tsx` and `generated/kokoro.tsx`: the Custom stage. Generator: `frontend/scripts/zero-gradio/gen-tsx.mjs`.
- `frontend/src/pages/engines/engine.tsx`: the one page of an engine. The menu lists one variant per engine for it, Python · Engine (`functions/merged.ts`).
- `tts_webui/zero_gradio/`: `shim/gradio/__init__.py` (stand-ins for `gradio`; they record the components, layout and events
  of an extension's own `ui()` and serve them in the shape of Gradio 5's `/config`; handlers keep running as the
  extension's Python functions), `shim/gradio_iconbutton/`, `shim_harness.py` (`/config`, `/gradio_api/call/...`,
  generated audio by id), `test_shim.py`.
- Go: an engine has variants (`extprocs.VariantShim`). The shim variant is a second process of the same package, started
  with `-m tts_webui.zero_gradio.shim_harness` and `tts_webui/zero_gradio/shim` first on `PYTHONPATH` (so the extension's
  own `import gradio as gr` finds the stand-in), no `GRADIO_ROOT_PATH`, `TTS_WEBUI_UI_VARIANT=shim`, and the route
  `/zero-gradio/shim/<pkg>`. Both variants run at once. `?variant=shim` is accepted by `/api/engines/<pkg>[/open]`,
  `/api/extensions/<pkg>/{stop,logs}` and the go-data engine routes. Stopping or uninstalling an engine stops every variant.
  Files: `core/internal/serverpy/extprocs/` (`extprocs.go`: `VariantShim`, `RoutePrefix`, `entryKey`, `StopVariant`,
  `LinesVariant`, `StopIfRunning`; `limits.go`: `Activity` by route; `api.go`; `variant_test.go`),
  `core/internal/serverpy/engines/engines.go`, `core/react_ui_backend/core_engines.go`, `core_extension_manage.go`.

| Commit | What |
|---|---|
| `53bb356` | the menu group and the four stages |
| `5a83540` | each stage is its own route and menu entry; overview page |
| `77e2790` | the backend (shim, harness, tests, `extprocs` variants, `?variant=` on the engine routes, the first version of this doc). It is inside another session's Assistant commit (a shared-index race); the content is right, the message is not |
| `f074a01` | Start / Stop for each backend on the pages |
| `925599e`, and the commit that merged this file | docs |
| `1332d90` | Go: `ui_stage` resolution, default start, `?variant=gradio`, fall back to Gradio, OpenAI `Ensure` |
| `53e639a` | frontend: the engine page lands on the stage, stage pages for any engine, explicit backends |
| the commit that carries "Default stage" above | Kokoro `ui_stage: custom`, this section |

## Measured (Kokoro, this machine, loopback)

| | 0 Classic | A Mirror | B Lite | C Custom |
|---|---|---|---|---|
| usable, cold / hot (median) | 419 / 112 ms | 128 / 62 | 130 / 64 | 123 / 61 |
| requests, cold | 63 | 6 | 6 | 5 |
| JS decoded | 1141 KB | 330 KB | 330 KB | 334 KB |
| trivial call (median) | 108 ms | 108 ms | 5.3 ms | 5.3 ms |
| `import gradio` | 5.0 s | 5.0 s | 0.14 s | 0.14 s |
| backend ready | 11-13 s | 11-13 s | 7-8 s | 7-8 s |

Mirror helps the browser only. Lite is where the backend gets lighter: about 5 s of imports and 196 MB (the Gradio
package, mostly its web page) are not needed in the shim process. Both variants running means two Python processes and,
if both generate, the model twice: use `MaxRunning` or one stage at a time. React `lazy` + `Suspense` holds a reveal back
about 300 ms; the stage pages avoid it with a plain dynamic import.

How the page-load numbers were taken: a harness page loaded a target in a same-origin iframe, once cold and three times
hot, and counted requests and bytes from the frame's resource timing. Cold = a fresh origin (a port the browser had not
seen), hot = the same origin again, "usable" = the tab's text box exists. A small server mimicked the Go server (hashed
assets `immutable`, gzip) and proxied the backends; Gradio's own page was shown through a pass-through port so the harness
could read the frame. To redo it for the real frontend, build `frontend/out` and serve it as the Go server does; do not
measure the dev server (unbundled modules). The scratch tooling is in `explore/gradio-free/` (untracked, below).

## Adding an engine

1. An entry in `ENGINES` (`frontend/src/zero-gradio/registry.ts`): id, title, package. The menu follows.
2. Open its Mirror page. If a component type is missing from the renderer, the page says which; add it to
   `ConfigRenderer.tsx` (one case) and `SUPPORTED_TYPES`.
3. Start its shim variant. If the extension uses something the shim lacks, the process fails at import with
   `gradio shim has no 'X'`; add `X` to `tts_webui/zero_gradio/shim/gradio/__init__.py`.
4. Optional, for a hand-made UI (**ejection**): `node scripts/zero-gradio/eject-page.mjs <config.json> --pkg <package> --id <page id> --name <title> --out <dir>`
   turns the UI the engine serves (its `/config`) into the files of a Bundled page you own: `page.tsx`, `logic.js`, `extension.json`, `views.json` (EXT-PAGES.md,
   "Ejecting an engine's UI"). `gen-tsx.mjs` is the older tool that writes React code instead, for a UI that is not a page.

## What the shim does not cover (found by scanning 97 local Python files, builtin extensions and `tts_webui/`)

`gr.State` (7 uses), `Image`, `Gallery`, `Dataframe`, `Timer`, `SelectData`, `gr.skip`, `gr.on`, `gr.themes`, file inputs.
A generator handler keeps only its last `yield`; there is no queue, cancel or concurrency limit. `gr.HTML` content must
never go into the page (see below). The roughly 40 external uv extensions were not looked at.

## Inventory of the 40 engines (static scan, 2026-11-29; nothing was run)

Method: the Python sources of every `proxy: native` engine of `extensions.json` (default branch on GitHub, tests/examples/docs
folders left out) were read with an AST scan and compared with the shim and `SUPPORTED_TYPES`. Scripts, outputs and how to
repeat it: [zero-gradio-inventory/](../archive/core-rewrite/zero-gradio-inventory/README.md). Counts are per whole file, so they are an upper bound (they
include standalone `__main__` demos); the audio-input count is a lower bound (see 2).

**What engines use.** Audio and Button 40 engines, Row/Column 39, Markdown 36, Textbox 35, Dropdown 27, Slider 26, **Tab 25**,
JSON 17, Accordion 15, Checkbox 14, Radio 13, **Tabs 12**, Group 6, Number 5, **HTML 5**; then `File` 4, `Image` 3, `Examples` 3,
`State` 2, `Dataframe` 2, `Gallery` 2, `TabItem` 2, and one each of `Files`, `CheckboxGroup`, `TextArea`, `Label`,
`DownloadButton`, `gr.themes`. Events: `click` (40), `.then` (20), `change` (11), and one each of `select`, `upload`, `blur`,
`submit`: the shim has every one that is used. Event options used: `show_progress` (megatts3, vox_cpm), `preprocess` (bark),
`concurrency_limit` (index_tts), `js` (mimo_audio), `queue` (vibevoice); the shim passes them on as `**kw`, and whether any
is acted on was not checked. Generator handlers (the shim keeps the last `yield`): demucs 1, gpt_sovits 3, vibevoice 2.
`Audio(streaming=True)`: chatterbox, gpt_sovits, vibevoice.

**The gaps, biggest first.**

1. **Tab / Tabs / TabItem: 25 engines. Done (2026-11-29).** The shim recorded `Tab` and `Tabs`, but `SUPPORTED_TYPES` had
   neither, so every one of these engines showed as unsupported. 23 of them have real nested tabs, three (audiocraft, rvc,
   xtts_ft_demo) only wrap the page in one. Now: Gradio 5 names `gr.Tab` `tabitem` in `/config`, and the shim emits that (with
   `TabItem` as the same class); the renderer draws `tabs` / `tabitem` (`Kids` and `TabGroup` in `ConfigRenderer.tsx`: a run of
   `tabitem` siblings is one tab bar, so a `gr.Tab` with no `gr.Tabs` around it works too; a tab's `visible`, `interactive`,
   `label` and the tabs' `selected` are read; contents stay mounted, so values and players survive switching) and the
   Custom generator writes a `Tabs` for them. Checked in the browser on a fake extension through the shim (nested tabs, hidden
   and locked tabs, orphan tabs, a value typed in one tab used by a handler run from another). Not checked: a real engine,
   and a handler that changes `selected` or a tab's props.
2. **Audio as an input: at least 22 engines.** The renderer's `audio` case is a player (`src` only); there is no upload or
   microphone in `ConfigRenderer.tsx` and no upload route in the shim harness or in `engine.ts`. Voice cloning, conversion, separation
   and enhancement all take a reference or input clip (`type="filepath"` in 23 engines, `type="numpy"` in 13, `sources=` in 8).
   The count only sees `gr.Audio` assigned to a name and listed in `inputs=`; resemble_enhance builds it inline and is not in it.
3. Smaller, each 1 to 5 engines: `File` (bark, higgs_v2, megatts3, xtts_ft_demo), `HTML` (chatterbox, gpt_sovits, index_tts,
   riffusion, vibevoice; it needs the sandboxed iframe), `Image` / `Gallery`, `Examples`, `State`, `Dataframe`, the
   single-use inputs, and generator handlers.
4. **The helpers the engines import from `tts_webui` need nothing new.** `manage_model_state` (28 engines), `list_dir_models` (24),
   `decorator_extensions` (20), `randomize_seed` (18) and the decorators (12 to 13) use only `Button`, `Column`, `Dropdown`,
   `Markdown`, `Radio`, `Row`, `Accordion`, `Checkbox`, `Group`, `Textbox` and `gr.Info`, plus `gradio_iconbutton` (the shim
   has it).

**Which engines each step unlocks** (cumulative, `tiers.py`; an engine counts once everything it needs is in):

| After | Engines fully covered | New |
|---|---|---|
| nothing new | 7 | audio_separator, kokoro, maha_tts, parler_tts, resemble_enhance (probably needs audio input, see 2), vall_e_x, xtts_simple |
| Tab / Tabs / TabItem | 14 | kimi_audio, kitten_tts, mms, piper_tts, rvc, seamless_m4t, styletts2 |
| audio input | 25 | ace_step, ap_bwe, audiocraft, fireredtts2, mars5, openvoice, openvoice_v2, pyrnnoise, songbloom, vocos, vox_cpm |
| simple inputs (TextArea, CheckboxGroup, Label, DownloadButton) | 26 | cosyvoice |
| File uploads | 29 | higgs_v2, megatts3, xtts_ft_demo |
| Image, Gallery | 31 | audiocraft_mac, stable_audio |
| Dataframe | 32 | bark |
| Examples | 34 | dia, mimo_audio |
| HTML (sandboxed iframe) | 37 | chatterbox, index_tts, riffusion |
| streaming generators | 40 | demucs, gpt_sovits, vibevoice |

The first row counts the seven engines that have no gap in the scan; two of them (audio_separator, resemble_enhance) probably
do take an audio input the scan missed. Tabs and audio input together cover 25 of 40, which is the case for doing them first.

**Found on the way, not Zero-Gradio:** `tts_webui/history_tab/` was deleted with the History tabs (#796), but audiocraft
(two files), audiocraft_mac and bark still do `from tts_webui.history_tab.save_to_favorites import save_to_favorites`, and bark
also imports `history_tab.generate_relative_date`, which was already missing before #796. Each engine process puts this
repo's `tts_webui` first on its path, so by reading, these three fail at import in every variant, Gradio or shim. Not run.

## Security (see SECURITY-NOTES.md)

- The renderer never inserts HTML. Markdown goes through `SimpleMarkdown`, which builds elements. An extension's
  `gr.HTML` is untrusted: it is drawn in an iframe with `sandbox=""` (opaque origin, no scripts, no forms) whose document
  carries a policy that loads nothing from outside (`default-src 'none'`, inline styles and `data:` images only), never in this page
  (`htmlFrameDocument` in `zero-gradio/ConfigRenderer.tsx`). The frame cannot size itself without scripts: its height is a guess from the
  markup (24px per block tag, 48 to 480px) and the frame can be dragged taller. Mirror and Lite both draw it, so Chatterbox's banner no longer blocks them.
- The shim listens on 127.0.0.1 and is reached through the router, like any engine route. Cross-origin access is off
  unless `TTS_SHIM_CORS_ORIGINS` names origins (development).
- It serves only the api names it recorded and only audio files it wrote (by id, no path parameter).
- Starting a variant is the same request as opening the engine (same Origin, JSON and loopback rules; the engine must be
  an installed catalog engine); stopping is the same stop route.
- Backend addresses set by ?gradio= and ?shim= are kept in this browser, must be http(s) or a path, and end up in `fetch` and an
  iframe `src`.

## Verified for real (2026-11-28, integration install, Windows, GTX 1070)

The launcher built from `HEAD` started both variants of Kokoro through `POST /api/go-data/engines/<pkg>/open[?variant=shim]`:
both `ready` in 11 s, as children of the launcher (`proxy_harness` and `shim_harness`, each with its venv python).
Through the router on the public port: `/tts_webui_extension.kokoro/config` (Gradio 5.49.1, 36 components) and
`/zero-gradio/shim/tts_webui_extension.kokoro/config` (shim, 29 components); a `kokoro` call on each produced audio and the
generated file was fetched back through the same prefix (200, `audio/wav`); the shim streamed `progress` and `info`.
Stopping the shim left the Gradio engine `ready` and the other way round, and each restarted on its own. The four stage
pages on the dev frontend, pointed at those two addresses, each rendered and (except Classic) generated audio.

Not verified:

- Other extensions, the Windows process-tree stop of the second process after a crash, `MaxRunning` with real GPU memory,
  an uninstall with both running (covered by a Go test with a fake Python, not run for real).
- The stage pages served by the installed app itself: the integration install's built frontend predates them, so they were
  opened from the dev frontend with `?gradio=` and `?shim=` set to the app's addresses (the shim's CORS list was set for
  that origin with `TTS_SHIM_CORS_ORIGINS`; same-origin pages need nothing).
- The audio itself was checked by length and tokens, not listened to.
- Dropping Gradio from an engine's venv: `fastapi` and `uvicorn` come in through Gradio today and the shim harness needs
  them; how engine venvs get their dependencies was not looked at.

## Run and check

Go, from `core/`, with a Go new enough for `go.mod` (the Go on PATH is 1.12 and rewrites `go.mod`/`go.sum`):

```powershell
$env:GOROOT = 'C:\Program Files\Go'; $env:PATH = "C:\Program Files\Go\bin;$env:PATH"; $env:GOFLAGS = '-mod=readonly'
cd core; gofmt -l .; go vet ./...; go test ./internal/serverpy/extprocs/ ./internal/serverpy/engines/ ./react_ui_backend/
```

`go test ./...` currently has one failure that is not ours: `TestMainEnvIsNamedOnlyByLegacyEnvAndTheInstallerStep` trips on
the word "micromamba" in a comment of another session's untracked `core/internal/vramsrc/`.

Python, from the repo root, with a Python that has numpy (the Kokoro venv in the integration install does; the system one
skips two cases): `python -m unittest tts_webui.zero_gradio.test_shim`.

Frontend, from `frontend/`: `./node_modules/.bin/tsc --noEmit -p tsconfig.json` and
`./node_modules/.bin/vitest run src/zero-gradio`.

The pages, on the dev frontend: `http://127.0.0.1:7770/python/kokoro`. Their default backends are the router paths of
the page's own origin. Pointed at the integration app instead (the dev frontend and the app are different origins):

```
http://127.0.0.1:7770/python/kokoro?stage=lite&gradio=http://127.0.0.1:8121/tts_webui_extension.kokoro&shim=http://127.0.0.1:8121/zero-gradio/shim/tts_webui_extension.kokoro
```

The addresses are then kept in that browser (there is no field for them on the page; the engine settings say when one is in use and can reset it). For a cross-origin shim set
`TTS_SHIM_CORS_ORIGINS=http://127.0.0.1:7770` in the launcher's environment; same-origin pages need nothing.

Start and stop a variant (what the page's buttons call; JSON body, `Origin` of the app):

```
POST /api/go-data/engines/tts_webui_extension.kokoro/open            the Gradio engine
POST /api/go-data/engines/tts_webui_extension.kokoro/open?variant=shim
POST /api/go-data/engines/tts_webui_extension.kokoro/stop[?variant=shim]
GET  /api/go-data/engines/tts_webui_extension.kokoro[?variant=shim]   state, for polling
```

### Redeploying the integration install (ask first: it replaces the exe under every session)

`C:\Users\admin\Desktop\tts-webui-dev` (launcher :8190, app :8121) has the real Kokoro venv. Do not `git pull` or reset
there. What worked on 2026-11-28:

1. Build from a clean archive of `HEAD` (so other sessions' uncommitted code does not ship):
   `git archive HEAD core | tar -x -C <scratch>`, then in `<scratch>/core`
   `CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o $env:TEMP\tts-webui-new.exe ./cmd/tts-webui`.
2. Copy new Python files in if the build needs them (`git archive HEAD tts_webui/zero_gradio | tar -x -C <install>`): new
   files only, the install's tracked files differ from `HEAD` on purpose.
3. Stop the app (`POST /api/app/stop` with the cookie from `GET /`), stop :8190 by port, copy the exe over
   `tts-webui.exe`.
4. Relaunch hidden with `HF_HOME=<install>\hf-home`: `tts-webui.exe launch -no-browser -port 8190`.
5. `POST /api/app/start`, then open the variants as above.

The install's built frontend (`frontend/out`) predates the Zero-Gradio pages. Building it there means touching installed
state: ask.

## Things that bit

- The shared checkout: use a private index and one pinned base for commits (memory note
  `partial-staging-shared-checkout`). A `git add` followed by a commit let another session's commit take my staged files
  (`77e2790`); stage nothing in the shared index.
- Air rebuilds the launcher on every Go save and stops on a build error, taking the shared dev launcher down. Develop
  Go in a scratch copy of `core/` (no `ui`, no `.tmp`), run vet and tests there, then copy the finished files in at once.
- Python on Windows writes CRLF unless `open(..., newline="\n")`; the repo is LF (`eol=lf`). It broke `routes.tsx` and
  `Header.tsx` once; check `git ls-files --eol` on a shared file after scripting it.
- Big heredocs with nested quotes break the Bash tool; write the script with the Write tool and run it.
- The browser pane keeps one console history per tab: open a fresh tab to see only new errors.
- `vramsrc` (another session, uncommitted) will want a `(shim)` label for a variant's process in the GPU-memory list:
  `Status.Variant` is there; the one-line change in `launcher/serverpy.go` was left out because it sits on their code.

## Decisions already made (do not reopen without a reason)

- Names: 0 Classic, A Mirror, B Lite, C Custom; each is a page of its own, not a switch.
- Two processes, not a mode: the Gradio engine and the shim run beside each other (the shim shadows `gradio` for its
  process only, through `PYTHONPATH`, so it cannot share one).
- The shim speaks Gradio's `/config` and call API, so one renderer serves Mirror and Lite, and Custom works on either
  (it prefers the shim).
- The generated tab (Custom) is an escape hatch for polish, not a migration step; hand polish otherwise belongs in the
  renderer as per-extension overrides (not built yet).
- Backend addresses are per browser, http(s) or a path only; Start / Stop only at the router addresses.

## Next, in this order

1. **Inventory: done statically (2026-11-29, see "Inventory of the 40 engines").** Still to do: run Mirror and the shim over
   the engines that can be installed, to check the scan (it read code, nothing ran), starting with the seven it says need
   nothing.
2. **Cover the gaps, in the order the inventory gives** (it differs from "smallest first"): `Tab` / `Tabs` / `TabItem` are done;
   next audio and file inputs (an upload route in the shim harness, `filepath` and `numpy` values, microphone), then the
   small components, then streaming yields. `gr.HTML` goes in a sandboxed iframe with an opaque origin,
   never into the page.
3. **A second engine in `ENGINES`** (one registry entry; the menu follows), and its stages.
4. **Automatic gates** for promoting an engine: no unsupported types, the shim's `/config` equals Gradio's (type, props,
   wiring; ignoring Gradio's `form` wrappers), a golden call on both returns the same shape.
5. **Dropping Gradio from an engine's venv**: look at how engine venvs get their dependencies first
   (`core/internal/serverpy/extcatalog`, the uv platform); the shim harness needs `fastapi` and `uvicorn`.
   **State on 2026-11-29: there is no Gradio host.** The launcher starts no Gradio child (5fe1450) and the host's Python is
   deleted (`tts_webui/gradio`, `core_server.py`, `server_core.py`, `bridge.launch`); the Docker image installs no
   `requirements.txt` and no torch (not built or run after this change). Gradio is left only inside the engine venvs, where
   each engine's `proxy_harness` runs it, so this item is what removes the last of it. `tts_webui` stays as the library the
   harnesses import (`config`, `decorators`, `utils`, `core_bridge`, `extensions_loader`, `zero_gradio`).
6. **Memory**: one process per engine by default now (the stage's), so the model is loaded twice only when someone starts
   the other variant by hand. `MaxRunning` covers that; a "one at a time" mode (switching stage restarts the engine)
   would close it. (An autostart `lite` engine needs no Gradio: the Go core starts the engine's default, and there is no
   Gradio host any more, see Default stage.)
7. Loose ends: an uninstall with both variants running (Go test only), the Windows cleanup of the second process tree after
   a crash, the `(shim)` label in the GPU-memory list, and the integration install's frontend build.

## State at the end of the first session

- The integration install runs the `HEAD` build of that day with both Kokoro variants up.
- My private demo processes: the real Gradio harness on :9101, the shim on :9102, a Vite on :3399, a production-like
  server on :3398 and fresh-origin ports 3431-3439 and 3421-3424. Stop by port only
  (`Get-NetTCPConnection -LocalPort N -State Listen | % { Stop-Process -Id $_.OwningProcess }`).
- `explore/gradio-free/` (untracked scratch): `README.md` (the first findings), `harness.html` + `serve-prod.mjs` (the
  page-load bench), `call.py` (call a `/gradio_api/call` endpoint from the shell), `run-backend.sh` (start the Gradio
  harness or the shim by hand on private ports, against the integration install's venv and HF cache, read-only, offline),
  `ui/` (the first demo page; `ui/node_modules` is a junction to `frontend/node_modules`: remove it with
  `cmd /c rmdir`, never `rm -r`), an older copy of the shim and the generator. Everything useful in it is now in the repo;
  delete the folder when it is no longer wanted.
