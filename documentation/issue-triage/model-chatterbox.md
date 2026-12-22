# Issue triage: Chatterbox

Checked 2026-12-09 by reading code only (nothing run): release v1.5.2, origin/main, the extension `rsxdalv/tts_webui_extension.chatterbox@main` (4.3.1) and its engine fork `rsxdalv/chatterbox@faster` (0.4.4, the latest on PyPI).

| issue | verdict | effort | one line |
|---|---|---|---|
| #620 VC seed TypeError | close-fixed | - | Fixed the next day in 1b8e51d4; released in v1.5.2. |
| #613 batch voice conversion | keep | S | Valid; nothing converts a folder or several files today. |
| #602 M1 Mac / CPU | fix | S | Multilingual loader still calls `torch.load` without `map_location`. |
| #595 Unload leaves VRAM | fix | S | A module-level dict keeps the T3 model alive with the default backend. |
| #558 freeze after first generation | fix | S | Default is still `cudagraphs-manual`; the reporter's cure was `eager`. |

## #620 close-fixed
The Convert button sends no seed, so `set_seed(-1)` drew a NumPy `int64`, which `random.seed` rejects on newer Python. `seed = int(seed)` is at `tts_webui/utils/set_seed.py:38`, in v1.5.2 and origin/main.

> Fixed in 1b8e51d4 (the seed is now converted to a plain int) and included in v1.5.2. Please update and reopen if Convert still fails.

## #613 keep (S)
- The extension's VC tab takes one file (`gradio_app.py:341-361`). The audio.cpp "Convert and separate" page also takes one (`frontend/src/pages/audiocppProcess.tsx:228`).
- The `chatterbox_vc` API name is exposed (`gradio_app.py:358`), so a script can loop over a folder.
- A directory script was proposed on the engine fork ([PR 11](https://github.com/rsxdalv/chatterbox/pull/11)) and closed unmerged.
- Cheapest version: a multi-file input that loops over `vc_decorated`; results land in `outputs/` as usual.

> Not built in yet, keeping this open. For now the `chatterbox_vc` API endpoint can be called once per file from a short script.

## #602 fix (S)
- `mtl_tts.py:166` and `:179` load `ve.pt` and `s3gen.pt` with no `map_location`, which gives exactly the reported "deserialize object on a CUDA device" error. The English loader handles CPU/MPS.
- Upstream [PR 364](https://github.com/resemble-ai/chatterbox/pull/364) with the same fix is still open, as is [issue 357](https://github.com/resemble-ai/chatterbox/issues/357).
- The default token backend is `cudagraphs-manual` on every device (`gradio_app.py:229`), and that path builds `torch.cuda` graphs (`t3.py:486-498`). It should be `eager` off CUDA.
- Not confirmed: the second error ("Dimension specified as -1"), and whether CPU output is good ([fork issue 18](https://github.com/rsxdalv/chatterbox/issues/18) reports garbage audio). No Mac here, and the pinned audio.cpp builds are Windows only (`core/internal/platform/audiocpp/pin.go:54`).
- Work: `map_location="cpu"` on the two calls, device-aware backend default, publish 0.4.5.

> The multilingual model was loading two files without mapping them to CPU, which causes this error on Macs. Until that is released: use the English model and set "Generate token backend" to `eager`.

## #595 fix (S)
Some VRAM (the CUDA context) always stays. Beyond that, from code reading:
1. `t3.py:498` stores the CUDA graph wrapper in the module-level `_generate_token_variants`. The wrapper holds the T3 model and its KV cache (`t3_cuda_graphs.py`), so Unload cannot free them. This plausibly explains the 1.4 GB; not measured.
2. `tts_webui/utils/torch_clear_memory.py` calls `empty_cache()` before `gc.collect()`, so memory freed by the collector stays reserved. Same in v1.5.2 and origin/main; affects every engine.
3. The page's Unload button covers `chatterbox` only (`gradio_app.py:211`), not the separately cached `chatterbox-vc` model (`api.py:103`).

> Found a likely cause: the default token backend keeps a reference to part of the model after unloading. With "Generate token backend" set to `eager` before the first load, Unload should free much more. A fix is planned.

## #558 fix (S), root cause unknown
- The defaults are unchanged: `gradio_app.py:229-230`, `api.py:176`, `ui/page.json`.
- The log shows generation and saving finished before the UI froze, so why it hangs is not established.
- Further reasons to drop the default, from code reading (not reproduced): temperature and CFG weight are Python floats baked into the captured graph, so later changes likely do nothing; changing "Cache length" makes a new KV cache while the wrapper keeps the old one.
- Work: default to `eager` and leave `cudagraphs-manual` as an opt-in.

> Thanks for confirming that `eager` works. We intend to make it the default and keep the CUDA graph backends as opt-in speedups.

## Decisions for Rob
- Make `eager` the default (more stable, slower; speed difference not measured)?
- Release engine fork 0.4.5 for #602 and #595 item 1?
