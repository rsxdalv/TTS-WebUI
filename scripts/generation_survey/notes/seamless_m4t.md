# seamless_m4t

Commit surveyed: 7e000df. Line numbers are in the published `tts_webui_extension/seamless_m4t/main.py`.

## Wiring

- `seamless_translate` (text input) and `seamless_translate_audio` (audio input) each carry the standard ten lines:
  extension outer, seed, metadata, wav, `decorator_add_model_type("seamless")`, filename, date, log, extension inner,
  timer. No private decorators.
- Both reach the UI through `dictionarize`, chained after the randomize-seed step (`api_name` `seamless`,
  `seamless_audio`). Neither is a generator. No `openai_api_adapter.py`.
- No other caller of either function was found in the cloned engines or in this repo.
- No other `dictionarize`'d function returns `audio_out`.
- Model name `seamless`, package name `seamless_m4t`: they differ.
- Only the text call has a `seed` input. Its metadata has no `_type`; the audio call's metadata records
  `"audio": [rate, "<<non-serializable: ndarray>>"]` and its folder name has an empty title.

## Stubbed result

Faked: `get_model` (processor and model) only. The engine's own functions and the real torchaudio resample ran, with
text, mono audio, stereo audio and one direct Python call.

| Variant | import | callable | matches A |
|---|---|---|---|
| A | yes | yes | baseline |
| B_legacy | yes | yes | yes, strictly |
| B_plain | yes | yes | no: folders say `seamless_m4t`; the direct Python call saves nothing |
| B_patch | yes | yes | yes except where `"outputs"` sits in the JSON |
| B_fixed | yes | yes | yes, strictly |

On PR 815 as is, the patched engine also prints the generation log twice (once as `Seamless_m4t`, once as `Seamless`),
because `dictionarize` wraps the `@generation` function again. It saves once. The proposed host fix removes this.

Stubs prove the wiring, not the model.

## Real result

- Install (Python 3.10, CPU torch 2.14.1, torchaudio 2.11.1, gradio 5.49.1): succeeded and resolved
  `transformers` 5.20.2.
- Import and building the UI: succeeded under A (published engine, old host) and B (patched engine, this branch).
- Generation: **not run**. The safetensors weights of `facebook/seamless-m4t-v2-large` are 9.2 GB (limit for this
  survey about 4 GB, RAM about 9 GB), and `get_model` hard-codes `device_map="cuda:0"` (line 41).
- So "B matches A" with the real model is unverified.

## Broken under A

- **Model processor does not load with only the declared dependencies.**
  `AutoProcessor.from_pretrained("facebook/seamless-m4t-v2-large")` with `transformers` 5.20.2 raised
  ``ValueError: `tiktoken` is required to read a `tiktoken` file``. `sentencepiece` was not installed
  (`pyproject.toml` lines 19-22 declare only `transformers>=4.30.0` and `torchaudio>=2.0.0`). Whether installing
  `sentencepiece` fixes it was not verified. A shared environment that already has it may not show this.
- **Audio to Speech fails on `transformers` 5.20.2.** Line 116 passes `audios=`; the library raises
  `You passed keyword argument audios which is deprecated. Please use audio instead`. Read from the 5.20.2 wheel's
  `processing_utils.py`, not executed. The fix is `audio=` (plus `sampling_rate=16_000`), or an upper pin.
- **No CPU path.** Line 41 `device_map="cuda:0"`, although lines 56 and 83 choose CPU when CUDA is absent. Not
  exercised here. `device_map` also needs `accelerate`, which is not declared.
- Old names in the extension info (lines 213, 215, 223): `extension_seamless_m4t`.

## Breaks only under B

With the patch: nothing found, apart from the JSON key position and the double log line on PR 815 as is.

Without it (decorators just removed): the model name becomes `seamless_m4t`, and a direct Python call returns a plain
dict and saves nothing.

## Patch

`documentation/core-rewrite/engine-patches/seamless_m4t-0001-generation-effects.patch`: replaces each decorator stack
with `@generation("seamless")`, which keeps the folder name, keeps saving for direct Python calls and seeds the audio
call as A did. It needs a host with `tts_webui.generation` (PR 815); on an older host the engine fails to import. For a
strict match it also needs `pr815-proposed-fixes.patch`.

## Cutover notes

- Effort: small, one file. Risk for the cutover: low for the wiring; the real model was never run.
- Engines install from `@main`, so push the engine patch only once users have a host with PR 815, or decide that an
  import error on older hosts is acceptable.
- Separate from the cutover, the owner should decide whether to fix the `transformers` 5 breakage (`audio=`, declare
  `sentencepiece` and `accelerate`, or pin `transformers<5`).
