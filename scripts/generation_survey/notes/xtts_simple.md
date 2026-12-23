# xtts_simple

The `simple` branch of `xtts_rvc_ui` at `29d06d7` (extensions.json installs `tts_webui_extension.xtts_simple` from
`@simple`). Line numbers below are in `tts_webui_extension/xtts_simple/main.py` of that commit.

## Wiring

- `run_xtts` (line 86): `decorator_extension_outer`, `decorator_apply_torch_seed`, `decorator_save_metadata`,
  `decorator_save_wav`, `decorator_add_model_type("xtts_simple")`, `decorator_add_base_filename`, `decorator_add_date`,
  `decorator_log_generation`, `decorator_extension_inner`, `log_function_time`. No private decorators.
  `get_xtts` has only `manage_model_state` (not system A, kept).
- UI: one generate path, `dictionarize(run_xtts)`, api_name `xtts_simple` (line 180). Not a generator.
- "Refresh speakers" and the seed randomizer are plain `.click` handlers without audio; B does not touch them.
- No `openai_api_adapter.py`. No other caller of `run_xtts` found in the other clones or in `tts_webui/`.
- No other `dictionarize`d function, so nothing starts being saved under B.
- Model name string and package name are both `xtts_simple`: no `with_effects` needed.
- Nothing reads result keys after the call (`metadata` and `folder_root` only go to hidden components).

## Stubbed result

Faked: `download_models` and coqui's `TTS` class. `get_xtts` and `run_xtts` ran.

- A: import ok, callable ok (generate and refresh speakers).
- B_legacy: ok, matches A.
- B_plain: ok, differs only in the position of `"outputs": null` in the JSON (known problem 3).
- B_patch: same as B_plain (PR 815 as is).
- B_fixed: matches A strictly.

## Real result

CPU, Python 3.10, fresh venv: torch/torchaudio 2.11.0+cpu, torchcodec 0.17.0, coqui-tts 0.28.0 (the only declared
dependency, unpinned), transformers 5.20.2, gradio 5.49.1, numpy 2.2.6.

- Install ok, import ok (engine module and `TTS.api`).
- XTTS v2.0.2, "Hello there.", seed 1, `en_sample.wav` from the model repo as the voice: A, B_patch and B_fixed
  generate. A is deterministic (run twice). WAV bytes are identical (1.15 s, 24 kHz, float64). B_patch differs from A
  only in the `outputs` position; B_fixed matches strictly. About 55-60 s per variant including the model load.
- The call set `model_name` to the model folder, not the dropdown's default (see below), and used a model folder
  downloaded beforehand, so `download_models` itself did not run here.
- Not verified: the Gradio HTTP layer, `python main.py` standalone, GPU.

## Broken under A

- The default model choice cannot generate. The dropdown's first entry is `("base", "base")` (line 142), so
  `TTS(model_path="base", config_path="base/config.json")` (lines 70-73), while the files are downloaded to
  `./data/models/xtts/base` (line 44). The same call against coqui-tts 0.28.0 raises
  `FileNotFoundError: .../base/config.json`. After a list refresh a second entry, also labelled "base", holds the full
  path and works. (Confirmed with the library call, not by clicking through the UI.)
- `download_models` asks for `dvae.path` (line 48); the URL answers 404 and the body `Entry not found` is written to
  the file, because the status is not checked (lines 56-60). The real file is `dvae.pth`. Inference worked without it.
- Cosmetic: the returned extension info says `extension_xtts_simple` and an old repo URL (lines 28-38).

## Breaks only under B

- Nothing under the host's engine process (only the JSON key position on PR 815 as is).
- From the code, not run: the patched engine started as `python main.py` has `__module__ == "__main__"`, so B would
  name folders `unknown` and omit `_source` unless `TTS_WEBUI_EXTENSION_PACKAGE` is set. Under A it was `xtts_simple`.
  Not handled in the patch (the core imports the module by package name).

## Patch

`documentation/core-rewrite/engine-patches/xtts_simple-0001-generation-effects.patch` (base `29d06d7`, branch
`simple`): removes the ten decorator lines and their two imports; `dictionarize` gets the plain `run_xtts`.
No host change needed to run. Strict parity of the JSON key order needs the `outputs` part of
`pr815-proposed-fixes.patch`.

## Cutover notes

- Effort: trivial. Risk: low.
- The patched engine needs a host with system B. On `main` without it (checked with stubs) the call raises
  `KeyError: 'metadata'` and nothing is saved. Installs come from `@simple` directly, so push only after the host
  release, or older installs that update the engine break. The owner decides how to gate that.
- Separate from the cutover: fix the default model choice and `dvae.path`.

### The `main` branch of the same repo (`xtts_rvc_ui`, listed under `tabs_not_recomended`)

- No system A decorators, no `tts_webui` import, no `dictionarize`: B does not affect it. No patch needed.
- Saves nothing under `outputs/` and no metadata. Its two direct `.click` handlers (`extension_xtts_rvc_ui/main.py`
  lines 121-122) write `./output.wav` and `./outputrvc.wav` in the working directory, overwritten on every call.
- Already broken as a catalog entry (from the code, not installed or run): the catalog names
  `tts_webui_extension.xtts_rvc_ui`, but the repo ships the package `extension_xtts_rvc_ui` (`setup.py` line 6), so the
  host's import cannot find it. Also: `setup.py` declares only `coqui-tts` although the code imports `fairseq` and
  others (`requirements.txt` is not used by it), and importing the module parses `sys.argv`, downloads and loads
  models (lines 31-70). Candidate for removal from the catalog; owner's call.
