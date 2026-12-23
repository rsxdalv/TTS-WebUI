# chatterbox

Engine commit 789e6e4 (4.6.0). Paths below are in `tts_webui_extension/chatterbox/` unless they start with `tts_webui/`.

## Wiring
| Function | Decorators (gradio_app.py) | UI path | Kind |
|---|---|---|---|
| `tts_decorated` over `api.tts` | full A stack, model "chatterbox" (:30-44) | `dictionarize_wraps`, `chatterbox_tts` | plain |
| `tts_generator_decorated` over `api.tts_stream` | generator stack, accumulated wav and filename (:47-60) | `dictionarize_wraps`, `chatterbox_tts_streaming` | generator |
| `vc_decorated` over `api.vc` | full A stack, model "chatterbox-vc" (:330-343) | `dictionarize_wraps`, `chatterbox_vc`; also called directly by `vc_batch` (:392), which reads `folder_root` | plain |

- `decorator_convert_audio_output_generator` is dead code: nothing imports it, its only use is commented out.
- Interrupt: `interruptible` wraps `_tts_generator` (api.py, InterruptionFlag.py), below both `tts` and `tts_stream`; B does not touch it.
- `openai_api_adapter.py` calls the plain `api.tts` / `api.tts_stream`: nothing is saved under A or B, and the patch keeps that.
  `openai_tts_api` `services/adapters.py:26,108` does the same.
- Model name: "chatterbox" equals the package name; "chatterbox-vc" must be given explicitly.
- Result keys: the Go route `chatterbox_tts` reads audio and `folder_root` by output position (and replaces `metadata` with the request).
  No other `dictionarize`'d function here returns `audio_out`, so nothing starts being saved under B.

## Stubbed result
Calls: tts, stream (speech, pause, speech), both interrupted, vc, batch of two, adapter plain and streamed. Import and callable: yes for every variant.

- A: baseline, 7 folders.
- B_legacy: matches A strictly.
- B_plain: does not match. Stream saves every chunk; vc is filed as "chatterbox"; batch saves nothing and logs "-> outputs"; "outputs" key position.
- B_patch (PR 815 as is): does not match. "outputs" key position; the stream is saved twice (the whole audio plus a stray chunk folder); stream hash (below).
- B_fixed (patch + proposed host fix): one difference, the stream's metadata `hash`. A hashes only the last chunk, B hashes the saved audio
  (the design note says this is intended). WAV bytes, everything else in the JSON, key order and folder names are equal.

Not visible in the comparison (dates are normalised): the stream's folder is now named after the first chunk's time, not the last one's.

## Real result
Real weights (English model), CPU, `float32`, `max_new_tokens=150`, `OMP_NUM_THREADS=2`; torch 2.16.0+cpu, chatterbox-tts 0.4.6,
transformers 4.57.3, gradio 5.49.1. VC input: synthetic tones. Calls: tts, stream, vc, batch of one (`results/chatterbox.real.json`).

- Install and import: ok. Callable: A, B_patch, B_fixed all ok.
- tts: WAV and metadata identical apart from the "outputs" position (B_patch only).
- stream: B_fixed WAV identical to A, hash differs as above. B_patch also leaves a second folder holding only the 0.2 s pause.
- vc and batch: audio differs, and also differs between two A runs (`a_is_deterministic: false`): VC has no seed. Folder names and keys match.
- B_fixed strict match: no, only because of the stream hash and the unseeded VC.
- Separately (smoke script, not in the harness): `api.tts(device="cpu")` works; the adapter without `params.device` fails (below).
- Not run: multilingual model, CUDA/MPS, a real interrupt, the adapter over HTTP.

## Broken under A
- OpenAI API on a machine without CUDA: `_tts_generator` defaults `device="cuda"` (api.py:204) and `resolve_device` only maps "auto", so a
  request without `params.device` fails with "Torch not compiled with CUDA enabled" (reproduced).
- Stream that yields no chunk (empty text with "Split prompt into chunks"): `UnboundLocalError` in
  `tts_webui/decorators/decorator_add_base_filename.py:70` onwards (reproduced on the bare stack). Under the patch nothing is saved and nothing raises.
- Stream metadata `hash` covers the last chunk only.
- "Move to device and dtype" renames the cached model (api.py:163), so the next generation reloads it (code reading only).
- Batch VC: two files converted within one second share a folder name and the second overwrites the first (code reading; the fakes are spaced out).

## Breaks only under B
Nothing with the engine unchanged (B_legacy). With decorators merely removed: per-chunk stream saves, "chatterbox-vc" lost, batch VC not saved.
The patch handles the last two; the first also needs the host fix.

## Patch
`documentation/core-rewrite/engine-patches/chatterbox-0002-generation-effects.patch` (only `gradio_app.py`):
- removes the three wrappers and passes `tts` plain to `dictionarize_wraps`;
- `tts_stream_saved = generation("chatterbox", accumulate=True)(tts_stream)`;
- `vc_saved = with_effects(vc, "chatterbox-vc")`, used by the button and by `vc_batch`.

`gradio_app.py` has CRLF line endings: apply with `git am --keep-cr` (plain `git am` fails).

Host changes it depends on: the "do not wrap twice" and "chunk metadata" parts of `pr815-proposed-fixes.patch` (without them the stream is
saved twice); its "outputs" change for strict key order.

## Cutover notes
- Effort: small, one file. Risk: medium, because of the stream path and the order of releases.
- Order: merge the host fix first. The patched engine imports `tts_webui.generation`, so on an app without PR 815 it fails to import,
  and engines install from `@main`. Owner decision: hold the engine release, or guard it with a minimum app version.
- Owner decision: accept the two stream changes (hash of the whole audio; folder time of the first chunk).
- The dead `decorator_convert_audio_output_generator.py` is left in place.
