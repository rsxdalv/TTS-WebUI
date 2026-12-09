# Shared audio player: what to import

Two components. Paths are under `frontend/src/components/`.

## `AudioPlayer`: bare player (no label, no "Send to...")

From `MemoizedWaveSurferPlayer.tsx` (also re-exported by `AudioComponents.tsx`).

```tsx
import { AudioPlayer } from "../components/MemoizedWaveSurferPlayer";

<AudioPlayer url={url} />                                  // full: rulers, volume, skip, time, download
<AudioPlayer url={url} compact />                          // one 32px row: play, waveform, thin ruler, time
<AudioPlayer url={url} compact autoplay className="nodrag nowheel" />  // inside a React Flow node
```

| Prop | Default | Use |
|---|---|---|
| `url?: string` | | `/api/...`, `blob:`, `data:`, upload-cache and Gradio file URLs |
| `compact?: boolean` | `false` | `<AudioPlayer url={u} compact />` |
| `autoplay?: boolean` | `false` | `<AudioPlayer url={u} autoplay />` (also loads at once, even off screen) |
| `loop?: boolean` | `false` | `<AudioPlayer url={u} loop />` |
| `showDownload?: boolean` | `true`, `false` when compact | `<AudioPlayer url={u} showDownload={false} />` |
| `downloadName?: string` | name in the URL, else `audio` | `<AudioPlayer url={u} downloadName="vocals.flac" />`; without an audio extension the clip's own is added |
| `volume?: number` | `0.4` | starting volume |
| `className?: string` | | on the outer box |
| `onPlay`, `onPause`, `onError(e)` | | inline functions are fine |

Gone: `height`, `plugins` and the other raw wavesurfer options, and the `MemoizedWaveSurferPlayer` export. Nothing outside these files used them.

## `AudioOutput`: label + "Send to..." + player

From `AudioComponents.tsx`.

```tsx
<AudioOutput label="Output" audioOutput={{ url }} downloadName="speech.wav" />
<AudioOutput label="Output" audioOutput={{ url }} autoplay showDownload={false} filter={["sendToDaw"]} />
```

`audioOutput` now needs only `url`. `filter` lists the "Send to" entries to **hide**. New props: `autoplay`, `showDownload`, `downloadName`. `AudioInput` is unchanged (`url`, `callback`, `label`, `className`).

## One at a time

Every `AudioPlayer` pauses the one that was playing. A player of your own can join:

```ts
import { claimPlayback, releasePlayback } from "../components/MemoizedWaveSurferPlayer";
claimPlayback(audioEl);   // in onPlay
releasePlayback(audioEl); // on unmount
```

## Behaviour to know

- The clip is fetched and decoded only when the player is within 300px of the viewport (or `autoplay`). A player in a hidden tab loads when shown.
- Re-rendering the parent does not reload it; changing `url` or `compact` does.
- For a `File`, make the object URL in an effect and revoke it on change; keep it alive while the player is mounted.
- A load failure shows "The clip could not be loaded." (a raw `pcm` answer will do this).
- The player stretches to its parent's width. No live-stream support.
- `ext-host/sdk.ts` still exports only `AudioInput` and `AudioOutput`.

## Extras of the full player (merged from `feat/enhanced-audio-player`)

All optional; `compact` ignores them. `AudioOutput`, `AudioInput`, the Mirror/Lite stages and streaming pass `advanced`.

| Prop | Default | Use |
|---|---|---|
| `advanced?: boolean` | `false` | speed, loop and mute buttons; arrows skip, space plays |
| `skipPercent?: number` | `10` | one skip; Mirror/Lite passes the tab's value or 5 |
| `subtitles?`, `subtitlesUrl?` | | SRT / VTT / JSON text or a cue list |
| `onTrim?(file)` | | shows Trim; called with the selected part as a WAV |
| `onReset?()` | | shows Undo trim |
