# The OpenAI-compatible speech API: how it works now

State of 2026-11-28 on `epic/ui-fusion`. The plan that got here, and what is still to do, is in
[OPENAI-API-OUT-OF-GRADIO.md](OPENAI-API-OUT-OF-GRADIO.md); the engine patches are in
[engine-patches/](engine-patches/README.md).

## The parts

| Part | Where | What it does |
|---|---|---|
| Go listener | `core/internal/openaiapi`, mounted by `core/internal/launcher/openai_api.go` | The public face: key, CORS, routing, the registry, format conversion. Runs in the launcher process on the configured host and port (default 7778). |
| Control API | `/api/openai-api/{status,start,stop,restart}` (loopback, token) | Starts and stops the listener. The React routes `/api/go-data/openai-api/*` call it. |
| The page | `/tools/openai_tts_api`, routes in `core/react_ui_backend/core_openai_api.go` | Settings, start, stop, try it, what the API offers. Presets are on `/tools/api_config`. |
| Engines | an own-venv process per extension (`proxy: native`) | Run the model. Started by the core, registered with the listener. |
| Python server (legacy) | inside Gradio, on an internal loopback port (`TTS_OPENAI_API_LEGACY_PORT`) | Answers every model no engine claims, with the old in-process adapters. Needs Gradio. |

## Routes of the listener

`GET /` (public, the page's probe) · `GET /docs`, `/openapi.json` (public, the Python server's) ·
`POST /v1/audio/speech` · `GET /v1/audio/models` · `GET /v1/models`, `/v1/models/{id}` ·
`GET /v1/audio/voices/{model}` · `POST|GET|DELETE /tts_webui/proxy/register[/{model}]`.
Every other path goes to the Python server (502 with an explanation when Gradio is not running).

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
   - **Anything else:** the Python server behind the listener, which imports the engine into the Gradio
     process (it cannot, for an engine that lives in its own venv).
   An engine whose `ui_stage` is `lite` or `custom` (ZERO-GRADIO.md, "Default stage") is started as its shim process,
   which serves the API the same way; if the shim fails to start the Gradio process serves it instead.
3. **Reply.** The engine answers WAV. If `response_format` is not `wav` and the client did not ask for a
   stream, the core converts: flac, opus and pcm in Go, mp3 and aac through ffmpeg when there is one
   (otherwise the WAV is returned).

| Answer | Means |
|---|---|
| 401 | no or wrong key |
| 503 | the engine is not installed, did not start, or did not register in time (the message says which) |
| 502 | the engine did not answer (its registration is dropped, the next request starts it again), or the Python server is not running |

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

Two ways; the first needs no change outside this repository.

A. **An adapter in this repository** (2026-11-29). A module `tts_webui/openai_adapters/<name>.py`, `<name>`
   being the last part of the engine's package (`tts_webui_extension.kokoro` -> `kokoro.py`), with
   `MODELS = ("<name>",)`, `tts_fn(model, text, voice, speed, params)` and `voices_fn(model)`; the engine is imported
   inside `tts_fn`. `tts_webui.extensions_loader.proxy_harness` calls `openai_adapters.loader.maybe_register`
   once the engine's UI is built: with `OPENAI_PROXY_HOST` set it starts the vendored server
   (`openai_adapters/server.py`: loopback, `OAI_TTS_API_KEY`, registers every name in `MODELS`) in that process.
   An engine whose package has its own `openai_api_adapter.py` (B) is left alone. Tests: `test_<name>.py`
   with a fake engine; run `python -m unittest discover -s tts_webui/openai_adapters -t . -p "test_*.py"` with
   a Python that has fastapi, uvicorn, numpy and scipy.
B. **In the engine's repository**, MMS's pattern: an `openai_api_adapter.py` with a `tts_fn` and a voices
   function, a `register()` that calls `setup_oai_server(..., model="<name>", host="127.0.0.1")` only when
   `OPENAI_PROXY_HOST` is set, `register()` called from `extension__tts_generation_webui()`, and a
   dependency on `tts_webui_extension.openai_tts_api`. Installs get it from `@main`.

Either way, last: add `"openai_model": "<name>"` to the entry in `extensions.json`. Before that an engine that
cannot register would be started on request and the request would wait 90 seconds and fail.

Today: MMS (B), and Kokoro, Chatterbox, StyleTTS2, F5-TTS (`f5-tts`), VALL-E X (`vall-e-x`) and Higgs V2
(`higgs_v2`, new behaviour: the legacy server had none) (A) have `openai_model`. Checked with fakes only,
except Kokoro and F5-TTS, whose `tts_fn` ran in their real venvs (offline). **Not run:** an engine process
started by the core on a request, registering through `proxy_harness`, for any of the six. The other
engines have no adapter.

## Transcriptions (`POST /v1/audio/transcriptions`)

Served by Go when an installed catalog entry has `"openai_stt"` (today: Whisper, `tts_webui_extension.whisper`, own venv).
Unlike speech, the engine is not a harness server: the listener calls the engine's own Gradio API.

1. `Engine()` / `Backend()` of `launcher/openai_api.go` find the entry, start the engine (the default process of its
   `ui_stage`) and return its loopback address; the request marks the engine busy (`extprocs.Activity`) so it is not stopped as idle.
2. `openaiapi/transcriptions.go`: upload the file (`/gradio_api/upload`), call the endpoint named by `openai_stt`
   (`whisper_transcribe_detailed`: file, model, language in; `{text, chunks, error}` out), read the event stream.
3. The answer is built here: `json`, `text`, `verbose_json`, `srt`, `vtt`. `whisper-1` or no model means
   `openai_stt_default` (`openai/whisper-tiny.en`); `whisper-small.en` means `openai/whisper-small.en`. A refusal of the
   engine (unknown model, a language for an English-only model) comes back as `{"error": ...}` data and becomes a 400:
   Gradio's call API sends a raised `gr.Error` as `event: error` with no text.
4. No such engine (not in the catalog, not installed) or no `STT` option: the request goes to the Python server with the body
   unchanged. The in-process Whisper it used (`extensions/builtin/extension_whisper`) was deleted with the Gradio tabs, so there
   the answer is an error until the Whisper engine is installed.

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
