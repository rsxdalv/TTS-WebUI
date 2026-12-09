# Zero-Gradio, next: convert and validate without invoking a model

Written 2026-12-09 on `claude/tender-darwin-4hy97a`. Continues ZERO-GRADIO.md (stages, shim, renderer) and EXT-PAGES.md (Bundled pages, the ejector).
Everything marked **measured** was run in this session; everything marked **proposed** is design, not code.

## The goal, stated so it can be checked

> For an extension at a given commit, the app can prove, **without loading or running any model**, that its UI served by the shim and drawn by
> the frontend (or as a Bundled page) is equivalent to the UI real Gradio would serve, at every point where the two can be observed from outside.

"Perfect" has to mean something finite or it cannot be tested. Proposed definition, **closed world, boundary-observational**:

1. **Closed world.** Every component type, prop, event kind, event option and return shape an extension uses is in a *supported-surface table*. Anything else
   is a hard failure by name (the shim already does this: `gradio shim has no 'X'`), never a silent pass.
2. **Observation = the boundary.** Two programs are equivalent when, for every event trace and every answer the backend could give, they make the same calls
   `(api_name, input wire values)` in the same order and show the same component state (value, visibility, interactivity, choices) after each step.
   What happens *inside* a handler is out of scope by construction: that is the model. The contract at its edge is in scope.
3. **Unknowns are listed, not hidden.** A handler whose return arity cannot be known statically, a callable `value=`, a custom component: each is a named row
   in the extension's report with the check that would close it.

## What was measured today

### Kokoro under real Gradio and under the shim, no model run (`probe/`)

Real Gradio 5.50 was installed in a scratch venv. Kokoro's own `extension__tts_generation_webui()` was run inside `gr.Blocks()` under real Gradio and
under `tts_webui/zero_gradio/shim` (heavy imports such as `torch` replaced by a catch-all stub installed *after* gradio loads; the one build-time call to the
Go core is handed over through the `TTS_WEBUI_DECORATORS` variable the host already defines). No handler ran. Result: [probe/kokoro-real-vs-shim.txt](zero-gradio-inventory/probe/kokoro-real-vs-shim.txt).

- Same component types and counts (Gradio adds 7 `form` wrappers, which the renderer already treats as transparent), same labels and values.
- **Same event wiring**: 7 dependencies in the shim, identical targets, input counts, output counts, `trigger_after` and api names, in the same order.
- Zero differing prop *values* between the two. But Gradio's `/config` carries about 20 props per component that the extension did not pass
  (`interactive`, `container`, `elem_classes`, `filterable`, `allow_custom_value`, `autoscroll`, ...): the shim sends only what was passed (plus
  `_config_defaults` for Button). Today that is fine because the renderer reads few of them; for a *proof* it means the comparison must either fill the defaults
  from Gradio's constructor signatures or name the props it checks.
- The 8th dependency in real Gradio (a `load` event on the Hardware dropdown) came from my stub (a stub is callable, and Gradio registers a page-load event for a
  component whose `value=` is callable). It is still informative: **Gradio has implicit events the shim does not model** (see "callable values" below).

So the architecture is feasible: building a tab is cheap, does not touch a model, and the two builds can be compared mechanically.

### The public catalog, statically (`catalog-scan/`)

`tts-webui-extension-catalog` lists 78 entries (`lib/extensions*.json`: base, external, broken). 75 name a GitHub repository; 55 could be cloned anonymously and were
scanned (AST only, **nothing executed**). The other 23:

- 20 whose clone was refused (GitHub answers that way for a repository that is private or does not exist): 15 `extensions.builtin.*` entries (extension list and installer tabs,
  Gradio settings, GPU info, pip list, model location, history, gallery history, ffmpeg metadata, HF cache manager, model downloader, simple remixer, YouTube tutorials,
  the ffmpeg decorator) and 5 tools (`rvc_training`, `ebook2audiobook`, `epub2tts`, `audiobook_generator`, `bark_legacy`). Two of the built-ins, `huggingface_cache_manager`
  and `decorator_save_ffmpeg`, are in this repo under `extensions/builtin/` and were not scanned yet.
- 3 with no git requirement: `minimax_cloud_tts`, `conda_storage_optimizer`, `mimo_audio` (a PyPI name).

The built-ins matter: they are the Settings, History and Tools tabs, which use different components than the engines. Full output: [catalog-scan/report.txt](zero-gradio-inventory/catalog-scan/report.txt).

