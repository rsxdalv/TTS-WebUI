# extcatalog: integration

Package `core/internal/serverpy/extcatalog`: the extension lists, the installs and uninstalls, and the answer to
"what loads". Every install of an extension, platform or model goes through it. It is mounted twice: on the app's
control API and, for use with the app stopped, on the launcher (see "Launcher-side use").

## API (loopback, header `X-TTS-Core-Token`, otherwise 403)

Errors are `{"error": "..."}`: 400 bad input, 403, 404 unknown package or path, 405 wrong method, 409 busy (another
install or catalog fetch) or a question the install needs answered, 500. POST bodies of `parse`, `add` and the
install operations are `application/json`, at most 4 MiB, unknown fields refused.

| Method and path | Body / query | Answer |
|---|---|---|
| `GET /api/extcatalog/list?kind=` | `interface` or `decorator` | the merged entries |
| `GET /api/extcatalog/catalog` | | `{source, fetched_at, tabsInGroups, decorators, tabs_not_recomended, broken, installs_error}`: the web catalog's data, every entry with `installed` and `version`; `broken` is kept apart and may name a package listed as another variant |
| `POST /api/extcatalog/refresh` | | fetches the catalog files: `{changed, fetched_at, source}`; 502 when the fetch fails |
| `GET /api/extcatalog/resolve?kind=&extension_class=` | | `{"extensions": [{package_name, name, requirements, proxy, enabled, autostart, installed, version, react_page}], "disabled_names": [...]}` (see "What loads") |
| `POST /api/extcatalog/parse` | `{"text"}` | `{"entries", "preview", "info"}`: the entries of pasted JSON that pass the check |
| `POST /api/extcatalog/add` | `{"entries": [...]}` | `{"status", "json"}`: appended to `extensions.external.json` |
| `POST /api/extcatalog/install` | `{"package_name"}`, optional `gpu`, `model_cache`, `model_cache_path`, `audiocpp_row` | NDJSON stream |
| `POST /api/extcatalog/install-entry` | `{"entry": {...}}`, optional `gpu`, `model_cache`, `model_cache_path` | NDJSON stream |
| `POST /api/extcatalog/uninstall` | `{"package_name"}` | NDJSON stream |
| `POST /api/extcatalog/check-dependencies` | `{"package_name"}` | NDJSON stream of a pip dry run |
| `POST /api/extcatalog/latest-version` | `{"package_name"}` | a JSON string |
| `GET /api/extcatalog/uv-platform` | | state of the uv platform and the GPU choices |
| `GET /api/extcatalog/table?kind=`, `picker?kind=&label=` | | Gradio component markers (Markdown table, Dropdown of installable packages) |

`install-entry`, `uv-platform`, `table` and `picker` have no caller in the repository.

The React front passes on a subset under `/api/go-data/extensions/`: the lists, the state, the catalog, its refresh
(local clients only), and `install`, `uninstall`, `parse` and `add` (privileged; see `CONTRACTS.md` section 6 and
`react_ui_backend/core_extensions*.go`). There `add` takes the pasted text, not entries, so the browser cannot skip
the parse.

### Streaming

`install`, `install-entry`, `uninstall` and `check-dependencies` answer `application/x-ndjson`: `{"line": "..."}` per
output line (stdout and stderr merged, `\r` and `\n` both end a line, blank lines dropped), `{"plan": [...]}` and
`{"step": {...}}` for a page that shows the steps, then `{"done": true, "ok": bool}`. A failure after the stream has
started is lines plus `ok: false`.

## Installs

- `install` looks the package up by name in the merged lists (interface first, then decorators), never takes a
  requirements string from the caller, and refuses built-ins.
- One install, uninstall or dependency check runs at a time per store (409). `WhileNoInstall` lets cleanup (remove the uv platform,
  clear the wheel cache) run only while no install does.
- What an entry `requires` (platforms, other entries) is installed first, and an entry that installed entries need
  cannot be removed (`platform/requires`). A requirement that cannot be installed refuses the install.
- The package names `audiocpp` and `onnx` install and remove those platforms.
- An install that has to install the uv platform answers 409 `needs: "gpu_choice"` (with the proposal and choices)
  until it carries `gpu`; the GPU is never guessed. A `git+` requirement on a machine without git answers 409
  `needs: "git"` before anything is downloaded.
- `"proxy": "native"` entries get their own venv `.venvs/<package>` from the uv platform (`platform/uv`); uninstall
  stops the running engine first (Windows will not delete a running `python.exe`) and removes the venv. ONNX engines
  and audio.cpp models go to their platforms.
- Other entries are installed in the main Python env: `python -m pip install <requirements> gradio==5.49.1`
  (requirements split like `shlex.split`), removed with `pip uninstall -y <package>`. An install with no main env
  (the default) installs none of these and refuses their dependency check.
- `check-dependencies` is `pip install --dry-run` of the requirements; it is refused for entries with a venv of their
  own, says the same words as an install and leaves the log of the real install alone. `latest-version` reads the last
  word of the `Would install` line of `pip install --dry-run --no-deps <package> gradio==5.49.1`, or answers
  `Already up to date (sometimes incorrect)`; the name must pass the requirement check because it becomes a pip
  argument.
- Logs go to `installer_scripts/logs/<operation>-<name>.log`. The name comes from the entry, so `<>:"/\|?*` are
  replaced by `_`.

### Requirements from pasted text are untrusted

`install-entry` installs the entry the caller gives (its own `requirements` and `proxy`), so it validates hard before
the entry's own requirements run (`entry.go`):

