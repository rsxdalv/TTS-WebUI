# Host

Read-only analysis. Checked: PR 815 head `61858dd4`, merged branch `ce80de58` (PR + main `6b25d5a0`),
main `93847316` (one commit newer than the merge, "offer each engine's default models" #869; `git merge-tree`
merges it cleanly), engine clones in `/home/user/engines` (68 repos). Line numbers are those of the merged branch.

## Red checks on PR 815

Both are caused by the PR's own diff. Both still fail after merging main. Main is green on both workflows
(`Tests` and `Test if React UI builds`, runs on `93847316` and `6b25d5a0`). All other PR checks passed.

### `lint` (workflow Tests, job 148602749370, run 48387746084)

Failing step: "Check code formatting with ruff" (`ruff format --check tts_webui tests`, ruff 0.17.6):

    unformatted: File would be reformatted   (x4)
    4 files would be reformatted, 81 files already formatted
    ##[error]Process completed with exit code 1.

Files: `tests/test_generation.py`, `tts_webui/decorators/gradio_dict_decorator.py`,
`tts_webui/generation/effects.py`, `tts_webui/generation/models.py`. The later steps (ruff check, mypy) were skipped.

Main's workflow has since changed: ruff is pinned to 0.17.8, `conftest.py` is included, mypy is gone.
Reproduced with 0.17.8: PR head fails (4 files), merged branch fails (same 4), main passes (79 formatted).
`ruff check` passes on all three.

Smallest fix, formatting only (run after any other code change to the PR):

    pip install ruff==0.17.8 && ruff format tts_webui tests conftest.py

Verified in a scratch worktree: 4 files reformatted, then format check and `ruff check` both pass. The changes are
line wrapping plus `""""x"` -> `""" "x"` in two docstrings of `effects.py` (lines 46 and 58); 36 lines in total
with the test fix below.

### `build` (workflow "Test if React UI builds", job 148602747540, run 48387746004)

Failing step: "Unit tests" (`npm test`). `npm ci` and `tsc --noEmit` passed; the static export step was skipped.

    FAIL src/catalog/catalog.test.ts > the downloaded catalog > has entries in the groups the page has tabs for, ...
    AssertionError: expected 0 to be greater than 0
     at src/catalog/catalog.test.ts:213   expect(c.decorators.length).toBeGreaterThan(0);
    Test Files 1 failed | 96 passed; Tests 1 failed | 982 passed

Cause: the PR empties `"decorators"` in `extensions.json` (its Go test was updated, the frontend test was not).
Reproduced: PR head fails, merged branch fails (line 224; 1 failed, 1132 passed, 1 skipped), main passes (27/27).

Smallest fix:

```diff
--- a/frontend/src/catalog/catalog.test.ts
+++ b/frontend/src/catalog/catalog.test.ts
@@ the downloaded catalog
     expect(c.groups["text-to-speech"].length).toBeGreaterThan(5);
-    expect(c.decorators.length).toBeGreaterThan(0);
+    expect(c.decorators).toEqual([]);
```

Verified: the file then passes 27/27. `tsc --noEmit` and `npm run build:static` pass on the merged branch.

### Also run on the merged branch

`pytest` 128 passed (main 119). `go test ./...`, `go vet ./...`, `gofmt -l .` clean (Go 1.27.5; `-race` not run).

### Side finding, on main, not PR 815

`go run ./internal/bundle/mkpayload` (the release build, `.github/workflows/release-core.yaml:76`) fails with
`mkpayload: git tracks nothing under engine-repos`. `tracked` at `core/internal/bundle/mkpayload/main.go:30` still
lists `engine-repos`, which #834 (`a796e0f0`) removed. The next `core-v*` release will not build until that entry
goes. This matters here: shipping B to release-binary users needs a new release.

## How engines get tts_webui

**From the host's install folder, never from pip.**

- An engine process is `<venv python> -m tts_webui.extensions_loader.proxy_harness` (or
  `tts_webui.zero_gradio.shim_harness`): `core/internal/serverpy/extprocs/extprocs.go:70,81`.
