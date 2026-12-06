# Engine patches for the OpenAI API (written and pushed 2026-11-28)

Two patches against repositories outside this one, made in scratch clones, tested as described
below, and exported with `git format-patch` (apply with `git am <file>` in a clone of the named
repository). **Both are pushed to `main`** (fast-forward, no force):

- `openai_tts_api` `a0901ab`, the harness fix.
- `kokoro` `1ad5f35`, the registration. This is the patch file as exported after one change: it
  starts the harness server with `host="127.0.0.1"` itself, so Kokoro is loopback-only whichever
  harness release the engine venv has (checked against the unpatched harness).

**State of 2026-11-29: released.** The harness is on PyPI as 1.5.1 (loopback by default, the registration
key, `stream_fn` for `stream: true`) and 1.5.2 (generations run off the event loop and one at a time, found
by running the Chatterbox registrar as a real engine process: `/voices` hung for the whole generation and
two streams shared one GPU model). Kokoro (`1ad5f35`) and Chatterbox (`cf1d9a9`, then 4.2.4) register
themselves; the in-repo adapters (`tts_webui/openai_adapters`) were retired. Engine venvs created before a
release keep the harness they have (the engine's `openai_tts_api>=...` pin only applies to new installs and
updates): **MMS, which does not pass `host`, binds `0.0.0.0` without a key in a venv that still has 1.5.0.**
Streaming needs `chunked` (Chatterbox's registrar defaults it on for streams): the engine yields one piece of
audio per text chunk, and the fallback splitter (`tts_webui/utils/split_text_functions.py`, used where
tortoise is not installed) now splits at sentence ends instead of every 200 characters.

How the harness gets released (still true): the repository publishes to PyPI by itself when `version` in
`pyproject.toml` is bumped on `main` (`build_wheel.yml`: wheel, GitHub release, TestPyPI, then PyPI), and
every push without a bump ends red at the TestPyPI upload (400, the version exists; the tag check runs in a
shallow checkout without tags).

| Patch | Repository | Base |
|---|---|---|
| `openai_tts_api-0001-harness-loopback-and-key.patch` | `rsxdalv/tts_webui_extension.openai_tts_api` | `dac6f6f` |
| `kokoro-0001-register-with-the-openai-api.patch` | `rsxdalv/tts_webui_extension.kokoro` | `b130a79` |

## Order matters

1. **The harness patch first, and released.** Engines get the harness from the `openai_tts_api` package
   they depend on (MMS declares `>=1.3.4`; the engine venv installs it from PyPI). Until a release with
   this patch exists, every engine that registers (MMS today) serves **unauthenticated speech on every
   network interface**: `setup_oai_server` binds `0.0.0.0` and the app has no key unless one is passed.
   That bypasses the Go listener's key and its loopback default. The patch binds `127.0.0.1`, registers
   by address, and registers with the key the app enforces (`api_key` or `OAI_TTS_API_KEY`).
2. **Then the Kokoro patch.** It is MMS's pattern: `extension__tts_generation_webui()` calls
   `register()`; with `OPENAI_PROXY_HOST` set (the core sets it) it starts the harness server and
   registers the model `kokoro`. It adds the dependency `tts_webui_extension.openai_tts_api>=1.3.4`;
   use the version of the release from step 1 once there is one.
3. **Then `"openai_model": "kokoro"` on Kokoro's entry in `extensions.json` in this repository.** Not
   before: the core would start a Kokoro engine that does not register, and a request would wait 90
   seconds and answer 503.

## What was checked

- Harness: `tests/test_harness_defaults.py` (5 tests) passes with the patch and fails without it.
- Kokoro: the patched engine was run as a real engine process (`python -m
  tts_webui.extensions_loader.proxy_harness`, Kokoro's own venv from the integration install,
  read-only, offline) against the Go listener in the dev launcher. It registered `kokoro` on
  `127.0.0.1`, the Go listener forwarded a speech request, and real audio came back (4.3 s, 24 kHz).
  With `OAI_TTS_API_KEY` set the engine refused calls without its key, including the client's API key,
  and the core forwarded with the key it had registered.
- MMS: the real MMS code ran the same way (main env, patched harness first on the path). It registered
  itself and its speech came back through the Go listener (3.2 s, 16 kHz) on CPU. On the GPU it
  failed inside PyTorch: the main env's torch (2.11, cu128) has no kernels for a GTX 1070, which
  needs the cu126 build that new installs use.
- **Not checked:** the core starting these engines itself (on-demand start through `extprocs`), and a
  fresh uv install of MMS or Kokoro with the new dependency. That needs the integration install
  redeployed with the current build.

## 2026-11-29: the other five engines, and streaming in the harness (all pushed to `main`)

Each engine registers itself from its own repository (the Kokoro pattern: `openai_api_adapter.py`
with `register()`, called from `extension__tts_generation_webui()`, loopback host, dependency on
`tts_webui_extension.openai_tts_api>=1.3.4`). The code was recovered from the in-repo adapters that were
tried and removed (`91a011c^:tts_webui/openai_adapters/`), so the behaviour fixes are kept. No version
bumps, no releases.

| Patch | Repository | Pushed |
|---|---|---|
| `openai_tts_api-0002-harness-stream-fn.patch` | `rsxdalv/tts_webui_extension.openai_tts_api` | `ab58195` |
| `chatterbox-0001-register-with-the-openai-api.patch` | `rsxdalv/tts_webui_extension.chatterbox` | `cf1d9a9` |
| `styletts2-0001-register-with-the-openai-api.patch` | `rsxdalv/tts_webui_extension.styletts2` | `c752840` |
| `f5_tts-0001-register-with-the-openai-api.patch` | `rsxdalv/tts_webui_extension.f5_tts` | `1ca4445` |
| `vall_e_x-0001-register-with-the-openai-api.patch` | `rsxdalv/tts_webui_extension.vall_e_x` | `33e8a93` |
| `higgs_v2-0001-register-with-the-openai-api.patch` | `rsxdalv/tts_webui_extension.higgs_v2` | `282d2a2` (new behaviour: the legacy server had no Higgs path) |

- **Streaming:** the harness takes an optional `stream_fn` (an iterable of bytes sent as `audio/wav`;
  `harness.wav_stream` builds one from the chunks an engine yields). Chatterbox passes its `tts_stream`
  when the installed harness has the parameter. Like the loopback fix, it needs a harness release to reach
  the engine venvs.
- **Checked:** the registrars and the patched harness with the engines faked (call mapping, presets,
  `register()` on and off, a streamed request that delivers the header and first chunk while the engine
  still runs, and a plain one that returns one WAV); the harness repo's own tests (10). **Not run:** any
  of the five engines for real, an engine started by the core on a request, an install that picks up the
  new dependency.
- **Catalog:** `openai_model` for these five (and Kokoro) is not in `extensions.json` yet. Add each line only
  once installs have the registrar and the dependency (installs come from `@main`), as in "Adding an
  engine" in `OPENAI-API.md`: before that, a stopped engine would be started on request and the request
  would wait 90 seconds and fail.
