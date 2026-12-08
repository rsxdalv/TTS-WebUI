# Assistant tab

Written 2026-11-28. A chat with an LLM that works with this app's own MCP server and runs inside the UI, as a
top-level tab beside Pipeline and Chains (`/assistant`). It is the Go port of the chat route of `apps/assistant` in
`food.iecava.net` (private repo, Next.js + Vercel AI SDK). **Status: built and tested with scripted models (and the
built-in Demo mirror) and a fake TTS API; not run against a real Anthropic or OpenAI-compatible endpoint, and not run
with a real TTS engine.** Anything not run is marked *(not run)*. For the state of the work and how to carry on, see
[Continuing](#continuing-state-trying-it-checking-it) at the end.

## What it does

- The user types; the model may call the MCP tools (`list_models`, `generate_speech`, see [MCP.md](MCP.md)), up to a
  step limit; the answer streams back. Generated clips play in the chat (player, download link and a "Save to
  history" button). The chat fills the page.
- Two API types, **OpenAI-compatible first (the default)** and **Anthropic-compatible**. OpenAI-compatible is Chat
  Completions: OpenAI, OpenRouter, LM Studio, Ollama, llama.cpp, vLLM. Anthropic-compatible is the Messages API at
  `<address>/v1/messages`: Claude, or another server that speaks it. Each type has its own address, model and key, so
  switching does not lose the other's. The **presets** (OpenAI, OpenRouter, LM Studio, Ollama, Anthropic) only fill the
  address field of the settings page; the server knows no presets. Plain `net/http`, no new dependency (D-rule: pure
  Go, third-party deps need a decision).
- A third type, **Demo (mirror)**, is no model: it needs no key, address or network and answers by repeating the
  message back (quoted, with its mirror image), streamed word by word. `/speak some words` calls the real
  `generate_speech` tool, `/models` calls `list_models`, and with "model names new chats" on it names each chat after the
  first words of its message. It is there to try the page (list of chats, streaming, tool cards, clips, titles) before a
  model is set up, and for tests (`assistant.Demo`).
- **Chats** are the entries under "Assistant" in the sidebar (and in the search palette), newest first; `/assistant` is
  a new chat, `/assistant/<id>` a saved one. A chat gets its title from its first message and can be renamed or
  deleted in the page's toolbar.
- Settings are in the **Settings window, section Assistant** (the page's Settings button opens it): provider, model,
  endpoint, keys (write only), step limit, "Save every clip to the Outputs history", and a "Test connection" button that
  lists the endpoint's models. A change applies to the next message, no restart.

## Where things are

| Piece | Where |
|---|---|
| Loop, providers, MCP toolbox, stream encoder | `core/internal/assistant` |
| HTTP routes and settings | `core/react_ui_backend/core_assistant.go` (claim `core-assistant`) |
| Page, chat, chat store, tool cards, clip player | `frontend/src/pages/assistant`, `frontend/src/components/assistant` (`chats.ts` is the store; the sidebar entries are made in `Header.tsx`, `withAssistantChats`) |
| Settings section | `frontend/src/components/settings/AssistantSettings.tsx` (entry in `SettingsDialog.tsx`) |
| Optional bearer key of the TTS API in the MCP backend | `core/internal/mcp/backend.go` (`WithKey`) |

Routes (all `/api/go-data/assistant/...`, **this machine only**, like the OpenAI TTS API settings):
`GET|PUT settings`, `POST test`, `POST chat` (SSE), `GET audio/{id}`, `POST audio/{id}/save` (copy a clip into the
Outputs history).

## Decisions

| # | Decision | Why |
|---|---|---|
| A1 | The loop runs in **Go**, in the router's process; the MCP server is connected through the SDK's **in-memory transport**. | No Node process, no port, no token. The static frontend has no server of its own. |
| A2 | The route speaks the **AI SDK UI message stream** (v1). The page has a small client of its own for it. | The AI SDK's `useChat` and the AI Elements components can replace the page's client later without a server change. |
| A3 | **Audio never goes to the model.** The toolbox saves each clip under `data/assistant/audio/` and the model reads a one-line note with the clip id; the browser gets the clip's URL. | A WAV is up to 20 MiB of base64: it would fill the context and cost money. |
| A4 | **Tool allowlist** (`assistant.AllowedTools`): a tool the MCP server gains later is off for the assistant until listed. | Same rule as `lib/tool-policy.ts` in apps/assistant. |
| A5 | Loop rules from apps/assistant: a step cap (default 8, at most 20), the **last step has no tools** and carries a "write the answer now" note, tool output is capped at 12,000 characters, a refusal shows a plain message. | Without the last-step rule a long investigation ends with no answer. |
| A6 | Chats are **kept in the browser** (localStorage, up to 60 chats of 200 messages, `chats.ts`; the single chat of the first version is imported as the first entry); the server keeps nothing. Unfinished tool calls are dropped when the history is sent back. | No database in this app for it; a dangling tool call makes the APIs refuse the request. |
| A7 | Keys are saved in `config.json`, section `assistant`, through the core (`/api/config/replace-section`), like the OpenAI TTS API's key. **Write only**: no response carries a key. | Same pattern and same trust as the existing key. |
| A8 | The env names are `TTS_ASSISTANT_ANTHROPIC_KEY` and `TTS_ASSISTANT_OPENAI_KEY` and win over the saved keys. **`OPENAI_API_KEY` is never used.** | That variable protects the local TTS server; it must never be sent to a remote LLM. |
| A9 | **Saving to the Outputs history is the user's choice.** A "Save to history" button on every clip, and a setting that saves every clip as it is made. Both write `outputs/<date>__assistant__<text>/<same>.{wav,json,png}` (the layout the History page reads, through `openai.SaveClipFields`); the entry's model type is `assistant_mcp_tts` and records the text, model and voice of the call. The audio is read from the clip store, never from the request. | Most clips are throwaways while trying prompts; the history should only get the ones that are kept. |
| A10 | **The model names a chat inside its first answer, with a tool call: no extra request.** Option "Let the model name new chats" (off by default). On a chat's first message the model is offered a tool `set_chat_title` (one argument, `title`) and the system prompt gets one sentence asking it to call it once, in the same turn as its answer. The title comes back as a `data-title` part of the stream, is cleaned (one line, no quotes or ending punctuation, at most 60 characters) and replaces the one made from the first message, unless the user typed their own. | A separate "write a title" request would double the requests of every new chat. A response that is the answer plus the title call ends the run there; a title call next to another tool call rides in a round that happens anyway; only a title call with no answer costs one more round. A model that does not call the tool leaves the first-message title. A call to the tool when it was not offered is ignored (no "unknown tool" round). The tool exists only on the first turn, so later turns carry nothing extra. |

Not taken over from apps/assistant, on purpose: Authelia sign-in and access levels (this app has no accounts), the
privacy layer that masks personal data (built for the food business's fields), attachments, Postgres chat history and
retention, per-level MCP tokens.

## Security

Read [SECURITY-NOTES.md](SECURITY-NOTES.md): the frontend, Gradio and extension pages share one origin.

- Every assistant route answers **only the machine the app runs on** (loopback, no forwarding headers). Keys cost
  money and the tools generate audio, so a LAN device gets 403, including on `GET settings`.
- The model's text is **untrusted** (it can quote tool data or web text). It is rendered as Markdown without raw HTML,
  `javascript:` links dropped, **images not rendered** (an image URL the model chooses would send the conversation to
  someone else's server), links with `noopener noreferrer`.
- The only tools are the two MCP speech tools and the three capability tools (`list_capabilities`, `describe_capability`, `run_capability`, MCP.md "Capabilities"); none installs anything. Their inputs are plain values; the backend address is set by the host, not by
  a tool argument (MCP.md M3). Text is capped at 5,000 characters, clips at 20 MiB.
- A client can only send `user` and `assistant` messages; anything else is refused (it could smuggle instructions).
- Error messages from a provider are cut and single-line, and **never include a key** (tested).
- The OpenAI-compatible endpoint URL is typed by the user: the key goes there. The settings page says so. It must be
  `http` or `https` and may not carry credentials.
- **Prompts go to the provider you choose**, including the text you ask it to speak. With a local endpoint nothing
  leaves the machine.

## Tests

`core/internal/assistant/assistant_test.go`: both stream parsers (text, tool calls assembled from fragments, history
shape sent to each API, `tool_choice: none` on the last step), the Anthropic-compatible server (address with or without
`/v1`, no key where it is optional), the key never in an error, the loop (last step without tools, history only grows,
tool result capped), the title tool (no extra request when it comes with the answer, never shown as a tool call,
ignored when not offered, first title wins, `CleanTitle`), the Demo mirror, the conversion from the browser's
messages, WAV length, and the real MCP server over the in-memory pipe with a fake speech backend (the model gets a
note, never audio; allowlist; clip store pruning; no path traversal).
`core/react_ui_backend/core_assistant_test.go`: keys in and never out, bad settings refused, other devices get 403
(including on the clip routes), no setup gives a 400 that points to Settings, OpenAI-compatible as the default and the
connection test before a model is set, the Anthropic-compatible address, saving clips to the history (the button and
the setting, the files and their metadata), the model-written title (one request to the LLM, the title in the stream,
the tool only when asked), the Demo type, and the whole chain with a scripted OpenAI-compatible LLM: tool call, MCP,
fake TTS API, stream, clip served.

The frontend has no tests of its own for this; it was checked by hand in the browser (see Continuing). The chat store
(`chats.ts`) and the stream client (`chat.ts`) are the parts most worth a test if one is added.

## Not run / open

1. A real Anthropic key and a real OpenAI-compatible endpoint (LM Studio or Ollama). *(not run)*
2. A real TTS engine behind the OpenAI TTS API extension. *(not run)*
3. The chat's own copies of the clips are kept in `data/assistant/audio/` (newest 100), so a reload can still play
   them; the Outputs history keeps the saved ones for good.
4. More tools (transcription, voices, outputs) need their own design in MCP.md first (it lists them as non-goals).
5. Chats are per browser: a link to a chat opens "This chat is not here" in another browser. Titles come from the first
   message, or from the model when the option is on (A10); the title tool has been run against a scripted model only, so
   how reliably real models call it is not known. Leaving a chat while it answers stops the answer (what arrived is kept).
6. The page's chat client is small and handwritten. Moving to the AI SDK's `useChat` and AI Elements is possible
   (A2); Tailwind v4 is in.

## Tailwind v4 (done 2026-11-29)

The frontend is on **Tailwind v4** (4.3.5, `1d28c14`): the theme is the `@theme` block of `src/app/globals.css`
(there is no `tailwind.config.js`), and the Vite plugin is `@tailwindcss/vite` (so the config is `vite.config.mts`:
the plugin is ESM-only and Node 20.18 cannot `require()` it). shadcn / AI Elements components can be taken as they
are, with the usual checks. Things to know when writing classes:

- v4 uses real CSS layers: an unlayered rule beats every utility, and a rule in `@layer components` loses to a
  utility whatever its specificity. The dark remap of the old light-only classes (`:where(.dark) .text-gray-500 {...}`)
  therefore lives in `@layer utilities`, and `:where()` keeps it below a `dark:` variant.
- Renames: `rounded` is `rounded-sm`, `shadow` is `shadow-sm`, `outline-none` is `outline-hidden`, `blur` is `blur-sm`;
  `ring` is 1px (was 3px); `space-y-*` puts the margin on the bottom; hover styles apply only where hover exists.
- Buttons are `cursor: default` in v4; `globals.css` puts `pointer` back.
- The default palette is oklch (colours shift slightly); the grays are Gradio's, set in `@theme`.

## Continuing: state, trying it, checking it

**State (2026-11-28).** On the epic branch `epic/ui-fusion`, five commits, newest last: `77e2790` (the tab, Go route,
providers, MCP over the in-memory pipe, keys), `8b1f3dd` (save clips to the Outputs history, settings moved into the
Settings window, chat fills the page), `c2172f2` (chats as sub-items of Assistant in the sidebar, OpenAI-compatible
default, Anthropic-compatible, presets), `e8b9a38` (the model names a chat in its first answer), `c2a5f4b` (Demo
mirror). Board cards (lab bin): LAB-68, LAB-70, LAB-71, LAB-72, LAB-73, all in Review. Nothing is pushed.

**Try it without a model.** Settings, Assistant, API type, **Demo (mirror)**. Send a message; try `/speak good
morning` and `/models`; turn on "Let the model name new chats" to see the titles. (On the install this was developed in
the saved type was left on Demo, so check Settings before using a real model.)

**Check it.** From `core/`, with a Go new enough for `go.mod` (the old `C:\Go` breaks the build; see the dev loop notes
in `core/README.md`): `go vet ./internal/assistant/ ./react_ui_backend/`, `go test ./internal/assistant/
./internal/mcp/ ./react_ui_backend/`. From `frontend/`: `npx tsc --noEmit -p tsconfig.json`. A Go save makes air restart
the launcher, which stops the OpenAI TTS API listener (port 7778), so `speech_running` goes false
until it is started again.

**Browser checks without a real model or engine.** Two throwaway servers were enough, and they are not in the repo:
- a scripted OpenAI-compatible endpoint (`POST /v1/chat/completions` answering server-sent events, `GET /v1/models`),
  set as the address in Settings. With the title tool in `tools` it answers with text plus a `set_chat_title` call
  (to see model-written titles, and to count requests: one for the first message);
- a stand-in speech API on port 7778: `GET /` must answer a body containing "OpenAI-compatible" (the app probes for
  that text), `GET /v1/models`, and `POST /v1/audio/speech` answering a PCM WAV.
Stop them by port afterwards, and reset the saved settings and the test chats (they are in the browser's localStorage,
key `tts-webui-assistant-chats-v2`; the chat's clips are in `data/assistant/audio/`, which is git-ignored).

**Good next steps, in no fixed order.**
1. Run it with a real key / a local model (LM Studio, Ollama) and a real TTS engine (the *(not run)* items above), and see
   how reliably real models call `set_chat_title` and the speech tool. Weak local models may need a shorter prompt.
2. Check the page at phone width, in dark mode, and the Anthropic-compatible type in the browser (only the Go tests cover it).
3. Move chats from the browser to the server (config folder or a small file store) if they should follow you between
   browsers; the rest of the page does not depend on where they are kept (`chats.ts` is the only reader and writer).
4. More tools for the assistant, once MCP.md has designed them (transcription, voices, outputs): add them to
   `assistant.AllowedTools` and decide how their results reach the model (as audio does: a note, not the data).
5. The AI SDK / AI Elements (Tailwind v4 is in).

**Where the source of this came from.** `apps/assistant` in the private repo `rsxdalv/food.iecava.net` (read with `gh`;
nothing of it was copied, only its rules and its UI structure were ported). Its `docs/privacy-layer.md` and
`lib/tool-policy.ts` are the places to look if masking of personal data or per-tool groups are ever wanted here.

**Coupling to watch.** The route borrows from the OpenAI TTS API's code in `react_ui_backend` (see
[OPENAI-API.md](OPENAI-API.md)): `apiConfigOf`,
`openAIAPI.effectiveKey` and `.probe` (where the speech API is, its key, whether it runs), `loadNamedSection` (the
`config.json` sections), `thisMachine`, `requireJSON`, `readBody`, `writeAPIError`, `badText`, and
`openai.SaveClipFields` from `internal/platform/openai` (the History layout). If any of those change, run the
Assistant tests above. They passed on 2026-11-28 after the first phases of that move.
