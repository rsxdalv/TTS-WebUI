# Audio spots in `frontend/src/pages/**`

Timeline player = `AudioPlayer` in `frontend/src/components/MemoizedWaveSurferPlayer.tsx`, normally reached through `AudioOutput` / `AudioInput` in `frontend/src/components/AudioComponents.tsx`. Gradio UIs are left out. Paths below are under `frontend/src/pages/`.

## Spots

| file:line | route | renders today | verdict | wiring needs |
|---|---|---|---|---|
| `audiocpp.tsx:419` | `/audiocpp/:model` | native `<audio controls>` plus a static waveform PNG (`:420`) | **wire** | `AudioOutput` with `/api/webui-generations/<wav>`; drop the PNG (the player draws the waveform); keep the "saved as / Open History" line. |
| `audiocpp.tsx:346` | `/audiocpp/:model` | reference-voice `<input type=file>`, no preview | **wire (preview)** | `AudioPlayer` on an object URL of `refFile` (revoke on change). The file is sent with the request, not uploaded, so `AudioInput` does not fit. |
| `audiocppProcess.tsx:323` | `/audiocpp-process` | one native `<audio>` per result file (separation: several stems) | **wire** | Player per stem; its own download button must keep `downloadName(result, f)` (or keep the existing link and hide the player's button). One-at-a-time playback is useful. |
| `audiocppProcess.tsx:224`, `:245` | `/audiocpp-process` | input mix and target-voice file inputs, no preview | **wire (preview)** | Same object-URL preview as above. The input file can be minutes of 44.1 kHz stereo: decoding for the waveform costs some time. |
| `onnx.tsx:294` | `/onnx/:pkg` | native `<audio>` plus waveform PNG (`:295`) | **wire** | As `audiocpp.tsx:419`. The "Download" link (`:298`) becomes redundant. |
| `openai.tsx:181` | `/openai` | native `<audio>` plus waveform PNG (`:182`) | **wire** | As `audiocpp.tsx:419`. |
| `tools/openai_tts_api.tsx:397` | Settings dialog, OpenAI TTS API ("Try it"); loaded by `components/settings/OpenAiApiSettings.tsx` | native `<audio>` on a blob URL | **wire** | Blob URL passes to `AudioPlayer`. Formats come from `FORMATS`: a raw `pcm` answer cannot be decoded (fails in both players). Download name needs the chosen extension. Dialog is narrow: check the width. |
| `tools/_api_config.tsx:340` | Settings dialog, API Config ("test voice") | `new Audio(blobUrl).play()`, no UI | **leave** (headless one-click test). Optional: keep the blob in state and show a player under the button. | none, or the same blob-URL player |
| `outputs/GenerationCard.tsx:204` + `outputs/ClipPlayer.tsx` | `/outputs/:name/:sub?` (History, Favorites; list rendered by `outputs/paged.tsx`) | `ClipPlayer`: play, seek bar, time; metadata-only preload; one clip at a time | **leave, or lazy upgrade** | A waveform player per card would fetch and decode every clip on the page. If wired: show `ClipPlayer` until Play is pressed, then swap in a compact timeline player (autoplay, small height, no second timeline, no download button since the card has its own), and keep one-at-a-time. The card already shows the PNG waveform when "show image" is on. |
| `test-gradio-proxy.tsx:113` | `/test-gradio-proxy` | native `<audio>` for a proxied file | **leave** (developer test page for the Gradio proxy) | - |
| `text-to-speech/minimax-tts.tsx:27`, `:44` | `/minimax`, `/react/text-to-speech/minimax-tts` | `AudioOutput`, and `GenerationHistorySimple` (which renders `AudioOutput`) | already uses it | - |
| `pipeline.tsx:396` | `/pipeline` | `AudioOutput` per result | already uses it | - |
| `pipeline.tsx:157`, `:301`, `:309` | `/pipeline` | input components from `components/` (`MusicgenInputs` has `AudioInput`; `RVCInputs` with `hideAudioInput`; `TortoiseInput` has a `SingleFileUpload`) | shared fork | - |
| `outputs/ffmpeg-metadata-page.tsx:70` | `/outputs/ffmpeg-metadata-page` | `AudioInput` | already uses it | - |
| `outputs/generations.tsx:13` | `/outputs/generations` | `CardGeneration` (own play button, `components/CardBig.tsx:388`) | **leave**: the list is a hard-coded empty array, so no audio ever renders | - |
| `outputs/voice-drafts.tsx:30` | `/outputs/voice-drafts` | same `CardGeneration` | **leave**: both arrays are empty; `CardVoiceNpz` is commented out | - |

## Audio that comes from outside `pages/` (shared fork)

| page, route | shared code it ends in |
|---|---|
| `engines/engine.tsx` (engine stages) | `zero-gradio/` |
| `extensions/[name].tsx`, `/react/ext-page/:id` | extension pages through `ext-host/` |
| `/react/schema/:id` | `schema-ui/` |
| `assistant/index.tsx`, `/assistant/:chat?` | `components/assistant/ToolCard.tsx:88` (native `<audio>`) |
| `chains.tsx`, `/chains` | `chains/ui/ModuleNode.tsx` |
| `tools/daw.tsx`, `/tools/daw` | `daw/` (its own timeline) |
| `tools/frame-demo.tsx` | `frame/SandboxFrame.tsx` |
| `minimax`, `pipeline` | `components/GenerationHistory.tsx`, `components/AudioComponents.tsx` |
| (voice card, not mounted by any page found) | `components/CardBig.tsx` `CardBig` via `components/FavoritesProvider.tsx` |

No other file under `pages/` matched an audio pattern (`<audio>`, `new Audio`, `AudioContext`, `MediaRecorder`, `MediaSource`, object URLs, audio file inputs). No live or chunked streaming playback in `pages/`.

## Notes for wiring

- `AudioOutput` shows a "Send to..." menu (Demucs, Vocos, DAW and so on) whenever there is a URL; `filter` hides entries. Check that those targets accept `/api/webui-generations/...` and `blob:` URLs, or filter them out.
- `AudioPlayer` has no one-at-a-time playback: two players can play at once. Lists (stems, History) need that added in the shared player.
- The download button is always shown (`MemoizedWaveSurferPlayer.tsx:203`, `show_download_button || true`); cards and stems with their own download need that fixed.
- `AudioPlayer` rewrites the URL with `getLocalFilePlaybackURL` (`components/FileInput.tsx:13`), which only touches upload-cache URLs: `blob:` and `/api/...` pass through unchanged.
