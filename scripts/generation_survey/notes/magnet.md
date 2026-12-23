# magnet

## Wiring
- One generate function, `generate` (`tts_webui_extension/magnet/magnet_tab.py:51-99` at 050e396), with 11 decorators: extension_outer, apply_torch_seed, save_musicgen_npz, save_metadata, save_wav, add_model_type("magnet"), add_base_filename, add_date, log_generation, extension_inner, log_function_time. No private decorators.
- UI: `dictionarize` on the Generate button, `api_name="magnet"`, after a seed-randomizing step. Not a generator.
- No `openai_api_adapter.py`. No other caller of `generate` in the engine, the host or the other clones. The `audiocraft` repo has its own copy of a MAGNeT tab (its own file, its own decorators), not an import of this one.
- Host consumers: Go `/api/gradio/magnet` (`simpleEndpoint`), the React page and the bundled ext-page. They use `audio`, `folder_root`, `metadata`.
- Model name "magnet" equals the package name. No override needed.

## Stubbed result
- A: import ok, callable ok; writes `.wav`, `.json`, `.npz` (mono and stereo call).
- B_legacy: import ok, callable ok, matches A.
- B_plain: import ok, callable ok, does not match: `.npz` missing, and `outputs` moves behind `_source` in the JSON.
- B_patch (PR 815 as is): import ok, callable ok, matches A except the `outputs` position (in the JSON and in the metadata inside the `.npz`).
- B_fixed: import ok, callable ok, matches A strictly.
- Only audiocraft's `MAGNeT` class is faked (`xformers` stubbed). The engine's `get_model` and `generate` run. Handlers are called directly, without Gradio's pre/postprocessing.
- Harness gap, worked around in the spec: `child.describe_file` cannot read the 0-d string array that `pack_metadata` puts in the `.npz`, so it hashed it with the date inside (false mismatch). The fix is `str(arr[()])` when `arr.ndim == 0`.

## Real result
- Install ok (CPU, Python 3.11): the engine's own dependencies plus the host list resolve to torch 2.16.0+cpu, torchaudio 2.11.1+cpu, torchtext 0.18.0+cpu, transformers 5.24.1, xformers 0.0.36, tts-webui.audiocraft 1.4.0a2, numpy 1.26.4.
- Import ok, callable ok. `xformers.ops` is unusable there (no `mslk`), so the engine's PyTorch attention fallback ran.
- Generated with `facebook/magnet-small-10secs` (+ `t5-base`, 1.9 GB downloaded), one mono call, seed 1, decoding steps 6/2/2/2 instead of the default 80/40/40/20. About 100-160 s per generation on a shared 4-core machine.
- A repeats itself. B_patch matches A except the `outputs` position. B_fixed matches A strictly (WAV bytes, JSON, `.npz` tokens and metadata).
- Not verified: the default step counts, the other five models, a GPU, the running web UI.

## Broken under A
- The React page and the bundled page offer Span Arrangement "Overlap" with value `overlap` (`ui-src/page.tsx:94`, `ui/page.json:257`, host `frontend/src/components/MagnetInputs.tsx:175`). The engine's Radio takes only `nonoverlap` or `stride1` (`magnet_tab.py:164`), and audiocraft asserts the same (`lm_magnet.py:318`). Gradio's `Radio.preprocess("overlap")` raises "not in the list of choices" (checked with gradio 5.49.1, not through the running UI).

## Breaks only under B
- With the decorators removed and nothing else (B_plain), the tokens `.npz` is silently lost. The patch adds it back as `artifacts`.
- The patched engine does not run on a host without PR 815: `KeyError: 'metadata'` in `unmap_outputs`, and nothing is saved (checked against `main` at 6b25d5a0).
- A Python script that calls the plain `generate` no longer saves anything (by design; use `with_effects` or `@generation("magnet")`).

## Patch
- `documentation/core-rewrite/engine-patches/magnet-0001-generation-effects.patch`: removes the 11 decorators and their imports; returns `artifacts: {".npz": save_tokens}`. `save_tokens` is inlined with `np.savez` and `tts_webui.utils.pack_metadata`, so the engine no longer depends on `tts_webui.decorators.decorator_save_musicgen_npz` and that file can be deleted.
- Depends on PR 815. Strict parity also needs the proposed `outputs` key-order fix. No version bump in the patch.

## Cutover notes
- Effort: small, one file. Risk: low on a current host.
- Order: engines install from `@main`, so pushing the patch breaks MAGNeT for anyone on an app without PR 815. The owner decides how to gate that (release first, pin, or version bump plus a minimum host version).
- The owner may also want the `overlap` value fixed to `stride1` in both React pages (separate from the cutover).
