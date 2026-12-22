# Third-party notices (frontend, DAW and Synth pages)

The frontend is MIT licensed like the rest of the repository. This file lists the
packages the DAW page (`/tools/daw`, `src/daw/`) ships whose licenses ask for a notice to
travel with them. The full texts are in `third_party/licenses/`. The Go side has its own
list in `../core/THIRD_PARTY_NOTICES.md`. Other frontend dependencies are not listed here.

The versions are pinned in `package.json`: the `@waveform-playlist` packages are
prereleases (`next`) that change often, so they are not given a range.

## Editor and audio

| Package | Version | Used for | License | Text |
|---|---|---|---|---|
| `@waveform-playlist/browser`, `core`, `engine`, `playout`, `recording`, `annotations`, `ui-components`, `worklets` | 17.0.0-next.66, 13.0.0-next.32, 14.0.0-next.26, 13.0.0-next.32, 14.0.0-next.54, 14.0.0-next.41, 15.0.0-next.41, 13.0.1-next.0 | timeline, clips, playback, recording, theme | MIT, copyright Naomi (2015) | `third_party/licenses/waveform-playlist.MIT` |
| `tone` | 15.1.22 | effects, offline rendering | MIT, copyright Yotam Mann | `third_party/licenses/tone.MIT` |
| `standardized-audio-context`, `automation-events` | 25.3.77, 7.1.19 | Web Audio, used by `tone` | MIT, copyright Christoph Guttandin | `third_party/licenses/standardized-audio-context.MIT`, `third_party/licenses/automation-events.MIT` |
| `@dnd-kit/react`, `dom`, `abstract` (and `collision`, `geometry`, `state`) | 0.5.3 | dragging clips | MIT, copyright Claudéric Demers | `third_party/licenses/dnd-kit.MIT` |
| `@preact/signals-core` | 1.14.5 | state of `@dnd-kit` | MIT, copyright Preact Team | `third_party/licenses/preact-signals-core.MIT` |
| `styled-components` | 6.7.0 | styling of the library's components | MIT, copyright Glen Maddern and Maximilian Stoiber | `third_party/licenses/styled-components.MIT` |
| `stylis`, `@emotion/is-prop-valid`, `css-to-react-native` | 4.3.6, 1.4.0, 3.2.0 | used by `styled-components` | MIT | `third_party/licenses/stylis.MIT`, `third_party/licenses/emotion-is-prop-valid.MIT`, `third_party/licenses/css-to-react-native.MIT` |
| `uuid` | 13.0.2 | ids, used by `@waveform-playlist/browser` | MIT | `third_party/licenses/uuid.MIT` |
| `tslib` | 2.8.1 | helpers, used by `tone` and `@dnd-kit` | 0BSD | `third_party/licenses/tslib.0BSD` |

The copyright lines and texts were copied from each package's own license file in
`node_modules` (`@waveform-playlist` packages share one text; the `@dnd-kit` packages
share one text). A new version of a package needs its file checked again.

## Synth page

What the Synth page (`/tools/synth`, `src/synth/`) ships, besides `tone` (above).

| Package | Version | Used for | License | Text |
|---|---|---|---|---|
| `spessasynth_lib`, `spessasynth_core` | 4.4.13, 4.4.16 | SoundFont synthesizer, MIDI files | Apache-2.0, copyright Spessasus | `third_party/licenses/spessasynth.Apache-2.0` |
| `stb-vorbis` | 0.0.8 | compressed (SF3) SoundFonts, used by `spessasynth_core` | Apache-2.0 | `third_party/licenses/stb-vorbis.Apache-2.0` |
| `fflate` | 0.8.3 | XMF files, used by `spessasynth_core` | MIT | `third_party/licenses/fflate.MIT` |

The GeneralUser GS SoundFont is not shipped: the page downloads it into `data/soundfonts/`
when asked, under its own license (https://github.com/mrbumpy409/GeneralUser-GS).

## Not shipped on purpose: waveform-data (LGPL-3.0)

`@waveform-playlist/browser` imports the BBC's
[waveform-data](https://github.com/bbc/waveform-data.js), which is **LGPL-3.0**, to hold
and draw waveform peaks. Its own peak worker also carries code copied from that package
under an MIT label. The core keeps LGPL code out of what it ships for the same reason
(decision D23, see `../core/THIRD_PARTY_NOTICES.md`), so the DAW page does not use it:

- `waveform-data` is **replaced** by our own MIT package, `vendor/waveform-data-mit`
  (a reader of our own peaks format, `DWP1`). `package.json` has it as a dependency
  (`"waveform-data": "file:./vendor/waveform-data-mit"`) and an npm override
  (`"waveform-data": "$waveform-data"`), so the LGPL package is never installed.
- The library's own peak worker (and the code it copied) is **cut out at build time** and
  replaced with ours, `src/daw/peaks/` (`generatePeaks`, the worker, `createPeaksWorker`).
  The Vite plugin is `vite-daw-peaks.mts`. It works on the library's
  `dist/index.mjs` by marker lines, in the build and in the dev server.
- Both were written without reading the LGPL source or the copied code.

The unreplaced code of the library stays on disk in `node_modules/@waveform-playlist/browser`
(and in a Docker image's `node_modules`); it is not in what the browser receives.

### When the library is bumped

1. Change the pinned versions in `package.json` together and install.
2. The plugin throws, in the build and in dev, if the markers it cuts at are missing, not
   unique or out of order. That is the signal that the library's layout changed: look at
   the new `dist/index.mjs` markers and the call sites of the peaks worker, then adjust
   `vite-daw-peaks.mts` and our reader or worker if the library now calls them differently.
3. Run the bundle guard (`assertNoLgplCode` in `vite-daw-peaks.mts`, tested in
   `vite-daw-peaks.test.ts`) on the production build, `frontend/out`. It fails if the
   build contains text that only the LGPL package or the replaced worker has.
4. Check that no installed package depends on `waveform-data` other than through the
   override, and that no new LGPL, GPL or AGPL package came in with the bump.
