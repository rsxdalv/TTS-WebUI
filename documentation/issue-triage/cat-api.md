# Issue triage: OpenAI API and client integrations

Checked 2026-12-09 by reading code only (nothing was run): `origin/main` (058345ce, Go listener), release v1.5.2 (Python), and the `@main` of `openai_tts_api`, `piper_tts`, `chatterbox` and `sillytavern-tts-webui`.
v1.5.2 installs the API extension from `@main`, so updating the extension delivers its fixes there. `docker-compose.yml` pulls the `:main` image, which is built from `origin/main`, so Docker users get the Go listener.

| issue | verdict | effort | one line |
|---|---|---|---|
| 624 | fix | S | API fixes are in; Piper works only as hand-typed `piper-tts` and is not in the model or voice lists |
| 528 | close-fixed | - | The ffmpeg conversion is gone from the path that failed; no reply to the retest request yet |
| 601 | fix | S | Overlap is in the SillyTavern extension: a new AudioContext per request, never closed |

## Also found: `global_preset` is a 404 on `origin/main` (affects 624 and 601)

The Go listener serves only models an engine registered or the catalog names (`core/internal/openaiapi/routes.go`, `dispatchSpeech` to `noModel`), and nothing registers `global_preset`. The preset editor still saves presets and tests with `model: "global_preset"` (`frontend/src/pages/tools/_api_config.tsx:315`). The [client docs](https://github.com/rsxdalv/tts_webui_extension.openai_tts_api/blob/main/docs/clients-and-presets.md) and the 2026-11-28 reply on 624 tell Open WebUI users to use it. It works on v1.5.2. Fix: expand the preset in the Go listener (S without `rvc_params`, M with them).

## 624: Open WebUI cannot list models or voices

- `/v1/models` exists in the extension (commit 1ce5a92) and in Go (`openaiapi.go`, `handler`).
- The reporter uses Piper. Its adapter registers the model `piper-tts` ([openai_api_adapter.py](https://github.com/rsxdalv/tts_webui_extension.piper_tts/blob/main/tts_webui_extension/piper_tts/openai_api_adapter.py)) but no voice list: the API extension's `services/voice_getters.py` has none for it, and the out-of-process path returns `[]`.
- On `origin/main` the Piper catalog entry has no `openai_model`, so the model exists only after the Piper engine is started with the API already running.
- The `voice` must be a downloaded voice name (a file in `data/models/piper`).
- `docker-compose.yml` on main publishes 7778 on 127.0.0.1 unless `BIND_HOST` is set. A second container on Linux may not reach it that way.

Fix (S): voice getter for `piper-tts` listing the downloaded voices, `"openai_model": "piper-tts"` in the catalog, a Piper line in the client docs.

Draft reply:
> For Piper, skip the dropdowns for now: set the TTS model to `piper-tts` and type the voice name of a voice you downloaded in the Piper tab (for example `en_US-lessac-medium`). Piper is not listed by the API yet; that is on us. With the current Docker image, start the Piper engine after the API is active, and do not use `global_preset`: it does not work there at the moment. If Open WebUI runs in another container, put both on one Docker network and use `http://tts-webui:7778/v1`.

## 528: SillyTavern gets an ffmpeg error

- v1.5.2 with the updated extension: the speech route returns WAV, converts only through the core, and falls back to WAV with an honest `audio/wav` header (`api/audio.py`, `_in_requested_format`).
- `origin/main`: the engine is asked for WAV and the Go listener converts (`core/internal/openaiapi/convert.go`).
- The other symptom, "NetworkError" from the SillyTavern extension, has no logs to go on; both servers send CORS headers.

Draft reply:
> Closing this one: the code path that produced the ffmpeg error is gone. The API now always generates WAV and labels it correctly, and the current version can also return real mp3. If it still fails after updating the extension and restarting, please reopen with the new log.

## 601: overlapping audio, then "network error"

- Overlap: in [tts-webui.js](https://github.com/rsxdalv/sillytavern-tts-webui/blob/main/tts-webui.js) `generateTts` returns when the download ends, not when playback ends, so SillyTavern starts the next paragraph at once. `initAudioWorklet` creates a new `AudioContext` for every request and nothing closes or stops the old one. Same cause as sillytavern-tts-webui issues 1, 4 and 7.
- Fix (S): keep one context and worklet so audio queues in its buffer, and add a "clear" message for stop or a new manual generation. Also fix the ring buffer in `lib/pcm-processor.js`: `writeIndex >= buffer.length` can never be true, so more than 120 s of queued audio overwrites itself.
- Workaround: untick "Streaming" in the extension; SillyTavern then queues the files itself.
- "Network error": probably two generations running on one model at once. Commit 0573a1c now allows one at a time. Not reproduced.
- Real mp3, opus and flac: done on `origin/main`; on v1.5.2 the answer is still WAV.

Draft reply:
> Found the overlap: it is in the SillyTavern extension, which opens a new audio output for every request and never stops the previous one. Until it is fixed, untick "Streaming" in the extension settings and the parts play one after another. The "network error" should be helped by the API now running one generation per model at a time; please update the API extension and tell us if you still see it.
