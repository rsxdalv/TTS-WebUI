# appenv: startup preparation and the `.env` files

Package `github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/appenv`, Go stdlib only. Before the app starts it makes
the output folders, creates a default `.env`, loads `.env` and `.env.user`, reads the parts of `config.json` the
launcher needs and picks the host and port. It also serves the API that rewrites `.env`.

It is a port of the removed `server.py` and `dotenv_manager`, so several rules below are Python behaviour kept on
purpose.

## Startup order

`startServerPy` (`launcher/serverpy.go`), with the repository root:

1. `EnsureFolders`: `outputs/` and `favorites/`. Anything already at either path is left alone.
2. `EnsureEnv`: creates `.env` when missing, taking the model location values from the base environment. It runs
   before loading.
3. `LoadEnvReport`: base environment plus `.env` plus `.env.user`. Unparsable lines are logged as warnings; an error
   stops the start. The merged environment is what the engines run with.
4. `Plan`: the launcher uses only `Host` and `PublicPort` from it.

## Which `.env` is loaded

`FindDotenv` searches as python-dotenv did when called from `tts_webui/dotenv_manager/`: that folder, then its parents
up to the filesystem root. Normally this finds `<root>/.env`. A stray `.env` in `tts_webui/dotenv_manager/` or
`tts_webui/` shadows it, although writes still go to `<root>/.env`. `.env.user` is always `<root>/.env.user`.

## Loading rules

- `.env` never overrides a variable already in the base environment; `.env.user` does.
- `${VAR}` and `${VAR:-default}` are expanded. In `.env` the base environment wins over earlier keys of the file; in
  `.env.user` the file's keys win.
- On Windows names are folded to upper case, as Python's `os.environ` did: a `hf_home` line in `.env` is skipped when
  `HF_HOME` is in the base, and `${Path}` does not find an inherited `PATH` (`${PATH}` does).
- CRLF and lone CR are read as LF. A file that is not valid UTF-8 is an error.
- A BOM is not stripped, so it ends up in the first key.
- A name containing `=` or NUL, or a value containing NUL, is an error.
- Unparsable statements are skipped.

## Writing `.env`

- Only `writeEnvFile` writes it, under one mutex (this process only). `EnsureEnv` creates it with an exclusive create
  and never overwrites. `SaveModelLocations` replaces the whole file (temp file and rename), so a hand edit of `.env`
  is lost; hand edits belong in `.env.user`.
- `SaveModelLocations` has two callers: the API below, and `extcatalog` when the uv platform is installed with a
  self-contained or custom model cache.
- The file is the default header plus `HUGGINGFACE_HUB_CACHE`, `HF_HOME`, `TORCH_HOME` and `XDG_CACHE_HOME`. An empty
  value is written as `# NAME=`. CRLF on Windows, LF elsewhere, always UTF-8.
- Nothing writes `.env.user`. The Model Location page keeps writing `.env` (decided, LAB-27).
- `LoadModelLocations` reads the two files only, not the process environment, with `.env.user` on top. So the page
  shows a `.env.user` value, a save copies it into `.env`, and editing it on the page has no effect while `.env.user`
  sets it.

## API (loopback, header `X-TTS-Core-Token`, otherwise 403)

- `POST /api/env/save-model-locations`: `Content-Type: application/json` (else 415), at most 64 KiB, one object with
  exactly the string fields `huggingface_hub_cache`, `hf_home`, `torch_home`, `xdg_cache_home`. Answers `"saved"`.
  A missing, unknown or non-string field is a 400. So is a value over 4096 bytes or with a control character: a line
  break would add a variable to a file every engine loads. A failed write is a 500.
- `GET /api/env/model-locations`: the same four values plus `install_choice`, what was chosen when the uv platform was
  installed (`model_cache` in `platforms/uv/platform.json`, empty when not recorded). A save refuses that field.

Values are never logged. The React UI reaches the two through `GET` and `PUT /api/go-data/model-locations`; the `PUT`
is local only.

## `config.json`

- A present file is used as is, with no merge with defaults. A missing one means port 7770, host `127.0.0.1`, open the
  browser. This package never creates or writes it.
- `ConfigError`: `gradio_interface_options`, or its `auth`, `server_name` or `server_port`, is missing; the port is
  not a number in 1..65535; `server_name`, `auth` or an `ssl_*` option has the wrong shape. A null or empty
  `server_name` means `127.0.0.1`.
- Values are read the way Python did: `server_port` may be a string; `inbrowser` and `share` follow truthiness, so the
  string `"false"` is true.
- `auth` is still parsed (a string is split on `:` and only the first two parts are used), but nothing checks a login.
  The Settings page can only remove it.
- `Credential`, `Auth`, `SSL` and `PortPlan` redact passwords when printed. Read the password field only where it is
  needed, and never put it in the environment or a log.

## Port plan

- The public port is `server_port` on `server_name`. With `--docker` it is `0.0.0.0:7770` whatever the config says.
  `PublicPortFor` gives that port before `Plan` runs.
- The launcher passes `Flags{NoReact: true, Docker: ...}` because it runs the React UI itself. Its UI port comes from
  `REACT_UI_PORT` in the launcher's own environment, so that line in `.env` or `.env.user` does not move it.
- The rest reproduces what `server.py` computed for Gradio and is read only by this package's tests: `ParseFlags`,
  the other flags, and the other `PortPlan` fields (Gradio port 7767, `Env()`, proxy tree port, share, browser URLs,
  auth).

## Golden file and what is unverified

- `testdata/golden.json` records what the real Python did (3.10.11, python-dotenv 1.0.0, Windows). It cannot be
  regenerated: the files `gen_golden.py` ran are deleted. The tests check the Go port against it.
- Not verified: case-sensitive (Linux, macOS) loading was never compared with real Python; it has hand-written tests
  only.
