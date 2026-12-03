# piplist

Lists the main Python environment's packages with `pip`: in-process for `extcatalog`'s installed state and
versions (`Store.Cached`, 30 s, dropped after installs and uninstalls), and over HTTP. Only a launch with
`--system-python` has a main environment.

## API (loopback, header `X-TTS-Core-Token`, otherwise 403)

`GET /api/pip/list` runs pip each time:

- 200: `[{"name": str, "version": str}, ...]`.
- 409: `{"error": "no Python environment", "code": "no_python"}`, the default install's answer. A state, not a
  failure (the core runs without Python), so not logged.
- 502: `{"error": str}`, also logged: pip failed (exit error and the first 3 stderr lines, cut at 300 bytes), timed
  out, or printed something unreadable.

The React front relays it as `GET /api/go-data/pip-list`; no page in `frontend/` calls that.

## How the list is made

`python -m pip list --format=json --disable-pip-version-check`, resolved by the platform, run in the project root.
Go asks pip instead of reading `site-packages` because pip answers from the interpreter's own `sys.path` (editable
installs, `.pth`, egg-info, user site), so Go does not guess the layout per platform.

- One pip at a time, 2 minute timeout.
- Output before the first `[` is skipped: some setups print a warning there.
- Empty names are dropped; order is name ignoring case, then exact name, then version.
- Only pip's stderr is logged, never the package list.

## Known limit

The 16 MiB output cap does not work: `limited` embeds `bytes.Buffer`, whose `ReadFrom` takes the output without
calling `Write`, so everything is kept and "output too large" is never reported.