- The entry must have the 12 keys the parse step checks (400 otherwise).
- Each requirement must be a plain package name (PEP 508: `name`, `name[extra]`, `name>=1.0`) or an `https` /
  `git+https` URL (a host, a path without `..`, an optional `@ref`). It is a whitelist, so everything else is refused:
  anything starting with `-` (pip takes options from the same place: `--index-url`, `-e`), the shell metacharacters
  `` ; & | $ ` ``, control characters, local paths, `ext::` (pip runs the command), PEP 508 direct URLs
  (`name @ url`), and every other scheme (`http`, `file`, `git+file`, `ssh`, `git+ssh`).
- A refused requirement is a line in the stream and `ok: false`.

Requirements are passed to `pip` / `uv pip` as arguments, never through a shell.

**This check does not cover `add`.** `add` checks the keys and the `requires` list, not `requirements`, and a later
`install` by name reads them from `extensions.external.json` unchecked. That is the path "Add from JSON" on the
Extension Catalog page takes, so a pasted option or local path reaches pip.

## Lists

- Merged list: `extensions.external.json` over the catalog layer over `extensions.json`, plus the audio.cpp models;
  the first entry per `package_name` wins.
- `proxy` and `ui_stage` are taken from the project's `extensions.json` whenever it says one, whichever layer the
  entry came from: the web catalog lists what exists and does not know how this app runs it.
- The catalog layer is, file by file, the fetched copy (`data/extensions-catalog-fetched/`), else the clone
  (`data/extensions-catalog/lib/`), else the copy embedded in the binary (`catalogdata/`). See
  `documentation/core-rewrite/NATIVE-CATALOG.md`.
- A fetch writes nothing unless all three files arrive and pass the checks, and the source URL is the core's, never
  the request's. The app also fetches at start when the copy is older than 24 h.

### Writing `extensions.external.json`

Go is its only writer (`add`).

- Entries are appended to `tabs`; a `package_name` already there, or seen earlier in the same call, is skipped.
- A file that is not a JSON object, or whose `tabs` is not a list, is refused, not replaced.
- The write is atomic and keeps key order (`ordjson.go`, indent 4, UTF-8 as is), so a hand-edited file is not
  reshuffled.
- Pasted text is read by `pyjson.go`, CPython's JSON scanner, so error messages and positions are those of
  `json.loads` (golden file in `testdata/`, written by `make_pyjson_golden.py`). `NaN` and `Infinity`, which
  `json.loads` accepts, are refused: the file writer cannot write them back.

## What loads (`resolve.go`)

- The merged list reduced to the entries whose `extension_type` is the kind and `extension_class` the class, in
  merged order. An entry without `package_name` is skipped with a log line; a missing `name` is the `package_name`.
- `enabled` is "not in `extensions.disabled`" (interface) or "not in `extensions.disabled_decorators`" (decorators);
  `autostart` is "in `extensions.autostart`" (interface only). Disabled entries stay in the list.
- `disabled_names` (decorators) is the whole `disabled_decorators` list. It also holds decorator function names
  (`decorator_save_ogg`), which only the importing side can match.
- The lists are read from `config.json` on every call, under the config mutex. A value of the wrong type is an error,
  never read as "nothing disabled".
- Users: the launcher's autostart, the React state endpoint, and
  `tts_webui/extensions_loader/decorator_extensions.py`, the only Python that imports what is listed.
- Extension processes get no control token (third-party code must not hold it), so Go hands them the resolved
  decorators of both classes in `TTS_WEBUI_DECORATORS` (`{"outer": ..., "inner": ...}`), computed at each start.

### `installed` and `version`

- A venv entry is installed when `.venvs/<package>` is there and not half made; a built-in always is; anything else
  when `pip list` of the main env has the distribution (names compared after normalisation, not by `find_spec`, so a
  module whose distribution has another name counts as not installed). ONNX entries are answered by their platform.
  audio.cpp models are asked of their platform only for `requires` and the launcher's list, so `resolve` and the
  catalog do not report them as installed.
- `version` is the distribution's version, `""` for venv and built-in entries.
- The pip list is cached for 30 s and dropped after an install or uninstall.
- When pip cannot be read, `resolve` reports a pip-based extension as installed (the Python import is the real test),
  while the catalog and the launcher's page report it as not installed and say why.

## Launcher-side use

`core/internal/launcher/extensions.go` builds its own `extcatalog`, `appconfig` and `piplist` stores and serves, on
the launcher server behind its token (`X-TTS-Token`):

| Path | What |
|---|---|
| `GET /api/ext/list` | platform, interface and decorator rows with `installed`, `disabled`, `builtin`, `requires`; `warning` when pip could not be read; `app_running` |
| `POST /api/ext/enabled` | `{package_name, enabled}` writes `extensions.disabled` in `config.json` |
| `POST /api/ext/op/{install,uninstall,check-dependencies,latest-version}` | passed to the handler above |

The adapter runs after the launcher's guard, adds the store's internal token and marks the request loopback.
`parse`, `add` and `install-entry` (pasted text) are not mounted. The React pages `/tools/installed` and
`/tools/platforms` use these.

## Known limits and open questions

- The launcher and the app have separate stores, so separate install locks and config mutexes: both can install at
  the same time into the same files. An install made while the app runs takes effect at its next start.
- Whether extension processes should apply decorators at all is undecided (Rob).

`cmd/extcatalogd` serves the package alone on loopback (`-root`, `-addr`, `-token`, `-python`).
