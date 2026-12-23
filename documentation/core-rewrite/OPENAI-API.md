# The OpenAI-compatible speech API: how it works now

State of 2026-11-28 on `epic/ui-fusion`. What is still to do is in
[OPEN-ITEMS.md](OPEN-ITEMS.md); the engine patches are in
[engine-patches/](engine-patches/README.md).

## The parts

| Part | Where | What it does |
|---|---|---|
| Go listener | `core/internal/openaiapi`, mounted by `core/internal/launcher/openai_api.go` | The public face: key, CORS, routing, the registry, format conversion. Runs in the launcher process on the configured host and port (default 7778). |
| Control API | `/api/openai-api/{status,start,stop,restart}` (loopback, token) | Starts and stops the listener. The React routes `/api/go-data/openai-api/*` call it. |
| The page | `/tools/openai_tts_api`, routes in `core/react_ui_backend/core_openai_api.go` | Settings, start, stop, try it, what the API offers. Presets are on `/tools/api_config`. |
| Engines | an own-venv process per extension (`proxy: native`) | Run the model. Started by the core, registered with the listener. |

## Routes of the listener

`GET /` (public, the page's probe) ·
`POST /v1/audio/speech` · `GET /v1/audio/models` · `GET /v1/models`, `/v1/models/{id}` ·
`GET /v1/audio/voices/{model}` · `POST|GET|DELETE /tts_webui/proxy/register[/{model}]`.
Every other path is a 404. `POST /v1/audio/transcriptions` is below.

## A request, with Kokoro as the example

`POST /v1/audio/speech` with `{"model": "kokoro", "input": "Hello"}`:

1. **Key and CORS.** `Authorization: Bearer <key>` is required when a key is set (`OPENAI_API_KEY` in the
   environment wins over the saved one; the key is read on every request). A key in the URL is refused.
2. **Look up the model name**, in this order:
   - **Registered:** an engine has registered `kokoro`. The request is forwarded, streamed, to the engine's
     URL. The client's `Authorization` is dropped and the engine's own key (if it registered one) is
     added. The engine is the Kokoro process: `python -m tts_webui.extensions_loader.proxy_harness` loads
     `tts_webui_extension.kokoro`, whose `extension__tts_generation_webui()` calls `register()`, which
     starts the harness server on `127.0.0.1:<GRADIO_SERVER_PORT + 2000>`; its `tts_fn` calls
     `kokoro.main.tts` and returns WAV.
   - **Not registered, named in the catalog:** the entry of `tts_webui_extension.kokoro` has
     `"openai_model": "kokoro"` (see below). The core starts the engine with `OPENAI_PROXY_HOST` set to the
     listener, waits until the process is ready, then waits up to 90 seconds for the model to register,
     and forwards as above.
   - **Anything else:** a 404 (`The model "x" does not exist`), and 400 when the request names no model. There is no
     Python server behind the listener any more (it was removed on 2026-11-29 with the Gradio tabs).
   An engine whose `ui_stage` is `lite` or `custom` (ZERO-GRADIO.md, "Default stage") is started as its shim process,
   which serves the API the same way; if the shim fails to start the Gradio process serves it instead.
3. **Reply.** The engine answers WAV. If `response_format` is not `wav` and the client did not ask for a
   stream, the core converts: flac, opus and pcm in Go, mp3 and aac through ffmpeg when there is one
   (otherwise the WAV is returned).

| Answer | Means |
|---|---|
| 401 | no or wrong key |
| 503 | the engine is not installed, did not start, or did not register in time (the message says which) |
| 502 | the engine did not answer (its registration is dropped, the next request starts it again; a client that gives up first drops nothing), or a stream failed before any audio (the registration stays) |
| 404 / 400 | no engine serves the model / the request names no model |

## Presets (`global_preset`)

For a client that can send only a model and a voice: model `global_preset`, voice = the name of a preset saved in
`data/api/presets/global.json` (the API Config page writes it; a change applies to the next request).

```json
{ "_version": "1.0.0",
  "global_preset": {
    "two_voices": { "model": "vibevoice", "params": { "voice": "en-Alice_woman,en-Carter_man", "cfg_scale": 1.5 } } } }
```

The listener turns the request into one for the preset's `model`: the voice is the preset's `params.voice` (none
when it has none), `params` are the preset's (the client's are dropped), and every other field stays
(`openaiapi/presets.go`). `GET /v1/audio/voices/global_preset` lists the preset names, and `global_preset` is in the
model lists once a preset is saved. `rvc_params`, in a request or a preset, is a 501.

