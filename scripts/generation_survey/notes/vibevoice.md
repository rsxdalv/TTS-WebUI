# vibevoice

## Wiring
Repo at `7b8ef68` (= `origin/main`, fetched 2026-12-22). One repo, two packages:

- `tts_webui_extension.vibevoice` (root, 1.5B / Large). This is the one `extensions.json` installs.
  No system A decorators (only `manage_model_state` on `get_instance`/`get_instance_15`). The UI is a direct
  `.click(...).then(generate_podcast_wrapper)` around the generator `generate_podcast_streaming`; no dictionarize,
  nothing is saved to `outputs/`. `openai_api_adapter.py` runs the model itself. Nothing to cut over.
- `tts_webui_extension.vibevoice_realtime` (`realtime/`, 0.5B). One decorated function, `main.tts_decorated`
  (outer, seed, metadata, wav, model type, filename, date, log, inner, timer) around `tts`; not a generator; UI via
  `dictionarize`, `api_name="vibevoice_realtime_generate"`. No private decorators. Model string
  `vibevoice_realtime` equals the package name. Its `openai_api_adapter.py` calls the undecorated `tts`, so API
  requests are not saved under A or B. No other dictionarize'd function; no caller of `tts_decorated` and nothing
  reading result keys found in the repo, and no import of either package found in the other engine clones.
  It is NOT in `extensions.json` on `main` or on this branch; the entry is on the unmerged branch
  `claude/funny-archimedes-32ct9c`.

The unmerged engine branch `claude/elegant-galileo-6qcs1b` (`c404183`) moved during the survey. It changes only the
root package's adapter, the README and the version (no decorators). Read, not run.

## Stubbed result
Specs: `engines/vibevoice.py` (realtime) and `engines/vibevoice_large.py` (root). Calls: UI and API adapter.

Realtime:
- A: import ok, callable ok; one folder with wav + json.
- B_legacy: matches A.
- B_plain / B_patch: import ok, callable ok, only the `"outputs"` position in the JSON differs.
- B_fixed: matches A.

Root: A, B_legacy, B_plain, B_fixed all import, are callable (both tabs and the adapter) and save nothing.

The stubs replace the model, processor, voice preset and `result_to_wav`; they prove the wiring, not the model.

## Real result
Realtime (fresh venv, Python 3.11, torch 2.16.0+cpu, transformers 4.51.3, gradio 5.49.1, `vibevoice` 1.0.0 from the
pinned Microsoft commit, openai_tts_api 1.5.2): install ok, import ok, generated on CPU with the 0.5B model through
A, B_patch and B_fixed (UI call and API adapter). Two A runs agree. WAV byte-identical in all variants. B_patch
differs only in the `"outputs"` position; B_fixed matches A strictly. About 2-3 minutes per short sentence on a
loaded 4-core machine. No GPU run.

Root (second venv, fork `rsxdalv/vibevoice@stable` = `6065c52`): install ok, import and UI build ok under A,
B_legacy, B_fixed. Generation not run: the 1.5B model is about 5.4 GB (Large about 18.7 GB), over the CPU limit.

The realtime package's own `tests/` were not run.

## Broken under A
None of these involve the decorators. All in the root package (`tts_webui_extension/vibevoice/`):
- `backend_api.py` `setup_voice_presets`: if `voices/vibevoice` exists but holds no audio file, the constructor
  raises `gr.Error`, so the tabs cannot be built (confirmed with real libraries).
- `backend_api.py` `__file__ = "."`: example scripts are looked up as `./text_examples` relative to the cwd; none
  are found (the repo ships none either).
- `backend_api.py` `generate_podcast_streaming`: the log prints `self.inference_steps`, not the slider's value.
- `main.py`: with no voices downloaded the speaker dropdowns get defaults that are not among the (empty) choices
  (Gradio warns at build).
- `openai_api_adapter.py` on `main` (read only): always loads VibeVoice-Large, and `setup_oai_server` is called
  without `host`, so an engine venv with an old harness (before 1.5.1) would bind `0.0.0.0`. The unmerged
  `elegant-galileo` branch changes the model choice.

Realtime package: none found.

## Breaks only under B
Nothing beyond the `"outputs"` key position (PR 815 problem 3). Problems 1, 2 and 4 do not apply.

## Patch
`engine-patches/vibevoice-0001-generation-effects.patch` (base `7b8ef68`, touches only
`realtime/tts_webui_extension/vibevoice_realtime/main.py`): removes `tts_decorated`, its decorators and imports,
passes `tts` to `dictionarize`, updates the module docstring. No host change needed beyond PR 815; the proposed
fix is needed only for strict key order.

## Cutover notes
- Effort: trivial. Risk: low.
- The patched engine needs a host with PR 815. On `main`'s `dictionarize` the result would have no `metadata` /
  `folder_root` and the call would fail with `KeyError` (inferred from the code, not run). Engines install from
  `@main`, so push the patch only after the host is released.
- The realtime catalog entry is still unmerged; whichever lands second should know about the other.
- Owner: whether the root package's UI and both API adapters should start saving generations. They do not today,
  and B does not change that.

Added after this review: TTS-WebUI `ccea367b` (#872) put VibeVoice Realtime in the catalog as its own engine, so the `realtime/` package is now installable.

Upstream moved during the survey: `ec17273` (#5, the OpenAI adapter can serve VibeVoice-1.5B) touches only the root package's adapter,
README and `pyproject.toml`. The patch still applies and the stubbed verdicts are unchanged on that head.
