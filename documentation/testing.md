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
pytest tests/test_config.py                     # one file
pytest                                          # tests/ only
pytest --cov=tts_webui                          # with coverage
```

CI: `.github/workflows/tests.yaml`, which also runs `ruff format --check` and `ruff check` on `tts_webui` and `tests`.

`pytest` collects `tests/` only (`testpaths` in `pyproject.toml`). The tests that sit beside the code are **not run by
CI**; run them by hand when you change that code:

```sh
python -m unittest tts_webui.zero_gradio.test_shim          # needs numpy; some tests need gradio
python -m unittest tts_webui.core_bridge.test_core_bridge   # needs gradio
python -m unittest tts_webui.utils.test_split_text
python -m unittest tts_webui.decorators.test_save_metadata  # needs numpy
python -m unittest tts_webui.config.test_config_utils
```

Importing `tts_webui.config.config` writes a default `config.json` into the current directory if there is none.
