# A lightweight DAW under Tools > DAW

Written 2026-12-06 on `epic/flat-ui`. Board: LAB-164 (plan), LAB-166 (spike). Nothing is built in the app. Only
waveform-playlist has been run (the spike below); the rest comes from source, READMEs and package metadata. Effort
figures are judgements.

**Decided (Rob, 2026-12-06):** SoundCraft's Rust code does not go into the browser. The UI is ours. So the choice is
to **port** SoundCraft to our stack, to **use a library**, or to run SoundCraft as a **backend** behind our UI.

SoundCraft: [storytold/soundcraft](https://github.com/storytold/soundcraft), read at `bebeea7` (2026-12-05), latest
release v0.21.0 (2026-11-29). A Pro Tools-style DAW in Rust, `MIT OR Apache-2.0`, self-described pre-alpha, about
139k lines with tests.

## Where it stands: the library passed its spike

Rob chose to spike waveform-playlist. **Go.** It did the editing, recording and export that a lightweight DAW needs;
the gaps found are ours to fill and none blocks it.

## Spike results (2026-12-06)

A throwaway app in `temp/daw-spike` (ignored by git): React 19.2.4, Vite 6.4, `@waveform-playlist/browser`
17.0.0-next.66, `playout` 13.0.0-next.32, `recording` 14.0.0-next.54, production build, headless Edge, synthetic audio.
To rerun, in that folder: `node gen-audio.mjs`, `npx vite build`, then `node test.mjs`, `node test-export.mjs`,
`node perf.mjs`. To try it: the `daw-spike` preview (`.claude/launch.json`).

**Worked:** clean install; split at the cursor, undo and redo by keyboard; drag a clip; trim its left edge; mute,
solo; add a track from a URL at run time (108 ms), the "Send to DAW" case; playback; fades, track volume and master
reverb carried into the exported WAV; recording from the browser's fake microphone onto a track. The only console
error was a missing favicon.

**To build or work around:**

| Gap | What we do |
|---|---|
| No drag handles for fades (curves are drawn; the values are set in code) | Build handles or fade fields |
| Export of an all-mono project is mono: panning is lost | Pass a silent stereo track to the export (tested) |
| Export stops 0.1 s after the last clip: reverb tails are cut | Make that silent track end later (tested) |
| The library's "stereo" pan setting is not the fix: hard pan doubles the level | Leave pan law on automatic |
| Export ignores the master volume slider | Add the gain in our export's effects function (not tested) |
| A recording replaces what it overlaps on its track | Record onto a new track |

**Performance**, on an i5-4690K (4 cores), 24 GB:

| Project | Decoded / drawn | Memory of the page | Export | Longest freeze in export |
|---|---|---|---|---|
| 8 tracks x 1 min, mono | 0.6 s / 1.3 s | 260 MB | 1.7 s | none |
| 16 tracks x 3 min, mono | 2.6 s / 3.9 s | 930 MB | 8.5 s (3.5 min mix) | 0.1 s |
| 2 tracks x 10 min, stereo | 2.5 s / 4.0 s | 560 MB, 930 after export | 8 s (10 min mix) | 0.5 s |

An empty page is 38 MB. Playback, split, zoom and clip drag had no long tasks and held the frame rate the test
browser gives an idle page (about 30 fps), headless and in the visible Browser pane.

**Size:** 310 KB gzipped for the whole spike against 61 KB for React alone, so about 250 KB added. Lazy-load the page.

**Not checked:** right-edge trim; a real microphone; whether it holds 60 fps; Firefox and Safari; mp3, ogg and flac
outputs; theming with our Tailwind tokens (the library's dark theme object was used); anything inside the app itself.

## Delta

| | Port | Library (waveform-playlist) | Backend (SoundCraft headless) |
|---|---|---|---|
| Editing and mixing depth | Only what we translate | Basic: move, trim, split, fades, track controls | All of the engine: edit modes, crossfades, takes, busses, sends, automation, time-stretch; shown as our UI grows |
| Effects | The few we translate | 20+ from Tone.js | About 28 |
| Hearing a change | Live | Live | **After a render** |
| Recording | Write it | Provided (prerelease on React 19) | Browser records, then imports; no monitoring through effects |
| Timeline UI | Write it | Provided | Write it |
| Export | What we write | WAV | WAV, AIFF, FLAC, stems, loudness report |
| Assistant control | Build it | Build it | Every engine action is already a command |
| Quality risk | Our translation bugs | Prerelease, mainly one maintainer | Pre-alpha engine; about 25 known bugs in finished features |
| Upstream improvements | Do not reach us | Package bumps | Version bumps |
| Cost on the server | None | None | A native process per open project, audio held in RAM |
| Effort | 15 sessions or more | 4-6 sessions | 7-10 sessions |

## Backend (not chosen)

`React editor <-> Go <-> soundcraft-cli mcp --headless` (JSON-RPC over stdio, one process per open project).

What was checked in source and docs:

- The release's Windows portable zip carries `soundcraft-cli.exe` (`packaging/windows/package.ps1`); there are
  Linux tarballs and a macOS CLI zip. No Rust build.
- The headless server holds a session and offers `execute` (any engine command), `batch`, `inspect_session` (tracks,
  clips, mixer, sources, `dirty`, undo labels), `import_audio`, `bounce_mix`, `save_session`.
- `--automation-read-root` and `--automation-write-root` confine file access to given folders.
- **No audio output headless.** The browser plays a rendered file.
- A ranged render starts with a fresh mix engine (`crates/mix/src/offline.rs`, `RangeRender::new`), so it drops
  effect tails from before its start unless we render earlier and cut.

### Step 0 - spike (1 session; decides go or no-go)

Download the pinned release (`soundcraft-0.21.0-windows-x64-portable.zip`, 27.5 MB, from the GitHub release),
check its SHA-256, and drive the CLI with a script: import outputs, split, fade, set volume, add reverb, bounce.
Measure: render time of a 3-minute, 8-track mix (go if under about 3 seconds), time per command, memory, and
whether `inspect_session` gives all a timeline needs. Linux and Docker: not checked in this step.

### Step 1 - Go

- Fetch the pinned version on demand with its SHA-256, like the other platforms; the install is privileged.
- One process per open project, folders under `data/daw/<project>/`, idle processes stopped.
- `/api/daw/...`: an **allow-list** of commands. No plug-in hosting commands (CLAP and VST3 load native code) and no
  file paths from the browser: Go chooses them.
- Ship the licences and `NOTICE`.

### Step 2 - the editor

- `/tools/daw`: `routes.tsx`, the Tools menu in `components/Header.tsx`, a card in `pages/tools.tsx`; "Send to DAW"
  in `components/AudioComponents.tsx` (`sendToFuncs`).
- Tracks and clips, drag, trim, split, fades, volume, pan, mute, solo, a few effects, undo, play, export.
- Waveforms drawn in the browser from the source files. Preview: after edits settle, bounce and swap the audio at
  the same position.
- Export to History needs a new Go route (`outputs/<name>/<name>.wav` and `.json` with a `date`).

### Step 3 - later

Recording, automation, sends and busses, MIDI, Assistant tools.

## Library

waveform-playlist (MIT), a native React page. Pin exact `next` versions (the spike's are listed above): stable `recording` 13.0.6 declares React 18 only, and `next` is a breaking change from stable.
Steps: spike (multitrack edit, record, export, theme, bundle size); the page and "Send to DAW"; our project format
and export to History. About 250 KB gzipped added to the app (measured in the spike).

**Licence:** the `@waveform-playlist` packages, Tone.js, dnd-kit and styled-components are MIT. `browser` also
depends on BBC's [waveform-data](https://github.com/bbc/waveform-data.js), **LGPL-3.0**, imported at run time to draw
waveforms (`packages/browser/src/workers/peaksWorker.ts`, which also carries code copied from it and labels that
code MIT). Using it means shipping its licence and notice and keeping it replaceable.

**Performance:** playback on Web Audio, recording in an AudioWorklet, waveform peaks in a Web Worker. The limit is
memory: the maintainer measured about 1.4 GB per hour of decoded stereo 48 kHz audio, 2-3 times that while loading
([issue 1076](https://github.com/naomiaro/waveform-playlist/issues/1076)). The spike's figures are above.

## Port

Translate to TypeScript, with effects in AudioWorklets. For a lightweight subset that is roughly 13k lines of Rust:
the edit core (1k), the clip, edit, track, mix, transport and file commands (7k), EQ, dynamics, reverb and utility
effects (2.4k), the mixer (2.5k), plus the session model, which lives in another repository (craft-libs, not read).
The egui UI (53k), device playback and recording do not carry over: **we would write the timeline, playback and
recording from zero, which is what a library already provides.** SoundCraft's tests serve as a reference only, and
its fixes would not reach us.

## Other libraries looked at

| Option | Why not first |
|---|---|
| [openDAW](https://github.com/andremichelle/openDAW) | Richest by far, but AGPL (or paid), needs COOP and COEP, its studio calls their servers |
| [AudioMass](https://github.com/pkalogiros/AudioMass) | A finished vanilla-JS app with its own UI |
| [wavesurfer-multitrack](https://github.com/katspaugh/wavesurfer-multitrack) | No split, undo, record or export seen |
| [GridSound](https://github.com/gridsound/daw) | AGPL, a music-making app, not React |

## Not verified

The SoundCraft backend and port at run time (render speed, memory, the headless CLI). For the library, see "Not
checked" under the spike results.
