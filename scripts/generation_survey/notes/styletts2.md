# styletts2

Surveyed commit 3dc3d8d (equal to origin/main of the engine repo when surveyed).

## Wiring
- `main.py:158-173` `generate_audio_styleTTS2`: the nine system A decorators plus `log_function_time`, model `"style_tts2"`,
  around the plain `tts`. No private decorators. Not a generator.
- UI: one `dictionarize` (`main.py:290`, api_name `style_tts2_generate`). Direct `.click` handlers (phonemize, model
  refresh, reset) return no audio, so B saves nothing new.
- `openai_api_adapter.py:26` and `openai_tts_api` `services/adapters.py:43-46` call the plain `tts`: nothing is saved
  today, and nothing is under B as long as `tts` itself is not wrapped.
- Model name `style_tts2`, package name `styletts2`: B must pass the name, or folders are renamed.
- Nothing else calls `generate_audio_styleTTS2`.

## Stubbed result
- A: import, callable.
- B_legacy: import, callable, matches A. The log prints "Generating" and the timer twice.
- B_plain: import, callable, does not match: folder and file names say `styletts2`.
- B_patch: import, callable, matches A except where `"outputs": null` sits in the JSON.
- B_fixed: import, callable, matches A strictly.

## Real result
CPU, Python 3.11, torch 2.16.0+cpu, `tts-webui.styletts2` 0.1.11, LibriTTS weights, on PR 815 (`results/styletts2.real.json`).
- Install and import: ok. A, B_patch, B_fixed: all four calls ok. A repeats itself.
- B_fixed matches A strictly (WAV bytes included); B_patch differs only in the `outputs` position.
- The two API calls are compared by shape only (no seed).
- The engine's download of ASR/F0/PLBERT files from `github.com/yl4579/StyleTTS2/raw/...` got 403 from this sandbox's
  GitHub policy. The files came from a git clone of that repo instead, loaded through the engine's own-weights folder
  (`libritts/config.yml` with absolute paths; spec `build`, `SURVEY_STYLETTS2_MODELS`). The default-download path was
  therefore not exercised.
- Needed here only: `NLTK_ALLOW_PROXIED_URLOPEN=1` (nltk refuses downloads through an HTTP proxy; the engine and the
  package both download punkt on first use).

## Broken under A
- Diffusion Steps = 1, the slider's minimum (`main.py:239-245`), fails with `ValueError: cannot convert float NaN to
  integer` (checked with the real model; 2 works).

## Breaks only under B
Only the folder rename, if the engine passes `tts` without the model name.

## Patch
`styletts2-0002-generation-effects.patch`: removes the wrapper and the system A imports, passes
`with_effects(tts, "style_tts2")` to `dictionarize`. Needs a host that has `tts_webui.generation` (PR 815): on an older
host the engine fails to import. On PR 815 without the proposed fix the function is wrapped twice (same files, doubled
log lines, `outputs` position differs).

## Cutover notes
Small and low risk. Owner decides: keep `style_tts2` in folder names (the engine then imports `tts_webui.generation`), or
accept `styletts2` (no new import).
