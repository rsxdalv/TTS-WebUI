# React UI

Vite + React + TypeScript. The Go server (`core/`) serves the built app and answers its API.

## Commands (run here)

```sh
npm install                        # first time, and after package.json changes
npm run dev                        # http://127.0.0.1:3002; /api goes to the app on port 7770 (VITE_API_PROXY to change)
node generate-plugin-imports.js    # once in a fresh checkout, before a type check
npx tsc --noEmit                   # type check (whole project only)
npm test                           # all unit tests
npx vitest run src/daw             # one folder
npm run build:static               # writes out/, which Go serves
```

`npm run typecheck:watch` is a type check in watch mode.

## Where things are

| Path | What |
| --- | --- |
| `src/routes.tsx` | the route table |
| `src/pages/` | one file per page; `pages/tools/` also holds panels that other components load |
| `src/components/` | shared components; `components/settings/` is the Settings pages |
| `src/schema-ui/` | draws pages described in JSON ([README](src/schema-ui/README.md)), using `packages/ui-json` |
| `src/zero-gradio/` | draws an engine's Gradio config without Gradio. Its `Renderer.tsx` is not the schema-ui one |
| `src/audiocpp-ui/` | the audio.cpp studios |
| `src/daw/`, `src/chains/` | the DAW and Chains tools |
| `src/ext-host/`, `ext-sdk/` | loading add-on UI modules built outside the app |
| `examples/` | the model pages that ship with their extensions, and the hello-world examples |

## Traps

- `src/extensions/link.ts` is generated and ignored by git. `src/pages/extensions/[name].tsx` imports it, so a type
  check needs `generate-plugin-imports.js` first (`build:static` runs it itself).
- Files are loaded by pattern, so a search for importers finds nothing: `audiocpp-ui/families/*.tsx` and
  `schema-ui/pages/*.json` and `*.logic.js` (`import.meta.glob`).
- `src/daw/peaks/peaksWorker.ts` looks unused: `vite-daw-peaks.mts` puts it into `@waveform-playlist/browser` at build
  time.
- `src/ext-host/shared/*.gen.ts` is generated: `node scripts/gen-host-shims.mjs`.
- `src/shims/` keeps the old Next.js import names (`router`, `link`, `head`, `dynamic`, `font`) over react-router.
- `import path from "path"` resolves to `path-browserify` (`vite.config.mts`).
