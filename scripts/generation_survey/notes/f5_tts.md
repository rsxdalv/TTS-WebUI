# f5_tts

Clone `/home/user/engines/f5_tts` at `1ca4445`. Paths are relative to `tts_webui_extension/f5_tts/`.

## Wiring

- One decorated function, `infer_decorated` (`gradio_app.py:142-179`): the full stack (outer, seed, metadata, wav, model type `f5_tts`, filename, date, log, inner, timer). It turns the tuple from the plain `infer` into `{"audio_out", "spectrogram_output", "ref_text_input"}`. No private decorators, not a generator. Model name equals the package name.
- TTS tab: `dictionarize(infer_decorated)` after the randomize-seed click (`gradio_app.py:519-543`). The UI reads `metadata` and `folder_root`.
- Podcast tab: direct `.click` -> `generate_podcast` -> `infer`. Multi-Style tab: direct `.click` -> `infer`. Neither saves anything under A or B.
- Other callers of `infer_decorated` (both save today): `openai_api_adapter.py:66` and, in another extension, `openai_tts_api` `services/adapters.py:55`. No other engine or host code imports it.

## Stubbed result

All five variants import, build the tabs and pass all 8 calls (TTS tab twice, both adapters, Podcast, Multi-Style, empty-text error).

- A: 5 generations saved (2 UI, 3 adapter).
- B_legacy (published engine): matches A strictly.
- B_plain (decorators only removed): does not match. All 3 adapter generations are no longer saved; UI JSON moves `outputs` behind `_source`.
- B_patch (PR 815 as is): same 23 files as A; the only difference is the `outputs` position in the two UI JSONs. Saved 5 times, no double save. Log line and timer print twice for UI calls (as for any legacy stack on this host).
- B_fixed (patch + proposed host fix): matches A strictly; logs once.

## Real result

CPU, real weights, the library's example reference clip. A repeats itself; both adapter and UI generations run. B_patch
(PR 815 as is) differs only in the `outputs` position; B_fixed matches A strictly. A first attempt ran while other jobs
shared the CPU and B_patch hit the 1500 s limit; the recorded result is a rerun on a free machine.

## Broken under A

Reproduced in the stubbed run:
- Empty text (by reading, also a missing reference clip): `infer` returns `gr.update()` (`gradio_app.py:193-199`), the stack then fails with `ValueError: not enough values to unpack` and leaves an empty folder in `outputs/`.
- Multi-Style ignores the model selection: the model is not among the button's inputs, so the `gr.State` object itself is passed (`gradio_app.py:869`, `891-901`), `json.loads` fails and it always uses `F5-TTS_v1`.
- The NFE Steps slider has no effect: the UI sends `nfe_steps` (`gradio_app.py:531`), the function takes `nfe_step` (`:159`). Metadata records `nfe_steps`, generation uses 32.

By reading, not run:
- Podcast with a script that has no `Name:` line: `sum([])` is `0`, `.export` raises AttributeError (`gradio_app.py:336-341`).

## Breaks only under B

- Without the patch: nothing (B_legacy matches).
- Dropping the decorators without a replacement silently stops API requests saving, in both adapters. The patch avoids this.

## Patch

`engine-patches/f5_tts-0002-generation-effects.patch` (on top of `0001`, already on the engine's `main`). Replaces the ten decorator lines with `@generation("f5_tts")` on `infer_decorated` and drops their imports. The name stays, so both adapters keep working and saving, and `dictionarize` passes the finished result through.

Host dependency: `tts_webui.generation` must exist, otherwise the engine fails to import. The proposed host fix is needed for strict key order and single logging, not for the files.

## Cutover notes

- Effort: trivial. Risk: release order. Engines install from `@main`, so the patch must not land before hosts have PR 815.
- Owner: whether API requests should keep saving (only F5 does today; the patch keeps it).
- Owner: fix the Multi-Style, NFE slider and empty-input bugs separately; fixing NFE changes output for users who moved the slider.
