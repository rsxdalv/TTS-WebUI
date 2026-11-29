# Plan: the OpenAI TTS API server out of the Gradio host

How it works now: [OPENAI-API.md](OPENAI-API.md). This file is the plan and its log.

**Update 2026-11-29: phase 5 is done.** The Python server behind the listener, its two Gradio endpoints
(`activate_api`, `open_ai_api_reload_presets`), `TTS_OPENAI_API_LEGACY_PORT` and `tts_webui/gradio/startup.py`
are gone; the Gradio host is one header page. A model no engine serves is a 404, transcriptions without the Whisper engine
a 503. **Phase 4 (presets in Go) is not done**: the `global_preset` model was served only by the Python server, so
presets saved on `/tools/api_config` are written to `data/api/presets/global.json` and nothing reads them yet.
**The Gradio host is gone (2026-11-29).** The launcher starts no Gradio child, `tts_webui/gradio`, `core_server.py`,
`server_core.py` and `bridge.launch` are deleted. Everything below is the plan as written on 2026-11-28; "the Gradio host"
in it is what ran the Python server before phase 5.

Written 2026-11-28 after the Gradio tab of the extension was removed (the React page
`/tools/openai_tts_api` and the Go routes `core-openai-api` replace it). This is a plan, not a
decision: the choices that are Rob's are in "Decisions needed".

## Where it stands

What runs in the Gradio host process today (read from `tts_webui_extension.openai_tts_api`
1.5.0 in the main env):

| Part | Where | Consequence |
|---|---|---|
| The server (FastAPI + uvicorn, port 7778) | a thread of the Gradio process, started by `activate_api` or by `prestart_openai_api_server()` at Gradio start | no Gradio, no API; Gradio restarts kill it |
| Adapters for kokoro, chatterbox, styletts2, f5-tts, vall-e-x (higgs_v2 via voice getters) | `services/adapters.py`, imported **into the host** (`from tts_webui_extension.kokoro.main import tts`, ...) | an engine that moved to its own venv is not importable there: the request fails (we saw an empty 200 for chatterbox) |
| Presets (`global_preset` model) | `utils/presets.py`, in memory, file `data/api/presets/global.json` | Go now owns the file and tells the host to reload |
| Proxy registry (`/tts_webui/proxy/register`) | in memory, lost on restart | an engine registers itself while it runs |
| Transcriptions (`/v1/audio/transcriptions`) | Whisper, an in-process builtin | not an engine process |

What already exists on the engine side, so this is not a blank page:

- `extprocs` starts an own-venv engine and passes it `OPENAI_PROXY_HOST` (`extprocs.go`, env `OPENAI_PROXY_HOST`).
- `tts_webui_extension.openai_tts_api.harness.setup_oai_server(tts_fn, get_voices_fn, model=...)` runs a small
  OpenAI-compatible server in the engine process (`POST /v1/audio/speech`, `GET /v1/audio/voices/{model}`) and
  registers it with the main server. **MMS already does this** when `OPENAI_PROXY_HOST` is set.
- Go already starts engines on demand and calls their Gradio endpoints (`gradio_engines.go`, `engineOwners`: kokoro,
  mms, chatterbox, vall-e-x), but those calls are positional Gradio parameter lists written for the React pages, not
  an OpenAI request.
- Not verified: the Kokoro engine in the integration install (`tts-webui-dev`) has no harness code, so most engines do
  not register today. Whether other engine repos have a newer version with it is unknown.

## Target

```
client (SillyTavern, scripts)  ->  Go listener (host/port/key from config.json, started by the launcher)
                                      |-- /v1/audio/models, /voices, presets: answered in Go
                                      |-- /v1/audio/speech -> registered engine process (harness), started on demand
                                      '-- anything else (transcriptions, models not moved yet) -> legacy Python server,
                                          if Gradio runs it on an internal port
```

Gradio stops being needed to start, stop or serve the API. Python stays only inside engine processes.

## Phases

Each phase keeps the API working; the page and the Gradio-side `activate_api` stay until phase 5.

