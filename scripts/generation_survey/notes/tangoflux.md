# tangoflux

Engine commit `69421b9`. Paths below are in `tts_webui_extension/tangoflux/` unless said otherwise.

## Wiring

- One decorated function: `generate` (`tangoflux_tab.py:64`), with `decorator_extension_outer`, `decorator_apply_torch_seed`,
  the private `_decorator_tangoflux_save_metadata` (defined in the same file, line 29), `decorator_save_wav`,
  `decorator_add_model_type("tangoflux")`, `decorator_add_base_filename`, `decorator_add_date`,
  `decorator_log_generation`, `decorator_extension_inner`, `log_function_time`.
- UI: `dictionarize(fn=generate)` after the seed-randomizing click, `api_name="tangoflux_generate"`. The host's ext page
  calls the same Gradio endpoint. Not a generator. No other button returns audio.
- No `openai_api_adapter.py`. No other caller of `generate` found in this repo, the other clones or `tts_webui/`.
  `infer.py` has no web-UI or saving code.
- Model name: package name and `add_model_type` string are both `tangoflux`, so folder names do not change.
- Nothing reads `folder_root` or `metadata` after the call, except the hidden `gr.JSON` output.
- The private decorator writes its own JSON: `_hash_version` "0.0.3", `_type`, `models: {}`, `license`, no `_source`.

## Stubbed result

The fake is the upstream model object; `generate()` and `infer.synthesize()` (chunked decode) run for real. Two calls.

- A: import ok, callable ok.
- B_legacy: ok, matches A strictly.
- B_plain: ok, does not match (loses `_type`, `models`, `license`, gets `_hash_version` "0.0.2", gains `_source`).
- B_patch: ok, does not match strictly. WAV bytes, hash, folder names, file set and all values A wrote are equal.
  Differences: an added `_source: {"package": ...}` and key order.
- B_fixed: same as B_patch (only `outputs` moves in front of `_source`).

The same five variants with the engine's real libraries installed (torch 2.4.0+cpu, gradio 5.49.1, numpy 1.26.4) and the
same fake model give the same outcome: `results/tangoflux.venv.json`.

Key order, A: `_version, _hash_version, _type, <params>, outputs, models, license, hash, date`.
B_fixed: `_version, _hash_version, <params>, outputs, _source, date, hash, _type, models, license`.

## Real result

- Install: ok (Python 3.11, CPU wheels; `gradio==5.49.1` did not conflict with the engine's pins).
- Import of the engine module and tab build: ok for A, B_patch, B_fixed.
- Upstream import (`from tangoflux import TangoFluxInference`, what `infer.load` does): **fails** in all three:
  `ImportError: pyarrow requires NumPy 2.0 or newer, found 1.26.4` (`results/tangoflux.real.json`).
- Generation: not run. Besides the import error, the weights are about 7.2 GB (TangoFlux 3.44 + VAE 0.62 +
  flan-t5-large 3.13, README figures), over the survey's download limit. No real A/B comparison exists.

## Broken under A

- A fresh install cannot generate: the engine pins `numpy<2` (`pyproject.toml`), and `datasets==2.21.0` (from the
  upstream package) pulls an unpinned pyarrow, today 27.0.0, which needs NumPy 2. The tab loads; the error appears at
  the first generation. Seen on Linux, Python 3.11; the `extensions.json` install line does not pin pyarrow either.
  Other platforms not tried.
- Seed -1 is not random: `infer.py:73` passes it to upstream `inference_flow`, which calls `torch.manual_seed(-1)`
  (upstream `model.py:296`), a fixed seed. Only reachable with "Randomize seed" off or over the API. Read in code and
  checked on torch alone, not with the model.

## Breaks only under B

Nothing breaks. The JSON gains `_source` (History gets a link back to the page) and its key order changes, which also
changes the order of the detail rows on a History card. A direct Python call of the patched `generate` no longer saves;
no such caller was found.

## Patch

`documentation/core-rewrite/engine-patches/tangoflux-0001-generation-effects.patch`: removes the private decorator and
the nine system A decorator lines with their imports, and returns
`metadata_extra = {_hash_version: "0.0.3", _type: "tangoflux", models: {}, license: ...}` from `generate`.
`dictionarize` already receives `generate`. Needs PR 815 as it is; no host change, the proposed fixes are not needed.

## Cutover notes

- Effort: small. Risk: low. One function, no generator, no other callers.
- Apply only once the host has PR 815: the patched engine on `main`'s host would save nothing.
- Owner: accept `_source` and the new key order (recommended). Strict equality would need a host hook for ordering.
- Owner: fix the pyarrow break separately from the cutover: add `pyarrow<26` to the engine's `pyproject.toml`. In a
  bare venv with numpy 1.26.4, pyarrow 25.0.1 imports and the newest 26.x does not. The whole engine was not
  reinstalled with that bound.
- Harness: `strip_decorators.py` does not match a private decorator with a leading underscore; the spec sets
  `STRIP_EXTRA` for it.
- Not verified: real weights, GPU, Windows.
