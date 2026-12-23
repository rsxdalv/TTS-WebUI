# ace_step

Engine commit 565d509.

## Wiring
- `gradio_app.py` `ace_step_infer_decorated`, outermost first: private `decorator_ace_step_adapter`, private
  `from_dict_decorator`, `decorator_extension_outer`, `apply_torch_seed`, `save_metadata`, `save_wav`,
  `add_model_type("ace_step")`, `add_base_filename`, `add_date`, `log_generation`, `decorator_extension_inner`,
  private `to_dict_decorator`, `log_function_time`.
- No `dictionarize`. `components.py` wires `.click` directly. Generate calls it (api name `ace_step_infer`); Retake,
  Repaint, Edit and Extend call it through local `*_process_func` closures.
- Not a generator. No `openai_api_adapter.py`. No other engine repo imports it.
- Host callers: Go route `POST /api/gradio/ace_step_infer` (`core/react_ui_backend/gradio/gradio.go`, `aceStepInfer`)
  calls the Gradio endpoint; used by the React page and the engine's bundled page. It returns the pipeline's
  `[audio path, params]`, not the saved folder.
- The pipeline writes its own files to `./outputs/`; `to_dict_decorator` reads the first one back to save the
  generation; `from_dict_decorator` returns the original list to the UI.
- Model name `ace_step` equals the package name. It takes `_type` (keyword-only) only so it is not passed to the model.

## Stubbed result
Calls: text2music, retake, repaint, edit, extend, and a direct Python call.

| Variant | import | callable | matches A |
|---|---|---|---|
| A | ok | ok | - |
| B_legacy | ok | ok | yes, strictly |
| B_plain | ok | no: `TypeError: missing 1 required keyword-only argument: '_type'` | no |
| B_patch | ok | ok | yes, strictly |
| B_fixed | ok | ok | yes, strictly |

Fakes replace `get_model` (the pipeline) and `soundfile.read` (not installed in the harness venv). Stubs prove the
wiring, not the model.

## Real result
- Install: ok in a fresh Python 3.10 venv (CPU torch 2.14.1, torchaudio 2.11.1, transformers 5.20.2, ace_step 0.1.2
  from `loose-3`, gradio 5.49.1). The host's `gradio-iconbutton` had to be added. These are newer than the host's
  torch 2.11.0 pin.
- Import: ok, including `acestep.pipeline_ace_step` and `acestep.data_sampler`.
- Fake pipeline on the real libraries (real gradio, soundfile, librosa; `results/ace_step.realdeps.json`, whose
  `mode` still says "stubbed"): A, B_legacy, B_patch and B_fixed run all six calls; the three B variants match A.
  B_plain fails as in the stubbed run.
- Generation: not run. The model is about 8.3 GB (transformer 6.6, umt5 1.13, DCAE 0.31, vocoder 0.21 GB),
  over the ~4 GB budget for a CPU run on a shared disk. Model loading, sampling and the real pipeline's output
  were not verified.

## Broken under A
Found by reading the code (and upstream `rsxdalv/ACE-Step@loose-3`, 78993f9). Not run unless said.
- Saving audio in an install made outside the host: `torchaudio.save` (the pipeline's `save_wav_file`) raised
  `ImportError: TorchCodec is required` in the fresh venv, because neither the engine nor ACE-Step declares
  `torchcodec`. The Go installer adds it on every torch row (`core/internal/platform/uv/entry.go`), so host installs
  should not be affected (not verified).
- Load button: `gradio_app.py` `load_data` calls `DataSampler.load_data`, which `acestep/data_sampler.py` does not have (confirmed by import).
- Retake: `components.py` `retake_process_func` passes `actual_seeds=`; the adapter drops unknown kwargs, so
  `manual_seeds` is None and the retake starts from new random noise, not the original song's.
- Repaint, Edit, Extend: `format=format.value` sends the dropdown's initial value ("wav"), not the user's choice.
- The dropdown of earlier params does `int(x.split("_")[1])` on every `.json` directly in `./outputs`
  (`components.py`); a file of another naming there breaks building the tab.
- With `batch_size > 1` only the first audio is saved (no UI control for it).

## Breaks only under B
Nothing with the published engine (B_legacy) or the patch. Removing the decorator lines alone does break it
(B_plain): without system A nothing passes `_type`, and with no `dictionarize` nothing would save.

## Patch
`ace_step-0001-generation-effects.patch`: replaces the system A lines (including `log_function_time`) and their
imports with `@generation("ace_step")`, and removes the `_type` parameter. The adapter and dict converters stay.
CRLF line endings kept. No host fix needed (PR 815 as is). Needs a host that has `tts_webui.generation`.

## Cutover notes
- Small, low risk in the wiring.
- The patched engine fails to import on a host without `tts_webui.generation`, and installs come from `@main`:
  the owner decides how to order the host release and the engine push.
- Once this is applied, no surveyed reason remains for ace_step to need the `_type` injection in
  `effects.py` `_call` (its comment says only ace_step reads it).
