# Working in this repository

TTS WebUI: a Go program (`core/`) that installs and runs speech and audio models, a React UI (`frontend/`), and a Python
package (`tts_webui/`) that engine environments import. There is no Gradio app of its own any more: each engine runs in
its own venv, and Python runs only there.

## Read first

| For | Read |
| --- | --- |
| How it runs, ports, Go layout | [core/README.md](core/README.md) |
| UI layout and traps | [frontend/README.md](frontend/README.md) |
| Testing one area | [documentation/testing.md](documentation/testing.md) |
| Why things are as they are | [documentation/core-rewrite/DECISIONS.md](documentation/core-rewrite/DECISIONS.md) |
| Code comments that cite "CONTRACTS.md section N" | [documentation/core-rewrite/CONTRACTS.md](documentation/core-rewrite/CONTRACTS.md) |

`documentation/core-rewrite/` also holds briefs, prompts and reports of past work. Treat them as history: check a claim
against the code before relying on it.

## Check one area

```sh
cd core && go test ./internal/serverpy/extcatalog
cd frontend && npx vitest run src/daw && npx tsc --noEmit
pytest tests/test_config.py
```

## Rules

- Go is pure Go with `CGO_ENABLED=0`. A new third-party dependency needs a recorded decision.
- `gofmt` must be clean.

## Traps

- **Two extension lists.** `extensions.json` (root) and `core/internal/serverpy/extcatalog/catalogdata/extensions.json`
  list many of the same packages, and the catalog copy wins except for the keys in `appfields.go`. Changing a name or
  `requirements` in the root file alone may do nothing. See
  [external_extensions.md](documentation/external_extensions.md#merging-behavior).
- **Ports are written in several places** (7770 public, 7778 OpenAI API). Search the whole repo before changing one.
- **`react_ui_backend` is one large package.** `core_*.go` files forward to the control API, `gradio*.go` talk to engine
  pages, `data_*.go` serve pages from disk. Routes register themselves with `RegisterClaim` in `init()`.
- **`serverpy/` is Go**, despite the name.
- A new `/api/gradio/<name>` call from the UI also needs an entry in `gradioEndpoints` (`gradio.go`).
- `pytest` does not collect the tests inside `tts_webui/`; see testing.md.
- On Windows, `dev.ps1` (`core/scripts/`) puts a new enough Go first. An old `GOROOT` gives "package cmp is not in std".