## Pause tags

`"input": "Chapter one. [pause:1.5s] It was a dark night."` speaks two stretches with 1.5 s of silence between
them, whatever the model: `[pause:500]` or `[pause:500ms]` is milliseconds, `[pause:1.5s]` seconds, at most 60 s
a tag and 10 minutes a request. The listener asks the engine for each stretch in turn (WAV, every other field as
sent), joins them and converts the result (`openaiapi/pauses.go`, tags in `core/internal/pausetags`). The audio.cpp
pages do the same with their own server (`platform/audiocpp`, text-to-speech models only).

- The answer comes whole, also with `"stream": true` (then as WAV).
- Each stretch is a generation of its own: a model that picks a voice at random may change it at a pause, and
  in a script (`Speaker 1:`, `[S1]`) each stretch needs its own speaker label.
- Any other bracketed text reaches the model unchanged.

Tested with stand-ins only: no real model has been run with a pause tag.

## When a stream fails

For `"stream": true` (`openaiapi/stream.go`) the listener sends no status until the engine's first audio, and holds
nothing back after it. A bare 44-byte WAV header does not count as audio. Requests without `stream` pass the
engine's answer on as before.

- **Before any audio:** an engine's 5xx, or a 200 that ends or breaks with no audio, is a 502 in the usual shape,
  `{"error": {"message": "the engine of the model \"x\" failed: ...", "type": "server_error"}}`. The message holds the
  engine's own error when it sent one (the harness's `{"detail": ...}`). A 200 with no audio carries no error text, so
  the message points to the engine's log. A 4xx is passed on as it came.
- **Midway:** the status is already 200. When the engine's connection breaks, the listener breaks the client's too:
  the chunked body has no last chunk, so the client gets a read error (an HTTP/1.0 client cannot tell). The WAV header
  of a stream has open sizes, so the audio itself never shows that it is short.
- **The harness hides a midway failure** (`openai_tts_api` 1.5.2, run with a faked `stream_fn`, not a real engine): an
  exception after the first chunk ends the response normally, so neither the listener nor the client can tell. The
  traceback is only in the engine's log. The cause is the auth middleware, `@app.middleware("http")` in
  `harness/app.py`: Starlette's `BaseHTTPMiddleware` sends the last chunk before it re-raises. The fix belongs in the
  `openai_tts_api` repository: write the auth as a plain ASGI middleware (or a route dependency), then release it.
  With the middleware removed from a scratch copy, the cut reached the client through the listener. Engine venvs get
  the fix only by a new install or an update.

## Three things that decide which engine serves a model

They are easy to confuse:

- **The registry** is what is running now: models whose engine has registered (in memory). An engine
  registers by `POST /tts_webui/proxy/register {model, url, api_key?}`; a program on this machine may do so
  without the API key, anyone else needs it. An entry is dropped when its engine stops answering.
- **`openai_model` in the catalog** (`extensions.json`) is a fixed mapping from a model name to an engine
  package (only for `"proxy": "native"` entries). The core needs it because an engine registers only after it
  runs: for a stopped engine the registry is empty, so without the catalog the core cannot know that
  `kokoro` belongs to `tts_webui_extension.kokoro`. The same field makes installed engines appear in the
  model list while they are stopped. The start-on-request itself is Go code: `ensure()` in
  `openaiapi/routes.go` and `engineAPI.Ensure` in `launcher/openai_api.go` (installed? start through
  `extprocs`, wait for ready, wait for the registration).
- **The autostart setting** ("Start with the app", `config.json`) starts an engine when the app starts. It
  has nothing to do with API requests; the two combine: an autostarted engine is already registered when
  the first request comes.

## Adding an engine

1. In the engine's repository, MMS's pattern: an `openai_api_adapter.py` with a `tts_fn` and a voices
   function, a `register()` that calls `setup_oai_server(..., model="<name>", host="127.0.0.1")` only when
   `OPENAI_PROXY_HOST` is set, `register()` called from `extension__tts_generation_webui()`, and a
   dependency on `tts_webui_extension.openai_tts_api`.
