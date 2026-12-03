# platform/openai: the `openai` platform

An endpoint is a URL, usually with a key, of a server that answers `POST <URL>/audio/speech`. Nothing is installed and
no process runs; Go makes the call and saves the clip. No Python.

## What it is

| Part | Where |
|---|---|
| Endpoints and keys | `platforms/openai/endpoints.json` (name, URL, model, voice) and `keys.json` (name to key), written atomically with mode 0600. `/platforms/` is in `.gitignore`. `store.go` |
| The calls | `client.go`: `Speak` and `Test` |
| The saved clip | `save.go`, `wav.go`; `clip.go` exports it to other generators |
| Control API | `handler.go`, mounted by `launcher/serverpy.go` at `/api/openai/` |
| Browser routes | `react_ui_backend/core_openai.go`, switch `core-openai`: the same routes under `/api/go-data/openai/` |
| The page | `frontend/src/pages/openai.tsx`, route `/openai` |
| Platform seam | `platform.go`: a `platform.Platform` that is always ready, installs nothing and runs no process. Nothing registers it today: a catalog entry that requires `openai` is refused as not available |

## Control API

A loopback peer carrying `X-TTS-Core-Token`, otherwise 403.

| Route | Body | Answer |
|---|---|---|
| `GET /api/openai/endpoints` | | the endpoints, with `has_key` and no key |
| `PUT /api/openai/endpoints/{name}` | `{url, model, voice, key?}` | the endpoint as listed |
| `DELETE /api/openai/endpoints/{name}` | | `{ok}` |
| `POST /api/openai/endpoints/{name}/test` | | `{ok, message}`, also 200 when the endpoint fails |
| `POST /api/openai/speech` | `{endpoint, input, model, voice, speed}` | `{folder, wav, png, json, seconds, bytes}` |

Request bodies must be `application/json`, at most 1 MiB, with no unknown fields. Answers are `no-store`. Errors are
`{"error": …}`: 400 for the caller's input, 404 for an unknown endpoint, 502 for a failure on the endpoint's side (a text
made to be shown), 500 for anything else (the detail goes to the log only).

## The calls

- `Speak` sends `model`, `voice`, `input` and `response_format: wav`, plus `speed` unless it is 0 or 1. An empty model or
  voice takes the endpoint's own; both must end up set. The text is at most 100000 bytes, the speed 0 to 4.
- The answer must be a 200 with a WAV that has audio, at most 256 MB: integer PCM of 8, 16, 24 or 32 bits, or 32-bit
  float. A data size of 0 or 0xFFFFFFFF (a streamed WAV) runs to the end. A server that ignores `response_format` and
  sends MP3 is refused as "not a WAV file".
- Time limits: 15 s to connect and 15 s for TLS, 5 minutes for the response headers, 10 minutes in all.
- `Test` with a stored model and voice makes a real speech request for one word, so URL, key, model and voice are all
  checked (a paid provider bills it). Without them it asks for `GET /models`; a server with no model list is told apart
  from a broken one.

## Rules

- **The key is never returned.** It enters only by `PUT` (`key` absent keeps the stored one, empty removes it). No answer
  carries it, only `has_key`; remote and network error texts have it removed (`scrub`, keys of 4 characters or more); log
  lines hold the endpoint name and the outcome, a failed generation also the scrubbed error. Known gap: a remote text is
  cut to length before it is scrubbed, so a key it echoes across the cut shows in part. `keys.json` is plain text, and
  mode 0600 does not restrict other users on Windows.
- **Settings change from this machine only.** On the browser routes, `PUT`, `DELETE` and the test call answer 403 unless
  the peer is loopback and there is no `X-Forwarded-For`, `Forwarded`, `X-Real-Ip` or `X-Forwarded-Host` header, so a reverse
  proxy on this host does not make a remote user local. Another web site is refused by the front's `Origin` check.
  Listing and generating stay open to a LAN browser when the UI is open to the LAN, so it can spend the key's quota.
