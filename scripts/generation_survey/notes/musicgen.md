# musicgen

## Wiring
- One generate path: `generate()` in `musicgen_tab.py`, stacked (outer to inner) `decorator_extension_outer`, `apply_torch_seed`, `save_musicgen_npz`, private `_decorator_musicgen_save_metadata`, `save_wav`, `add_model_type("musicgen")`, `add_base_filename`, `add_date`, `log_generation`, `extension_inner`, `log_function_time`.
- UI: `dictionarize(fn=generate)`, `api_name="musicgen"`. Not a generator. No `openai_api_adapter.py`.
- Other callers: none import `generate`. The React pages use Go `POST /api/gradio/musicgen`, which calls that Gradio handler. No other `dictionarize`d function, so nothing new gets saved under B.
- Model name `musicgen` equals the package name.
- Read back: nothing in the host or cloned engines loads the musicgen `.npz` (no continuation; "Use as melody" takes the audio). `audiocraft`, `magnet` and `audiocraft_mac` write the same npz format with their own code.
- Metadata is private: `_hash_version` 0.0.3, `_audiocraft_version`, `models: {}`, `melody` = sha256 of the input array; no `_type`, no `_source`.

## Stubbed result
- A: import yes, callable yes (text, melody, audiogen, stereo + multi-band diffusion).
- B_legacy: import yes, callable yes, matches A strictly (JSON, WAV, npz).
- B_plain: import yes, callable yes, no: npz lost, `_hash_version` 0.0.2, `_audiocraft_version` and `models` lost, `melody` written as `[sr, "<<non-serializable: ndarray>>"]`, `_source` added. Without `STRIP_EXTRA` (the harness pattern misses the leading underscore) every call fails with `KeyError: 'date'`.
- B_patch / B_fixed: import yes, callable yes, not strict. Same 17 files, equal WAV bytes and npz tokens, equal values. Differences: `_source` added; `_audiocraft_version` and `models` move to the end of the JSON (also in the npz metadata).

## Real result
- Install: ok (CPU). Python 3.10, `torch`/`torchaudio` 2.11.0+cpu, `tts-webui.audiocraft` 1.4.0a2, `numpy` 1.26.4, `transformers` 5.20.2, `xformers` 0.0.36 (unusable on CPU, so the engine's PyTorch-attention fallback ran). `gradio_iconbutton` had to be added: host-side, not declared by the engine.
- `facebook/musicgen-small`, 1 s, seed 1, two calls (plain; with a melody the model ignores). A twice: deterministic.
- A, B_patch, B_fixed: import yes, callable yes. B vs A: not strict, same as stubbed: WAV bytes, npz tokens and all values equal; only `_source` added and the key order.
- Not run: melody, stereo, AudioGen and multi-band diffusion weights; B_legacy and B_plain.

## Broken under A
None found that stops generation in the stubbed runs. Minor: the metadata has neither `_type` nor `_source` (History falls back to the folder name); a melody given to a non-melody model is ignored but its hash is still recorded (`musicgen_tab.py`, `melody` branch vs the metadata decorator).

## Breaks only under B
- Published engine: nothing (B_legacy matches).
- Removing only the `tts_webui` decorator lines: every call crashes (private decorator needs `date`). Removing it too: the loss listed under B_plain.
- Patched engine on a host without PR 815: every call fails with `KeyError: 'metadata'` and nothing is saved (verified against the A host).

## Patch
`musicgen-0001-generation-effects.patch` (base `7114ee1`): drops the stack and the private metadata decorator, returns `metadata_extra` and an `.npz` artifact; the npz writer is inlined with `tts_webui.utils.pack_metadata`, so the engine keeps only `dictionarize` from `tts_webui.decorators`. Needs PR 815. Does not need the proposed fix.

## Cutover notes
- Effort small, risk low. Push the engine only once the B host is what installs run (installs come from `@main`); the package declares no minimum host version.
- Owner decides: accept `_source` plus the key order (recommended; nothing reads the order). Strict parity would need a host change letting the engine supply the final metadata dict (for example a callable `metadata_extra`); not built or tested.
- Harness gap: `child.py` cannot parse `pack_metadata`'s 0-d string array and hashes it with the date, so npz metadata never matches; the spec works around it. Same for any engine writing this npz.
