# logview

The Go side of Settings > Logs (`frontend/src/components/settings/LogsSettings.tsx`; the old `/tools/log_viewer`
address redirects there): list, read, search, analyse and delete the `*.log` files in `installer_scripts/logs`.
All the file work is here, so the path checks live in one place.

The launcher mounts the API (`launcher/serverpy.go`). The React server forwards `/api/go-data/logs/{op}` to
`/api/logs/{op}` for the operations below only (route group `core-logs`, `react_ui_backend/core_routes.go`). Its
`POST` routes delete files and are `LocalOnly` (`react_ui_backend/claims.go`); the `GET` routes are not.

## API

A loopback client with the header `X-TTS-Core-Token`, otherwise 403. `file` is always a bare file name in the logs
directory, never a path.

| op | request | answer |
|---|---|---|
| `GET files` | | `[name, ...]`, newest first |
| `GET pip-logs?kind=install\|uninstall` | | `[{name, file}]`; `name` has the `pip-install-`/`pip-uninstall-` prefix and `.log` removed |
| `GET stats` | | Markdown: file count and total size (MB) |
| `GET summary?kind=` | | `install`: counts + status of the 10 newest installs; `uninstall`: count line |
| `GET info?file=` | | Markdown: name, size (KB), modified |
| `GET analyze?file=` | | Markdown: status, counts, first unique lines |
| `GET read?file=&search=&max_lines=` | | text; `max_lines` is required, 1..100000; `search` ignores case and applies before the line limit |
| `POST delete {file}` | | `{status, files}` |
| `POST delete-all {}` | | `{status, files}` |

An unknown query parameter on a `GET`, a bad value, unknown or extra body fields, a `Content-Type` other than JSON
and a body over 64 KiB are 400. Errors are `{"error": ...}`.

Messages meant for the page's text stay in-band (200), among them `File not found`, `Log file is empty`,
`No matches found for 'x'`, `[Showing last N of M lines]`, `Error reading file: ...`, `Successfully deleted x` and
`Deleted N log file(s)` (plus `Errors:` lines).

## Path safety

Client text picks which files are read and deleted, so:

- A name is one path element ending in `.log` (any case), at most 255 bytes: no `/`, `\`, control characters or
  any of `<>:"|?*` (hence no drive letter or UNC), no leading `.`, no trailing space, no Windows reserved device
  name. Windows is the strictest platform, so its rules apply everywhere. Separators are rejected, not translated.
  Anything else is 400.
- The only path built from it is `installer_scripts/logs/<name>`.
- Only regular files. The listing skips directories and symlinks; read, analyse, info and delete `Lstat` first and
  refuse anything else (400). Reading also compares the opened file with the `Lstat` result (`os.SameFile`), so a
  swap between check and open is refused. A symlinked file is never followed or deleted.
- `delete-all` removes only the files the listing shows. Deletes are serialised.
- The logs directory itself is not checked: if it is a link, it is followed.

## Behaviour

- A missing logs directory is an empty list. This package does not create it; an install that writes a log does
  (`extcatalog`, `writeLog`).
- At most the last 32 MiB of a file are read. `read` says so in the text; `analyze` and `summary` do not, so for a
  larger file their result covers that tail only.
- `analyze` lists the first unique matching lines in file order (5 success, 10 error, 5 warning).
- `summary` and `analyze` judge status differently and can disagree: `analyze` says FAILED on any error line, while
  `summary` shows ✅ for a log that has errors and also `Successfully installed` or `Requirement already satisfied`.
- Logged: `logview: deleted <name>`, `logview: deleted N log file(s)`, and failures answered with 500. File
  contents, search terms and listings are never logged.

## Not verified

- The symlink test (`TestSymlinksAreNeverFollowed`) skips itself where symlinks cannot be created.
