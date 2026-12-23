# kokoro

## Wiring
- `main.py`: `tts_decorated` carries the standard stack (10 decorators incl. `log_function_time`) with model type `kokoro`, same as the package name. `tts` is plain and not a generator.
- UI: one `dictionarize(fn=tts_decorated)` behind `generate_btn` (api `kokoro`), which the React page and Go (`kokoro_generate`) use. `tokenize_first` is a direct `.click`, no audio.
- Callers of the plain `tts`, none of which save under A or should under B: the engine's `openai_api_adapter._tts_fn`; `openai_tts_api` `services/adapters.py`, `examples/kokoro_server.py` and smoke tests. No outside user of `tts_decorated` in the clones or host.

## Stubbed result
- A: import ok, callable ok.
- B_legacy: ok, matches A.
- B_plain / B_patch: ok; only `"outputs": null` moves behind `_source` in the JSON.
- B_fixed: ok, matches A strictly.
- Covers the UI call, a voice formula with two chunks and a string seed, tokenize, and both adapters (no files written).

## Real result
- Install (Python 3.11, CPU, `kokoro` 0.9.4, `misaki` 0.9.4) resolves unpinned `torch` to 2.16.0, and then every call fails: `curated_transformers` 0.1.1 (via `misaki[en]`) uses `torch.jit.script`, which is missing there. Same under A, B_patch and B_fixed.
- With `torch==2.11.0+cpu`: import ok, callable ok (both UI calls, tokenize, both adapters). A repeats itself byte for byte. B_patch differs only in the `outputs` key position; B_fixed matches A strictly.
- Added by hand: `en_core_web_sm` 3.8.0, and the host requirement `gradio-iconbutton` (import fails without it). Japanese and Chinese voices and the v1.1-zh model not run.

## Broken under A
- A fresh CPU install that takes torch 2.16 cannot generate (above). Whether the app's installer ever picks 2.16 for this engine was not checked.
- `main.py:54-61` `_models` is keyed by `use_gpu` only, so choosing another model after the first load returns the old weights (from reading the code, not run).
- `manage_model_state` keys on the model name only, so switching CPU/GPU returns the model loaded first (`tts_webui/utils/manage_model_state.py`; from reading).
- Unload leaves `_models` referenced, so the weights are not freed (GENERATION-EFFECTS.md).
- Text that yields no chunks fails at `main.py:249-253` (empty concatenate / `results[0]`; from reading).
- `openai_tts_api/examples/kokoro_server.py:48` imports a `get_voices` that does not exist; it is caught and a stale voice list is used.

## Breaks only under B
- Nothing found beyond the metadata key order (host problem 3).

## Patch
- `kokoro-0002-generation-effects.patch`: removes the stack, `tts_decorated` and the `functools` import; passes `tts` to `dictionarize`, imported from `tts_webui.decorators.gradio_dict_decorator`.
- Needs a host with PR 815. On a host without it nothing would be saved. The proposed host fix is needed only for strict key order.

## Cutover notes
- Trivial, low risk. No model-name override needed.
- Owner: ship the patched engine only after hosts with PR 815 are out (installs come from `@main`).
