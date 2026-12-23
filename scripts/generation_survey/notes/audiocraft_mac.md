# audiocraft_mac

## Wiring
- No decorators on the generate function (only `@manage_model_state` on `load_model`). The one system A tie is the import
  of the helper `save_npz_musicgen` from `tts_webui.decorators.decorator_save_musicgen_npz` (main.py:13). It is never
  called: `tokens = None` (main.py, `generate`), so no `.npz` is ever written.
- UI: direct `submit.click(lambda -> generate)`, `api_name="musicgen_mac"`; no `dictionarize`. Not a generator. One tab.
- No `openai_api_adapter.py`; no other caller found in the cloned engines or the host.
- Saves its own wav/png/json under model name `musicgen` (package is `audiocraft_mac`), `_type: "musicgen"`.
- Not MLX: a torch fork (`rsxdalv/audiocraft@audiocraft_apple_silicon_ext`) with CUDA, MPS and CPU device selection
  (`models/musicgen.py:81-90`). The catalog entry has no platform restriction.

## Stubbed result
The published engine does not run, so the comparison uses spec stand-ins for the two broken imports.
- Without stand-ins: A, B_legacy, B_plain fail at import; B_patch, B_fixed import and generate.
- With stand-ins: A, B_legacy, B_plain, B_patch, B_fixed all import, are callable and match A strictly
  (text and melody calls).

## Real result

Not run: no generation is possible on this machine. MLX needs Apple hardware, and on Linux CPU the fork's transformer
requires `xformers`, so no model builds under A or B (`results/audiocraft_mac.real.json`, with stand-ins for the import
breakage below). Without the stand-ins the published engine fails at import
(`results/audiocraft_mac.noshim.real.json`).

## Broken under A
1. `tts_webui.history_tab` no longer exists (removed by edbc69bc, #796): import fails (main.py:14).
2. `from tts_webui.utils import audio_array_to_sha256` (main.py:11) binds the submodule: every generation raises
   `TypeError: 'module' object is not callable` after wav and png are written, so no JSON.
3. The fork's `audiocraft_apple_silicon/models/builders.py:15` still does `import audiocraft` (missed in its rename):
   `load_model` raises `ModuleNotFoundError` in an env without upstream audiocraft. Fix belongs in the fork.

## Breaks only under B
- Nothing in the generate path. By reading only, not exercised: with `TTS_WEBUI_MODEL_IDLE_SECONDS` set (opt-in),
  `generation/models.py` never gets `touch()` from an engine outside system B, so its model is unloaded at the next
  poll once the process is older than that, however recently it generated.

## Patch
`audiocraft_mac-0001-generation-effects.patch`: drops the `tts_webui.decorators` import and the dead npz branch; fixes
broken imports 1 (falls back to `core_bridge` history copy) and 2. No host change needed. Does not fix 3.
The "Save to favorites" fallback was not exercised.

## Cutover notes
- Small. The patch must land before `tts_webui/decorators/` is deleted, or the import breaks (it is already broken).
- Owner: fix the fork (item 3) and keep the extension, or retire it (`audiocraft` / `musicgen` cover MusicGen).
- It keeps its own saver; moving it to system B would change the metadata and would need the name `"musicgen"`.
