# history

The filesystem side of generation history: the folders under `outputs/`, `favorites/` and `collections/<name>/`.
`launcher/serverpy.go` always mounts it on the loopback control API; there is no switch and no Python fallback.

The paths it is given come from a client and end up in recursive deletes and copies, so the path checks live here,
in one place.

Who calls it:

- The React History pages, for their actions only, through `core/react_ui_backend/data_outputs_write.go`:
  `create-collection`, `copy`, `delete`, `open-folder`, `save-to-voices`. The pages' lists do not come from here:
  `react_ui_backend` reads those folders itself.
- `collections`, `items`, `rows` and `select` are only wrapped by the Python bridge
  (`tts_webui/core_bridge/history.py`, `bridge.history.<op>(...)`). The Gradio tabs that used it are gone, and in
  this repository only the bridge's own tests still call it. They stay until nothing needs them.

## API (loopback, header `X-TTS-Core-Token`, otherwise 403)

Paths are relative to the project root. `/` and `\` are both accepted; answers use `/`. POST bodies must be
`application/json`, at most 1 MiB, with no unknown fields. Errors are `{"error": "..."}`: 400 bad path or body,
403 token or non-loopback (also when no token is configured), 404 missing, 405 wrong method, 409 target exists,
500 anything else.

| Method and path | Body / query | Answer |
|---|---|---|
| `GET /api/history/collections` | | `["outputs","favorites","collections/<name>",...]` (names sorted) |
| `GET /api/history/items?collection=` | a collection | `["outputs/<dir>/<dir>.png", ...]`: PNGs that have a `.wav` next to them, sorted |
| `GET /api/history/rows?directory=` | a collection | see below |
| `GET /api/history/select?path=` | an item's `.png` or `.wav` | see below |
| `POST /api/history/create-collection` | `{"name"}` | `{"collections": [...], "ui": <Button "Created">}`; 409 if it exists |
| `POST /api/history/delete` | `{"directory"}` (a generation folder) | `{"ok": true}` |
| `POST /api/history/copy` | `{"directory", "to"}` (`to` = a collection) | a Button marker for `favorites`, a Dropdown marker otherwise; 409 if it exists |
| `POST /api/history/open-folder` | `{"directory"}` (a collection or a folder in one) | `{"ok": true}` |
| `POST /api/history/save-to-voices` | `{"npz"}` (an item's `.npz`) | the "Saved" Button marker; replaces `voices/<name>.npz` |

A collection is `outputs`, `favorites` or `collections/<name>`. "Save to favorites" is `copy` with
`to: "favorites"`. The JSON field names are the bridge's Python parameter names.

`items` searches at any depth and skips hidden entries and symlinks.

### `rows`

One row per folder directly in the collection, newest first (equal timestamps keep path order). A row is four
strings:

| # | value |
|---|---|
| 0 | the timestamp of the folder name, ISO 8601 (`2023-06-02T10:54:24`); `1970-01-01T00:00:00` when there is no valid one |
| 1 | the pretty name of the folder (`prettyName`) |
| 2 | how long ago it was made (`3 days ago`), or `Unknown` without a timestamp |
| 3 | `<collection>/<folder>/<folder>.wav`, whether or not the file exists |

The timestamp is the first `YYYY-MM-DD_HH-MM-SS` in `<collection>/<folder>`. Links, and folders whose name the path
rules refuse, are not listed, because they could not be selected either.

### `select` and Gradio markers

Go cannot build a Gradio component, so it sends a marker, `{"__gradio__": "Button", "props": {"value": "Saved"}}`,
and `tts_webui/core_bridge/gradio_resolve.py` builds it. That file accepts only the components and props it lists.

`select` answers one entry per output, by name:

| key | value |
|---|---|
| `bundle_name` | Markdown, the generation folder |
| `folder_root` | plain string, the generation folder (feeds delete/copy) |
| `audio`, `image` | Audio (value and label = the `.wav`), Image (the `.png`, or no value) |
| `json` | JSON, the item's `.json` (no value when missing, not JSON or over 32 MiB) |
| `npz` | Textbox, the `.npz` path, not checked here (feeds save-to-voices) |
| `delete`, `save_to_voices`, `open_folder` | Button, visible |
| `save_to_favorites` | Button, hidden when the item is already in `favorites/` |

An incomplete generation is still answered, so a broken folder can be selected and deleted: a missing `.wav`,
`.json` or `.png` is not an error. A `.wav` or `.json` that links elsewhere is an error; such a `.png` is not shown.

## Path safety

Every path a client sends for reading, deleting, copying or opening is accepted only if it

- starts with `outputs`, `favorites` or `collections/<name>`;
- has no `..`, `.`, empty element, absolute path, drive letter or `:`, no control characters or `<>"|?*`, no
  element starting with a dot or ending with a dot or space, no Windows device name (`CON`, `NUL`, `COM1`...), and
  no element over 200 bytes;
- resolves, after following links, to the collection root plus the same elements. A link below a root, and a
  linked `collections/<name>`, is refused. `outputs/`, `favorites/` and `collections/` themselves may be links.

`delete` and `copy` take only a folder strictly below a collection root, so a collection itself cannot be deleted
or copied. Collection names follow the same element rules.

`copy` never overwrites, refuses a tree holding a symlink or other non-regular file, copies into a hidden temporary
folder and renames, and creates `outputs/` or `favorites/` if missing. `save-to-voices` takes only a regular `.npz`
inside a folder of a collection, refuses a linked `voices/`, and writes through a temporary file. Writes are
serialised. `delete` and `open-folder` are logged.

`open-folder` starts the file manager on the machine the server runs on. It takes folders only, because
`explorer <file>` would run the file, and a caller must offer it only to someone at that machine
(`react_ui_backend` answers its delete and open-folder routes to local pages only).

## Known limits

- **A Windows junction as `outputs/`, `favorites/` or `collections/` mostly does not work** (`mklink /J`, say to a
  bigger disk). Folders under it answer 404 to `select`, `delete` and copying from them, `items` of it is empty,
  and under a junctioned `collections/` the collections themselves answer 404. `rows` of `outputs/` and copying
  into a junctioned `favorites/` still work (tried with Go 1.27.4). A directory symlink in the same place has not
  been tried on Windows.
- The link check compares paths ignoring letter case, also on case-sensitive filesystems, so a link whose target
  differs from its own path only in case would pass (from reading the code, not tried).

## Generation folders and `_source`

A generation is a folder `outputs/<date>__<model>__<title>/` holding files of the same name: `.wav` and/or `.ogg`,
`.json`, `.png`. `items` needs the `.wav` and the `.png`. The React page is `/outputs/<collection>`
(`frontend/src/pages/outputs/paged.tsx`).

The metadata may say where the clip was made, and the page's card then links back:

```json
"_source": { "page": "/assistant", "package": "tts_webui_extension.kokoro" }
```

Both fields are optional, and this package reads neither. Go writes `page` for the clips it saves
(`platform/openai/save.go`, `pageOf`); the Python decorator `tts_webui/decorators/decorator_save_metadata.py`
writes `package`, so an extension gets it only if it uses that decorator. `sourceOf` in `generationView.ts` has the
fallbacks for clips without it, and the checks on values that may have arrived with a copied folder.

## Alone

`cmd/historyd` serves only this API: `-root`, `-addr` (default `127.0.0.1:18081`), `-token` (default `dev`).