- It is started with the install root as working directory (`extprocs.go:330`, `m.opts.Root.Dir()`). `-m` puts the
  working directory first on `sys.path`, so `tts_webui` is the folder in the install. The only `PYTHONPATH` addition
  is the gradio stand-in for the shim (`extprocs.go:413-419,461`).
- The venv install is torch, then the catalog entry's requirements plus `compatibility`
  (`core/internal/platform/uv/entry.go:25,155-170`). The host package is not in that list, and no engine
  `pyproject.toml` declares it (the `tts-webui.*` dependencies are forks of model libraries). The root
  `requirements.txt:1-4` says it is for tests only.
- Engines are installed from `git+...@main` (56 entries in `extensions.json`), so an install or update of an engine
  takes whatever is on the engine's main that day, whatever the host's age.

**Which hosts lack B** (all of them until 815 merges; afterwards):

| Channel | What `tts_webui` it has | Gets B |
|---|---|---|
| Release binary `core-v3.0.0` (2026-12-09, `bfdcc203`, the PR's base), MSI/winget | bundled in the binary (`core/internal/launcher/bundle.go`) | only with a new release (see mkpayload above) |
| Installer zip, release `v0.0.0`, rebuilt on each push to main | copy in the install folder | when the user runs the update (`launcher/archive.go:102`) |
| git clone | the checkout | on `git pull` |

**A migrated engine on a host without B** (no decorators, plain function into `dictionarize`):

- It imports and starts. `dictionarize` exists and applies nothing.
- Generate runs the whole inference, without seeding. No wav, no JSON, no History entry.
- With `metadata`/`folder_root` in `outputs` (the usual shape, e.g. kokoro `main.py:383-389`) the call then fails:
  `unmap_outputs` raises `KeyError: 'metadata'`. Reproduced against main's `dictionarize`.
- With only `audio_out` in `outputs` it would look fine and save nothing.
- `ace_step` and `higgs_v2` do not use `dictionarize`, so they save nothing even on a B host unless patched to call
  `with_effects` or `@generation`. Direct callers of a formerly decorated function (e.g. `f5_tts`
  `openai_api_adapter.py:66,77`) stop saving on every host.

**Version gates.** None usable today.

- `extension_platform_version` is display metadata: copied at `extcatalog/entries.go:15`, shown by
  `frontend/src/pages/tools/mergedCatalog/ItemCard.tsx:119`. Nothing compares it.
- Catalog `requires` is names only, "with no version range" (`core/internal/platform/requires/requires.go:1-3`).
- The engine process is given no host version (`extprocs.go:443-470`).

What an engine can do is detect the feature: `tts_webui.generation` arrives in the same commit as the
`dictionarize` change.

```python
try:
    from tts_webui.generation import with_effects  # noqa: F401 - this host's dictionarize applies the effects
    tts_ui = tts
except ImportError:
    tts_ui = tts_decorated  # the legacy stack, defined here; delete when pre-B hosts are dropped
```

The fallback keeps the decorator lines in the engine for a while. The alternative (hold engine pushes until a
release with B is out) still breaks release-binary users who update an engine but not the app. Owner's choice.
On a B host, an unmigrated engine is safe: the decorator-extension names are pass-throughs and a finished result
(`folder_root` + `metadata`) is not saved twice (`generation/effects.py:62,116`).

## What to delete, in order

The hard constraint: **an engine already installed in a venv imports the host modules at import time**. Deleting a
module breaks every such copy (ImportError at engine start) as soon as the host updates, until the user updates that
engine. 28 repos import something from `tts_webui.decorators` or `extensions_loader`. So the Python modules go last,
and preferably stay as small pass-through stubs.

### Step 0 - merge and ship

Fix lint/build in 815, merge, fix mkpayload, cut a core release. Nothing is deleted.

### Step 1 - Go decorator support (independent of the engines; can follow 815 directly)

The Python loader in B only reads `TTS_WEBUI_DECORATORS` to print "retired and ignored". Go and Python ship together
in the zip and the binary. (A git clone running a new binary with pre-B Python would fall back to
`bridge.extcatalog.resolve`, so do not ship this without B.)

| Item | Where |
|---|---|
| `DecoratorsEnv`, `DisabledNames`, the `decorator` branches of `Resolve`, `DecoratorEnv()` | `core/internal/serverpy/extcatalog/resolve.go:12-15,48-51,78-80,117-119,123-141` |
| Env hand-over | `core/internal/launcher/serverpy.go:211-212` (`ExtraEnv`); comment `extprocs/extprocs.go:141` |
| `Store.Decorators()`, `kind == "decorator"` | `extcatalog/catalog.go:180-188,195-198,253`; `requires.go:46`; `handler.go:25` |
| Catalog merge and document | `extcatalog/catalogdata.go:134-140,154,209`; `entries.go:153` |
| `disabled_decorators` | `appconfig/appconfig.go:73`, `lists.go:10,48`; Python twin `tts_webui/config/load_config.py:32` |
| Launcher list | `core/internal/launcher/extensions.go:103,132,174` |
| React state route accepts `decorator` | `core/react_ui_backend/core_extensions.go:62,136` |
| Python bridge, only the loader used it | `tts_webui/core_bridge/extcatalog.py`; `core_bridge/__init__.py:15,25` |
| Tests to edit | `extcatalog/{resolve,extcatalog,catalogdata,lists,entry,catalogfetch}_test.go`, `appconfig/lists_test.go`, `appconfig/testdata/golden.json`, `launcher/extensions_test.go`, `react_ui_backend/core_extensions_test.go`, `tts_webui/core_bridge/test_core_bridge.py:106,520-545`, `tests/conftest.py:98` |

Keep: `Resolve("interface", ...)` (`launcher/autostart.go:44`). Keep tolerating a `decorators` key in a user's
`extensions.external.json` and in a fetched catalog (ignore it, do not reject). The comments naming the legacy
decorators in `platform/openai/save.go:14-15,124,174` describe the layout Go writes; reword only.

Frontend (same step):

- `frontend/src/catalog/model.ts:14,37,77,92,103-108`; `types.ts:12,31-35,42-53`;
  `catalog.test.ts:41-60,82-99,118,184,224,232-235`
- `frontend/src/pages/launcher/ExtensionsView.tsx:43`; `launcher/extensions/model.ts:13-19,33,55,73`;
  `launcher/extensions/types.ts:10`; `launcher/platformGroup.test.ts:4,14-16`
- `frontend/src/pages/tools/merged-catalog.tsx:272`; `mergedCatalog/ItemCard.tsx:27,36`; `mergedCatalog/items.ts:1,21`

Catalog and docs:

- `extensions.json:1089` and `core/internal/serverpy/extcatalog/catalogdata/extensions.json:1092`: `"decorators": []`.
- The catalog copy also has an interface entry "Decorator Extensions List"
  (`catalogdata/extensions.json:33-43`, repo `extension_decorator_list_tab`, which `git ls-remote` cannot read
  anonymously: missing or private). Remove it.
- `documentation/external_extensions.md:35-70`.
- Not verified: the online catalog (`rsxdalv/tts-webui-extension-catalog`, `catalogfetch.go:23`) may still list
  Save Ogg, which would bring the entry back over the embedded one. This session has no access to that repo. Check
  its `lib/extensions.json` and `extensions.external.json`.

### Step 2 - migrate the engines

Includes `ace_step`, `higgs_v2` (no `dictionarize`), direct callers of decorated functions, and the private metadata
decorators of bark and musicgen.

### Step 3 - host Python (after engines are migrated AND old installed copies are accepted as broken or stubbed)

Order matters: `tts_webui/decorators/__init__.py` imports every module, and both `generation/effects.py:29-37` and
`gradio_dict_decorator` are imported through that package. Edit `__init__.py` with each removal.

| Module / symbol | Engine repos using it | Fate |
|---|---|---|
| `gradio_dict_decorator.py`: `dictionarize` (:112) | 23 | **keep** (B lives in it) |
| same: `dictionarize_wraps` (:192) | 2 (chatterbox, tortoise_tts) | **keep** |
| same: `gradio_dict_decorator()` (:4-58) | 0, nothing in-tree | delete now |
| `decorator_interrupt.py`: `interruptible` (:62), `InterruptButton` (:54) | tortoise_tts (`api.py:7,87`, `ui.py:3,85`); chatterbox and higgs_v2 have their own copy | **keep**, or move into tortoise first |
| `decorator_add_base_filename.py`: `_add_filename`, `_make_dirs` (:28-40) and the two helpers above them | used by `effects.py:29` | move into `generation/`; decorators :42-87 go |
| `decorator_save_metadata.py`: `_add_metadata`, `_save_metadata_to_result` (:8-61) | used by `effects.py:33` | move; decorators :63-85 go |
| `decorator_save_wav.py`: `_save_wav` | used by `effects.py:37` | move; decorators :15-67 go |
| `decorator_save_musicgen_npz.py`: `save_npz_musicgen` (:10) | audiocraft_mac, bark_legacy | **keep** (move to `utils/`) |
| same: `decorator_save_musicgen_npz` (:20) | audiocraft, audiocraft_mac, magnet, musicgen | after those four |
| `decorator_add_date` / `_model_type` / `_save_wav` / `_add_base_filename` / `log_generation` / `log_function_time` | 25-26 each | after all |
| `decorator_apply_torch_seed` / `_save_metadata` | 24 / 22 | after all |
| `*_generator` variants, `log_generator_time` | 1-3 each (bark, chatterbox, tortoise_tts) | after those three |
| `format_date_for_file` | bark (also in `decorator_add_base_filename.py:14`) | move with filename helpers, keep the name importable |
| `extensions_loader/decorator_extensions.py` | 27 | last of all; 4 one-line functions |
| `utils/log_generation.py`, `utils/timer_seed_contexts.py` | used by `effects.py:39-40` | keep |

`proxy_harness.py` and `get_theme.py` in `extensions_loader/` are not part of this.

Tests that go or move with step 3: `tests/test_decorators.py`, `tts_webui/decorators/test_save_metadata.py`, the
legacy comparison in `tests/test_generation.py:70-110`, `core_bridge/test_core_bridge.py:520-545`.

In-tree Python users besides these: none. `extensions/builtin` (only the huggingface cache manager), `packaging/`
and `installer_scripts/` import none of them. `tts_webui/openai_adapters` does not exist.
`tts_webui/database/decorators.py` is unrelated (database logging).

Stub option: keep `tts_webui/decorators/*` import paths as identity decorators (model-type ones as factories). Old
`dictionarize` engines still save, via B. Old `ace_step`, `higgs_v2` and direct callers would silently stop saving,
so those need updating before the stubs replace the real code.

### Step 4 - per-engine unload buttons (separate from decorators; not ready)

`GET /models` and `POST /models/unload` exist on engine processes (`generation/models.py:74-90`, registered at
`proxy_harness.py:34`, `shim_harness.py:165`) but **nothing in Go or the frontend calls them**. Order:
(a) Go route that reaches `/<pkg>/models/unload`, (b) switch frontend and engine pages, (c) delete buttons and entries.

- `engineOwners` `core/react_ui_backend/gradio/gradio_engines.go:37,41,52,56,61,65,87,91,98`; handlers
  `gradio/gradio.go:1176,1185,1188,1211,1217,1223,1229,1238,1250`; allow-list
  `extui/ext_pages.go:66,71,74,78,87`.
- Frontend: `components/MahaInputs.tsx:91`, `RVCInputs.tsx:51,97`, `TortoiseInput.tsx:272`,
  `modelsFnFactory.tsx:20` (used by the Musicgen and Magnet selectors), `schema-ui/bundled.ts:26`,
  `schema-ui/pages/chatterbox.{json,tsx}`.
- Engine-shipped pages call these URLs: `ui/extension.json` of chatterbox, maha_tts, mms, stable_audio,
  tortoise_tts. Removing the Go routes breaks installed copies.
- `utils/list_dir_models.py:51` `unload_model_button` is imported in 34 places across the engines: keep or stub.
- `stable_audio` and `mmaudio` do not use `manage_model_state`, so `/models` cannot unload them.
