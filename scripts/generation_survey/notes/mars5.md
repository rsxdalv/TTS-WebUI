# mars5

Engine commit 41b08f7. One source file, `tts_webui_extension/mars5/main.py`.

## Wiring

- `tts(text, ref_audio, ref_transcript, **cfg_kwargs)` carries the ten system A decorators directly (no wrapper). No private decorators, not a generator.
- UI: `dictionarize(fn=tts)` after the randomize-seed click, `api_name="mars5"`. The UI reads `metadata` and `folder_root`.
- No `openai_api_adapter.py` and no other caller of `tts` in this repo. Model name equals the package name. `manage_model_state("mars5")` on the loader is not part of system A.

## Stubbed result

Two calls (deep clone, shallow clone). A and B_legacy match strictly. B_plain and B_patch differ only in the position of `"outputs": null`. B_fixed matches A strictly.

## Real result

CPU, Python 3.10, torch 2.11.0, real weights, one shallow-clone sentence with a synthetic tone as the reference (the speech is meaningless; the comparison is not). A repeats itself; B_patch differs only in the `outputs` position; B_fixed matches A strictly. Deep clone was not run for real.

Gradio was 5.14.0, not the host's 5.49.1: the engine pins `huggingface_hub<0.26.0`, so an install that allows `gradio<=5.49.1`, as the app's does, resolves the older one.

## Broken under A

- From reading only: Generate without a reference clip reaches `librosa.load(None)` and fails with no useful message.

## Breaks only under B

Nothing beyond the key position (fixed by `pr815-proposed-fixes.patch`).

## Patch

`engine-patches/mars5-0001-generation-effects.patch`: deletes the ten decorator lines and their imports. No host change needed to run; needs PR 815 on the host.

## Cutover notes

Trivial. The engine installs from `@main`, so release order matters (without PR 815 the page fails with `KeyError: 'metadata'` and saves nothing).