1. **Go listener, legacy behind it. Done (2026-11-28).** `core/internal/openaiapi`, mounted by `launcher/openai_api.go`; Gradio starts the Python server on the loopback port in `TTS_OPENAI_API_LEGACY_PORT` (`tts_webui/gradio/openai_api_endpoints.py`). Decisions 2 and 3 were applied as recommended: the legacy server stays as the fallback, and without a key the listener binds to 127.0.0.1. Checked live: Start, Stop and Restart with Gradio stopped; with Gradio up, models, voices and a speech request through the Go listener. A listener in the launcher process on the configured host/port: auth (Bearer, no
   `?api_key=`), CORS, `GET /v1/audio/models`, `/voices`. The Python server, when started, moves to an internal loopback
   port and the listener forwards what it does not know (so nothing regresses). Start/stop/auto-start become Go;
   the page's Start no longer needs Gradio unless a legacy model is requested.
   Done when: the page starts the API with Gradio stopped, and a request for a legacy model still works with Gradio up.
2. **Registry and forwarding. Done (2026-11-28).** `openaiapi/registry.go` and `routes.go`: the harness's register routes (a local program may register without the key, anyone else needs it), speech and voices forwarded to the registered engine (streamed, the engine's key instead of the client's), models merged from the Python server, the startable engines and the registered ones. An unregistered model whose catalog entry has `openai_model` starts its engine with `OPENAI_PROXY_HOST` set (`launcher/openai_api.go`) and waits for it to register. Checked live with Gradio stopped, using the real harness (`setup_oai_server`) as a stand-in engine: it registered with a key set, its audio came back as a valid WAV, a killed engine was dropped on the next request, and an engine that is not installed answers a clear 503. **Not checked:** a real engine (MMS is not installed here), so the on-demand start and the engine's own registration are covered by unit tests with fakes only. Known limits: an engine started from its own page before the API was running is not registered and has to be stopped and started again (the request says so); a voices request starts the engine too; registrations are in memory. Go implements `POST/GET/DELETE /tts_webui/proxy/register` with the harness's
   request shape, forwards `/v1/audio/speech` (streaming passed through unbuffered) and `/voices/{model}` to the
   registered URL. A catalog field (`openai_model` in `extensions.json`) maps a model name to its package so a request
   for a stopped engine starts it, waits for its registration (bounded; 503 with a clear message after that) and forwards.
   Done when: MMS (already harness-ready) answers through the Go listener with Gradio stopped.
3. **Engine adapters, one at a time.** *(Findings 2026-11-28, read from the code and GitHub, before any of this was built:)*
   - Only MMS wires registration into engine start: `mms/main.py` calls `openai_api_adapter.register()`, which uses the harness when `OPENAI_PROXY_HOST` is set. The Kokoro engine package (0.3.1, repo last pushed 2025-10-31) has no registrar, and neither do chatterbox, styletts2, vall-e-x, f5-tts or higgs_v2.
   - A Kokoro registrar does exist, **outside the engine**: `examples/kokoro_server.py` and `tests/smoke_test_harness_kokoro.py` in the OpenAI extension's repo. It runs Kokoro in the same process as the harness and registers the model `my-proxied-kokoro`. It is a reference script started by hand, not something the core starts, and not under the name `kokoro`.
   - The adapters that serve `kokoro`, `chatterbox` and the rest today are in that repo's `services/adapters.py`, and they import the engine **into the Gradio host process** (`from tts_webui_extension.kokoro.main import tts`). That is the part that cannot work for an own-venv engine.
   - The harness package is not in the engines' venvs (the Kokoro venv holds `kokoro` only), so even with an adapter, `from ...openai_tts_api.harness import setup_oai_server` fails there.
   - The installed copy of the extension in the main env is 1.5.0, the same version number as GitHub's HEAD, but HEAD is hours ahead (format conversion through the core, one generation at a time per model, preset and f5-tts fixes). The dev env runs the older code until it is reinstalled.
   - Every engine process runs `python -m tts_webui.extensions_loader.proxy_harness` from this repo's root (`extprocs.go`, `harnessArgs`), so this repo's code is the entry of every engine.
   - **Result of the first attempt (2026-11-28): the engine-repo way, for Kokoro.** Patches in `engine-patches/`, **pushed to the engines' `main` the same day** (see its README for the order, what was checked and what is still open: the harness release, MMS): the harness binds loopback and registers with the key it enforces (without this, MMS today serves unauthenticated speech on every interface), and Kokoro gets MMS's `register()`. Real Kokoro and real MMS code, run as engine processes against the Go listener, registered and returned real audio. The core's own start of an engine (`extprocs`) and a uv install are not checked yet.
   - Found while testing: a killed engine stayed in the model list until a request failed (fixed: lists drop engines that no longer accept connections); both paths write float32 WAV, as the old in-process path did.
   - **So there are two ways, and the second is the better fit:** (a) an `openai_api_adapter.py` per engine in the engine's own repo, plus the harness as a dependency of each engine (changes in several outside repos); (b) the registrar lives here: `proxy_harness.py` (and the shim harness), when `OPENAI_PROXY_HOST` is set and the extension has no adapter of its own, loads an adapter for that package from this repo and starts a small vendored copy of the harness server (speech and voices, a few hundred lines; fastapi and uvicorn come in through Gradio today). The engine repos stay untouched and each adapter is written once, next to the core. MMS keeps its own. For each engine a small `openai_api_adapter.py` like MMS's, in the engine's repo
   (or a shim the engine venv loads): kokoro, chatterbox (with its streaming adapter), vall-e-x, styletts2, f5-tts,
   higgs_v2. Order by use: kokoro, chatterbox first.
   Done per engine when: `openai` Python client generates audio against the Go listener with Gradio stopped, on the
   integration install.
