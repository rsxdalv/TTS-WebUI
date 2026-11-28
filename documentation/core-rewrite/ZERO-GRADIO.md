# Zero-Gradio: Gradio extension tabs drawn by the frontend

Written 2026-11-28 on `epic/ui-fusion`. Only Kokoro has been run through it. Picking this up in a new session:
[ZERO-GRADIO-NEXT.md](ZERO-GRADIO-NEXT.md) (where things are, how to run and check, what bites, what to do next).

A Gradio tab is a description: components (`gr.Textbox(...)`), layout (`with gr.Row():`) and wiring
(`btn.click(fn, inputs, outputs, api_name=...).then(...)`). Gradio serves it as `GET /config` and runs the
functions behind `POST /gradio_api/call/<api_name>`; its Svelte page is one renderer of that description. Zero-Gradio
draws the same tab with the frontend's own components, and optionally takes Gradio out of the Python process too.

## The stages

Each engine has one page per stage, `/zero-gradio/<engine>/<stage>`, and an overview at `/zero-gradio/<engine>`.
The menu is Zero-Gradio > Kokoro > 0 Classic, A Mirror, B Lite, C Custom.

| | Stage | What draws the tab | Python side |
|---|---|---|---|
| 0 | **Classic** | Gradio's own page in a frame | Gradio engine at `/<pkg>` |
| A | **Mirror** | the frontend's renderer, from Gradio's `/config` | Gradio engine at `/<pkg>` |
| B | **Lite** | the same renderer | the shim variant at `/zero-gradio/shim/<pkg>` |
| C | **Custom** | a generated, hand-editable component (`frontend/scripts/zero-gradio/gen-tsx.mjs`) | the shim if it runs, else Gradio |

A stage that cannot be shown right now says why on its page: its backend is not running, or the renderer lacks a
component type the tab uses (`SUPPORTED_TYPES` in `Renderer.tsx`).

## Pieces

- `frontend/src/zero-gradio/`: `engine.ts` (reads a `/config`, keeps component state, runs the wiring against the call
  API, SSE `progress` / `info` / `complete` / `error`), `Renderer.tsx` (the table from component type to a primitive of
  `components/ui`), `registry.ts` (engines, stages, backend addresses), `runtime.tsx` and `generated/` (Custom).
- `frontend/src/pages/zero-gradio/`: the overview and the stage page, with Start / Stop for each backend.
- `tts_webui/zero_gradio/shim/`: stand-ins for `gradio` and `gradio_iconbutton`. They record the components, layout
  and events of an extension's own `ui()` and serve them in the shape of Gradio 5's `/config`; handlers keep running as
  the extension's Python functions. `shim_harness.py` serves it (`/config`, `/gradio_api/call/...`, generated audio by id).
- Go: an engine has variants (`extprocs.VariantShim`). The shim variant is a second process of the same package, started
  with `-m tts_webui.zero_gradio.shim_harness` and `tts_webui/zero_gradio/shim` first on `PYTHONPATH` (so the extension's
  own `import gradio as gr` finds the stand-in), no `GRADIO_ROOT_PATH`, `TTS_WEBUI_UI_VARIANT=shim`, and the route
  `/zero-gradio/shim/<pkg>`. Both variants run at once. `?variant=shim` is accepted by `/api/engines/<pkg>[/open]`,
  `/api/extensions/<pkg>/{stop,logs}` and the go-data engine routes. Stopping or uninstalling an engine stops every variant.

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

## Adding an engine

1. An entry in `ENGINES` (`frontend/src/zero-gradio/registry.ts`): id, title, package. The menu follows.
2. Open its Mirror page. If a component type is missing from the renderer, the page says which; add it to
   `Renderer.tsx` (one case) and `SUPPORTED_TYPES`.
3. Start its shim variant. If the extension uses something the shim lacks, the process fails at import with
   `gradio shim has no 'X'`; add `X` to `tts_webui/zero_gradio/shim/gradio/__init__.py`.
4. Optional, for a hand-polished tab: `node scripts/zero-gradio/gen-tsx.mjs <config.json> <Name>` writes
   `src/zero-gradio/generated/<id>.tsx`; set `generated` in the entry.

## What the shim does not cover (found by scanning 97 local Python files, builtin extensions and `tts_webui/`)

`gr.State` (7 uses), `Image`, `Gallery`, `Dataframe`, `Timer`, `SelectData`, `gr.skip`, `gr.on`, `gr.themes`, file inputs.
A generator handler keeps only its last `yield`; there is no queue, cancel or concurrency limit. `gr.HTML` content must
never go into the page (see below). The roughly 40 external uv extensions were not looked at.

## Security (see SECURITY-NOTES.md)

- The renderer never inserts HTML. Markdown goes through `SimpleMarkdown`, which builds elements. An extension's
  `gr.HTML` is untrusted: it belongs in a sandboxed iframe with an opaque origin (no `allow-scripts` together with
  `allow-same-origin`), not in this page. Not implemented yet: the renderer shows it as unsupported.
- The shim listens on 127.0.0.1 and is reached through the router, like any engine route. Cross-origin access is off
  unless `TTS_SHIM_CORS_ORIGINS` names origins (development).
- It serves only the api names it recorded and only audio files it wrote (by id, no path parameter).
- Starting a variant is the same request as opening the engine (same Origin, JSON and loopback rules; the engine must be
  an installed catalog engine); stopping is the same stop route.
- Backend addresses set in the page are kept in this browser, must be http(s) or a path, and end up in `fetch` and an
  iframe `src`.

## Verified for real (2026-11-28, integration install, Windows, GTX 1070)

The launcher built from `HEAD` started both variants of Kokoro through `POST /api/go-data/engines/<pkg>/open[?variant=shim]`:
both `ready` in 11 s, as children of the launcher (`proxy_harness` and `shim_harness`, each with its venv python).
Through the router on the public port: `/tts_webui_extension.kokoro/config` (Gradio 5.49.1, 36 components) and
`/zero-gradio/shim/tts_webui_extension.kokoro/config` (shim, 29 components); a `kokoro` call on each produced audio and the
generated file was fetched back through the same prefix (200, `audio/wav`); the shim streamed `progress` and `info`.
Stopping the shim left the Gradio engine `ready` and the other way round, and each restarted on its own. The four stage
pages on the dev frontend, pointed at those two addresses, each rendered and (except Classic) generated audio.

## Not verified

- Other extensions, the Windows process-tree stop of the second process after a crash, `MaxRunning` with real GPU memory,
  an uninstall with both variants running (covered by a Go test with a fake Python, not run for real).
- The stage pages served by the installed app itself: the integration install's built frontend predates them, so they were
  opened from the dev frontend with `?gradio=` and `?shim=` set to the app's addresses (the shim's CORS list was set for
  that origin with `TTS_SHIM_CORS_ORIGINS`; same-origin pages need nothing).
- Dropping Gradio from an engine's venv: `fastapi` and `uvicorn` come in through Gradio today and the shim harness needs
  them; how engine venvs get their dependencies was not looked at.
