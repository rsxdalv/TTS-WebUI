# vall_e_x

Engine commit `ad0c91b`. Paths below are inside `tts_webui_extension/vall_e_x/`.

## Wiring
- One decorated function, `generate_audio_gradio` (`main.py:22-33`): extension_outer, apply_torch_seed, save_metadata,
  save_wav, add_model_type("valle_x"), add_base_filename, add_date, log_generation, extension_inner, log_function_time.
  No private decorators. `manage_model_state("valle_x")` on the loader (`api.py:27`) is not system A and stays.
- UI path: `dictionarize` (`main.py:133`, api_name `vall_e_x_generate`), used by the Gradio tab and the React page.
  "Preview sentences" and "Preview tokens" are direct `.click` and return text. No other dictionarize'd function.
- Not a generator.
- `openai_api_adapter.py` calls the undecorated `api.tts`: saves nothing under A or B. The legacy adapter in
  openai_tts_api (`services/adapters.py:92-102`) calls the same function. No caller of `generate_audio_gradio` besides
  `main.py` in the cloned engines or this repo. Nothing reads result keys after the call.
- Model name `valle_x` differs from the package name `vall_e_x`.

## Stubbed result
- A: import ok, all 5 calls ok (short, sliding-window, tokenize, split, adapter).
- B_legacy: callable; matches A strictly.
- B_plain: callable; does not match: folders are `__vall_e_x__`, A writes `__valle_x__`.
- B_patch: callable; matches A except the position of `"outputs": null` in the metadata JSON.
- B_fixed: callable; matches A strictly.

On PR 815 as is, the patched engine is wrapped twice (`with_effects` here, again in `dictionarize`). Files are right,
but the console prints the parameter block twice (first as `Vall_e_x(...)`, then `Valle_x(...)`) and "Generated in"
twice. The proposed host fix removes this.

## Real result
CPU, Python 3.10, torch 2.14.1+cpu, gradio 5.49.1, tts-webui.valle-x 0.0.3, real weights (checkpoint 1.4 GB).
- Install: ok. Import: ok, after adding the host's own `gradio-iconbutton` requirement.
- Calls: generate (short, seed 1), tokenize, adapter: ok under A, B_patch, B_fixed. A repeats itself.
- B_patch: same WAV bytes and values as A, only the `outputs` position differs. B_fixed: matches A strictly.
- Not run for real: split and the long modes (see below), and the adapter over HTTP.

## Broken under A
- "Preview sentences" with English text raises `LookupError: Resource 'punkt_tab' not found` on a fresh environment
  (reproduced on the library function). `valle_x/utils/generation.py` calls the same function first in both long modes
  (`fixed-prompt`, `sliding-window`), so English long generation fails too (from the code, not run). The library ships
  only the old `punkt` data, and no `.py` in the host or engine downloads `punkt_tab`.
- Unload does not free the weights (from the code, not measured): `api.py:27-32` registers the string "Loaded", while
  the model, codec and vocoder stay in globals of `valle_x.utils.generation`.
- `demo.py:2` does `from main import ...`, but `main.py` uses a relative import (from the code, not run).
- Legacy openai_tts_api adapter passes `prompt`/`language`/... twice when the client sends them (`TypeError`);
  the engine's own adapter already fixes this.
- Possible, not verified: `valle_x` imports `pkg_resources` without declaring setuptools. This environment had
  setuptools 78 (pulled by torch from the CPU index); a setuptools release without `pkg_resources` would break import.

## Breaks only under B
- Without naming the model, output folders change from `__valle_x__` to `__vall_e_x__`.
- The patched engine needs a host that has `tts_webui.generation`: on an older host its import fails.

## Patch
`documentation/core-rewrite/engine-patches/vall_e_x-0002-generation-effects.patch` (on top of the published `ad0c91b`,
which already contains 0001). Removes the ten decorators and their imports, and passes
`with_effects(generate_audio_gradio, "valle_x")` to `dictionarize`. The function stays because it drops `seed` and
`outputs` before calling `api.tts`; `api.tts` stays unwrapped, so the API still saves nothing. Works on PR 815 as is
apart from the metadata key position and the doubled console lines; `pr815-proposed-fixes.patch` removes both.

## Cutover notes
- Effort: small (one file). Risk: low.
- Order: release the host with PR 815 before this patch reaches the engine's `main` (installs come from `@main`).
- The patch does not bump the version (0.2.0); CI releases a wheel only when it changes.
- Owner: keep `valle_x` (patch does, History folders stay the same) or rename to the package name `vall_e_x`.
- The `punkt_tab` failure is a separate fix in the engine or in `tts-webui.valle-x`.
