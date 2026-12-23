# openvoice

## Wiring
- `tts_webui_extension/openvoice/main.py` (commit 0cc5e9d): one function, `tts(text, style, reference_audio, **kwargs)`,
  with the ten standard decorators (extension outer/inner, seed, metadata, wav, model type, filename, date, log, timer).
  No private decorators.
- UI: `dictionarize(fn=tts)` on the one button, `api_name="openvoice"`. Not a generator. No `openai_api_adapter.py`.
- No other caller of `tts` found in the cloned engines or the host. No other dictionarize'd function returns `audio_out`.
- Nothing reads result keys after the call. Model name `openvoice` equals the package name.

## Stubbed result
- A: import ok, callable (en, en with style, zh).
- B_legacy: matches A.
- B_plain: callable; differs from A only in the position of `"outputs": null` in the metadata JSON.
- B_patch: same as B_plain.
- B_fixed: matches A.
- The fakes replace the loaded models, soundfile and langid. This proves the wiring, not the model.

## Real result
- Install: ok. Fresh Python 3.10.20 venv, torch/torchaudio 2.7.1+cpu, gradio 5.49.1, the engine from the local clone
  (MyShell-OpenVoice resolved to e8dcff4). The host also needed `gradio-iconbutton`.
- Import and callable: ok, one short English sentence, real weights, CPU.
- A repeats itself (two A runs identical). B_patch: only the `"outputs"` position differs. B_fixed: matches A strictly
  (WAV bytes, metadata, temp WAVs, `processed/` files). B_legacy and B_plain were not run for real; nor was Chinese.
- Sandbox workaround: the silero VAD download through `torch.hub` got HTTP 400 here, so `snakers4/silero-vad` was
  git-cloned into `$TORCH_HOME/hub/snakers4_silero-vad_master`. Without it all variants, A included, raised
  "Get target tone color error: Problem when installing silero". Reference clip: the OpenVoice repo's
  `resources/example_reference.mp3` converted to WAV.

## Broken under A
- `main.py` `tts()`: fixed paths `outputs/tmp.wav` and `outputs/output.wav`, so concurrent calls overwrite each other.
- `main.py`: `requirements` and `extension_website` returned by `extension__tts_generation_webui()` still name the old
  repo `extension_openvoice`.
- The reference-audio step needs a first-use download of silero VAD from GitHub (by `whisper_timestamped`), outside
  the engine's model folder, so a first run cannot work offline.
- `pyproject.toml` declares only MyShell-OpenVoice; `langid`, `soundfile`, `huggingface_hub` and `torch` come transitively.

## Breaks only under B
- Nothing beyond the metadata key position (fixed by `pr815-proposed-fixes.patch`).

## Patch
- `engine-patches/openvoice-0001-generation-effects.patch`: removes the ten decorator lines and their imports.
  No host change needed, except the proposed fix for strict key order.

## Cutover notes
- Effort and risk: low. No owner decision specific to this engine.
