# MCP server (spec)

Written 2026-11-26. Replaces the Python stub in PR #597 (a stdio JSON-RPC placeholder whose tools returned canned
text). **Status: v1 built (`core/internal/mcp`, `tts-webui mcp`), unit-tested and smoke-tested against a fake backend; not run against a real engine.** Anything not run is marked *(not run)*.

## Goal

Let an MCP client (an agent, Claude Desktop, an IDE) turn text into speech with the engines this app already runs,
and nothing more. The server is a thin adapter: it holds no engine logic and no files of its own.

## Decisions

| # | Decision | Why |
|---|---|---|
| M1 | Written in **Go**, in the core module, as `core/internal/mcp`, started by `tts-webui mcp`. | The core is pure Go (D1) and already owns launch, supervision and the Host/Origin rules (D9). No Python process is needed to answer. |
| M2 | Built on the official SDK `github.com/modelcontextprotocol/go-sdk` (pinned, v1.8.0, Go 1.25+). | Version negotiation, notifications and error codes come right. The PR hand-rolled them and got several wrong. |
| M3 | **The backend is the OpenAI-compatible speech API** (`POST {base}/audio/speech`, `GET {base}/models`), default base `http://127.0.0.1:7778/v1` (the `openai_tts_api` extension). | It is the one stable, engine-neutral HTTP surface that exists today. The control API (token-guarded, process-starting) is deliberately **not** exposed to MCP. |
| M4 | **stdio is the default transport.** Streamable HTTP is opt-in with `--http ADDR`. | Desktop clients launch stdio servers, and stdio opens no port. |
| M5 | HTTP mode: loopback bind only, `Host` and `Origin` checked, `Authorization: Bearer` required. | A local MCP server is a DNS-rebinding and CSRF target; D9 applies. See Security. |
| M6 | **Tools only.** No resources, no prompts, no skills in v1. | They would be placeholders. Add one only when it carries real data. |

## Tools (v1)

| Tool | Input | Result |
|---|---|---|
| `list_models` | none | Text: the model ids the backend lists (`GET /models`). |
| `generate_speech` | `text` (required), `model`, `voice`, `speed` | One `audio` content block (WAV, base64, `audio/wav`) plus a one-line text note (bytes, duration if known). |

Rules for both:

- Inputs are plain values. **No file paths, no URLs.** The backend address is set by flag or environment only, never by
  a tool argument, so a model cannot make the server fetch an arbitrary address or read an arbitrary file.
- `text` is capped (default 5,000 characters). The answer is capped (default 20 MiB). Over the cap is an error result
  (`isError: true`), not a crash.
- Backend failures (unreachable, non-200, not a WAV) come back as `isError` results with a short message that never
  contains a key or header.
- The tool call honours the client's cancellation: the HTTP request to the backend is cancelled with its context.

## Configuration

| Flag | Environment | Default |
|---|---|---|
| `--backend URL` | `TTS_MCP_BACKEND` | `http://127.0.0.1:7778/v1` |
| `--http ADDR` | | off (stdio) |
| `--token-env NAME` | | `TTS_MCP_TOKEN` (HTTP mode only) |

The backend URL must be `http` or `https`; it is validated once at start. A bearer token for an upstream is out of
scope for the `tts-webui mcp` command (the local extension has none by default). The Assistant tab ([ASSISTANT.md](ASSISTANT.md))
runs this server in process and passes the TTS API's own key through `Backend.WithKey`; it is set by the host, never by a tool.

## Security

- stdio: no listener, no auth needed; the parent process is the trust boundary.
- HTTP: refuses to start unless `ADDR` is a loopback address and a token is set (no token, no listener). The token is a
  secret the user chooses (at least 16 characters), compared in constant time. It is **separate from the per-run
  control token** and opens only `/mcp`.
