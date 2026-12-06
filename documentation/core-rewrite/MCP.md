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

Transcription, chat, voice cloning and uploads, history/outputs resources, job queues and progress, OAuth, mounting on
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
| M7 | **Ids are `<provider>:<id>`**, one provider per source of models (`audiocpp`, `speech-api`; later `ext`, `onnx`). The generic layer (`core/internal/mcp/capability.go`) knows no engine: a `Provider` has `List`, `Describe`, `Run`. | A new engine is one provider, not a new tool or a change to the model's instructions. |
| M8 | **The parameter vocabulary is the audio.cpp spec's:** `int`, `float`, `bool`, `string`, `enum`, with `min`, `max`, `default`, `required`. Unknown names, wrong types, values out of range and missing required parameters are refused in the generic layer with a message that names the parameter and what is allowed. | The first error is then useful to a model, and every engine gets the same checks. The engine checks again. |
| M9 | **Installed models only by default.** Models that are not installed are counted ("N matching models are not installed") and listed only with `include_not_installed`. `run_capability` refuses one, saying the user installs it in the app. **No install tool.** | Installing is a multi-GB download, so it stays the user's decision (M3 keeps the control API's process-starting routes out of MCP). The default list is short and changes by itself as models are installed. |
| M10 | **Kinds that take audio (voice conversion, separation, transcription) are not offered yet.** `describe_capability` on one says so. | A tool argument cannot carry a clip. They need clip ids from the host's clip store; that is the next design, not a field to add now. |
| M11 | **One provider failing does not hide the others:** the list names it ("audiocpp is unavailable: ...") and goes on. | The core can be down while the speech API answers, or the reverse. |
| M12 | **audio.cpp audio comes back inline, not saved:** `POST /api/audiocpp/speech` takes `"inline": true` and answers `{audio: base64 WAV, seconds, model, voice}` with nothing written to `outputs/`. | Saving to the Outputs history is the user's choice (ASSISTANT.md A9); the host decides, as it does for `generate_speech`. |

**Where it is wired.** `mcp.NewWith(backend, mcp.Options{Providers: ...})`. With no providers it is the old server (two tools).
The Assistant builds it with `AudioCPPProvider(coreControl{core})` (`core/react_ui_backend/mcp_control.go`, the router's own client that holds the
control token) and its allowlist has the three new names; `clipInfoOf` reads a `run_capability` call (prompt, id, `speed`) for History entries, and the
system prompt carries one bullet about the three steps. `SpeechAPIProvider(backend)` offers the speech API's models the same way; the Assistant does not use
it (its two speech tools already cover them), `tts-webui mcp` does not use either yet.

**Size, measured by tests with 600 fake models:** the tool list is byte-identical to the one with 3 models (2,033 bytes of schema), the default
list is one screen, a page of 50 not installed models stays near the 4,000 character cap (the list cuts itself and says so), and the engine sees no request that was refused first.

**Tests** (`core/internal/mcp/capability_test.go`, `core/internal/assistant/capability_toolbox_test.go`, `core/internal/platform/audiocpp/handler_inline_test.go`):
fakes only, **no engine ran and no audio was generated.** Not run: a real model through `run_capability`, a real MCP client, the Assistant page with a real LLM
calling the three tools (how reliably weak local models follow list, describe, run is open).

**Next, in order of value**
1. Python extensions as a provider (`ext`): the parameter list can come from the extension's `ui/page.json` (the bound controls with their min, max, options and `state`
   defaults) and the call from the record's `ext.generate` URL. What is missing is a **result contract**: `/api/gradio/<name>` answers in each engine's own shape
   (`gradio_engines.go`), so a provider needs the audio's place in the answer, declared once per extension (a field in `extension.json`), not guessed. TangoFlux, MMAudio,
   Stable Audio Open and AudioGen are the first four users.
2. ONNX as a provider (TTS only today: `POST /api/onnx/speech`).
3. Audio input kinds (vc, sep, asr): clip ids from the host's store as `audio` arguments, and a `get_clip`-style handoff between runs (M10).
4. `tts-webui mcp` (stdio and HTTP) with the capability tools: it needs the control API's token, which M3 keeps out; decide first whether the standalone server may hold it.
5. Capability resources (`resources/templates`) for clients that prefer them to tools; add only if a client asks (M6).
