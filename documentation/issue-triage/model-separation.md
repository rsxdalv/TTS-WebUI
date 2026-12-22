# Issue triage: audio separation (#398 UVR5, #596 KaraFan)

Checked 2026-12-09 against origin/main (058345ce) and release v1.5.2. Longer research: [398](../archive/core-rewrite/model-requests/398-uvr5-audio-separator.md), [596](../archive/core-rewrite/model-requests/596-karafan.md). Nothing installed, downloaded or run for this triage.

| issue | verdict | effort | one line |
|---|---|---|---|
| #398 | fix | S | Roformer/Demucs separation is on main (unreleased); the UVR models still sit behind a stub extension |
| #596 | close-wontdo | - | KaraFan is a recipe over UVR models, on hold upstream; the same job is covered by separation on main |

## #398 Add UVR5 again

- **On main, not in v1.5.2:** audio.cpp separation, page "Convert and separate" (`frontend/src/components/Header.tsx:135`). `htdemucs`, `htdemucs_6stems`, `bs_roformer`, `mel_band_roformer` (Q8) all PASS in `documentation/audiocpp-validate/RESULTS.md:94-97`. v1.5.2 has no `core/internal/platform/audiocpp/audiotask.go`.
- **Still true:** no UVR MDX-Net / VR models in the UI. The Audio Separator extension (`extensions.json:622-635`, last push 2025-10-31) only prints a command line pointing at `conda_env_cmd.bat`. Its [main.py](https://github.com/rsxdalv/tts_webui_extension.audio_separator/blob/main/tts_webui_extension/audio_separator/main.py) is a Parler-TTS copy that fetches `parler-tts/parler-tts-mini-v1` at import.
- **Fix (S, about half a day):** delete the Parler code, call `audio_separator.Separator` from a small page (model list, input audio, stems out), drop the `onnxruntime-gpu==1.18.1` and `protobuf==4.25.3` pins. The bundled Go catalog copy (`core/internal/serverpy/extcatalog/catalogdata/extensions.json:690`) also omits the `transformers` requirement the current code needs.
- **Upstream:** [python-audio-separator](https://github.com/nomadkaraoke/python-audio-separator), MIT, 1542 stars, pushed 2026-12-01. UVR models are roughly 28-63 MB for MDX-Net; per-model licences vary; VRAM not confirmed. Language-independent.
- **Worth it:** yes if the extension stays listed, since as it stands it is broken. Otherwise remove it from the catalog and close.

Draft reply:
> Vocal and stem separation (HTDemucs, BS-RoFormer, Mel-Band RoFormer) is now on main under "Convert and separate"; it is not in v1.5.2 yet. The original UVR MDX-Net / VR models are still missing: the Audio Separator extension is only a command-line placeholder and needs a real page. Keeping this open for that.

## #596 Audio Separation with KaraFan

- Not in the app. The [fork PR](https://github.com/rsxdalv/tts-webui.KaraFan/pull/1) (pip packaging) is still an open draft, untouched since 2025-10-14.
- [Upstream](https://github.com/Captain-FLAM/KaraFan): MIT, 154 stars; README says on hold since June 2024 (the 2026-08-26 commit only edits the README). wxPython / Colab front end, needs a GPU.
- The requested use (clean vocals for training data) is covered by the Roformer separators above (Q8 downloads 164 MB BS-RoFormer, 240 MB Mel-Band; licence of the BS-RoFormer checkpoint not documented). Output quality was not compared with KaraFan's.
- Adding KaraFan itself would be M (1-2 days: finish the PR, write an extension) with no upstream fixes to expect. Not worth it.

Draft reply (post once a release includes separation):
> Closing this: KaraFan is a pipeline over the standard UVR models and is on hold upstream. For clean vocal stems, use "Convert and separate" with BS-RoFormer or Mel-Band RoFormer (Demucs for 4 stems). The UVR models themselves are tracked in #398. If you need KaraFan's exact output, please say so and we can reopen.

## Decisions for Rob

- #596: close despite the earlier "in progress" reply?
- #398: rewrite the Audio Separator extension, or drop it from the catalog?
