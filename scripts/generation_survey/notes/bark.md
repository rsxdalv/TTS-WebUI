# bark

## Wiring
- One generate function, `bark_generate_long` (`bark_tab.py`), a generator. Outside in: `add_model_type_generator("bark")`,
  `extension_outer_generator`, `apply_torch_seed_generator`, private `_decorator_bark_save_metadata_generator`,
  `save_wav_generator`, `add_base_filename_generator`, `add_date_generator`, `log_generation_generator`,
  `extension_inner_generator`, `log_generator_time`.
- UI path: `dictionarize(fn=bark_generate_long)`, `api_name="bark"`. No `openai_api_adapter.py`. No other caller in the
  engine, in the host, or in the cloned engines. No other `dictionarize`d function.
- Saves every chunk, then the joined `_long` clip: B's default (`accumulate=False`), so PR bug 1 does not apply.
- Model name "bark" equals the package name.
- Its own JSON (`generate_and_save_metadata.py`: `_version` 0.0.3, `hash`/`history_hash` of the token arrays, date as
  `YYYY-MM-DD_HH-MM-SS`, no `outputs`/`_source`) plus `<name>.npz` holding the tokens and that JSON.
- Readers: outputs `npz_path` ("Use as history"), Voices tab, Vocos tab, Go `save-to-voices`/`bark-voices`/History.
- Other repos: only `bark_voice_clone` imports bark (`history_to_hash`, `npz_tools.save_npz`, `FullGeneration`,
  `get_audio_from_full_generation`); none of these change. Its tab is embedded in Bark's (`main.py`); it does not use
  `dictionarize`. `bark_legacy` has its own copy of the code and does not import this package.

## Stubbed result
Calls: short prompt, preset voice, `.npz` voice, continuation from a generated `.npz`, two-line long prompt with
burn-in, and a read-back of every `.npz` (load, hash, metadata). The clock is pinned in the spec.
- A: import yes, callable yes.
- B_legacy: import yes, callable yes, matches A strictly.
- B_plain: import yes, callable NO (`KeyError: 'npz_path'` in `unmap_outputs`; the plain function has no npz and would
  get generic metadata).
- B_patch: import yes, callable yes, matches A strictly (PR 815 as is).
- B_fixed: import yes, callable yes, matches A strictly.

## Real result
- Fresh uv venv, Python 3.10, torch/torchaudio 2.5.1+cpu (my pin): the declared dependencies install (fairseq wheel,
  `bark_voice_clone` from git). transformers 5.20.2 warns it disables its PyTorch side below torch 2.6; Bark only uses
  its tokenizer here.
- Import and tab build (with the Voice Clone tab): yes.
- Small models on CPU, `seed=1`, `max_length=4`, "Hello there." then a continuation from that `.npz`: callable yes under
  A, B_patch and B_fixed (260-540 s per call, machine shared). A repeats itself; B_patch and B_fixed match A strictly
  (WAV, JSON, `.npz`).
- Not run for real: long prompts (multiple chunks), large or custom models, GPU.

## Broken under A
- `bark_tab.py:171-175`: the joined "long" result carries only the last piece's `full_generation`, so its `.npz`, hash and
  "Use as history" cover only the last line.
- `bark_tab.py:141`: after Settings "Load models" (`model_name=None`), the first generation with the default `""` reloads
  all models again.
- `BarkModelManager.py:70`: `models_loaded = True` is set before loading, so a failed load is not retried.
- `voices/get_npz_files_voices.py:25`: the tab fails to build when `voices/` does not exist (the app creates it).
- Folder names have one-second resolution: chunks finished in the same second overwrite each other (not expected with
  real Bark speed; not measured).

## Breaks only under B
- Unpatched: nothing (the legacy stack passes through).
- Patched: a Python caller of `bark_generate_long` outside `dictionarize` would no longer save (none exists); it needs
  `with_effects(bark_generate_long)`.

## Patch
`engine-patches/bark-0001-generation-effects.patch`. Removes the ten decorators; each yielded result gets
`artifacts[".npz"]`, a callback that writes the npz, replaces the metadata dict in place (`clear`/`update`) with Bark's
format and sets `npz_path`. `metadata_extra` alone cannot do it: it can only add to or overwrite the generic fields, so
the request's other parameters, `_source`, `outputs` and a different key order would remain.
- Depends on an ordering in `effects.finish` that the design note does not promise: artifact writers run after `date`
  is set, receive the same dict as `result["metadata"]`, and run before the JSON is written. Keep that (and say so in
  the docstring, with a test), or add an explicit replace hook, e.g. `result["metadata_fn"](generic) -> dict`.
  Option C (Go saves) will need such a hook or its own Bark format.
- The file is CRLF: apply with `git am --keep-cr` (plain `git am` fails) or `git apply`.

## Cutover notes
- Effort small (one file). Risk medium: History, Voices and continuation all depend on the format.
- Owner: a patched engine saves nothing (and fails with `KeyError: 'npz_path'`) on a host without PR 815; installs come
  from `@main`, so the host must ship first.
- Owner: keep Bark's format exactly (this patch), or accept the generic fields too (`_source` would give History a link
  back).
- Not verified: the React UI and the Go readers against the new output (the files are identical, so not run); the Vocos
  tab; Voice Clone.