- The SDK rejects a non-loopback `Host` on a loopback listener (DNS rebinding) and the standard library's
  `http.CrossOriginProtection` rejects a cross-origin browser request with 403 (the spec's Streamable HTTP rule). Requests without `Origin` (non-browser clients) pass this check and still need the
  token.
- No LAN mode in v1. Remote use goes through the user's own tunnel or reverse proxy, which is their decision.
- The server never logs request text or tokens.

## Non-goals (v1)

Chat, voice cloning and uploads (transcription was added later: M13 `transcribe_audio`, and `asr` in the capability tools), history/outputs resources, job queues and progress, OAuth, mounting on
port 3000 or `/mcp` on the React UI listener, Python-side tools. Each of these needs its own design; the first two
that are likely wanted are `transcribe` and an `outputs` resource.

## Tests

`core/internal/mcp/mcp_test.go`, with `httptest` standing in for the backend and the SDK's in-memory transports for the
protocol: tool listing, `list_models`, a successful `generate_speech` (request body checked), empty and oversize text,
a non-WAV answer, a backend 500, an oversize answer, backend down, cancellation reaching the backend, backend URL
validation, the loopback and token checks, and over HTTP: no token (401), wrong token (401), foreign `Origin` (403),
rebound `Host` (403). `go test -race` passes.

Smoke run of the built binary on 2026-11-26 against a fake OpenAI server: stdio `initialize`, `tools/list`,
`tools/call list_models` and `generate_speech` answered correctly; HTTP mode answered 401 without the token, 200 with
it, 403 for a foreign `Origin`; `--http 0.0.0.0:...` and a missing token were refused with exit 1.
**Not run against a real engine** (nothing was listening on 7778 here) and **not run with a real MCP client** (Claude
Desktop, an IDE).

## Open questions

1. Is the `openai_tts_api` extension's `/v1/models` and `response_format: wav` behaviour the same as the platform
   client assumes? (`core/internal/platform/openai` sends `wav`.) *(not run)*
2. Should a later version call the core's engine router directly instead of the OpenAI extension, so MCP works for
   engines that have no OpenAI wrapper? That needs a stable, token-free internal call path (D9) and is not decided.
3. Where does the HTTP token live for non-env use (settings file)? Deferred.

## Capabilities (v2, built 2026-12-07): sound effects, music and every installed model behind three tools

**Problem.** The app can make speech, sound effects and music with dozens of models on several engines (audio.cpp today; Python
extensions and ONNX later), and the list changes whenever the user installs one. A tool per model would put hundreds of schemas in
the model's context, and the tool list would change with every install. Models would also be called with guessed parameters.

**Answer: three fixed tools and a catalog read in steps.** The tool list never grows. What exists is found, then described, then run,
and every answer is small and capped.

| Tool | Input | Result (cap) |
|---|---|---|
| `list_capabilities` | `kind?` (`tts`, `sfx`, `music`), `query?` (every word must match id, name, family or summary), `include_not_installed?`, `limit?` (20, at most 50), `offset?` | One line per capability: `id \| kind \| engine \| state \| summary`, a count per kind, the next `offset`, and how many matches are not installed (4,000 characters) |
| `describe_capability` | `id` | One block: prompt limit, voices, **every parameter with type, range, default, required**, licence and commercial use, size (3,500 characters) |
| `run_capability` | `id`, `prompt`, `voice?`, `params?` | A WAV clip and a one-line note. The call is checked against what `describe_capability` shows before the engine sees it |

Typical use: `list_capabilities {kind:"sfx"}` finds `audiocpp:stable_audio_3_small_sfx_q8_0`; `describe_capability` shows
`duration_sec (float, 1..47, default 6)`; `run_capability {id, prompt:"rain on a tin roof", params:{duration_sec:4}}` returns the clip.

| # | Decision | Why |
|---|---|---|
| M7 | **Ids are `<provider>:<id>`**, one provider per source of models (`audiocpp`, `onnx`, `ext`, `speech-api`). The generic layer (`core/internal/mcp/capability.go`) knows no engine: a `Provider` has `List`, `Describe`, `Run`. | A new engine is one provider, not a new tool or a change to the model's instructions. |
| M8 | **The parameter vocabulary is the audio.cpp spec's:** `int`, `float`, `bool`, `string`, `enum`, with `min`, `max`, `default`, `required`. Unknown names, wrong types, values out of range and missing required parameters are refused in the generic layer with a message that names the parameter and what is allowed. | The first error is then useful to a model, and every engine gets the same checks. The engine checks again. |
| M9 | **Installed models only by default.** Models that are not installed are counted ("N matching models are not installed") and listed only with `include_not_installed`. `run_capability` refuses one, saying the user installs it in the app. **No install tool.** | Installing is a multi-GB download, so it stays the user's decision (M3 keeps the control API's process-starting routes out of MCP). The default list is short and changes by itself as models are installed. |
| M10 | **Speech to text is kind `asr`:** `run_capability` takes `audio`, the NAME of a clip the host holds (`mcp.Clips`: the Assistant's clips and the Outputs history, `react_ui_backend/mcp_clips.go`), and answers text. `describe_capability` lists the newest names. Voice conversion and separation are still not offered. | A tool argument carries no clip and no path. |
| M13 | **`transcribe_audio` is the speech-to-text tool of the speech-API server** (`tts-webui mcp`): the audio is sent base64 in the call (at most 25 MB) to `POST /v1/audio/transcriptions`. The Assistant does not allow it. | That server has no clip store and no control token (M3); a client that holds a file can send it. |
| M11 | **One provider failing does not hide the others:** the list names it ("audiocpp is unavailable: ...") and goes on. | The core can be down while the speech API answers, or the reverse. |
| M12 | **audio.cpp audio comes back inline, not saved:** `POST /api/audiocpp/speech` takes `"inline": true` and answers `{audio: base64 WAV, seconds, model, voice}` with nothing written to `outputs/`. | Saving to the Outputs history is the user's choice (ASSISTANT.md A9); the host decides, as it does for `generate_speech`. |

**Where it is wired.** `mcp.NewWith(backend, mcp.Options{Providers: ...})`. With no providers it is the old server (two tools).
The Assistant builds it with `PagesProvider(enginePages{...})` and `AudioCPPProvider(coreControl{core})` (`core/react_ui_backend/mcp_control.go`, the router's own client that holds the
control token) and its allowlist has the three new names; `clipInfoOf` reads a `run_capability` call (prompt, id, `speed`) for History entries, and the
system prompt carries one bullet about the three steps. `SpeechAPIProvider(backend)` offers the speech API's models the same way; the Assistant does not use
it (its two speech tools already cover them), `tts-webui mcp` does not use either yet.

**Size, measured by tests with 600 fake models:** the tool list is byte-identical to the one with 3 models (2,033 bytes of schema), the default
list is one screen, a page of 50 not installed models stays near the 4,000 character cap (the list cuts itself and says so), and the engine sees no request that was refused first.

**Tests** (`core/internal/mcp/capability_test.go`, `provider_pages_test.go`, `core/react_ui_backend/mcp_pages_test.go` with the stub engine, `core/internal/assistant/capability_toolbox_test.go`, `core/internal/platform/audiocpp/handler_inline_test.go`):
fakes only, **no engine ran and no audio was generated.** Not run: a real model through `run_capability`, a real MCP client, the Assistant page with a real LLM
calling the three tools (how reliably weak local models follow list, describe, run is open).

### Python extensions (`ext:<page id>`, added 2026-12-07)

An installed extension that brings a page (EXT-PAGES.md) is a capability. Nothing is written per engine (`core/internal/mcp/provider_pages.go`,
host side `core/react_ui_backend/mcp_pages.go`):

| # | Decision | Why |
|---|---|---|
| M13 | **The page is the description.** Parameters are the page's bound controls (`Slider` with its min and max, `Toggle`, `Radio`/`Select` with their choices, text boxes, `SeedInput`), defaults are its `state`, the prompt is its `text`, `prompt` or `tags` box. A page with no text prompt (a converter) is not offered. | One description for people and models; an engine update updates both. |
| M14 | **A run is the page's own Generate:** the whole `state` with the chosen values, minus the record's `omit`, through the same `/api/gradio/<name>` mapping, called in process; the engine is started if needed. The audio is the `audio` file of the history item the page would file, read **only from that engine** (an address elsewhere is refused; no redirects; 20 MiB). | No second request format and no per-engine result code. |
| M15 | **No file or secret arguments through a page either:** file inputs and choices the page loads at run time (Bark voice files, say) are not parameters; the page's default is used, and `describe_capability` says which. | A free text there can name a file on the computer. |
| M16 | **Kind** is `tts` for a page filed under Text-to-Speech and `audio` otherwise; a search for `sfx` or `music` includes `audio`. A model inside an engine (AudioGen inside MusicGen) is found by `query`. | A page does not say whether it makes effects or music. |

**What it finds on the development machine** (read-only check, no engine started): 12 pages: six that make sound effects or music (ACE-Step,
Magnet, MusicGen with AudioGen, MMAudio, TangoFlux, Stable Audio) and six speech engines. TangoFlux, MMAudio and Stable Audio were added on 2026-12-08:

- **MMAudio** got a page (`engine-repos/tts_webui_extension.mmaudio/.../mmaudio/ui/`), the `/api/gradio/mmaudio_generate` mapping and its allowlist entry.
- **TangoFlux** already had a page; its package was not in its environment. The catalog's `requirements` is now the local folder (the GitHub repository it named does not exist).
- **Stable Audio** already had a page; its install was editable, from a folder outside the app, where the app does not look. Its record now omits the model-loading and
  download fields (`model`, `half`, `repo`, `token`, `refresh`), which the engine refuses: by code reading, the page's own Generate failed the same way.
- All three were installed into their environments as normal installs (`uv pip install --no-deps <folder>`): **a later edit in those folders needs a reinstall.**
- Each page's fields match what its engine's API accepts (checked by building the interface offline; nothing was generated).
- **Stable Audio runs only a loaded model** (it has a `load_model` call); the tools cannot load one, `describe_capability` says so, and a failed run suggests it.

**The first run of a model may download several GB** (the engines do that themselves, unlike audio.cpp where the app installs). The tools cannot know what is cached,
so `describe_capability` tells the model to warn the user. If that is not enough, the Assistant needs a confirmation step before `run_capability` on an `ext:` id.

**Next, in order of value**
1. A real run through `run_capability` for each engine, and loading a model for the engines that need one (Stable Audio).
2. ~~ONNX as a provider~~ Done 2026-12-09, speech models only (`provider_onnx.go`: `POST /api/onnx/speech` with `inline`; models that need a reference clip are left out). Not run with a real model.
3. The other audio input kinds (vc, sep), and a way for the user to attach a recording to the Assistant (today it can transcribe only clips the app already holds, M10).
4. `tts-webui mcp` (stdio and HTTP) with the capability tools: it needs the control API's token, which M3 keeps out; decide first whether the standalone server may hold it.
5. Capability resources (`resources/templates`) for clients that prefer them to tools; add only if a client asks (M6).

### Over the network

**Not reachable from the LAN today.** `tts-webui mcp --http` refuses any address that is not loopback (M5), and the Assistant, where the capability tools are
wired, answers only this computer (ASSISTANT.md). From another machine, an SSH tunnel to the loopback port works
(`ssh -L 7779:127.0.0.1:7779 user@host`, then the client uses `http://127.0.0.1:7779` with the bearer token), but that server has only the two speech tools until
item 4 above is done. A LAN mode would need its own decision: TLS or a trusted network, the token, an allowed `Host` list, and which tools a remote caller gets.

## Gaps (audit 2026-12-10)

Read from the code, not from a run. Done in this pass, then what is left and why.

**Done**

| Gap | Change |
|---|---|
| Every tool lacked annotations, so an MCP client applied the protocol default (destructive, open world) and asked the user before each call. | `progress.go`: the read-only tools say read-only and closed-world; `generate_speech` and `run_capability` say non-destructive and closed-world. `TestToolsCarryHints`. |
| A model run takes minutes (a CPU; an engine's first download) and most clients drop a call after about 60 s unless the server reports progress. | `heartbeat`: when the caller sent a progress token, `generate_speech`, `transcribe_audio` and `run_capability` send `notifications/progress` every 10 s (elapsed seconds, no total: the engines report none) and stop before the answer. Nothing is sent to a caller that did not ask. `TestRunCapabilitySendsProgressWhileItRuns`, `TestNoProgressWithoutAToken`. |
| `core/README.md` said "two tools"; the non-goals listed transcription, which exists. | Corrected. |

**Open, in order of value**

1. ~~External clients cannot reach the capability tools.~~ **Built 2026-12-10, option (a):** see "MCP server in the app" below.
2. **No real run.** Nothing here ran an engine or a real MCP client (unchanged from above). The heartbeat is tested against a fake provider only.
3. **Audio in, audio out: voice conversion (`vc`) and separation (`sep`) are not offered** (`provider_audiocpp.go` `offered()`); `sep` returns several stems, which one WAV result cannot carry. Voice cloning needs a reference clip (`Clone` models say so).
4. **No cap on concurrent runs in the generic layer.** audio.cpp answers busy for a second run; what a Python engine does with two at once was not checked. A model that fires several `run_capability` calls at once is limited only by the engine.
5. **No resources or prompts** (M6): history/outputs as a resource is the likely first one.

## MCP server in the app (built 2026-12-10)

Settings, section **MCP server** (`frontend/src/components/settings/McpServerSettings.tsx`); routes `core/react_ui_backend/core_mcp_server.go`
(`/api/go-data/mcp-server`, claim `core-mcp-server`); the HTTP layer `core/internal/mcp/http.go`. It is the Assistant's server (`buildAppMCP`, shared
with the Assistant) over Streamable HTTP at `http://127.0.0.1:<port>/mcp` (default port 7779), so an external client gets `list_models`, `generate_speech`,
`transcribe_audio` and the three capability tools: audio.cpp, ONNX and Python-extension models, sound effects and music included.

| # | Decision | Why |
|---|---|---|
| M17 | **Off by default.** It starts only on the user's *Start*, or at app start when *Start with the app* is on, and **never without a token**. | An open port that makes the machine run models is a decision, not a default. |
| M18 | **127.0.0.1 only, no host setting.** The port is the only address setting. | M5 stands. A LAN or remote caller uses the user's own tunnel. |
| M19 | **The token is made by the app** (256 random bits, `ttsmcp_...`), **shown once**, and only its SHA-256 is saved (`mcp_server.token_sha256` in config.json). Replacing it ends the old one on its next request; revoking it removes it and stops the listener. | A copy of config.json or a backup opens nothing. The user does not choose a weak one. A lost token is replaced, not read back. |
| M20 | **Every route that changes anything is Privileged** (the control port; the normal port refuses it, like the server settings), answers only a client on this computer (`thisMachine`), and needs `Content-Type: application/json`. Only `GET` status is open on the normal port. | A LAN device, a web page or a script of an add-on module on the normal port cannot start the listener, make a token or read one. |
| M21 | **The control token stays in the process.** The tools reach the control API through `coreControl`; no argument names an address, a path or a token. | Same as the Assistant (M3, M12). |
| M22 | **Remote callers get no clip store.** Speech to text is not offered by `list_capabilities` (no clips to name), and `transcribe_audio` takes audio the caller sends. The Assistant's clips and the Outputs history stay closed. | The history holds the user's own recordings. |
| M24 | **Token changes are serialized and a new token restarts the listener.** One lock covers every read-change-save of the settings and every start; replacing the token stops and starts the listener, which ends the sessions the old token opened. | Found in review: a start that had read the settings earlier could bring back a replaced or revoked token. |
| M25 | **A remote caller gets redacted errors and no path-like text.** `Options.Redact` turns file paths and addresses in tool errors into `<path>` / `<address>`; a free-text parameter that is a path, a drive, a UNC path, a `..` step or a URL is refused (for every caller). | Engine and control-API errors carry local paths; an engine that reads a file named by a text box would let the caller pick the file. |
| M23 | **The listener follows the control API.** One runner per `Core`; when the control API goes away (app stop or restart) the listener stops, and it comes back at the next start if *Start with the app* is on. | No listener left over from an earlier run, no stale token path. |

Limits: 40 MB request (a 25 MB audio file as base64; read only after the token is checked), at most 2 requests with a body over 1 MB at once, 16 POSTs at once (a client's standing GET stream
does not count), 32 new sessions per 30 minutes, sessions closed after 30 minutes without a request, a 10 s header timeout. The server of a session is built once, when the session opens (the SDK asks for a server on every request). A foreign `Origin` is refused (403), a rebound `Host` is refused (403), anything but `/mcp` is 404.

Tested with `httptest` and a real MCP client over HTTP (`core_mcp_server_test.go`, `http_test.go`): off at start, no token no start, the token never in the saved
settings or any answer, start/stop/revoke/rotate, 401 for no or wrong token, 403 for origin and host, a forwarded (non-local) request refused on every route,
tools listed and one run through `run_capability` (stub audio.cpp), speech to text not offered, auto start with and without a token, the listener ending with
the core, port in use. **Not run:** a real engine, a real client (Claude Desktop, an IDE), a browser through the Settings window.

Review (an independent Opus pass, 2026-12-10): no auth bypass found; fixed the token-resurrection race, the missing caps, GET streams holding a slot, error text with paths,
the missing proxy headers in `thisMachine`, the unprivileged routes, the status URL after a port change, a case-sensitive `Bearer`. **Left, on purpose:** a token holder can
still name a model the engines then download (a multi-GB fetch fills a disk): this is a capability of the tools, not of the listener, and the fix (installed models only for `model`
strings) needs its own decision. Brute force of a 256-bit token is not rate-limited because it cannot succeed.

Not done: `tts-webui mcp` (stdio and HTTP) still has the three speech tools only, and a LAN mode (TLS or a trusted network, an allowed `Host` list, which tools a remote caller gets) is still undesigned.
