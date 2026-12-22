# Audio in `frontend/src` outside `pages/`

The primary player is `AudioPlayer` in [MemoizedWaveSurferPlayer.tsx](../../../frontend/src/components/MemoizedWaveSurferPlayer.tsx)
(wavesurfer 7.3.9, two timelines, volume, ±10 % skip, download). `AudioInput` / `AudioOutput` in
[AudioComponents.tsx](../../../frontend/src/components/AudioComponents.tsx) wrap it with a label and the "Send to..." menu.
Static reading only: nothing was run or opened in a browser.

## Spots

Paths are under `frontend/src/`.

| File:line | Where it shows up | Renders today | Verdict |
|---|---|---|---|
| `zero-gradio/Renderer.tsx:396` | `/python/<engine>`, Mirror/Lite stage, every Gradio `audio` component | `<audio controls autoPlay>` | **Wire.** Keep autoplay (pass `autoplay`, the wrapper defaults to false). Our own renderer, not Gradio's UI. |
| `components/assistant/ToolCard.tsx:88` | `/assistant`, generated clip in a tool card | `<audio controls>` + size, Save to history, Download | **Wire** the bare player, keep the footer, hide the player's own download button (or drop the footer link). |
| `chains/ui/ModuleNode.tsx:39-52, 207, 222` | `/chains`, audio in a 300 px graph node (up to 4 stems per node) | local `AudioPlayer` = `<audio controls>` | **Wire, compact.** Wrapper needs `nodrag nowheel` (drag-to-seek would drag the node). No volume row, one thin timeline. Local name clashes with the primary export. |
| `components/BarkOldGeneration.tsx:86` | `/pipeline` (Bark voice dropdowns, "Play as Audio") | headless `new Audio(url).play()`: no stop, no position | **Wire:** keep the decoded url in state and show the compact player under the buttons (autoplay). |
| `components/CardBig.tsx:240` (`CardVoiceNpz` "Listen") | nowhere: only its test renders it (`voice-drafts.tsx:18` is commented out) | headless `new Audio` | Leave: unreachable. |
| `components/CardBig.tsx:388-449` (`CardBig`, `CardGeneration`) | nowhere live: `Favorites` is never mounted; `/outputs/generations` and `/outputs/voice-drafts` pass empty arrays | play/pause button over `<audio preload=none>` | Leave: no data reaches it (candidate for deletion, separate job). |
| `frame/SandboxFrame.tsx:18-22` | sandboxed extension frames calling `audio.play` | headless host `new Audio`, one at a time | Leave: headless by design, no host UI asked for. |
| `schema-ui/Renderer.tsx:385` (`FileInput` tag) | schema / ui-json pages, `/react/schema/:id`, ext pages | `AudioInput` | Already uses it. |
| `schema-ui/Renderer.tsx:449` (`AudioOutput` tag), `:454` (history) | same | `AudioOutput`, `GenerationHistorySimple` | Already uses it. |
| `schema-ui/Renderer.tsx:379` (`FileInput` with `accept`) | schema pages, files of any kind | `SingleFileUpload` (name only) | Leave: generic file field (tokenizer etc.). |
| `schema-ui/pages/chatterbox.tsx:62, 72` | schema chatterbox page | goes through the two tags above | Already uses it. |
| `components/GenerationHistory.tsx:85` | every history list | `AudioOutput` per item (10 by default, up to 100) | Already uses it. Benefits most from lazy loading. |
| `components/MusicgenInputs.tsx:39` | `/pipeline`, MusicGen pages | `AudioInput` | Already uses it. |
| `components/RVCInputs.tsx:240` | `/pipeline`, RVC pages | `AudioInput` | Already uses it. |
| `components/TortoiseInput.tsx:285` | `/pipeline` | `SingleFileUpload` for a tokenizer JSON | Leave: not audio. |
| `zero-gradio/Renderer.tsx:84, 94` (`FileField`) | Mirror/Lite file components | name / download link, no preview even for audio files | Leave: generic file component. |
| `zero-gradio/Renderer.tsx:415` | Mirror/Lite gallery video items | `<video controls>` | Leave: video. |
| `daw/**` | Tools > DAW | own engine and multitrack timeline (waveform-playlist) | Leave: DAW engine (and the DAW build is paused). |
| `chains/audioIo.ts`, `functions/audioInput.ts`, `functions/referenceWav.ts` | no UI | decoding / encoding | Leave: headless. |
| `tabs/*`, `ext-pages/*`, `sandbox/*`, `catalog/*`, `about/*`, `app/*` | | state, send-to helpers, tests | No player of their own. |

No test under `src/` asserts on an `<audio>` tag.

## Player changes needed first

One owner for `MemoizedWaveSurferPlayer.tsx`, `useWavesurfer.tsx`, `AudioComponents.tsx`, before the wiring forks.

Needed for reuse:

1. **Export a bare player** (no label or Send to): `AudioPlayerWithConfig` is private to `AudioComponents.tsx`. Add `compact`, `autoplay`, `showDownload`, `downloadName` props.
2. **Compact mode:** `AudioPlayer` always sets both timelines (it overwrites `plugins`), `useWavesurfer.tsx:14` hardcodes `height: 50` and ignores the prop. Compact = no or one timeline, ~32 px, play + time only. The container style `props.height + 20` becomes `"auto20"` for `AudioInput` (`height="auto"`).
3. **One at a time:** nothing stops several players playing together. A module-level "current player" (as `pages/outputs/ClipPlayer.tsx:11` does) fixes it.
4. **Stable instance:** `useWavesurfer` depends on the whole props object, so any inline callback or object prop destroys and reloads the player on each parent render. Depend on url and visual options only.

Bugs and weak spots (cheap to fix in the same pass):

- Each mount builds wavesurfer twice (first with `plugins=[]`, then with the timelines); the same Timeline instances are reused after destroy. Create the plugins inside the effect that creates wavesurfer.
- `DownloadButton` fetches the whole file again on mount and never revokes the blob URL; the player passes no `name`, so every download is `audio.wav`. `show_download_button || true` cannot be turned off.
- Each player fetches and decodes the full file on mount. For lists (history up to 100) load when scrolled into view.
- `currentTime` is tracked but never shown: no time / duration readout.
- A failed load only logs to the console: no message, `onError` is never called.
- Buttons and the volume slider have no `aria-label`.
- Dark theme: colours are hardcoded (`#2D5B88` timeline text is dim on dark; `bg-gray-300` slider).
- Narrow boxes: a label every second at `minPxPerSec=20` is crowded under ~300 px. Short clips are fine (waveform stretches to fill; under 1 s only `0:00` is labelled).

Fine as is: `data:` and `blob:` URLs pass through `getLocalFilePlaybackURL` untouched (it only escapes `/file-input-cache/` names) and wavesurfer can fetch them. A blob URL must stay alive while the player is mounted. Live streams without a finite length do not suit a waveform player.

## Who can reach it

- **Add-on modules (`ext-host/sdk.ts:44`)**: get `AudioInput` and `AudioOutput`, the same instances as the app. A bare/compact player needs one more export line there. Add-ons are built against one host build (`HOST_BUILD`).
- **Schema / ui-json / worker-sandbox pages**: reach it through the `AudioOutput` and `FileInput` tags; no direct prop control.
- **Sandboxed iframe (`frame/`)**: cannot. Opaque origin, CSP `default-src 'none'`, `media-src data: blob:`. It can only use its own `<audio>` or ask the host to play headlessly.
