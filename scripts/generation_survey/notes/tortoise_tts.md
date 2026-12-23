# tortoise_tts

## Wiring
- One system A function: `tts_decorated_stream` (api.py:175-187), a generator, full accumulated stack, model type `tortoise`
  (package name: `tortoise_tts`). `tts_stream` under it carries `@interruptible("tortoise-tts")` (not system A, stays).
- UI: `dictionarize_wraps` (ui.py:170), api_name `generate_tortoise`, outputs audio, folder_root, metadata; Go's
  `/api/gradio/tortoise` calls it. The refresh, unload and interrupt buttons are direct `.click`s with no audio.
- No openai_api_adapter.py. No other engine or host Python code imports the decorated function.
- `api.tts` (api.py:159) joins the chunks of `tts_stream`; no system A, saves nothing, no caller found in these repos.
- No multi-candidate path: `k=1` is hard-coded and only `gen_list[0]` is used. The Go route drops `candidates`.

## Stubbed result
The `tortoise` library is faked (model, voices, splitter); engine code, `get_tts` and `interruptible` are real.
Calls: one chunk, three chunks, interrupted in chunk 2 of 3, a candidate list, `api.tts` direct. All import and run.
- B_legacy: matches A.
- B_plain: no. Model name becomes `tortoise_tts`, and every chunk is saved (3 folders' worth of files instead of 1).
- B_patch (PR 815 as is): no. `dictionarize_wraps` wraps the `@generation` function again: every chunk is saved as
  `tortoise_tts`, plus the joined audio over the last one.
- B_fixed (patch + proposed host fix): one folder per run, same names, WAV bytes, UI values and key order. Only
  difference: JSON `hash` for multi-chunk runs. A hashes the last chunk only; B hashes the saved audio (intended).
- Not visible to the harness (dates are normalised): A names the folder and `date` after the last chunk, B after the first.
- Interrupt button through a real Gradio server and queue (stubbed model): A and B_fixed both stop after chunk 2 and
  save the joined two chunks.
- `generator_save_each=True` (direct call only; the UI never sends it): broken under A, works with patch.

## Real result
Run on CPU (4 cores), Python 3.11, torch 2.8.0+cpu, tts-webui.tortoise-tts 3.0.4, transformers 4.57.6; about 6.5 GB of
weights. Install and import: fine. One chunk ("Hello there.", voice `random`, 4 samples, 10 diffusion steps), 80-220 s.
- The spec pins `tortoise.api.time` to 1 in every variant (see "Broken under A"); with that, two A runs agree.
- B_fixed: matches A strictly (WAV bytes, JSON, key order, folder name, UI values).
- B_patch (PR 815 as is): runs, but the folder and model name are `tortoise_tts`, as with the fakes.
- Not run for real: more than one chunk, interrupt, named voices, the GPU path.

## Broken under A
- The UI seed has no effect on the audio: the engine passes no `use_deterministic_seed` (api.py:141-158) and tortoise's
  `tts()` then reseeds torch and `random` with `int(time())` (tortoise/api.py `deterministic_state`, tts-webui.tortoise-tts
  3.0.4). The recorded seed does not reproduce a generation.
- `generator_save_each=True` raises `UnboundLocalError`: decorator_save_wav.py:47-49 `continue`s without yielding.
- Generate with the voice menu untouched sends "Press refresh to load the list" as the voice (ui.py) and fails; on a
  fresh install with `FileNotFoundError` for `voices/tortoise`, which only the refresh button creates (api.py:88-95).
- Empty text raises `UnboundLocalError` (decorator_add_base_filename.py:85). Under B it yields and saves nothing.
- Per-chunk `folder_root` values sent to the UI point to folders that are never created, except the last one.
- Interrupt pressed before any generation has run never returns: decorator_interrupt.py `join()` has no timeout and
  only a generation acknowledges (read from code, not run).
- The model cache key omits the tokenizer path (api.py:129), so changing the tokenizer does not reload.

## Breaks only under B
On PR 815 as is, both the plain function and the patched one save every chunk (see above). With the proposed fix,
nothing breaks; the `hash` and folder timestamp differences are by design.

## Patch
`documentation/core-rewrite/engine-patches/tortoise_tts-0001-generation-effects.patch`: removes the stack and
`tts_decorated_stream`, adds `tts_generation_stream = generation("tortoise", accumulate=True)(tts_stream)`, updates ui.py.
Requires `documentation/core-rewrite/pr815-proposed-fixes.patch` (mark wrapped functions so `dictionarize_wraps` does not
wrap them again; give accumulated chunks `metadata`). Must not be released before that host fix.

## Cutover notes
- Small change, medium risk: it is the accumulated case and depends on the host fix.
- Owner: accept `hash` of the whole audio and the first-chunk folder timestamp (all chunks now share one `folder_root`,
  so the React Tortoise page gets several history entries with one `bundle_name`; that page's handling is not checked).
