# orpheus

Engine commit `30178a7`, read in full (`main.py`, `infer.py`, `openai_api_adapter.py`, `ui/page.json` in part).

## Wiring

- One decorated function, `tts_decorated` (`main.py:116-127`): `decorator_extension_outer`, `apply_torch_seed`,
  `save_metadata`, `save_wav`, `add_model_type("orpheus_tts")`, `add_base_filename`, `add_date`, `log_generation`,
  `decorator_extension_inner`, `log_function_time`. No private decorators.
- The wrapper only adds `progress=gr.Progress()` and calls the plain `tts()` (`main.py:66`).
- UI: `dictionarize` behind the Generate button, api name `orpheus_tts_generate`; outputs `audio_out`, `metadata`,
  `folder_root`. Not a generator. No other tab or generate path (Unload Model makes no audio).
- Adapter: `openai_api_adapter._tts_fn` calls the plain `tts()`, so it saves nothing under A or under the patch.
- Model name `orpheus_tts`, package `orpheus`: B needs the name spelled out.
- No other caller found in the host or in the cloned engine repos. Nothing reads result keys after the call.

## Stubbed result

`llama.cpp` and SNAC are faked below `infer.load()`; `tts()`, `synthesize()`, token reading and `decode()` run as published.
Calls: a short text, a two-part text, the OpenAI adapter. All variants import and are callable.

- `B_legacy`: matches A.
- `B_plain`: does not match: folder and file names say `orpheus` instead of `orpheus_tts`.
- `B_patch` (PR 815 as is): matches A except `"outputs"` sits after `"_source"` in the metadata JSON.
- `B_fixed`: matches A.

## Real result

Run on CPU (4 cores), Python 3.11, `torch` 2.15.0+cpu, `llama-cpp-python` 0.3.36 (the catalog's CPU wheel), `snac` 1.2.1,
`gradio` 5.49.1, Q4_K_M. Install and import work (`gradio-iconbutton` is also needed, a host requirement).

- Calls: two short sentences through the UI handler (one with `<laugh>`, about 2 s of audio each) and one through the
  OpenAI adapter. Each call took 40 to 65 s.
- A repeats itself byte for byte.
- `B_patch`: WAV and adapter bytes equal to A; only the `"outputs"` position in the metadata differs.
- `B_fixed`: matches A.
- Not checked: how the audio sounds, any GPU, the Q8_0 file, a text long enough to be split.

## Broken under A

- The progress bar never appears: `main.py:80` `progress = progress or (lambda ...)` discards `gr.Progress()`, which is
  falsy (it defines `__len__`, 0 when new; checked on gradio 5.49.1). The harness records no progress reports in A or B.
  Fix: `if progress is None`. Not in the patch.
- Folder names keep `<` and `>` from emotion tags (`tts_webui/utils/prompt_to_title.py`): a text with a tag in its first
  15 characters gives e.g. `..__<sigh>_This_fir`, which Windows cannot create, so the save would fail after generation.
  Host code, unchanged by B. Seen on Linux (the name); not run on Windows.
- By reading only, not tested: with the seed at -1 the metadata records -1, not the seed `synthesize()` drew
  (`Result.seed` is dropped); the UI and the API thread share one `Llama` object without a lock.

## Breaks only under B

- Without a model name: folders renamed to `orpheus` (fixed in the patch).
- On PR 815 as is: the `"outputs"` key position in the metadata (host fix). Nothing else.

## Patch

`documentation/core-rewrite/engine-patches/orpheus-0001-generation-effects.patch`: removes the ten decorators and their
imports, passes `with_effects(tts_with_progress, "orpheus_tts")` to `dictionarize`. The wrapper is kept (renamed from
`tts_decorated`) because it supplies the progress object. Needs a host with `tts_webui.generation`: on a host without
PR 815 the patched engine fails to import. For byte-identical metadata key order it needs
`pr815-proposed-fixes.patch`.

## Cutover notes

Small and low risk: one non-generator function, one caller. Release it together with (not before) the host change.
The progress bug and the Windows folder names are separate fixes, for the owner to schedule.
