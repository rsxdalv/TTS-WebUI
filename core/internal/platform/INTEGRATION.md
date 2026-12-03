# platform: the seam between the core and the runtime an entry runs on

A `Platform` answers for a shared runtime (status, install, repair, uninstall) and for one catalog entry on it (create,
dependency check, status, remove, command). Other packages ask it for a `Command` instead of building one themselves.

## What it is

| Package | What |
|---|---|
| `platform` | The `Platform` interface, `Command`, `Entry`, the shared install logic for in-process entries (`Entries`), the own-venv helpers (`VenvPython`, `OwnVenvStatus`, `OwnVenvCommand`), `Run` (stream a command's lines) and `Reporter` (the steps of an install). |
| `platform/detect` | `Detect` picks the platform of an install folder. |
| `platform/system` | The Python, uv and npm on PATH (`--system-python`: Docker, Colab, an env the user manages). |
| `platform/requires` | The `requires` of a catalog entry: names and resolver. No catalog, no I/O. |
| `platform/uv`, `audiocpp`, `onnx`, `openai` | The other platforms, each with its own notes. |
| `platform/dltest` | A fake download server for the platforms' tests. |

## Rules

- A `Command` is the program, arguments, complete environment and directory: no shell and no prefix. An own-venv
  entry's `python` is its venv's python, run directly. Variables added with `WithEnv` come last, so they win.
- `Detect` returns `system` with `--system-python`, otherwise `no-main-env`. That one is never ready: `python` runs
  only for an own-venv entry, `uv` is the uv platform's, anything else is refused. An old micromamba env is not adopted.
- `system` and `no-main-env` are not installed by this app: install, repair and uninstall answer `ErrNotInstallable`.
- An in-process entry is pip-installed into the main env together with `gradio==5.49.1` (`GradioPin`).
- An own-venv entry is installed when `.venvs/<package>/entry.json` exists. A venv with its python and neither that nor
  `installing.json` also counts: an existing install is adopted, not migrated. Any other `.venvs/<package>` is partial.
- No shipped Go code outside the allow-list in `guard_test.go` may name `micromamba`, `installer_files` or
  `MAMBA_ROOT_PREFIX`. Adding a file to the list is a reviewed change.

## `requires`

A catalog entry may list `requires`: platform names or other entries' `package_name`s, with no version ranges
(`platform/requires`, `extcatalog/requires.go`).

- Without the field it is derived: `"proxy": "native"` needs `uv`, anything else `main-python`, which only `system`
  provides. An explicit list replaces the derived one.
- `openai`, `uv`, `audiocpp`, `onnx`, `system` and `main-python` are reserved: no entry may take one as its name.
- A name is only looked up, never executed (the online catalog and pasted entries are untrusted).
- An install is planned before anything runs: missing platforms first, then entries, dependencies first. An unknown
  name or a cycle is an error, and a failed step stops the plan.
- A requirement that is missing and cannot be installed refuses the install (HTTP 400,
  `<entry> requires <name> (<why>)`), pasted entries included.
- Removing what an installed entry requires is refused.
- Of the manifest fields D5 names (`documentation/core-rewrite/DECISIONS.md`), nothing reads `launch`, `health`,
  `api`, `ui`, `cancel` or `keep_alive`. Add a field only together with the code that reads it.

## Not verified

- `system` (`--system-python`) has unit tests; no real run (natively, in Docker or in Colab) is recorded since the
  Gradio host was removed.
- A real pip install of an in-process entry: the tests read the command that would run.
- One entry requiring another (install order, refused removal): fake catalog only. In `extensions.json`, explicit
  `requires` name platforms only.
