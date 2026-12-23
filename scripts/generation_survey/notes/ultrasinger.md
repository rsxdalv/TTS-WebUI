# ultrasinger

Surveyed at `ba64567` (main of `rsxdalv/tts_webui_extension.ultrasinger`). Catalog entry: `extensions.json:1346`
(Python 3.12, `proxy: native`).

## Wiring

- One generate path: `generate()` (`main.py:72`) defines `ultrasinger_generate(**settings)` inside itself and wraps it
  with a decorator **list applied in a loop** (`main.py:121-139`, no `@` lines). Top to bottom:
  `decorator_extension_outer`, `decorator_save_metadata`, `decorator_save_wav`, private `decorator_place_song`,
  `decorator_add_model_type("ultrasinger")`, `decorator_add_base_filename`, `decorator_add_date`,
  `decorator_log_generation`, `decorator_extension_inner`, `log_function_time`. No seed decorator.
- UI: `generate_with_progress` -> `dictionarize` -> `.click(api_name="ultrasinger_generate")`. Not a generator.
  Only one `dictionarize`, so nothing else would start being saved under B.
- No `openai_api_adapter.py`. No other repo in `/home/user/engines` imports it. Callers of the route: `ui/page.json`
  and the Go core (`core/react_ui_backend/gradio/gradio_ultrasinger.go`), which expects
  `[audio, metadata, folder_root, zip_file, summary]`; the patch keeps that.
- Model name `ultrasinger` equals the package name.
- After the call: `decorator_place_song` reads `folder_root`, moves the song folder and zip there, sets `zip_file` and
  `summary`.
- The work runs in a child process (`worker.py`); the engine process itself only reads the preview with ffmpeg.

## Stubbed result

Fake = `infer.run_worker` (writes a fake song folder); `generate`, `infer.create`, ffmpeg, zip and move are the
engine's. Calls: UI defaults, UI with artist/title and no separation, direct `generate()`, no audio, failing worker.

- A: import yes, callable yes.
- B_legacy (published engine, PR 815 host): matches A strictly.
- B_plain: **says nothing here.** `strip_decorators.py` finds no `@` lines, so it is byte for byte B_legacy.
- B_patch: matches A strictly (WAVs, zips, metadata and key order, folder names, UI values, errors).
- B_fixed: matches A strictly.

Stubs prove the wiring, not the model. The comparison does not look at console output (see "Breaks only under B").

## Real result

Run on CPU (4 cores), Python 3.12, torch/torchaudio 2.11.0+cpu and torchcodec 0.11.1+cpu (the app's torch), the
catalog's GPL-excluding overrides (no mutagen). `results/ultrasinger.real.json`.

- Install: ok (venv 3.3 GB, models under 1 GB). Import: ok.
- Callable: A yes, B_patch yes, B_fixed yes (UI defaults with Whisper `tiny`, demucs `htdemucs`, language `en`; direct
  `generate()` without separation; a 5 s English sentence, not a song). Needed `punkt_tab` placed in `NLTK_DATA` by
  hand, see below.
- Match: strict `matches_A` is **False for both, and means nothing**: the model does not repeat itself
  (`a_is_deterministic: false`). `infer.create` run 8 times with no host code at all gave 6 different UltraStar files,
  among them A's and B_fixed's. What differs between A and B is only model output (WAV, MIDI, txt, zip bytes and the
  metadata `hash` of the separated audio). File names, folder names, metadata fields, values and key order, and the
  summary are the same.

## Broken under A

- Behind an HTTP proxy, a fresh install cannot make a single song: whisperx downloads NLTK `punkt_tab` on first use and
  nltk 3.10.4 refuses a proxied download ("Security Violation", `whisperx/alignment.py:192-195`); the user sees only
  "UltraSinger failed: LookupError:". Seen in this sandbox. Not an issue without a proxy as far as the code shows (not
  tried). Workarounds: pre-seed `NLTK_DATA`, or nltk's `NLTK_ALLOW_PROXIED_URLOPEN=1`. Unrelated to the cutover.
- Nothing else found.

## Breaks only under B

- With the published engine: nothing in results or files. The console gets one extra parameter block per call, printed
  by the boundary (`with_effects` logs before it knows the result is already finished), and it includes the uploaded
  file's temporary path. The patched engine has the same extra block; it goes away only with a host change (mark
  wrapped functions and do not log for results that pass through).
- A naive cutover (delete the list, pass `generate_with_progress` to `dictionarize`, nothing else) would be wrong: the
  boundary's kwargs are the UI's, so the metadata would gain `audio` (the temp path the engine deliberately leaves
  out), lose `text` (folder name without title, empty History label), and the song folder would not be moved. No
  `effects.py` data key can remove a parameter. From reading the code, not run.

## Patch

`documentation/core-rewrite/engine-patches/ultrasinger-0001-generation-effects.patch` (made by hand).

- The list and its nine imports go; the inner function is wrapped once with
  `with_effects(ultrasinger_generate, "ultrasinger")` (`with_effects`, not `@generation`, because A never seeds).
- `decorator_place_song` becomes a plain `place_song(result_dict)` called on the returned result.
- Why not `result["artifacts"]`: a writer gets one path named after the generation and its return value is ignored;
  moving a folder and adding `zip_file` and `summary` from inside it would be a side effect through a closure.
  **No host change is needed.** One small difference: if the move raised, A would leave an empty generation folder,
  the patch leaves the WAV and JSON.
- Host dependency: `tts_webui.generation` (PR 815) only. The proposed fixes patch is not needed.

## Cutover notes

- Effort: done. Risk: low. The patched engine does not import on a host without `tts_webui.generation`, and its
  `pyproject.toml` cannot say so (it has no dependency on the host): release the host first.
- Catalog installs from `@main`, so pushing the patch reaches new installs at once.
- Not verified: a GPU run, separation-model variants other than `htdemucs`, the Go route and React page end to end.
