# audiocraft

## Wiring
- Superseded. Not in `extensions.json`; its README says Musicgen and MAGNeT now have their own packages
  (`tts_webui_extension.musicgen`, `.magnet`, both listed). Engine commit `106e3e7`. The two tab files here are the
  siblings' minus their `torch_attention` fallback, plus the Save to favorites button.
- Two generate functions, neither a generator, no `openai_api_adapter.py`:
  - MusicGen (`musicgen/musicgen_tab.py:74-87`): outer, seed, `decorator_save_musicgen_npz`, private
    `_decorator_musicgen_save_metadata` (`:43`), wav, model type `musicgen`, filename, date, log, inner, timer.
  - MAGNeT (`magnet/magnet_tab.py:49-60`): the same with the standard `decorator_save_metadata`.
- UI path: `dictionarize`, api_name `musicgen` and `magnet`. No other button calls them.
- Model names `musicgen` / `magnet` differ from the package name `audiocraft`, so the patch must say them.
- Other callers: none found in the engine, the other clones in `/home/user/engines` or host code. Result keys read
  after the call: only `folder_root` (Save to favorites).

## Stubbed result
- Published code, unshimmed (`AUDIOCRAFT_NO_SHIM=1`): import fails under A and under B (see Broken under A).
- The rest uses a stand-in for `tts_webui.history_tab.save_to_favorites`, 6 UI calls (musicgen small, melody, stereo,
  AudioGen, multi-band diffusion; magnet) and 2 direct Python calls of `generate`.
- A: import yes, callable 8/8.
- B_legacy: callable 8/8, matches A strictly.
- B_plain: callable 8/8, does not match: folders are `__audiocraft__`, no `.npz`, MusicGen loses
  `_audiocraft_version`, `_hash_version` 0.0.3, `models` and the melody hash (the raw melody goes into the metadata
  instead), direct calls save nothing.
- B_patch: callable 8/8. MAGNeT: only the `outputs` position differs. MusicGen: same WAV, `.npz` tokens, folder names
  and values, but the JSON and npz metadata have an added `_source` and another key order.
- B_fixed: MAGNeT matches A strictly. MusicGen as under B_patch (added `_source`, key order).
- Direct calls under the patch also return the `artifacts` / `metadata_extra` keys (extra keys only).
- On PR 815 as is, `dictionarize` wraps the `@generation` function again: log and timer lines print twice. The proposed
  host fix removes that.

## Real result
CPU, fresh venv, Python 3.10: `tts-webui.audiocraft` 1.4.0a2, torch 2.14.1+cpu, xformers 0.0.36, transformers 5.20.2,
numpy 1.26.4, gradio 5.49.1. Results in `results/audiocraft.real.json` (the run with both stand-ins).
- Install: ok.
- Import, published code: fails (`tts_webui.history_tab`). With that stand-in: ok.
- Callable, with only that stand-in: no, A, B_patch and B_fixed alike. Both models fail to build with
  `ImportError: xformers is not installed` (xformers 0.0.36 does not import fully here: no `mslk`).
- With the `musicgen` sibling's `torch_attention` stand-in as well (same in every variant): callable yes for
  musicgen-small (2 s) and magnet-small-10secs (decoding steps 10/5/5/5). A repeats itself; WAV bytes are identical in
  A, B_patch and B_fixed, `.npz` tokens too.
- B matches A: MAGNeT B_fixed strictly, B_patch except the `outputs` position. MusicGen: added `_source` and key order
  only, as in the stubbed run.

## Broken under A
- The package does not import on a current host: `magnet/magnet_tab.py:7` and `musicgen/musicgen_tab.py:12` import
  `tts_webui.history_tab.save_to_favorites`; `tts_webui/history_tab` no longer exists (also not at the surveyed `main`,
  `6b25d5a0`). `main.py:2` imports the MAGNeT tab first, so nothing loads. The sibling packages removed the button.
- On a CPU install with current xformers no model builds (see Real result). The sibling packages carry
  `torch_attention.py` for this; this package does not. Not checked on a GPU install.
- Stale metadata in `main.py:19-30`: `extension_audiocraft` package name and URLs. Cosmetic.

## Breaks only under B
- Nothing with the published code (B_legacy matches A).
- With the decorators merely removed: the items listed under B_plain.

## Patch
- `documentation/core-rewrite/engine-patches/audiocraft-0001-generation-effects.patch`: `@generation("musicgen")` and
  `@generation("magnet")` replace the stacks and the private metadata decorator; MusicGen returns `metadata_extra`
  (`_hash_version` 0.0.3, `_audiocraft_version`, `models`, melody hash); both return the `.npz` writer in `artifacts`
  (using `tts_webui.utils.pack_metadata`, so nothing from `tts_webui/decorators` except `dictionarize` remains).
- It does not fix the broken import: the patched engine still needs the button, its `.click` and the import removed
  from both tabs to load.
- Host: needs PR 815 (`tts_webui.generation`). No host change needed to work. Strict MusicGen parity would need a host
  way to set the whole metadata layout (for example a `result["metadata_layout"](metadata) -> metadata` hook applied in
  `finish` after `metadata_extra`); `metadata_extra` can only overwrite or append, and `_source` is always added.

## Cutover notes
- Recommendation: do not migrate; drop the package (superseded, unlisted, does not import). The patch is there if the
  owner wants to keep it. No reader of the metadata depends on key order as far as checked (frontend pages read by key).
- Old generations naming `tts_webui_extension.audiocraft` already resolve to the new pages
  (`frontend/src/pages/outputs/generationView.ts`, `SPLIT_PACKAGES`).
- The `musicgen` sibling carries the same private decorator, so the same key order and `_source` question applies.
- Not verified: the Gradio tabs in a browser; multi-band diffusion, melody, stereo and AudioGen with real models.
