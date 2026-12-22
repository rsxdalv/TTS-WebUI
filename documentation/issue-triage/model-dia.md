# Issue triage: Dia

| issue | verdict | effort | one line |
|---|---|---|---|
| [532](https://github.com/rsxdalv/TTS-WebUI/issues/532) Can't load any model after installing Dia | close-fixed | - | Dia now installs into its own venv, so it cannot change the main torch / xformers; released since v1.5.0 |

## 532

**Reported:** Chatterbox stopped loading with `DLL load failed while importing _C_flashattention`. The app env had CPU torch 2.7.0 next to an xformers built for 2.7.0+cu126.

**Cause: never confirmed.** The posted Dia install log shows torch 2.6.0+cu124 as "already satisfied", and Dia's fork asks only for `torch>=2.6.0` ([rsxdalv/dia@stable pyproject](https://github.com/rsxdalv/dia/blob/stable/pyproject.toml)). The log also looks partial. The `pip show` output in the last comment is from a different Python (user site-packages, 3.12), not the app env.

**Today:**
- Released v1.5.2: the `tts_webui_extension.dia` entry in `extensions.json` is `"proxy": "native"`, and the catalog sends such entries to `venv_setup_wrapper`, which builds `.venvs/<package>` with its own torch (`tts_webui/utils/pip_install.py:36-53` at that tag). The change (e97b02aa, #662) is in v1.5.0 and later.
- `origin/main` and this branch (Go): same routing, `core/internal/serverpy/extcatalog/install.go:177`, `core/internal/platform/uv/entry.go:69`.
- The main env pins torch 2.11.0+cu128 with xformers 0.0.35 (`pyproject.toml`, `cuda` extra).

Checked by reading code only. Dia was not installed or run.

**Draft reply:**

> Closing as fixed. Since v1.5.0, DIA installs into its own virtual environment, so installing it no longer changes the PyTorch or xformers used by Chatterbox and other models. If an older install is still showing the `_C_flashattention` DLL error, either do a fresh install of the latest release, or run `pip uninstall xformers` inside the app's own environment (not the system Python). Please reopen if it still happens on a current version.

## Noticed, outside this issue
- The extension still loads the older `nari-labs/Dia-1.6B` and its metadata still says `extension_dia` (already in `documentation/archive/core-rewrite/ABOUT-FINDINGS.md:53,61`).
