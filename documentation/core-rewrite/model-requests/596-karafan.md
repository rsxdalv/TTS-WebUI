# #596 Audio Separation with KaraFan

Researched 2026-12-07 (wave 1). Sibling note, with the combined stem-separation recommendation: [398-uvr5-audio-separator.md](398-uvr5-audio-separator.md).

## 1. Request

- Issue: https://github.com/rsxdalv/TTS-WebUI/issues/596, OPEN, opened 2025-10-13 by HuntingSuccubus: add KaraFan (https://github.com/Captain-FLAM/KaraFan), a vocal/instrument separator, useful for cleaning datasets for voice-model training.
- Maintainer reply (rsxdalv, 2025-10-22): "In progress, but not a priority at the moment" with a link to `rsxdalv/tts-webui.KaraFan` PR #1.
- PR #1: "Convert KaraFan to pip-installable Python package with clean API", opened 2025-10-14 by Copilot, still a **draft**, 27 files (`karafan/api.py`, `karafan/App/*`, `pyproject.toml`, `tests/test_api_structure.py`, `example_usage.py`). Fork `rsxdalv/tts-webui.KaraFan` last pushed 2025-10-14.
- Related: #398 (UVR5, same job).

## 2. Model facts

- KaraFan is **not a model, it is a pipeline** (a recipe): it runs several UVR MDX models in sequence/ensemble and mixes them with its own clean-up tricks, aimed at karaoke (clean instrumental, few vocal residues). Repo: Captain-FLAM/KaraFan, MIT, 154 stars, not archived, last push 2026-08-26, but its README says "This project has been on hold since June 2024 ... needs a complete overhaul to move to version 2".
- The models are the stock UVR ones, listed in `Data/Models.csv`: MDX23C 8K FFT InstVoc_HQ (`.ckpt`), UVR_MDXNET_KARA_2, UVR-MDX-NET-Inst_Main / Inst_3 / Inst_HQ_1..3, Kim_Inst, Kim_Vocal_1/2, UVR-MDX-NET-Voc_FT, UVR_MDXNET_Main, Reverb_HQ_By_FoxJoy (ONNX, ~28 to 63 MB each; downloaded on first use). Inference is `onnxruntime-gpu` plus `ml_collections`/`PyYAML` for MDX23C; the GUI is wxPython (`KaraFan.pyw`, Gui/wx_*) or a Colab notebook, so it cannot be used as is from a web app.
- Hardware per README: "a decent GPU".

## 3. Coverage

- **audio.cpp:** no KaraFan; no MDX-Net/MDX23C family either. Closest are different, newer separators: `bs_roformer` (q8 164 MB), `mel_band_roformer` (q8 240 MB, f16 435 MB), `htdemucs` (q8 59 MB), `htdemucs_6stems` (q8 40 MB). All `sep` task, GGUF; **searchable only today** (the platform installs only tts/sfx/music). Details and the gap in the #398 note.
- **ONNX:** the exact UVR MDX-Net files KaraFan uses for its main stages (`UVR-MDX-NET-Inst_HQ_1..3`, `Inst_3`, `Inst_Main`, `Voc_FT`, `UVR_MDXNET_KARA_2`, `UVR_MDXNET_Main`) are in sherpa-onnx's `source-separation-models` release (not `Kim_Vocal_*`, `Kim_Inst`, `Reverb_HQ`, MDX23C `.ckpt`). The app's ONNX platform runs only kitten/vits TTS kinds (`core/internal/platform/onnx/kinds.go`), so they are not runnable; KaraFan's mixing recipe is not in sherpa-onnx either.
- **Python:** KaraFan itself (needs the PR #1 packaging to be importable) or `python-audio-separator`, which loads the same UVR models and covers all of Models.csv except KaraFan's own ensemble/clean-up logic.
- No `tts_webui_extension.karafan` repo; only the fork above. Repo grep (`rg -i karafan`) finds nothing in this app; `git log --grep=karafan` finds nothing.

## 4. Served today? **NOT SERVED**

> **Update 2026-12-07 (wave 2):** KaraFan itself is still not served; the recommended replacement (audio.cpp Roformer/Demucs stems) is now installable and was run (see 398).

Nothing in the catalog or code names KaraFan. Equivalent capability today: Demucs (4 stems, working Bundled page) and, in theory, the Audio Separator extension (broken stub, see #398 section 4).

## 5. Solution

Recommended route: **do not port KaraFan; give the same outcome through the separation paths in #398**, in this order:

1. **audio.cpp BS-RoFormer / Mel-Band-RoFormer / HTDemucs** (after the platform learns the `sep` task; the plan and sizes are in #398 section 5, item 2). For the issue's own use case (clean vocal stems for dataset building) a single Roformer pass gives clean vocals without KaraFan's multi-model recipe, and needs no Python or ONNX runtime.
2. **Python: `python-audio-separator`** (the Audio Separator extension, once fixed per #398 item 3) for the UVR MDX models KaraFan is built on. A two-pass "instrumental model, then vocal model" run through that extension approximates KaraFan; the exact weights, volume compensation and cut-offs are in KaraFan's `Data/Models.csv` and `App/inference.py` if an ensemble preset is ever wanted.
3. **KaraFan proper, only if someone asks for its exact output:** finish PR #1 (it is a Copilot draft, `karafan/api.py`), publish `tts_webui_extension.karafan` modelled on the Demucs extension (`pyproject.toml`, `main.py`, `ui/{extension,page,views}.json`, `ui-src/page.tsx`), depending on `onnxruntime[-gpu]`, `ml_collections`, `PyYAML`, `resampy`. Size: PR review and fixes plus about 150 lines of extension wrapper, 1 to 2 days; risks: upstream on hold (no fixes coming), GUI-era code paths, ONNX Runtime GPU pin conflicts with the other engines' venvs (each engine has its own venv, so contained).

Instructions for the requester today (read, not run): use **Demucs** (Extensions page, install Demucs, open its page, upload the song) for 4 stems; for UVR-quality results wait for the Audio Separator page (#398). To run KaraFan itself, use its own installer or Colab (links in its README, wiki "Install PC users"); it is not integrated here.

## 6. Verified vs not

Read only: the issue and PR #1 (title, state, file list, body start), KaraFan README, `requirements.txt`, `Data/Models.csv`, audio.cpp specs and licence table, sherpa-onnx asset list, this repo's platform code and catalogs. Nothing downloaded or run. I did not read PR #1's code or KaraFan's `inference.py`, so "approximates KaraFan" is a judgement from the model list, not a measured comparison.

## 7. Suggested reply to the issue

> KaraFan is a recipe over the stock UVR MDX models, and upstream says it has been on hold since June 2024. Rather than port the wx GUI, we are covering the same job two ways: audio.cpp's Roformer/Demucs separators (small GGUF, no Python; the platform support is planned) and a proper Audio Separator page for the UVR models KaraFan uses (#398). Demucs (4 stems) already works from the Extensions page. If you need KaraFan's exact output, PR #1 on the fork (pip-packaging) is the starting point.