| repos with a Gradio tab | 55 of 55 (53 with `gr.Blocks`; 23,146 lines in files that touch Gradio) |
| already ship a Bundled page (`ui/page.json`) | 12: ace_step, bark, chatterbox, demucs, kokoro, maha_tts, mms, rvc, stable_audio, tortoise_tts, vall_e_x, vocos |
| in the shim **and** the renderer | Button, Row, Markdown, Audio, Column, Textbox, Tab, Dropdown, Slider, JSON, Accordion, Checkbox, Radio, Tabs, Number, Group, File, HTML, TabItem |
| **not in the shim**, by repos using it | Image 5, State 4, Examples 3, Dataframe 3, Gallery 2 (the renderer has it), Files 2, TextArea 2, then one each: ColorPicker, Video, Code, CheckboxGroup, DownloadButton, Label, `themes`, `make_waveform` |
| events used | click 46 repos, then 24, change 18, upload/select/blur/submit 1 each: **all in the shim** |
| event options used | `show_progress` 3, `queue` 2, `preprocess` 2, `batch` / `max_batch_size` 1, `concurrency_limit` 1 |
| generator handlers | 8 handlers in 5 repos (demucs, gpt_sovits ×3, pip_install_ui ×2, vibevoice ×2) |
| styling that bypasses components | `elem_id` 6 repos, `elem_classes` 5, `css=` 2, `<script` in an HTML component: see flags in the report |
| custom Gradio packages | `gradio_iconbutton` (7 repos, shim has it), and a handful of unrelated names that only look like it (`gradio_app`, `gradio_client`, ...) |
| **callable `value=` and `every=`** | openai_tts_api (8 props), xtts_ft_demo (2, polled with `every=`): Gradio evaluates these on page load or on a timer; the shim has no `load` or timer event |

Correction to my first pass: an early count showed `load`, `download` and `copy` as unsupported events in 11, 3 and 2 repos. Those were `torch.load(...)`,
`shutil.copy(...)` and similar calls, not Gradio events. The scan now requires `inputs=`, `outputs=` or `api_name=` (or three positional arguments) and
the numbers above are the corrected ones. A static scan of Python needs that kind of care; it is one more reason the real check is dynamic (below).

The static handler-arity check (inputs against parameters, outputs against return count) flagged 12 handlers. The three read by hand were **false positives**
(a handler returning a list of four `gr.update(...)`, which Gradio and the shim both accept; `SelectData`, which Gradio injects and which is not an input).
Treat that list as triage for a type-aware version, not as findings. Real arity checking needs the signature and the injected parameters, and for returns,
either a cassette or Gradio's own runtime warning.

## Where it stands (2026-12-09, after the first matrix runs)