4. **Presets in Go.** `global_preset`: resolve the preset from the file Go already owns (model, params, voice) and forward
   to that model. `rvc_params` (post-processing through the RVC engine) is refused with a 501 saying so until the RVC
   engine has an adapter.
5. **Remove the Python server.** Drop the `activate_api` and reload endpoints, `prestart_openai_api_server()`, and the
   in-process adapters; the extension is no longer a host extension (or stays only for Whisper until that moves).
   `auto_start` and `AUTO_ACTIVATE_OPENAI_API=1` are read by Go.

## Behaviour to fix on the way (they exist today)

- `response_format`: **done in Go (2026-11-28).** The listener asks the engine for WAV and converts the WAV that
  comes back with `core/internal/audioenc`: flac, Opus (Ogg) and pcm in Go, mp3 and aac by running the uv platform's
  ffmpeg as a separate process (D23). Streaming requests stay WAV, and without an ffmpeg an mp3 or aac request is
  answered as WAV with `audio/wav` (the Python server, now also honest about it, did the same). The Python server
  still converts for itself only when it runs without this listener.
- `/v1/models` and `/v1/models/{id}` (the OpenAI list Open WebUI checks) are answered by Go, so they work with Gradio down.
- Behaviour fixes made in the Python server on 2026-11-28 that phases 3 to 5 must keep when those adapters move: the
  model id `kokoro` maps to `hexgrad/Kokoro-82M`; `f5-tts` maps the request onto `infer_decorated` (voice is the
  reference clip, `params.ref_text`); a preset's own `params.voice` goes to the engine, not the preset's name; chatterbox
  presets take `audio_prompt_path` and `language_id`; `stream` defaults to false.
- A streaming model whose engine fails answers 200 with an empty body; Go should answer 502 with the engine's error.
- Default exposure: host `0.0.0.0` and no key means anyone on the network can use the GPU (SECURITY-NOTES rule 4).
- CORS allows `*` with credentials; the `?api_key=` query parameter ends up in logs.

## Risks and unknowns

- Engine start time (torch) is longer than a client's patience: the first request may need a 503-and-retry or a long wait.
- The harness defaults the engine's server port to `GRADIO_SERVER_PORT + 2000`; check that engines started by `extprocs` get
  distinct values, or pass the port explicitly.
- Registration is ephemeral: after a Go restart the registry is empty until engines re-register; on-demand start covers
  stopped engines, but a running engine that registered with the old process must re-register (or Go must ask it to).
- Engine repos are separate projects: phase 3 is several small changes outside this repository.
- Whisper transcriptions stay on the legacy path until Whisper has its own process.

## Decisions needed

1. **Decided (Rob, 2026-11-28): the harness.** Engines serve OpenAI themselves and register with Go. The alternative was
   Go calling the engines' existing Gradio endpoints (no engine changes, but a positional parameter list per engine to keep in
   step with its UI).
2. Keep the legacy Python server as a fallback behind the Go listener during phases 1 to 4, or cut over per model.
   Recommendation: keep it until phase 5.
3. Default exposure: bind to 127.0.0.1 unless a key is set (and say so on the page).
4. Whisper: out of scope for this plan, or in?
