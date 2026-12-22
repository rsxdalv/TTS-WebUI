# Audio in extension pages (`frontend/examples/**`, `frontend/packages/**`)

## Verdict

**Nothing to wire here.** No page in these two folders has its own `<audio>`, `new Audio()` or custom player. Every audio spot is a page tag that the host draws with the timeline player (`AudioPlayer` in `components/MemoizedWaveSurferPlayer.tsx`):

| Page tag | Host renderer | Ends in |
|---|---|---|
| `<AudioOutput>` | `schema-ui/Renderer.tsx:442` | `components/AudioComponents.tsx` `AudioOutput`: timeline player |
| `<History>` | `schema-ui/Renderer.tsx:452` | `components/GenerationHistory.tsx:85` `AudioOutput`: one timeline player per item |
| `<FileInput>` without `accept` | `schema-ui/Renderer.tsx:382` | `AudioComponents.tsx` `AudioInput`: timeline player once a file is picked |

So a change to the host player reaches all these pages. No page source, `page.json` or extension repo needs a change or a rebuild.

## Audio spots, file by file

Routes: a page an engine brings opens at `/python/<name>?stage=bundled`; any listed page also at `/react/ext-page/<id>`. "Local" means the page's `ui/` is in this checkout's `.venvs`.

All paths below are `frontend/examples/ext-page-*/page.tsx`. Verdict for every row: **already uses it**.

| File:line | Page id (`/react/ext-page/<id>`) | Renders today | Local |
|---|---|---|---|
| `ace-step-react:131, 199, 202` | `ace-step` | input, output, history | yes |
| `audiocpp:53, 54` | `audiocpp-tts` | output, history | installed by hand (`extensions-pages/`) |
| `bark-react:141, 172, 175, 189, 202, 221` | `bark-tts` | 4 outputs, history, input | yes |
| `chatterbox-react:65, 75, 149` | `chatterbox-tts` | input, output, history | yes |
| `demucs-react:23, 29, 32` | `demucs-tts` | input, output, history | no |
| `kokoro/page.tsx:43, 55` (ejected Gradio copy, same id as the next row) | `kokoro-tts` | output, history | replaced by the next row |
| `kokoro-react:132, 137` | `kokoro-tts` | output, history | yes |
| `magnet-react:107, 111` | `magnet-music` | output, history | yes |
| `maha-react:84, 88` | `maha-tts` | output, history | no |
| `mms-react:1214, 1217` | `mms-tts` | output, history | yes |
| `musicgen-react:64, 82, 85` | `musicgen-tts` | input, output, history | yes |
| `rvc-react:83, 90, 93` | `rvc-tts` | input, output, history | no |
| `stable-audio-react:113, 116` | `stable-audio` | output, history | yes |
| `tortoise:187, 191` (`:107` is a `.json` picker, not audio) | `tortoise-tts` | output, history | yes |
| `vallex-react:113, 117` | `vall-e-x` | output, history | yes |
| `vocos-react:35, 56, 86, 87` (`:63` is an `.npz` picker) | `vocos-tts` | input, 3 outputs | no |

`ext-page-hello` and `ext-hello` have no audio.

| File:line | What it is | Verdict |
|---|---|---|
| `packages/ui-json/src/components.ts:78`, `src/schema.ts:190` | the `AudioOutput` tag's declaration | leave: no player code |
| `packages/ui-json/examples/audiocpp-tts.tsx:72` (+ `.json`) | compiler sketch; the host refuses it on purpose (`EXT-PAGES.md`) | leave: does not ship |
| `packages/ui-json/examples/tortoise.tsx:127` (+ `.json`) | compiler example | leave: does not ship |

## What actually ships

- The running app reads `page.json` (+ optional `logic.js`) from either `<root>/.venvs/<pkg>/.../ui/` (the engine's own package) or `<root>/extensions-pages/<id>/` (installed by hand; wins over bundled). It never reads `frontend/examples/` directly.
- `frontend/examples/ext-page-*/page.tsx` are the authoring sources. Per `documentation/core-rewrite/EXT-PAGES.md`, several are also packaged into their extension repos (`ui/*.json`, source copy in `ui-src/`); some of those commits were not pushed. I did not check the remote repos.
- MMAudio and TangoFlux have no example source: their `page.json` lives in `engine-repos/tts_webui_extension.{mmaudio,tangoflux}/.../ui/` and uses the same `AudioOutput` / `History` tags.
- All 13 `ui/page.json` files found in `.venvs` use only those host tags for audio. (A `vocos/ui` sits inside the Bark environment; discovery looks only for the environment's own package, so it is not listed from there.)

## How other extension code reaches the player

- **Add-on modules** (`extensions-ui/`, built with `ext-sdk/vite-preset.mjs`) import `AudioInput` / `AudioOutput` from the SDK (`frontend/src/ext-host/sdk.ts:44`). The bare `AudioPlayer` is not exported, so a compact or no-funcs variant would need a new export there. The only example add-on (`ext-hello`) has no audio.
- **Sandbox frames** (`frontend/src/frame/SandboxFrame.tsx:18-23`, `playAudio`) play headlessly with `new Audio()`: no controls on screen. That file belongs to the shared-components search.

## Build step after a change

- Host player or renderer change (the expected case): `npm run build:static` in `frontend/` (writes `frontend/out`, which Go serves). Pages themselves need nothing.
- Only if a `page.tsx` is ever edited: `node examples/install-page.mjs <name> --out <extension repo>/tts_webui_extension/<pkg>/ui` (from `frontend/`), then reinstall the extension; or `node examples/install-page.mjs <name>` for a by-hand install.