CI in [rsxdalv/zero-gradio](https://github.com/rsxdalv/zero-gradio) builds every public extension's tab under real Gradio 5 and under the shim (no handler run) and
compares them (L0 census, L1 build parity). Progress of the matrix over the day, 74 catalog entries of which 19 have no public repo:

| run | pass | diff | shim-gap | shim-error | both-error |
|---|---|---|---|---|---|
| first | 21 | 9 | 6 | 8 | 11 |
| + stub and build-time fakes, nested `Blocks`, prop normalization, implicit `tabs` | 39 | 1 | 13 | 0 | 2 |
| + the missing components | 50 | 3 | 0 | 0 | 1 (+1 implicit-load) |
| + function-valued `value=`, load order, `State(fn)`, JSON fake | **55 of 55 buildable** | 0 | 0 | 0 | 0 |

What the shim and the Mirror/Lite renderer gained for it (`tts_webui/zero_gradio`, `frontend/src/zero-gradio`): `State` (kept by the harness, in an event's inputs and
outputs but not in the call data), `Examples` (a `dataset` and a `load_example` event), `Image`, `Video`, `Gallery`, `Dataframe`, `Label`, `Code`, `ColorPicker`,
`DownloadButton`, `CheckboxGroup`, `TextArea`/`Text`/`Files`, `gr.themes.*` (accepted and ignored), a function as `value=` (its first value at build, a `load` event added when the
Blocks closes, a `Timer` for `every=`; the engine runs load events when a page opens and ticks timers), nested `gr.Blocks()` (transparent), the implicit `tabs` wrapper,
`/config` props as Gradio holds them, derived api names. Output files go through one file sink that serves only audio, video and raster images inline.

**What a pass means, and does not.** L1 is structure: same components, layout and event wiring. It does not run a handler, so the new conversions at the call boundary
(images, galleries, dataframes, downloads, `State`) are covered by the shim's unit tests (26) and the renderer's (10 new), not by a comparison against real Gradio
(that is L2/L3). Not checked in a browser: the new components were rendered to markup in tests only. Known differences kept on purpose: `State` is one value for the
process, not one per browser session; `SelectData` handlers get an empty event (the call API carries none); `Examples` ignores `fn`, caching and `run_on_click`;
`gr.make_waveform` does not exist in Gradio 5.50 either. 6 of the passes were built with permissive stubs (bark, gpt_sovits, index_tts, mms, parakeet, piper_tts):
a stub that is callable can look like a callable `value=`, so those rows are the first to re-check with the real model libraries. Some passes are small tabs.

### L2, wire parity (2026-12-09)

`zg/wire_*.py` in zero-gradio runs 41 cases through real Gradio's own `preprocess` / `postprocess` (no server, no handler) and the shim's `_from_wire` / `_to_wire`, and compares
what the function receives and what goes on the wire (files by name and content, arrays by dtype, shape and content). The first run agreed on 11 of 33 cases; the shim now agrees on
**39 of 41, with 2 known differences** and a CI job that fails nothing but shows the table (`wire.md` in the run's `matrix` artifact). Coverage is measured against the catalog: the 24
wire-relevant component configurations (type plus the values of `type`, `format`, `file_count`, `precision`, `multiselect`, `allow_custom_value`) that the 55 extensions use are all covered by a case.

Fixed in the shim because of it: `Textbox` returns `str(value)`; `Number` and `Slider` round to their `precision` and a `Slider`'s `None` is its minimum; `Checkbox` `None` is `False`,
`CheckboxGroup` `[]`, `Label` `{}`; `Button` shows `str(value)`; `Dropdown`/`Radio` with `type="index"` give the index; a JSON string must be valid JSON; an empty `Dataframe` has default
headers (or its own); a `Video` is `{video, subtitles}`; an `Image` or `Gallery` item made from pixels is encoded as Gradio does (webp, or its `format=`); float audio is normalized by its peak.
The last two change what a user hears and sees against the shim's earlier behavior (peak-normalized instead of clipped; webp instead of PNG): they are Gradio's, deliberately, because the
extensions were written against it.

**The two known differences** (kept, listed in every report): Gradio refuses a Dropdown or Radio value that is not in its choices; the shim has no per-session state for choices a handler
changed with `gr.update`, so refusing would reject valid values after a "refresh models" click. **Not covered by a case yet:** `Video` and `Audio` inputs that need `ffmpeg`, microphone/webcam
sources, streaming, `gr.Progress`/`gr.Info` events (L3), and `mime_type` (Gradio fills it in when it serves a file, so it is not compared).

### L3, runtime parity (2026-12-09)

`zg/l3_run.py` builds each extension's tab, replaces **every handler with a stub** (it records what it was handed, reports one notice and one progress step, and returns a value of
the right kind for each output; a generator handler yields twice), serves it, and makes two calls per event: real Gradio the way the browser does (`/queue/join` and the session's event
stream), the shim by its call API. Nothing of the extension's own handler code runs. The answers are reduced to the same plain form and compared: what the function received after
preprocessing, the answer (as the effective update of each component), the notices, the progress steps, how many partial answers a generator streamed, and whether it failed. One run of the
whole catalog compares 874 calls.

What the first runs found, and the shim now does (and the page, where it matters): a `gr.State` is a slot in the call's data and a `null` in the answer (Gradio's own call API refuses a call
without it; the state's value stays in the harness); a generator streams one partial answer per yield and the page shows each; `gr.Slider(0, 10, 5)`, `gr.Code(v, lang)`, `gr.DownloadButton(label, v)` and
`gr.Tab(label, visible, interactive)` keep every positional argument (a slider's maximum was lost); `preprocess=False` / `postprocess=False` events hand over and send values as they are (a file
the page names must still be one the upload route stored); a `File` refuses a file outside its `file_types`, a `Number` a value outside its range; a `Dataframe` shows no more headers than
its data has columns; `gr.Examples` keeps `visible=`. L1 got stricter for the same reason: it now fails a prop the extension passed that the shim dropped (real Gradio keeps `constructor_args`);
the first L3 run's slider bug would have been caught there.

| run | L3 pass | diff | calls compared |
|---|---|---|---|
| first | 37 | 12 | 874 |
| stubs that return layout updates, uploads of an allowed type, numbers in range, ffmpeg, and the shim fixes above | 45 | 4 | 874 |

**Known differences, kept and reported:** `Audio(streaming=True)` outputs (Gradio streams HLS chunks; the shim hands over the finished file, so chatterbox and gpt_sovits answer with a
playable clip, not a stream), and a Dropdown/Radio value outside its choices (L2). **Not covered:** the real model, side effects, `queue` and `concurrency_limit` behavior, `Video` inputs
(they need ffmpeg to convert), cancellation, `gr.Request`/`gr.SelectData` data (the call API carries none), several browser sessions at once (the shim has one `State` per process).

### L4, page parity (2026-12-09)

`frontend/src/ext-pages/pageParity.ts` takes a tab's real Gradio `/config`, converts it with the ejector (`scripts/zero-gradio/eject-page.mjs`), builds the result as an untrusted page and
checks it as the app does (`buildPage`, `prepareExtPage`), then presses every button twice, with the page's own initial values and with edited ones, in two ways with the same answers:
the page's `logic.js` (the sandbox's `ext.call` answered by a stub) and the Mirror stage's `Engine`, which runs a click and what follows it as Gradio's page does. It compares the calls (the
engine function and the data list, position by position) and the fields that change. The `zero-gradio` matrix runs it over every extension (`pages` job). The reference is our own engine, not a
browser: it is tested against real Gradio only through L3 (the call API it speaks) and L2, not as a frontend.

