# higgs_v2

Commit 282d2a2.

## Wiring
- `gradio_app.py:19-31`: `tts_decorated` carries the full stack (outer, seed, metadata, wav, model type "higgs_v2", filename, date, log, inner, timer) around `api.tts`. **It has no caller**; no private decorators.
- UI: `generate_btn.click(fn=generate_audio)` (`gradio_app.py:368`), a second implementation that calls `engine.generate` itself, writes a temp WAV and returns its path. No dictionarize, not a generator.
- API: `openai_api_adapter._tts_fn` calls the undecorated `api.tts`. `api.tts` drains the generator `_tts_generator` and returns `{"audio_out"}`.
- Model name matches the package name. No other caller in this repo, the host or the cloned engines (grep); no dictionarize'd function that B would start saving.
- So under A neither the UI nor the API saves anything to `outputs/`.

## Stubbed result
- A: import ok, callable (UI smart and clone, adapter with and without voice, `api.tts`), saves nothing.
- B_legacy, B_plain, B_patch, B_fixed: import ok, callable, match A strictly.
- Probe (`SURVEY_HIGGS_PROBE=1`, A/B_legacy/B_plain): a direct call of the dead `tts_decorated` saves a folder under A and B_legacy and nothing under B_plain. Nothing calls it.
- Stubs prove the wiring, not the model.

## Real result

Install and import of the engine, its adapter and `boson_multimodal` succeed with torch 2.11.0 (the app's pin); the tab
builds. With the newest torch (2.16) a dependency (`dac`) fails on `torch.jit.script`. `import whisper` fails: nothing
declared installs it. Generation not run: a 3B-parameter model, beyond the survey's ~4 GB download limit, and the
engine's loaders default to CUDA. So B was not compared with A on the real model.

## Broken under A
- UI generations are never saved (History stays empty): `gradio_app.py:88-198`, `:368`. Temp WAVs are never deleted (`:191`).
- `get_engine` and `get_whisper_model` default to `device=cuda` and callers pass only `model_name`, so the computed CPU/MPS device is ignored: `api.py:42-56`, `:80-82`, `:89`, `gradio_app.py:111-112`, `:129`. The harness confirms "cuda" reaches the serve engine on a CPU machine.
- `api.py:86-93` with `:60`: if Whisper fails, the transcript is "" and the reference voice is silently dropped.
- `gradio_app.py:275`: validation errors go to a `Markdown(visible=False)` that is never made visible (read from code, not checked in a browser).
- `demo.py:2` imports `gradio_app` absolutely, which then fails on its relative import.

## Breaks only under B
Nothing.

## Patch
`higgs_v2-0002-generation-effects.patch`: deletes `tts_decorated`, its decorator imports, `functools` and the then-unused `tts` import. No wrapper added. No host change needed; works with PR 815 as is.

## Cutover notes
- Effort and risk: trivial.
- Owner decision: should Higgs generations be saved at all? That is new behaviour, not parity. `with_effects(api.tts, "higgs_v2")` (or `@generation`) saves a folder for the API path (checked once with a faked engine: metadata `text`, `seed`, `_source`). The UI would also have to go through `api.tts` or return through the effects, and `api.tts` has no multi-speaker support. Not done.
