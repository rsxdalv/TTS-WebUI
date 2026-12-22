# Check: History, Assistant, Chains, Bark "Play as Audio"

Headless Edge on the built app, with **every `/api` answer, clip and saved state mocked** (a synthetic WAV; no Go server, engine, model or real History). Snapshot `bc042784`; the volume fix was verified on a private build.

| Spot | Result | Screenshot (`shots/`) | Note |
|---|---|---|---|
| History card before Play | ok | `compact-history-before.png` | Light row with the clip length. Each card still requests its clip once for the length (`preload="metadata"`). |
| History card after Play | ok | `compact-history-playing.png` | Compact timeline player, autoplays; the card's own download stays the only one. |
| History, a second card | ok | `compact-history-second.png` | The first pauses and keeps its position. |
| Assistant generated clip | ok | `compact-assistant.png`, `compact-assistant-narrow.png` | Full player, one Download (the footer's). Fits 430 px. |
| Chains node players | ok | `compact-chains.png` | Compare A/B and source nodes show waveform, time and download. |
| Chains, dragging on the waveform | ok | | Position moved 0:00 to 0:05; the node did not move. |
| Chains, one at a time | ok | `compact-chains-node-playing.png` | Starting B pauses A. |
| Bark "Play as Audio" (`/pipeline`) | ok | `compact-bark.png`, `compact-bark-page.png` | Autoplays; clearing the voice removes the player. |
| Chains and Bark volume | **fixed** (`f9a430a7`) | | Compact has no volume slider and started at 0.4; the native audio before played at 1.0. Both now pass `volume={1}`. |

Seen, not changed (shared player, `check-player` owns it):

- Ruler labels after the first (`0:01`, `0:05`) are very faint.
- Any other `compact` caller without `volume` plays at 0.4 with no slider (e.g. `src/audiocpp-ui/kit.tsx`, another session's file). A default of 1 for compact in the player would cover it.

Not checked: dark theme (nothing in the app adds the `.dark` class, so a dark colour scheme changed nothing in these shots), real clips from a running server.