2. Make sure installs get it: the catalog installs engines from `@main`.
3. Only then add `"openai_model": "<name>"` to the entry in `extensions.json`. Before that an engine that
   cannot register would be started on request and the request would wait 90 seconds and fail.

Today: MMS has `openai_model` and its own adapter. Kokoro's adapter is pushed (`1ad5f35`) but its catalog
entry has no `openai_model` yet, so a stopped Kokoro is a 404 until it is started. The other engines
have no adapter.

## ONNX models (2026-12-09)

Installed sherpa-onnx models are served by the core itself, named by their package id (`onnx:<archive name>`).

- **Speech:** a model no engine registers or can be started for is looked up among the installed ONNX speech
  models. The voice is a speaker number; anything else (`alloy`) is speaker 0. The answer is a whole WAV, also
  when a stream is asked; other formats are converted as above. Models that need a reference clip are not offered.
  They are listed by `/v1/models` and `/v1/audio/models`, with voices at `/v1/audio/voices/{model}`.
- **Transcriptions:** installed ONNX transcribe models join the local ones, after audio.cpp, Whisper first.
  `language` reaches the families that take one.

Tested with stand-ins only: no request has run a real model through this listener.

## Transcriptions (`POST /v1/audio/transcriptions`)

Two backends, chosen by the model name:

- **audio.cpp models** (`openaiapi/transcriptions_local.go`, the `Transcriber` interface; `launcher/openai_stt_audiocpp.go`):
  an installed speech-to-text model asked for by its id (`parakeet-tdt-q8-0`), and for `whisper-1` or no model when the
  Whisper engine is not installed (the smallest installed one). A 16-bit PCM WAV goes in as it is; other formats need
  ffmpeg. `language` is rewritten to what the family wants. The ids are not in `/v1/models` (that list is speech models).
- **The Whisper engine**, below.

The Whisper engine serves when an installed catalog entry has `"openai_stt"` (`tts_webui_extension.whisper`, own venv).
Unlike speech, the engine is not a harness server: the listener calls the engine's own Gradio API.

1. `Engine()` / `Backend()` of `launcher/openai_api.go` find the entry, start the engine (the default process of its
   `ui_stage`) and return its loopback address; the request marks the engine busy (`extprocs.Activity`) so it is not stopped as idle.
2. `openaiapi/transcriptions.go`: upload the file (`/gradio_api/upload`), call the endpoint named by `openai_stt`
   (`whisper_transcribe_detailed`: file, model, language in; `{text, chunks, error}` out), read the event stream.
3. The answer is built here: `json`, `text`, `verbose_json`, `srt`, `vtt`. `whisper-1` or no model means
   `openai_stt_default` (`openai/whisper-tiny.en`); `whisper-small.en` means `openai/whisper-small.en`. A refusal of the
   engine (unknown model, a language for an English-only model) comes back as `{"error": ...}` data and becomes a 400:
   Gradio's call API sends a raised `gr.Error` as `event: error` with no text.
4. No such engine and no installed audio.cpp speech-to-text model: 503 "no transcription engine is installed". The
   in-process Whisper of the old Python server (`extensions/builtin/extension_whisper`) is gone.

Limits: no translations route, no `timestamp_granularities=word`, no streaming; segments are Whisper's chunks (about 30 s,
the last end is estimated when the model gives none); audio at most 25 MB.

## Settings and exposure

Config section `extension_openai_tts_api` of `config.json`: `host` (default `0.0.0.0`), `port` (7778),
`api_key`, `auto_start`; the environment can set `OPENAI_API_KEY` and `AUTO_ACTIVATE_OPENAI_API=1`.

- Without a key the listener binds to 127.0.0.1 whatever `host` says, and the status says so.
- A new key applies at once; a new host or port needs a restart (the page has a button).
- Engine servers bind 127.0.0.1 (harness fix `a0901ab`, and Kokoro passes `host` itself). MMS does not pass
  `host`, so until the harness fix is released on PyPI it still binds every interface without a key.

## Known limits

- An engine started from its own page before the API was running is not registered (the request says to
  stop and start it); a voices request starts the engine too; registrations are in memory.
- Voices of a model that is registered under a name with a slash (such as `hexgrad/Kokoro-82M`) cannot be
  asked for: the engine's route takes one path segment.
- The core starting a real engine on request, and a fresh uv install of MMS or Kokoro with the new
  dependency, have not been run against the integration install (unit tests with fakes, and real engines
  started by hand, only).