- **A key is not sent in clear text over the internet.** Plain `http://` with a key is accepted for `localhost`,
  `*.localhost` and loopback, private or link-local IP addresses; anything else, a LAN host name included, needs
  `https://`. This is checked when the endpoint is stored, not on each call. Environment proxy settings apply, and a
  plain-http request to a private address goes through such a proxy unless `NO_PROXY` covers it.
- **Redirects are never followed** (the key would travel to a host the user did not enter); they are reported.
- **Input limits.** A name is 1 to 40 letters, digits, `-` or `_`, starting with a letter or digit. A URL is http or
  https with a host and no user info, query or fragment; a trailing slash is dropped. Model and voice are at most 200
  bytes; a key is one line of at most 4096.
- **`keys.json` is written first**, so a crash while adding an endpoint leaves an unused key, not an endpoint without one.
- **Shared with other packages.** `shared.go` exports the key, transport, file, control-API and redirect rules so that
  `cloud/minimax` uses the same ones. `SaveClip` and `SaveClipFields` (`clip.go`) save the clips of `audiocpp`, `onnx`,
  `cloud/minimax` and the assistant, so a change to the saved layout changes all of them.

## The saved clip

`outputs/<date>__<label>__<title>/<same name>.{wav,json,png}`, the layout of the Python generators, so History lists old
and new clips alike.

- The date is `2006-01-02_15-04-05`. The label (`openai_<endpoint>` here) and the title (the text) go through
  `promptToTitle`, a copy of `tts_webui/utils/prompt_to_title.py`: some punctuation becomes `_` and only the first 15
  characters stay, so a long endpoint name is cut. A second clip of the same name gets `_2`, and so on.
- Known gap: `*`, `<`, `>`, `|`, tabs and carriage returns are not replaced. On Windows a title keeping one cannot be
  saved: the request fails after the endpoint has already generated the audio.
- **Complete or absent:** the folder is built as `outputs/.incoming-*` (History skips names starting with `.`) and
  renamed.
- `.wav` is stored as received. `.png` is a 1000 x 300 waveform drawn by Go.
- `.json` keeps this order: `_version` (`0.0.1`), `_hash_version` (`0.0.2`), `text`, `endpoint`, `model`, `voice`,
  `speed`, `response_format`, `_source` (`{page}`, only for labels a page owns), `outputs` (null), `date`
  (`2006-01-02 15:04:05.000000`), `hash` (SHA-256 of the WAV's sample bytes).
- `testdata/legacy/` holds a folder a real Chatterbox generation wrote; `TestLayoutMatchesALegacyGeneration` checks that
  History reads it and a Go-written one the same way.

## Not verified: real remote endpoint

No call to a real third-party OpenAI-style server has been made; Rob accepted this as not run (2026-11-25, card
LAB-43.6). Only a stand-in server and the local `openai_tts_api` extension (Kokoro, Windows) have answered. Unverified:

- `Authorization: Bearer <key>` accepted by a real provider;
- a WAV really sent chunked or streamed (only the header parsing is unit-tested);
- a real server that ignores `response_format: wav`;
- `GET /models` against a real provider;
- TLS to a real host with a real certificate;
- the LAN rule from a second device, macOS, and a clip over 256 MB.

To close it (Rob types the key; nobody else stores one):

1. In a scratch folder or an install, run `tts-webui.exe --no-browser --start` and open `http://127.0.0.1:3000/openai`.
2. Add an endpoint: the provider's base URL (for OpenAI `https://api.openai.com/v1`), a model and a voice (`tts-1`,
   `alloy`) and the key. Click Test, then Generate with some text.
3. Check that the clip plays, that History (`/outputs/outputs`) lists it, and that a wrong key shows "the endpoint
   refused the key (HTTP 401)".
4. Run `core/scripts/smoke/p5-no-key-leak.sh http://127.0.0.1:3000 <install root>`: it must print PASS. It searches the
   answers and the install folder for a sentinel key.
