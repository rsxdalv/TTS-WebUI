# Check: the shared player and the Mirror stage

**All results rest on mocked data.** Headless Edge on the built app, no server and no engine: `/api` answers, the engine's
`/config` and generate call, and the History entries were faked; every clip is one synthetic 12 s WAV (also behind the
`.mp3` and `.flac` names). Audio was muted, and autoplay was allowed by a browser flag, so a real browser's autoplay rule
was not tested.

Two fixes were made, both in `components/MemoizedWaveSurferPlayer.tsx`: `f5d8dd0c` (narrow layout, dark error text) and
`2669cf90` (dark timeline labels). Verified with a private build of snapshot `bc042784` plus that file. `zero-gradio/Renderer.tsx`
needed no change.

| Spot | Result | Screenshot (`shots/`) | Note |
|---|---|---|---|
| Full player in `AudioOutput`, light (`/minimax`) | ok | `player-full-light.png` | Waveform, two rulers, volume, skip, time, download, "Send to..." (menu not opened). |
| Full player, dark | fixed | `player-full-dark.png`, `player-mirror-dark.png` | Ruler times after 0:00 were nearly invisible (the plugin fades them to 25%); now 60% in dark only. |
| Several on one page | ok | `player-playing-light.png`, `player-playing-dark.png` | Starting a second clip paused the first. |
| Time readout and skip | ok | `player-playing-light.png` | Readout follows playback and the skip buttons. |
| Download name | ok | | Saved as `speech-one.wav`, `speech-two.mp3`, `my voice #1.wav`; Mirror offers `kokoro-out.wav`, `kokoro-second.flac`. |
| `AudioInput` with a clip | ok | `player-input.png`, `player-input-dark.png` | File picked through the page (`/outputs/ffmpeg-metadata-page`), upload faked. |
| Compact player (History cards) | ok | `player-compact-light.png`, `player-compact-dark.png` | One at a time between cards. |
| Narrow box | fixed | `player-narrow.png` | In a 196 px box the controls ran 79 px past the edge and over each other; they now wrap. One row from 326 px up. |
| Failed load | fixed | `player-playing-dark.png` | Message shows and play/skip are disabled; its red was too dim in dark. |
| Mirror stage audio | ok | `player-mirror-light.png`, `player-mirror-dark.png`, `player-mirror-narrow.png` | Empty box before, player after Generate, autoplays, label not doubled. |
| Lite stage audio | could not show | | Same renderer with the shim's address; not shot separately. |

## Seen, not fixed

- Two Mirror audio outputs from one run both autoplay and the one that loads last wins (seen in both orders).
- History card before Play, missing file: the error is unreadable in dark (`pages/outputs/ClipPlayer.tsx`, `player-compact-dark.png`).
- FFMPEG Metadata page in dark: the JSON block is white with invisible text.
- MiniMax page does not fit a 360 px screen (the page's two columns, not the player).
- The download button stays on a clip that failed to load (not clicked).
- Light theme: the ruler times after 0:00 are faint, as before the rework; left alone.
