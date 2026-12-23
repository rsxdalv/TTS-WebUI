# maha_tts

Engine commit 9cc9c80.

## Wiring
- One generate path: `main.py:generate_audio_maha_tts` carries the standard stack (`decorator_extension_outer`, `apply_torch_seed`, `save_metadata`, `save_wav`, `add_model_type("maha_tts")`, `add_base_filename`, `add_date`, `log_generation`, `decorator_extension_inner`, `log_function_time`). No private decorators. It only forwards to `api.tts`.
- UI: `dictionarize` with a chained `.then`, `api_name="maha_tts"`. Not a generator. The host route `/api/gradio/maha` (Go) calls it and reads audio, metadata, folder_root by position.
- Adapter: `openai_api_adapter.py` calls the undecorated `api.tts`, so it saves nothing under A or B.
- Model name "maha_tts" equals the package name. No other caller of the decorated function among the cloned repos or in `tts_webui/`. No other `dictionarize` call; refresh voices is a direct `.click` without audio.

## Stubbed result
- A: import ok, callable ok (2 UI calls, adapter call).
- B_legacy: matches A.
- B_plain: matches A except the "outputs" position in the metadata.
- B_patch: matches A except the "outputs" position in the metadata.
- B_fixed: matches A strictly (WAV bytes, metadata, folder names, file list).

## Real result
- Install: ok (fresh venv, Python 3.11, declared dependencies plus host packages; resolved torch 2.16.0+cpu, transformers 5.24.1). Smolie-in and hifigan weights downloaded (2.6 GB).
- torch 2.16.0: import ok, generation under A fails at model load (see Broken under A).
- torch 2.11.0+cpu (the app's pin): the vocoder checkpoint loads, but A, B_patch and B_fixed each hit the 1500 s limit on a heavily shared CPU. **Generation not completed; B was not compared with A on the real model.** The harness keeps no partial output on timeout, so where the time went is unknown.
- `results/maha_tts.real.json` is that timed-out run: its `import_ok: false` means "no result file", and `a_is_deterministic: true` is meaningless (both A runs timed out).

## Broken under A
- The newest torch (2.16, what the declared dependencies plus an unpinned torch resolve to) cannot load the hifigan vocoder: legacy-format checkpoint refused by `weights_only=True`, raised inside `maha_tts/models/vocoder.py` `load_checkpoint`. Observed. The app's own pin is torch 2.11.0, which loads it (checked). `pyproject.toml` declares no torch bound.
- `api.py:44-46`: operator precedence. With CUDA, choosing "cpu" or "cuda" explicitly gives `torch.device(False)` (TypeError); without CUDA, "cuda" is silently turned into "cpu". Read from code; no GPU here.
- `api.py:27-31`: the model cache is keyed on model name only, so changing the device reuses the model on the old device (code reading).
- `maha_tts` `load_vocoder_model` calls `torch.manual_seed(config seed, 1234)` inside the seeded call on the first load, so the first generation after a load ignores the user's seed for torch (checked: seed set to 1, 1234 after loading the vocoder).
- `openai_api_adapter.py:4`: `_get_maha_tts_voices()` takes no argument, the harness calls `get_voices_fn(model)`: `/v1/audio/voices/maha_tts` fails in the out-of-process server (TypeError reproduced by the direct call; the HTTP server was not started).
- No voice selected (`speaker_name=None`, also a speech request without `voice`): `os.path.join` TypeError at `api.py:11` (code reading).

## Breaks only under B
Nothing besides the metadata key order (fixed by the proposed host patch).

## Patch
`documentation/core-rewrite/engine-patches/maha_tts-0001-generation-effects.patch`: removes the wrapper and its imports, imports `dictionarize` from `gradio_dict_decorator`, passes `api.tts`. No host change needed to work; the proposed host fix is needed only for identical key order.

## Cutover notes
- Effort: trivial, low risk. Nothing engine-specific for the owner to decide about the cutover.
- Separate from the cutover: a torch upper bound (or a fixed `maha_tts` wheel), the device expression, the voices adapter signature.
- Not verified: CUDA, the Smolie-en weights, the HTTP speech server, a browser UI.
