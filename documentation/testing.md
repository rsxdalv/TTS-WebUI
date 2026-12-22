# Testing

There are three test suites, one per language. Each runs on its own.

## Go core (`core/`)

```sh
cd core
go test ./internal/serverpy/extcatalog          # one package
go test ./react_ui_backend -run TestName        # one test
go vet ./... && go test ./...                   # what CI runs (plus gofmt and go test -race)
```

CI: `.github/workflows/core.yaml`.

## React UI (`frontend/`)

```sh
cd frontend
npm install                                     # first time
node generate-plugin-imports.js                 # writes the extension imports the type check needs
npx vitest run src/daw                          # one folder
npm test                                        # all unit tests
npx tsc --noEmit                                # type check, whole project only
```

CI: `.github/workflows/test-react-ui.yaml`.

## Python (`tts_webui/`)

```sh
pip install torch --index-url https://download.pytorch.org/whl/cpu
pip install -e .[test]
pytest                                          # tests/ and the test_*.py files under tts_webui/
pytest tests/test_config.py                     # one file
pytest tts_webui/zero_gradio/test_shim.py       # the Gradio shim that draws the engine pages
pytest --cov=tts_webui                          # with coverage
```

CI: `.github/workflows/tests.yaml`, which also runs `ruff format --check` and `ruff check` (the version pinned there).

`pytest` collects `tests/` and `tts_webui/` (`testpaths` in `pyproject.toml`): put a test in either place.

Importing `tts_webui.config.config` writes a default `config.json` into the current directory if there is none.
