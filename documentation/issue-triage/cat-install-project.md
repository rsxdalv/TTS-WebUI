# Issue triage: install, Docker, releases, project

2026-12-09. Read from code, `gh` and the issue threads; nothing was run. "main" is `origin/main` (Go rewrite, 058345ce); "released" is v1.5.2 (old Python app). The Docker image `ghcr.io/rsxdalv/tts-webui:main` is built from main on every push, so Docker users already run the rewrite.

| issue | verdict | effort | one line |
|---|---|---|---|
| #795 | fix | M | Still true and wider: engines (`.venvs`) are now lost on container recreate. Separate blocker found: installs look refused on Docker's port. |
| #522 | close-obsolete | | Docker updates by pulling the image; the image has no `.git` to pull into. |
| #652 | close-fixed | | Tagging works (v1.5.2); the 51 commits since, with the rewrite, are untagged. |
| #462 | close-fixed | | On main nothing is preinstalled; the user picks every engine. Not in a release yet. |
| #455 | fix | S | Only a text diagram exists; the 2025 installer sketch is outdated. |
| #554 | close-wontdo | | Reference link is a placeholder, never supplied. |
| #434 | close-duplicate | | A reading list; the real candidates have their own issues. |
| #665 | fix | S | Mostly overtaken; CosyVoice partial download and probably Kokoro "Heart" remain. |

## Not in any issue: engines probably cannot be installed in Docker (main)

- The normal port refuses privileged routes by default (`core/internal/launcher/proxy_config.go:34`, `core/internal/serverpy/supervise/supervisor.go:281`), and installing is one (`core/react_ui_backend/core_extensions_install.go:37`).
- The control port (7999) listens on loopback inside the container and `docker-compose.yml` does not publish it.
- The image ships no engine, and `--docker` overrides neither setting. `TTS_GO_PRIVILEGED_REMOTE` does not lift the "blocked" mode.
- Read from code only; the image has not been started since Gradio was removed (`documentation/core-rewrite/OPEN-ITEMS.md:102`).
- Likely fix (S): in `--docker` mode bind the control port on 0.0.0.0, publish it as `127.0.0.1:7999:7999`, document it. Check by installing one engine in a real container.

## #795 persist config and installs

- main: `docker-compose.yml` mounts only data, outputs, favorites. Lost on recreate: `.venvs/`, `platforms/`, `.env`, `config.json` (`OPEN-ITEMS.md:25`).
- The issue text is stale on one point: installs no longer go to `~/.local`, each engine gets `.venvs/<package>` (`core/internal/platform/platform.go:117`). `PYTHONUSERBASE` is no longer the approach; volumes for `.venvs`, `platforms` and `cache` (same filesystem as `.venvs`) are.
- The `config.json` rename problem is unchanged (`core/internal/serverpy/appconfig/appconfig.go:222`).
- Released v1.5.2 image: the issue as written holds.

Draft reply:
> Update for the rewritten image: engines now live in `.venvs/` (not `~/.local`), so the folders to persist are `.venvs`, `platforms`, the wheel cache, `config.json` and `.env`. Still open.

## #522 update UI for Docker

- `.dockerignore:2` excludes `.git`; the Dockerfile copies the built sources. A pull inside the container would be lost on recreate anyway.
- README's Docker section has `docker pull` but does not call it the update step.

Draft reply:
> Closing: update a Docker install by pulling the image (`docker compose pull`, then `docker compose up -d`). Keeping installed engines across that is tracked in #795.

## #652 release tagging

- `.github/workflows/create-release.yaml` tags when the version in `pyproject.toml` changes. Latest: v1.5.2 (2026-08-31); the question about Docker tags got no answer.
- Images carry only the branch tag `main` (`publish-docker-image.yaml`), so there is no way to stay on a released version in Docker.

Draft reply:
> Release tagging works again; the latest tag is v1.5.2. Docker images are still only tagged `main`. If you need versioned image tags, please open an issue for that.

## #462 plugin choice on first install

- main: no base environment; engines are installed one by one from the Extensions page (README.md:113). Home shows "N of M engines installed" and the Engines page points to installing when there are none (`frontend/src/pages/engines/index.tsx:30`).
- There is no guided first-run picker. v1.5.2 still installs the main model extensions itself.

Draft reply:
> In the rewrite (on main, not yet released) no engine is preinstalled: you choose what to install from the Extensions page.

## #455 architecture graph

- `core/README.md` "What runs" has a text diagram of the ports and engine processes. No graph in the README.
- A short mermaid diagram (launcher, router 7770, control port, OpenAI API, engine venvs, audio.cpp and ONNX) renders on GitHub and answers this.

Draft reply (after adding it):
> Added an architecture diagram for the new Go-based layout to the docs.

## #554 Music AI Studio

- No repository or description was ever linked; the author did not answer the question about the broken link.

Draft reply:
> Closing: the referenced prototype was never linked, so there is nothing concrete to port. A focused request for a single feature is welcome as a new issue.

## #434 ideas for integration

Full per-item table and a longer draft: `documentation/archive/core-rewrite/model-requests/434-ideas-for-integration.md` (2026-12-07). Remaining work sits in #500, #499, #398, #596, #593, #124, #228.

Draft reply: use section 6 of that file.

## #665 trial of many engines on Linux

| point | state |
|---|---|
| Three browser tabs | Fixed on main: one tab, off with `--no-browser` or `inbrowser` (`core/cmd/tts-webui/cmd_launch.go:100`) |
| Blind model downloads | Still true; tracked in #488 / #394 |
| Bark lingering | main: Bark is optional, in its own venv (not run) |
| VibeVoice flash-attention | tracked in #559 |
| Higgs model-type message | A warning as quoted; no failure reported with it. Needs-info if it fails |
| Kokoro "Heart" | Not reproduced. The error means the label, not the id, reached the engine; the dropdown allows custom values (`tts_webui_extension.kokoro` `main.py`). Map label to id (S) |
| KittenTTS import error | Looks like a failed install (unconfirmed); an ONNX "Kitten TTS nano" entry now exists |
| CosyVoice `cosyvoice.yaml` missing | Real: the model is downloaded only if its folder is absent, so a partial download stays broken (`tts_webui_extension.cosyvoice` `gradio_app.py:23-27`). S |
| MARS5 slider range | Fixed in the extension, 2026-04-26 |
| Leftovers after uninstall | main removes the engine's venv (`core/internal/platform/uv/entry.go:279`); models and wheel cache stay |

Draft reply:
> Thanks for the detailed run-through. Since then: the extra browser tabs are gone, each engine installs into its own environment that uninstall removes, and the MARS5 error is fixed. Download progress is tracked in #488, VibeVoice in #559. The CosyVoice and Kokoro errors are still to be fixed. Downloaded models stay in the model cache until deleted.
