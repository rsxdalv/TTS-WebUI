# DAW (Tools > DAW)

A lightweight multitrack editor at `/tools/daw`: put audio on tracks, edit, record, mix
and save the result to History. Frontend on `waveform-playlist` (MIT), storage and export
in Go. The comparison with porting SoundCraft and the spike results are in `../archive/core-rewrite/DAW-PLAN.md`.
Branch `epic/daw`, board LAB-169 (build), licence notes in
`frontend/THIRD_PARTY_NOTICES.md`.

## Data

```
data/daw/projects/<id>/project.json      the project document, as the browser sends it
data/daw/projects/<id>/audio/<ref>       its audio files
outputs/<YYYY-MM-DD_HH-MM-SS>__daw__<slug>/<same name>.wav and .json
```

- `<id>` matches `^[a-z0-9][a-z0-9-]{0,63}$`. `<ref>` is `<8 hex>-<slug>.<ext>`, the
  extension one of wav, mp3, ogg, flac, m4a, opus, webm.
- A project document is at most 8 MiB, an audio file at most 512 MiB.
- The document (`ProjectDoc`, `frontend/src/daw/types.ts`): version 1, id, name,
  sampleRate, `master {volume, effects[]}`, `tracks[] {id, name, volume, pan, muted, soloed,
  effects[], clips[]}`. A clip is `{id, audioRef, name, start, offset, duration, gain,
  fadeIn?, fadeOut?}`, all times in seconds. A fade is `{duration, type}` with type linear,
  logarithmic, sCurve or exponential.
- The History export is a normal History entry: a folder with `<dir>.wav` and `<dir>.json`.
  The JSON has the fields the History page reads (`_version`, `_hash_version`, `text`,
  `model_name` "daw", `date` as `YYYY-MM-DD HH:MM:SS.ffffff`, `hash`) and `project_id`,
  `duration`, `sample_rate`. The folder is written in a hidden temp folder and renamed when
  complete; a name clash gets `_2`, `_3`.

## Go

| Package | Does |
|---|---|
| `core/internal/daw` | the layout, name checks (`ValidProjectID`, `ValidAudioRef`), limits, errors |
| `core/internal/daw/projects` | `List`, `Get`, `Put`, `Delete` of project documents (atomic writes) |
| `core/internal/daw/media` | `Save` (streamed upload, extension allow-list, size cap) and `Open` of audio files |
| `core/internal/daw/history` | `Slug`, `DirName`, `Write` of an exported mix |
| `core/react_ui_backend/daw.go` | the routes, claim switch `daw` |

Routes (writes are `LocalOnly`):

| Route | Answer |
|---|---|
| `GET /api/daw/projects` | `{projects: [{id, name, updatedAt, tracks, duration}]}` |
| `GET /api/daw/projects/{id}` | the document, 404 when missing |
| `PUT /api/daw/projects/{id}` | `{id, updatedAt}` |
| `DELETE /api/daw/projects/{id}` | `{deleted: true}` |
| `POST /api/daw/projects/{id}/audio` | multipart `file`; `{audioRef, name, size}` |
| `GET /api/daw/projects/{id}/audio/{ref}` | the file, Range supported |
| `POST /api/daw/export` | multipart `file` (WAV) and `meta` (JSON `{name, projectId, duration, sampleRate}`); `{dir}` |

Errors are `{error}` with 400, 404, 413 or 415.

## Frontend

All under `frontend/src/daw/`, except the page file `src/pages/tools/daw.tsx` and the
lazy route in `src/routes.tsx`.

| Path | Does |
|---|---|
| `types.ts`, `context.ts` | the document types; `useDaw()` for the panels |
| `DawProvider.tsx`, `DawPage.tsx` | the library providers, the project state, the layout |
| `api.ts` | the client of the routes above |
| `project/serialize.ts` | document and arrangement state, both ways |
| `project/ProjectBar.tsx`, `ProjectDialog.tsx` | name, save state, new, open, delete |
| `autosave.ts` | debounced save, last opened project in localStorage |
| `export/mixdown.ts`, `ExportButton.tsx` | offline mixdown, download, save to History |
| `transport/`, `timeline/`, `clips/`, `fades/`, `tracks/` | the editor controls and views |
| `effects/` | the effects panel and the conversion between the document and the library's chain |
| `recording/RecordButton.tsx` | recording onto a new track |
| `import/` | open and drop files, add a URL |
| `theme/theme.ts` | the library theme from the app's Tailwind tokens |
| `sendTo.ts` | "Send to DAW" from the audio players (`components/AudioComponents.tsx`) |
| `peaks/` | our peak worker (replaces the LGPL code, see below) |

The page is lazy: about 250 KB gzipped is added to the app, none to the main bundle.

## Versions

`@waveform-playlist/browser` 17.0.0-next.66, `playout` 13.0.0-next.32, `recording`
14.0.0-next.54, `annotations` 14.0.0-next.41, `tone` 15.1.22, `@dnd-kit/react`, `dom`,
`abstract` 0.5.3, `styled-components` 6.7.0, all exact. They are prereleases (`next`) that
move several times a day, and the stable `recording` 13.0.6 declares React 18 only, so a
range would change the build under us. Bump them together and read the notes in
`frontend/THIRD_PARTY_NOTICES.md` first.

## The LGPL replacement

`@waveform-playlist/browser` imports the LGPL-3.0 `waveform-data`. The page does not ship
it:

- `frontend/vendor/waveform-data-mit` is our own reader of our own peaks format (`DWP1`,
  `format.js`). `package.json` points the `waveform-data` dependency and an override at it.
- `frontend/src/daw/peaks/` makes the peaks (`generatePeaks`, the worker,
  `createPeaksWorker`).
- `frontend/vite-daw-peaks.mts` cuts the library's own peak worker out of `dist/index.mjs`
  between marker lines and puts an import of ours in its place, in the build and in dev
  (the library is excluded from `optimizeDeps`). It throws if the markers are missing or
  not unique. `assertNoLgplCode` in the same file checks a built bundle.

## Known gaps and choices

- **Fades:** the library draws fade curves but has no handles; `fades/` adds fields and
  drag handles.
- **Pan law:** leave it on automatic. The library's `stereo` setting doubles the level at a
  hard pan.
- **Recording:** a take replaces what it overlaps on its track, so the page always records
  onto a new track.
- **Export:** an all-mono project would export mono (panning lost) and the file ends 0.1 s
  after the last clip (reverb tails cut). The mixdown adds a silent stereo track that ends
  after a tail (default 3 s). The master volume is applied as a gain in the offline effects
  function; the library's export ignores the slider.
- **Memory:** about 1.4 GB per hour of decoded stereo 48 kHz audio, two to three times that
  while loading. Measured: 16 tracks of 3 minutes is 930 MB, a 10 minute stereo project 560
  MB (930 MB after an export).
- **Not checked** in the spike: right-edge trim, a real microphone, 60 fps, Firefox and
  Safari, mp3 / ogg / flac sources.
- **Not in the first version:** automation, MIDI, annotations, control from the Assistant.
