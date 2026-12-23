# parler_tts

Surveyed commit 827ff05. Paths below are under `tts_webui_extension/parler_tts/`.

## Wiring
- One decorated function, `main.py` `generate_parler_tts`: extension_outer, apply_torch_seed, save_metadata, save_wav, add_model_type("parler_tts"), add_base_filename, add_date, log_generation, extension_inner, log_function_time. No private decorators. It only forwards to `api.tts` and drops `seed` and `outputs`.
- UI: `generate_button.click(randomize seed).then(dictionarize(...), api_name="parler_tts")`. Not a generator. No other dictionarize'd handler returns audio.
- `openai_api_adapter.py` registers `parler-tts` and calls `api.tts` directly, not the decorated function. The OpenAI API saves nothing under A or B.
- Model name "parler_tts" equals the package name. No other caller of the decorated function (searched /home/user/engines and the host). Nothing reads result keys after the call.

## Stubbed result
Fakes replace the tokenizer and model classes; `api.tts` and `manage_model_state` run. Both the UI call and the adapter call ran in every variant.
- A: import ok, callable ok.
- B_legacy: import ok, callable ok, matches A strictly.
- B_plain: import ok, callable ok, matches A except the position of `"outputs"` in the metadata.
- B_patch: import ok, callable ok, matches A except the position of `"outputs"`.
- B_fixed: import ok, callable ok, matches A strictly.

## Real result
CPU, Python 3.10, torch 2.6.0+cpu, parler-tts from git main, transformers 4.46.1, openai_tts_api 1.5.2, parler-tts-mini-v1 (3.5 GB). The install was clean.
- A: import ok, UI and adapter calls ok; two A runs were identical.
- B_patch: ok, matches A except the position of `"outputs"`.
- B_fixed: ok, matches A strictly (WAV and metadata).
- The harness cached the model in one shared directory instead of the cwd-relative `data/models/parler_tts/cache` (spec `build`).
- Not run: large-v1, `compile_mode`, sdpa / flash_attention_2, GPU, the adapter over HTTP, a browser.

## Broken under A
From reading the code; none of these was reproduced by a run.
- `api.py:13-14`: the feature extractor is fetched from Hugging Face at import, so the extension cannot load offline on a fresh install.
- `api.py:23` with `utils/manage_model_state.py`: the model is cached by `model_name` only, so changing Attention Implementation or Compile Mode does nothing until Unload Model.
- `main.py:158-159`: a second "Seed" textbox and "Randomize seed" checkbox are not wired to anything.
- `demo.py` does `from main import ...` while `main.py:20` uses a relative import, so the demo (and `test_gradio_api.py`, which starts it) cannot run.
- `openai_api_adapter.py:43`: no `host=` passed; with openai_tts_api below 1.5.1 (allowed by `>=1.3.4`) the server binds 0.0.0.0 without a key.

## Breaks only under B
- With the published engine: nothing.
- Passing `api.tts` as it is would raise TypeError (`seed`, `outputs`), judging by its signature; the patch adds `**kwargs`.
- Metadata key order (`"outputs"`), fixed by the proposed host patch.
- Known problems 1, 2 and 4 do not apply (not a generator, no `@generation`, names agree).

## Patch
`parler_tts-0001-generation-effects.patch`: removes the decorators, their imports and `generate_parler_tts`; passes `tts` to `dictionarize`; adds `**kwargs` to `api.tts`.
- Needs PR 815 on the host. On a host without it (main today) nothing would be saved and the seed would not be applied (from reading main's `dictionarize`; not run).
- `api.py` has CRLF line endings: apply with `git am --keep-cr` (plain `git am` fails; `git apply` works).

## Cutover notes
- Effort and risk: low. No host change is needed for parity apart from the metadata order.
- Owner decision: how to stop new engine code (installed from `@main`) reaching hosts that predate PR 815, for example release the host first.
