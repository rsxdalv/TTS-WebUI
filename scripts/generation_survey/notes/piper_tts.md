# piper_tts

## Wiring
Commit a0b3d96. One generate path: `piper_tts_decorated` (gradio_app.py, the usual nine decorators plus
`decorator_extension_*` and `log_function_time`) -> `dictionarize`, `api_name="piper_tts"`. Not a generator.
`openai_api_adapter.py` (model "piper-tts") calls the undecorated `api.tts`, so API requests save nothing today.
No other caller of the decorated function in the cloned repos or the host. Refresh, Download Voice and Unload are
plain `.click`s. Model name "piper" differs from the package name "piper_tts".

## Stubbed result
- A: import ok, callable ok.
- B_legacy: matches A.
- B_plain: callable; does not match (folder and filename say `piper_tts` instead of `piper`).
- B_patch: matches A except where `"outputs": null` sits in the metadata.
- B_fixed: matches A.

## Real result
Fresh Python 3.10 venv, CPU torch 2.14.1, piper-tts 1.2.0, piper-phonemize-fix 1.2.1, gradio 5.49.1, voice
en_US-lessac-medium (63 MB, fetched with the engine's own `download_voice`).
- Install: ok with one substitution, CPU `onnxruntime==1.21.1` for the declared `onnxruntime-gpu==1.21.1` (no CUDA
  wheels here). The declared set also resolved in a dry run. Host packages added by hand: torch, gradio-iconbutton.
- Import and callable: ok in A, B_patch and B_fixed, UI call and adapter call.
- A repeats itself with both noise scales at 0 (needed, see below). B_patch differs from A only in the `outputs`
  position; B_fixed matches A strictly.
- Not verified: a browser/HTTP request, `onnxruntime-gpu`, GPU, macOS, other voices.

## Broken under A
- The seed control has no effect on the audio: ONNX Runtime draws Piper's noise itself. Real run, seed 1 twice at
  the default noise 0.667/0.8: 32273 and 28433 samples, different hashes; at noise 0 they are identical.
  The saved metadata records a seed that does not reproduce the clip.
- From reading only: the UI build downloads `voices.json` with no error handling (`gradio_app.py`
  `get_downloadable_voice_list`, called while building the Download tab; `piper/download.py` `get_voices` uses a
  bare `urlopen`), so the tab would fail to build offline.
- From reading only: an API request without a voice reaches `setup_voice_model(None)` and looks for `None.onnx`
  (`openai_api_adapter.py` passes `voice` through).

## Breaks only under B
The folder name (model "piper_tts") unless the engine passes "piper"; the metadata key order without the host fix.

## Patch
`documentation/core-rewrite/engine-patches/piper_tts-0001-generation-effects.patch`: removes the wrapper and its
decorators, passes `with_effects(tts, "piper")` to `dictionarize`, and adds `**kwargs` to `api.tts`. CRLF kept.

## Cutover notes
Effort small, risk low. The patched engine imports `tts_webui.generation`, so it fails to import on a host without
PR 815: push it only after that host change is what installs have. `with_effects` is applied at the UI boundary on
purpose; `@generation("piper")` on `api.tts` would make API requests start saving. Owner decides whether API
generations should be saved (they are not today). Without the host fix, PR 815 as is wraps the function a second time
in `dictionarize`; the inner wrapper saves, the outer passes through, and the parameters are logged twice.