The first run (55 tabs, 205 buttons): **33 pass, 16 differ, 2 do not build, 4 have no button**. Everything it found was the converter's:
an input the page cannot edit (a file, an image, a checkbox group) was sent as an empty text where Gradio sends its own value (`null`, `[]`); a dropdown with nothing picked sent `""` or its
first choice where Gradio sends `null`; an answer written to a hidden component was dropped though the next step reads it (`log_viewer`'s status); an audio answer was passed on as a URL where the
next step wants the file (`stable_audio`'s save step); a `Tabs` that also holds a markdown or a button did not build (`gpt_sovits`, `omnivoice`); a `Number` with no value started at 0 (the page
format now lets `<NumberInput>` start `null`, an empty box). All fixed in the converter, each with a test that fails on the old converter. Icon buttons (27 events) are now converted too.

Now: **51 pass, 0 differ, 4 have nothing to convert; 240 buttons compared; the converter turns 277 of 371 events into page functions (75%)**, and 27 tabs convert every event they have.
**What is not converted** (and so not compared): `change` events on inputs (47: the page format has no handler on an input), `load` events (9), components with no tag in the page format
(`file`, `html`, `image`, `colorpicker`, `label`, `state`, ...), buttons that only change a label. A pass means: for what the converter converts, the page makes the calls the Gradio
page makes, in order, with the same values, and fills the same fields.

## Design: functional IO

The existing pieces already have the right seams; they need to be named and made data.

```
extract  : ExtensionSource × Env            → IR          the one impure edge: runs the extension's UI builder under fakes
convert  : IR                               → Page        pure (today: eject-page.mjs, from a /config)
denote   : IR × Backend × Trace             → Observation pure interpreter of the event graph (Gradio's semantics, written down once)
perform  : Page × Backend × Trace           → Observation the page runtime (renderer + logic), driven by the same trace
check    : Observation × Observation        → Diagnostics pure; the only place equality is defined
Backend  = (api_name, Wire[]) → Wire[]                    Real (HTTP) | Stub(seed, schema) | Cassette(file)
```

- **IR** is Gradio's own `/config` normalized: components with typed props and a **wire type** each, a layout tree, and events (trigger, `fn` id, ordered inputs
  and outputs by component id, `then` / `success` chains, api name, options). Ground truth for the wire types is Gradio's `Blocks.get_api_info()`, which is
  available without launching a server (**proposed use; not yet tried**).
- **Effects are values.** The extension's build-time effects (the core bridge, the file system, the HF cache) are a small interface, `Env`, with a recorded fake
  per extension; at run time the only effect is `Backend`. Nothing in `convert`, `denote` or `check` touches the network or a model.
