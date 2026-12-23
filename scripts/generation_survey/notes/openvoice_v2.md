# openvoice_v2

Engine commit 4b4822c. All line numbers: `tts_webui_extension/openvoice_v2/main.py` as published.

## Wiring

- `tts_v1` (268-278) and `tts_v2` (385-395): each has the full system A stack (outer, seed, metadata, wav, model type,
  filename, date, log, inner, timer). No private decorators. `manage_model_state("openvoice_v2")` on the loader (not system A).
- UI: both through `dictionarize` after `randomize_seed` (api_name `openvoice_v1`, `openvoice_v2`). Not generators.
- Other handlers (`download_unidic`, `download_nltk`, accent update, unload) return no `audio_out`.
- No `openai_api_adapter.py`; no other caller of either function found in this repo, the host or the engine clones.
- Model name: `tts_v1` saves as `openvoice` (also the name the separate `openvoice` engine uses), `tts_v2` as
  `openvoice_v2`. The package is `openvoice_v2`, so V1 needs the name said explicitly under B.

## Stubbed result

- A: import ok; callable ok through the UI handlers, but V2 only with a shim (see "Broken under A").
- B_legacy: import ok, callable, matches A.
- B_plain: import ok, callable, does NOT match: V1 is saved as `openvoice_v2`, and in the harness it overwrote the V2
  folder (same second, same first 15 characters of text).
- B_patch (PR 815 as is): import ok, callable, matches A except the position of `"outputs": null`.
- B_fixed (patch + proposed host fix): import ok, callable, matches A strictly.

The `v2` call runs with the loader's extra `model_name_v2` argument dropped; `v2_as_published` records the TypeError in
every variant. Stubs prove the wiring, not the model.

## Real result

CPU, real weights (`results/openvoice_v2.real.json`), with the V2 call going through the same shim as the stubbed run.
A repeats itself; B_patch differs only in the `outputs` position; B_fixed matches A strictly. V2 as published was not
generated, because it cannot run.

## Broken under A

- V2 always fails: `tts_v2` passes `model_name_v2=` (408-412) to `get_openvoice_models`, which does not accept it (117),
  so a cold load raises `TypeError`. Introduced by commit 4b4822c. Reproduced in the harness with the real loader code.
- V2 after V1 fails too: the model cache is keyed on `model_name` only (both pass `camenduru/OpenVoice`), so a V1 load
  (`use_v2=False`, 285) is handed to V2, which then has no `tone_color_converter_v2` (422). Reproduced the cache part.
- V1 language is never detected: `language_code` defaults to `"en"` (279) and no UI input sets it, so 317-326 is skipped
  and Chinese text goes to the English model, contrary to the tab text (624).
- From reading only: after the language dropdown changes, the accent values become `uk` / `in` (734, 736) while the
  embeddings are `en-br` / `en-india`, so British and Indian then fail (479-482). "Newest" uses the `EN` model with a
  fallback speaker (494-499).

## Breaks only under B

Nothing with the patch. Without the `"openvoice"` override V1 folders and metadata would be filed under `openvoice_v2`.

## Patch

`documentation/core-rewrite/engine-patches/openvoice_v2-0001-generation-effects.patch`: removes both stacks and their
imports, passes `with_effects(tts_v1, "openvoice")` and plain `tts_v2`. Does not fix the V2 bugs. Needs the PR 815 host
(an older host fails at import of `tts_webui.generation`). Strict parity needs the proposed outputs-position fix; on PR
815 as is, `with_effects` inside `dictionarize` is wrapped twice (saved once, parameters logged twice).

## Cutover notes

Small effort, low risk. Fix V2 separately (accept or stop passing `model_name_v2`, and include `use_v2` in the cache
key); until then V2's real output cannot be compared on the published engine. Owner decision: whether V1 keeps sharing
the `openvoice` name with the `openvoice` engine (the patch keeps it).
