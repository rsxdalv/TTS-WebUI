# launcher: setup steps, archive update and app start

The Go launcher (`tts-webui`) sets up an install without micromamba, updates it and runs the app: the Go side (router,
control API, engine processes) and the React UI. It starts no Python app process. Each engine has its own environment,
installed from the Extensions page. Nothing reads an old `installer_files/` env; an old install is left as it is.

## Steps and app routes

- `GET /api/steps/status` answers `[{step, done, running, detail, checking, restart}]` for `download`, `preflight`
  and `update`. `detail` says that an update is waiting or why that could not be checked.
- The update check never holds up that answer: it runs in the background and is cached for a minute. Until the first
  result the step is `done` with `checking: true`.
- While `download` or `update` runs, a POST of `download`, `preflight` or `update` is a 409. The `download` and
  `update` log streams end with exit code 1 when they failed.
- Starting the app does not depend on the update step.
- `POST /api/app/{start,stop}` take `?part=react-ui`, the only part; any other value is a 400.
- `GET /api/launcher/info` is on the app's control API (header `X-TTS-Core-Token`, otherwise 403) and answers
  `{launcherPort}`. The React UI reads it as `GET /api/go-data/launcher`.

## Updating an archive install (`archive.go`, `download.go`)

- The installer zip holds the repository with `.git`, the launchers, `frontend/out` and, at its root, `archive.json`
  (`{commit, built}`). CI (`update-full-repo-zip.yaml`) publishes the same file beside the zip as
  `tts-webui-installer.json`, so a check is one small request and needs no git.
- `TTS_ARCHIVE_URL` replaces the release zip's URL (a mirror, a test server); the `.json` URL follows from it.
- An install that cannot be checked is never reported as up to date: a git clone is told to use `git pull`, a folder
  with neither `archive.json` nor `.git` that its version is unknown, and a failed request gives its error.
  `archive.json` is looked for first, because an archive install has `.git` too.
- `POST /api/steps/update` stops the app (its files are about to change), downloads the zip and extracts it over the
  install. The page then offers a restart (`POST /api/launcher/restart`).
- `archive.json` is extracted last, so an interrupted update is still offered. A failed download or extraction removes
  `release.zip`. Zip entries that point outside the install folder are refused.

Limits:

- **The zip has no checksum or signature.**
- Extraction is not a staged swap: an interrupted update leaves old and new files mixed until it is run again.
- Tracked files are overwritten, so local edits to them are lost, the sample voices and a few files under `data/`
  included. `outputs`, `favorites`, `config.json` and `.env` are not in the zip.

## Replacing the running launcher (`selfswap.go`)

Windows cannot overwrite a running exe, so the zip entry that is the running launcher is written as `<exe>.new`. At the
next start, or on a restart from the page, `SwapPendingBinary` renames the exe to `<exe>.old`, moves `.new` into place,
runs it with the same arguments and exits with its code. A failed swap is reported on stderr and the old launcher keeps
running.

## React UI (`react_ui_mode.go`)

- The archive ships `frontend/out`; no Node process runs.
- When the React UI front starts without an export, or with one built from another commit than the install (known
  only when git is on PATH), the launcher first runs `npm run build:static`. That needs Node on PATH. A missing export
  also needs the installed dependencies; without them the user is told to run Update or download the zip again.
- A failed build stops the start and never falls back to an old export. Route claims the export needs must not be
  switched off (`TTS_GO_ROUTES`).

## Docker and Colab

Both run with `--system-python`: Python and uv come from PATH. The Dockerfile and
`documentation/notebooks/google_colab.ipynb` install the uv version the uv platform pins (`platform/uv/pin.go`), so
change them together. The image builds `frontend/out` in a Node stage, has no Node, and copies the checkout being built
rather than cloning `main`. `--share` is accepted and ignored.

## Not verified

- The Docker image build and start since the Gradio host was removed, and the Colab notebook.
- The archive update on Linux and macOS (unit tests only), with the app running, or interrupted since `archive.json`
  moved to the end (unit test only).
- The binary swap under a supervisor script, and killing only the old parent process after the Windows swap.
