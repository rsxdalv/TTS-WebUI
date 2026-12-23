# rvc

Surveyed commit: `80a5699` (origin/main at the time of the run).

## Wiring
- One decorated function, `run_rvc_decorated` (`tts_webui_extension/rvc/rvc_tab.py:102-116`): the ten system A lines
  plus the private `decorator_rvc_use_model_name_as_text` (`:55-60`, sets `text = model_path`).
- UI: `dictionarize`, button "Convert", `api_name="rvc"`. Not a generator. No seed parameter.
- No `openai_api_adapter.py`. Other caller: `openai_tts_api` `services/tts_service.py` `rvc_adapter` imports the
  **undecorated** `run_rvc` and reads only `audio_out`. It saves nothing today and saves nothing under B.
- The core calls `/rvc` over Gradio (`core/react_ui_backend/gradio/gradio.go` `rvc`), reads audio and metadata, and
  `gradio_rvc.go` aliases metadata keys. `metadata.text` is written by the private decorator only.
- Model name: `decorator_add_model_type("rvc")` equals the package suffix.
- `uvr5_tab.py` has a direct `.click` returning tuples; it is not reachable (`uvr5_tab()` returns early, nothing imports it).

## Stubbed result
`rvc`'s `VC` class is faked; `get_vc`, `run_rvc`, the index lookup and the adapter-style direct call run.
- A: import ok, callable ok.
- B_legacy: matches A.
- B_plain: callable, does not match: no `title`, so folders are `<date>__rvc__` and `metadata.text` is missing.
- B_patch: callable, same audio, folders and values; only the key order of the metadata JSON differs
  (`outputs` moves behind `_source`, `text` moves to the end).
- B_fixed: callable; only `text` is at the end of the metadata JSON instead of before `_source`.

## Real result
Run on CPU, Python 3.10, torch 2.11.0+cpu (the app's pin), with the engine's declared fairseq and rvc wheels, plus
`setuptools<81` (pyworld imports `pkg_resources`) and `gradio_iconbutton`.
- Install, import, callable (Convert and the adapter-style `run_rvc` call): ok.
- A repeats itself (same output twice). B_patch and B_fixed give the same WAV bytes, folder names and metadata values
  as A; only the key order differs, as in the stubbed run.
- Voice: the official `pretrained_v2/f0G40k.pth` of `lj1995/VoiceConversionWebUI` converted to the small voice format
  (no third-party voice was downloaded), `hubert_base.pt`, no `.index`, pitch method `pm`, a synthetic 2 s input.
  The spec seeds torch in `get_vc` (RVC has no seed parameter) and sets `weight_root` / `index_root`, which the app's
  `.env` sets. Conversion quality was not judged; `rmvpe`, `crepe`, `fcpe`, `harvest` and index search were not run for real.
- To rerun: put such a `voice.pth` in a folder and set `RVC_SURVEY_MODEL` to it.

## Broken under A
- On Python 3.11 (3.11.18, torch 2.11.0) the declared `fairseq-0.12.13-cp311` wheel does not import:
  `ValueError: mutable default <class 'fairseq.dataclass.configs.CommonConfig'> for field common is not allowed`.
  `pyproject.toml` also declares a 3.12 wheel; not tried. 3.10 works.
- torch is not pinned by the engine: with torch 2.16.0 (newest CPU wheel here) `import rvc` fails with
  `module 'torch.jit' has no attribute 'script'`. The app pins 2.11.0, where it works.
- `rvc_tab.py` `run_rvc`: with no model in `data/models/rvc/checkpoints`, `model_path` is None and Convert raises
  `TypeError` at `model_path + ".pth"` (read from code, not run).
- `rvc_tab.py` `get_list` lists models relative to the working directory, `RVC_LOCAL_MODELS_DIR` resolves them from the
  host root; they disagree if the two differ (read from code).

## Breaks only under B
- Nothing with the patch. Without it (decorators only removed) the folder name and `metadata.text` are lost.
- The patched engine needs a host with B: on `main` before PR 815 nothing adds `metadata` / `folder_root`, so
  `dictionarize` raises `KeyError: 'metadata'` (run: patched engine on the A host).

## Patch
`documentation/core-rewrite/engine-patches/rvc-0001-generation-effects.patch`: removes the eleven decorators, the
wrapper and the private decorator; `run_rvc` returns `title` and `metadata_extra={"text": model_path}`; `dictionarize`
gets `run_rvc`. The file is CRLF: apply with `git am --keep-cr` (plain `git am` fails).
Depends on PR 815. It does not need the proposed fixes.

## Cutover notes
- Effort: small. Risk: low.
- Key order of `text`: PR 815 cannot give strict parity, because `metadata_extra` is appended. A host change in `finish`
  can: after building `params`, `if result.get("title") is not None: params.setdefault("text", result["title"])`. Tried
  on a scratch host (PR 815 + proposed fixes + this) in the stubbed run: the patched engine then matches A strictly. Not applied.
  Cosmetic; owner's call (it would also add `text` for any other engine that returns `title` and takes no `text`).
- Release order: merge PR 815 and have installs on it before pushing the engine patch (installs come from `@main`).

## RVC Training (`training/`, package `tts_webui_extension.rvc_training`)
Review only, not run.
- Present at `80a5699`; TTS-WebUI `origin/main` installs it from `...rvc@main#subdirectory=training`.
- No system A decorator, no `dictionarize`, no `tts_webui` import, no `audio_out`. Its handlers are plain `.click` /
  `Timer.tick` returning status and log text; training runs Applio's scripts as subprocesses.
- Nothing to patch for the cutover; B does not touch it.