- **Handlers are replaced, not run.** For the runtime comparisons each dependency's `fn` is swapped for a seeded stub with the *same signature* that returns
  values valid for its output components' wire types (and, for generators, a short fixed sequence). The comparison therefore exercises the whole path
  (routing, preprocess, postprocess, `gr.update` shapes, event chaining, progress) and nothing of the model. Whether real Gradio lets its `fn`s be swapped
  after `Blocks` is built (`blocks.fns[i].fn`) is the first thing to verify in M3.
- **Pages as data.** Today an ejected button becomes an `async` function in `logic.js` that calls `ctx.cap("ext.call", ...)`. Proposed: the common case (call
  api A with these fields, put the answers in those fields, then call B) becomes a `flows` section of `page.json`: a list of steps in data, run by one trusted
  interpreter in the host. Then most pages carry no code, the sandbox is only the escape hatch for hand-written logic, and "the page does what the Gradio tab does"
  becomes structural equality of `page.flows` with `IR.events` instead of a test of JavaScript. This changes the page format (`frontend/packages/ui-json`) and is
  the one design choice below that needs a decision.

### The validation ladder

Each level has an oracle that is not a model. A level that cannot run says why; it does not pass by default.

| | Check | Oracle | Runs a handler? |
|---|---|---|---|
| L0 | Surface census: every name used is in the supported table | the table, one file shared by shim, renderer and validator | no (AST) |
| L1 | Build parity: IR from real Gradio equals IR from the shim (components, layout, wiring, the props the renderer reads, defaults filled) | real Gradio `get_config_file()` | no |
| L2 | Wire parity: for every endpoint, schema-generated values round-trip through the shim's preprocess/postprocess to what Gradio produces | `get_api_info()` + Gradio's own `preprocess`/`postprocess` | no |
| L3 | Runtime parity with stubbed handlers: same trace through real Gradio and the shim, compare the call API's answers and event stream (`progress`, `info`, `complete`, `error`) | real Gradio via its HTTP API | stub only |
| L4 | Page parity: the converted page, driven by the same trace over the same stub backend, makes the same calls and ends in the same state as `denote` | `denote`, itself checked against Gradio by L3 | stub only |
| L5 | Handler contract: signature against inputs (with injected parameters), return arity against outputs; where static analysis cannot know, a cassette of one real run recorded once by a person with a GPU and replayed everywhere | `inspect`, AST, cassettes | no |
| L6 | Renderer: each component type renders from every combination of its props; optional Playwright screenshot against Gradio | snapshots | no |

The chain closes: Gradio ≈ shim (L1–L3) ≈ `denote` (L3) ≈ page (L4). Property-based generation (hypothesis in Python, fast-check in TS) supplies the traces and
the values; a failing case is shrunk and saved as a fixture.

**A certificate per extension (proposed).** The run writes `zg-cert.json`: extension commit, IR hash, page hash, seed, which levels passed, the listed unknowns,
the validator version. It ships in the extension's `ui/` next to `views.json`. The host can then show "validated against zero-gradio vX" and let an engine start
on Lite or Bundled by default only when the certificate matches the installed commit (that is the "automatic gates" item of ZERO-GRADIO.md, made concrete).

## The new repo

Proposed name `zero-gradio` (under `rsxdalv`). It owns the contract and the tools; TTS-WebUI keeps the host (Go routes, the frontend renderer, the app).

```
spec/       IR JSON Schema, wire types, supported-surface table      (single source of truth; codegen to Python and TS)
shim/       the gradio stand-in + harness, moved from tts_webui/zero_gradio (still delivered on PYTHONPATH; pip-installable)
extract/    build-under-fakes (stubs, Env fakes), config → IR, get_api_info → wire types
convert/    IR → page (the ejector, generalized), page → IR (for the diff)
validate/   L0–L6 runners, generators, stub backends, cassettes, certificate
catalog/    pinned list of extension repos and commits, the compatibility matrix per run
ci/         nightly job: for every catalog repo, extract, convert, validate, publish the matrix
```

What stays in TTS-WebUI: `frontend/src/zero-gradio` (renderer, engine runtime), `core/internal/serverpy/extprocs` (variants), `ui-json` (the page format) until
`flows` is decided. The new repo vendors or depends on them for L4 and L6 (npm package or git subtree: to decide). Extension repos get one new optional file,
`ui/zg-cert.json`, and nothing else.

