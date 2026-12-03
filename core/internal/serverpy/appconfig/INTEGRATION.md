# appconfig

`appconfig.Store` reads and changes `config.json`. The launcher mounts it on its loopback control API
(`launcher/serverpy.go`), and the launcher's Extensions page uses a second `Store` on the same file
(`launcher/extensions.go`). Python reads the file itself: `load_config()` opens it, writing the default first when
there is none, and `get_config_value` re-reads it at most every 3 seconds.

## API (loopback, header `X-TTS-Core-Token`, otherwise 403)

- `GET /api/config`: the file's bytes. A missing file is first created from the same defaults as `default_config` in
  `tts_webui/config/load_config.py`.
- `PUT /api/config`: replaces the document and answers `{"ok": true}`. `Content-Type` must be `application/json`
  (415), the body at most 8 MiB (413) and a JSON object whose `gradio_interface_options.server_port`, when present,
  is an integer (400).

## Operations (single-setting changes)

Each is a POST under `/api/config/` with a JSON object body; unknown or missing fields are 400. Under the `Store`
mutex it reads the file (creating the default), changes one thing, validates, and writes, so concurrent operations on
one `Store` cannot lose each other.

| op | body | answer |
|---|---|---|
| `extension-enable` / `extension-disable` | `package_name` | `{changed, disabled, info}` |
| `extension-toggle` | `package_name` | `{changed: true, disabled, info}`; Go decides from the file |
| `extension-autostart` | `package_name`, `enabled` (bool) | `{changed, enabled}` |
| `extension-ui-stage` | `package_name`, `ui_stage` | `{changed, ui_stage}` |
| `set-value` | `namespace`, `key`, `value` (any JSON) | `{changed: true}` |
| `replace-section` | `namespace`, `values` (object) | `{changed: true}` |

- `info` is a ready-made toast text that asks for a restart.
- Enable, disable and autostart add to or remove from `extensions.disabled` / `extensions.autostart`: adding appends
  only when absent, removing drops every occurrence, both are idempotent. A missing list or section is created.
- A section or list of the wrong type is refused (400), never overwritten. `replace-section` is the exception: it
  replaces whatever the namespace held.
- `package_name` must match `[A-Za-z0-9][A-Za-z0-9_.-]{0,199}`. `namespace`, `key` and the keys of `values` are 1 to
  200 bytes without control characters.
- `ui_stage` is `classic`, `mirror`, `lite` or `bundled`, stored as `extensions.ui_stage.<package_name>`; `""` removes
  it. It is the local choice and wins over the catalog's in both directions.
- `server_port` is checked as for `PUT`, so a non-integer already in the file makes every change fail until it is fixed.

## Reading the extension lists

`Store.ExtensionLists()` is what `extcatalog` and the launcher's Extensions page read, under the same mutex as every
write: `disabled`, `autostart`, `disabled_decorators` and the `ui_stage` overrides. A missing section or key is empty,
and reading creates the default file like `GET`. A list of another type is an error; entries that are not strings are
dropped (they match no package name). A wrong type under `ui_stage` is ignored instead: it only picks a view, and a
typo there must not stop the lists from loading.

## Bytes

The file is written as Python's `json.dump(data, f, indent=2)` writes it: key order kept (a duplicate key keeps its
first position and last value), strings ASCII-escaped (including `\u007f` and surrogate pairs), no HTML escaping, no
trailing newline. Numbers keep the literal they arrived with (`1e-7` stays, where Python would write `1e-07`). The
write is a temp file plus rename.

`testdata/golden.json` holds what the real `json.dump` produces, and the tests compare byte for byte. Regenerate it
from the repo root with the project Python:
`python core/internal/serverpy/appconfig/testdata/gen_golden.py core/internal/serverpy/appconfig/testdata/golden.json`

## Logging

Values are never logged, because `auth` and `ssl_keyfile_password` are secrets. A change to `server_port`,
`server_name`, `auth`, `share` or `ssl_*` under `gradio_interface_options` logs the key names and says a restart is
needed. A warning follows a write whose result `appenv.ParseConfig` (the launcher's reading of the file) rejects.

## Callers

- `react_ui_backend` relays `extension-enable`, `-disable`, `-autostart` and `-ui-stage` for the browser; its settings
  pages and notices read with `GET` and write whole sections with `replace-section`.
- Python's `bridge.config` (`tts_webui/core_bridge/config.py`) wraps every operation except `extension-ui-stage`, and
  `set_config_value` and `save_config_gradio` go through it. Nothing in the app sets `TTS_CORE_URL`, and `extprocs`
  strips it and the token from engine processes (third-party code must not get the token), so there these calls raise
  `CoreBridgeError`.

## Known limits

- The control API and the launcher's Extensions page have their own `Store` and mutex, so writes from both at the same
  moment can lose one.
- `replace-section` writes a whole section: a caller that read it first loses any change made to it in between.
