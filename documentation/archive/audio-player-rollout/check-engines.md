# Check: engine pages (audio.cpp, ONNX, OpenAI, "Try it")

Run on 2026-12-08 against the built snapshot of `bc042784`, in headless Edge with
[shots/lib.mjs](shots/lib.mjs). **Every result rests on mocked data:** all `/api` answers were
made up and every clip is the helper's generated test WAV. No Go server, engine or model ran.

| Spot | Result | Screenshot | Note |
|---|---|---|---|
| `/audiocpp/:model`, result | ok | [engines-audiocpp.png](shots/engines-audiocpp.png), [menu](shots/engines-audiocpp-sendto.png) | Waveform, timeline, time, play. Downloads under the clip's own file name. "Send to": Demucs, Musicgen, Vocos, Bark Voice Generation, DAW. |
| `/audiocpp/:model`, reference preview | ok | [engines-audiocpp.png](shots/engines-audiocpp.png) | No download button. Playing the result pauses it. |
| `/audiocpp-process`, 4 stems | ok | [engines-process.png](shots/engines-process.png) | Downloads `htdemucs_<stem>.wav`. Only one plays at a time. |
| `/audiocpp-process`, input preview | ok | [engines-process.png](shots/engines-process.png) | Mix preview checked. The target-voice preview (voice conversion) was not shown; it is the same component. |
| `/onnx/:pkg` | fixed | [engines-onnx.png](shots/engines-onnx.png), [menu](shots/engines-onnx-sendto.png) | Player was fine. "Send to" also listed Ace Step, Kokoro and Chatterbox, which drop the clip; now hidden. "Send to Demucs" stores the clip's full address. |
| `/openai` | fixed | [engines-openai.png](shots/engines-openai.png) | Same menu fix. |
| Settings > OpenAI TTS API, "Try it" | ok | [engines-tryit.png](shots/engines-tryit.png) | Plays, fits the dialog, downloads `speech.wav`. |
| "Try it" with format `pcm` | ok (expected failure) | [engines-tryit-pcm.png](shots/engines-tryit-pcm.png) | "The clip could not be loaded."; the download button still offers `speech.pcm`. |

Fix: commit `6fded53b` (`pages/onnx.tsx`, `pages/openai.tsx`), checked with a private build and
`tsc --noEmit`, not pushed. The audio.cpp, ONNX and OpenAI screenshots were retaken from that build.

## Seen, not changed

- **Shared player (light theme):** timeline labels after `0:00` are very faint and hard to read.
- **Pages not covered here:** on a real install, an audio.cpp model whose family has a studio is
  redirected from `/audiocpp/:model` to `/audiocpp-ui/<family>`. The studios were not checked.
- **Not checked:** dark theme, narrow windows, "Send to DAW", and whether a real server can fetch
  the address that "Send to" stores.
