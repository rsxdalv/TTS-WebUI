# magenta_rt3

Commit surveyed: `393f88d`.

## Wiring
- One generate path: `main.generate` (`main.py:48-57`), 9 decorators: `decorator_extension_outer`, private
  `_decorator_save_metadata` (`main.py:28-45`), `decorator_save_wav`, `decorator_add_model_type("magenta_rt3")`,
  `decorator_add_base_filename`, `decorator_add_date`, `decorator_log_generation`, `decorator_extension_inner`,
  `log_function_time`. No seed decorator. The private one has a leading underscore, so `strip_decorators.py` misses it
  (the spec lists it in `STRIP_EXTRA`).
- UI: `dictionarize(fn=generate)`, outputs `audio_out` + hidden JSON `metadata`, api `magenta_rt3_generate`.
  `magenta_rt3_unload` is a direct `.click` (no audio). Not a generator.
- No `openai_api_adapter.py`. No other caller of `main.generate` in the engine or the cloned engines. `cli.py` and the tests
  call the undecorated `api.generate`, which saves nothing under A or B.
- Model name: the decorator string equals the package suffix, so B needs no override.
- Seeds: none in the call. Through `dictionarize`, B applies `Seed` only when the call has `seed`, so it does not seed
  (checked: no `set_seed` call). `@generation("magenta_rt3")` would instead call `set_seed(-1)` before and after, which
  reseeds the global RNGs and needs torch. Use the boundary, not `@generation`.

## Stubbed result
Model loader faked (`api._load`, `api.assets_ready`); `main.generate` and `api.generate` run as published. Calls: two
generates with different settings, unload. No direct calls: there is no adapter.
- A: import ok, callable ok.
- B_legacy: import ok, callable ok, matches A.
- B_plain: import ok, callable ok, differs: `_hash_version` 0.0.2 instead of 0.0.3; `_type`, `models`, `license` lost;
  `_source` added.
- B_patch: import ok, callable ok, not a strict match: `_source` added and key order differs. Folder names, WAV bytes and every
  other metadata value equal (also compared as dicts).
- B_fixed: the same as B_patch (the proposed fix only moves `outputs`; the order still differs).
The same results with the real dependencies installed (nothing stubbed, loader still faked). The committed
`results/magenta_rt3.json` is the harness-venv run.

## Real result
- Install: ok on Python 3.12.3, CPU: torch 2.16.0+cpu, magenta-rt 3.0.0, jax/jaxlib 0.12.2, gradio 5.49.1, plus the app's
  per-venv list (`core/internal/platform/uv/entry.go:25`). `deprecated` and `mutagen` were not needed.
- Import: ok under A and B (real jax and `magenta_rt`). `api._patch_for_cpu()` applies to the installed package.
  `tests/`: 6 passed, 1 skipped (the model test).
- Callable with the model, and B matching A: not run. One model only (`mrt3_base`), a 10.9 GB download and 11.5 GiB of free
  RAM on CPU (`api.py:28-30`), over the survey limits; 5.9 GiB was free when checked. No model files were downloaded.

## Broken under A
None of these comes from the decorators.
- The app cannot install it: the catalog entry has no `"python"` (`extensions.json`, `magenta_rt3`; same in
  `core/internal/serverpy/extcatalog/catalogdata/extensions.json`), so the venv gets Python 3.10.11
  (`core/internal/platform/uv/pin.go:11`), while `magenta-rt==3.0.0` needs >=3.12. Checked with
  `uv pip compile --python-version 3.10`: unsatisfiable. The app's installer itself was not run.
- The extension's own page is rejected by the host: `ui/extension.json` maps to `/api/gradio/magenta_rt3_generate` and
  `..._unload`, which are in neither `extPageHostEndpoints` (`core/react_ui_backend/extui/ext_pages.go:325`) nor
  `gradioEndpoints` (`core/react_ui_backend/gradio/gradio.go:89`). Read from the code, not run. The Gradio tab is not affected.
- Latent, once those routes exist: the page uses `HyperParameters` with no `seed` in its state, which sends `seed: null`
  (`frontend/src/components/HyperParameters.tsx:26`, NaN in JSON); `omit` does not list `seed`, and the Gradio call refuses
  unknown keys (`core/react_ui_backend/gradio/gradio_client.go:843`). Read from the code, not run.

## Breaks only under B
- Nothing breaks with the published engine (B_legacy matches).
- With the patch, standalone `python -m tts_webui_extension.magenta_rt3.main` would name the model `unknown`
  (`__module__` is `__main__`, no `TTS_WEBUI_EXTENSION_PACKAGE`). Read from the code, not run; the same applies to any
  engine that relies on the package name.

## Patch
`documentation/core-rewrite/engine-patches/magenta_rt3-0001-generation-effects.patch`: removes the nine decorators, the
private metadata function and their imports; `generate` returns `metadata_extra` with `_hash_version` "0.0.3", `_type`,
`models`, `license`. No host change is needed to run it. It needs a host with PR 815: on `main`'s `dictionarize` it
would save nothing and fail on the missing `metadata` key (read from the code).

## Cutover notes
- Effort: small (one file). Risk: low for saving; the real model was never run.
- Owner: accept the metadata difference (same values; `_type`, `models`, `license` move to the end; `_source` added, which
  gives History a link back). Strict key order would need a host change to support it, not worth it.
- Owner: fix the catalog `"python"` (3.12 or 3.13) and add the two `/api/gradio` routes (plus `seed` in the page's `omit`),
  independently of the cutover.
- Release the engine patch only after PR 815 is in the hosts that install from `@main`.