## Work order

| # | Work | Exit |
|---|---|---|
| M1 | Seed the repo with `spec/`, the scan, and `extract/` (stubs + `Env` fakes). Run L0 and L1 over all 55 repos **in CI**, where executing extension import code is normal | a matrix: per extension, builds under real Gradio y/n, under the shim y/n, parity y/n, first failure by name |
| M2 | Close the shim's gaps in census order: fill Gradio's prop defaults; `Image`, `State`, `Examples`, `Dataframe`, `TextArea`, `CheckboxGroup`, `DownloadButton`, `Label`; callable `value=` and `every=` as page-load and timer events; event options `show_progress`, `queue`, `concurrency_limit`; real generators (today only the last `yield` is kept) | L1 passes for the 12 Bundled engines first, then the engines the old inventory said need only Tabs and audio input |
| M3 | L2 and L3: `get_api_info` as the wire oracle, stub handlers, the trace runner, the HTTP comparison. First verify that `fn`s can be swapped on a built real `Blocks`; if not, patch at construction through a wrapper of `Blocks` | Kokoro and one tab with generators (vibevoice or demucs) pass L3 |
| M4 | `denote` (the reference interpreter) and `flows`: decide the page format, then convert and run L4 | Kokoro's Bundled page passes L4 against `denote`; the 12 existing pages are re-ejected and diffed against the hand-edited ones |
| M5 | Cassettes (L5), certificates, the check at install, the Gradio-free engine venv (`fastapi` and `uvicorn` for the harness) | an engine starts on its preferred view only with a matching certificate |
| M6 | Built-ins and tools (History, Settings, Model downloader, ...): their component set is different (Dataframe, Gallery, State, Timer) and the repos are not public; decide whether they are ported by hand as pages instead of converted | each built-in is either converted and certified or listed as hand-made |

M1 and M2 do not depend on any decision. M3 is the risky one: it assumes real Gradio can be driven with swapped handlers.

## What this will not prove

- That a model's output is right, or that a handler's side effects (downloads, files written, GPU use) are right. Cassettes pin the *shape* of a real run, not its content.
- That the Svelte page and the React page look the same (L6 is optional, and snapshots are not a proof).
- Behavior that is not an event: JavaScript in `gr.HTML`, `css=`, `elem_id`-based styling. These are named in the report and the HTML is never executed in the page (ZERO-GRADIO.md, Security).
- Extensions not in the public catalog, and the 23 catalog entries this scan could not read.

## Decisions needed

1. **Create the repo?** Name (`zero-gradio` or other) and visibility. Nothing has been created.
2. **Allow M1's batch run?** Building all 55 tabs executes each extension's import-time code. In this session the batch run was blocked by the permission classifier and
   was not worked around. It is routine in CI; locally it needs an explicit go-ahead (and then it runs in a throwaway venv with stubbed heavy imports and no network for the core).
3. **`flows` in `page.json`** (declarative, no code for the common case) versus keeping `logic.js` as the only place wiring lives. Recommendation: `flows`, with `logic.js` as the escape hatch.
4. **TS or Python for the validators?** Recommendation: Python for `extract`, `shim`, L0–L3 and L5 (they need Gradio); TypeScript for `convert`, `perform`, L4 and L6
   (they reuse `ui-json` and the sandbox); the spec is JSON Schema read by both.

## Files added with this plan

- `zero-gradio-inventory/catalog-scan/`: `scan.py` (AST scan, takes a folder of cloned repos), `report.py`, `callable_vals.py`, `catalog.json` (the 78 entries and their requirements), `report.txt` (this run). Repeat: `python -I scan.py <dir of clones> scan.json && python -I report.py scan.json`.
- `zero-gradio-inventory/probe/`: `stubs.py`, `build_cfg.py` (build an extension's tab under whichever `gradio` is first on the path and dump its config), `diff_cfg.py`, `kokoro-real-vs-shim.txt`.
  Repeat for Kokoro in a venv with `gradio>=5,<6`: `PYTHONPATH=<this repo>:<kokoro clone> python build_cfg.py tts_webui_extension.kokoro real.json`, the same with `<this repo>/tts_webui/zero_gradio/shim:` first for the shim, then `python diff_cfg.py real.json shim.json`.
