# Engine patches for the OpenAI API (written and pushed 2026-11-28)

Two patches against repositories outside this one, made in scratch clones, tested as described
below, and exported with `git format-patch` (apply with `git am <file>` in a clone of the named
repository). **Both are pushed to `main`** (fast-forward, no force):

- `openai_tts_api` `a0901ab`, the harness fix.
- `kokoro` `1ad5f35`, the registration. This is the patch file as exported after one change: it
  starts the harness server with `host="127.0.0.1"` itself, so Kokoro is loopback-only whichever
  harness release the engine venv has (checked against the unpatched harness).

**Still open:** the harness fix is not released. The repository publishes to PyPI by itself when
`version` in `pyproject.toml` is bumped on `main` (`build_wheel.yml`: wheel, GitHub release, TestPyPI,
then PyPI), and every push without a bump ends red at the TestPyPI upload (400, the version exists;
the tag check runs in a shallow checkout without tags), which also refreshes the `v1.5.0` GitHub
release wheel. Engine venvs install the harness from PyPI (1.5.0, without the fix), so **MMS, which
does not pass `host`, still binds `0.0.0.0` without a key** until a release is published, or until MMS
passes `host="127.0.0.1"` itself like the Kokoro patch does.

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
