# #422 silero-models cpu \ gpu

## 1. Request

- Issue: https://github.com/rsxdalv/TTS-WebUI/issues/422, OPEN, opened 2024-11-24 by pin24: "Make it possible to use silero v3.1 models" (links the `snakers4/silero-models` v3 section). The title ("cpu \ gpu") says nothing more; the body asks only for Silero v3.x TTS (the Russian `v3_1_ru` and the other v3 languages).
- One comment (owner, 2024-12-04): the license is "awful" (CC BY-NC-SA 4.0, as he reads it), quality is good "performance wise" but there are higher-quality models with better licenses; GPT-SoVITS "might be of similar niche". Not a refusal in the bug sense, just a decision not to prioritise it.
- Related: no other open issue. VAD is not what was asked.

## 2. Model facts

- Code repo `snakers4/silero-models`: GitHub reports no SPDX license (NOASSERTION); the README's Licence section says "all of the models are published under the main repo license (CC-NC-BY) except for the `base` cis-tts models, which are under MIT". Upshot, as seen in the README on 2026-12: **v3/v4/v5 TTS = non-commercial (CC BY-NC(-SA)); only `v5_cis_base` / `v5_cis_base_nostress` are MIT; `v5_cis_ext` is NC.** Check the exact text before shipping any of them: the README, the repo `LICENSE` and `LICENSE_CIS` files differ in wording and I only read the README.
- Output: single-speaker-per-id TTS with fixed speakers (e.g. `xenia`, `kseniya`, `aidar`, `baya` for Russian), sample rates 8/24/48 kHz, SSML in v4/v5, no voice cloning. Languages across v3/v4/v5: ru, ua, uz, de, es, fr, en, indic, and the CIS list (aze, hye, bak, bel, kat, kaz, kir, tgk, tat, uzb, ukr and others).
- Runs with PyTorch (`torch.hub.load('snakers4/silero-models', 'silero_tts', ...)` or the `silero` pip package) on CPU, designed for AVX2 CPUs (the README's "minimal system requirements"). That is what "cpu \ gpu" most plausibly refers to: it is mainly a CPU model. I did not time it.
- Silero **VAD** (`snakers4/silero-vad`, MIT, pushed 2026-11-26) is a separate project and permissively licensed.

## 3. Coverage

- **audio.cpp:** no Silero TTS family. The 152-family catalog has no "silero" entry in any name or description. The audio.cpp `main` tree has `src/models/silero_vad` and `assets/framework/models/silero_vad/silero_vad_16k.safetensors` (an internal VAD), but `model_specs/` has no Silero spec, so it is not an installable family in v0.9.6 and is not a TTS. Other VAD families are in the catalog (`firered_vad`, `pulsevad`, `smart_turn`).
- **ONNX:**
  - sherpa-onnx ships `silero_vad.onnx` (the VAD; our catalog code knows it: `modelcatalog/github.go`, `parse.go`, `tasks.go` file it under task `vad`), but no Silero TTS. Our ONNX platform only runs `kitten` and `vits` (Piper) kinds for TTS (`core/internal/platform/onnx/kinds.go`), and it does not run VAD at all.
  - Third-party ONNX conversions of Silero **TTS** exist on Hugging Face (`aiparkmsg/silero-tts-v5_6-ru`, `...v5_5-ru` tagged CC-BY-NC-SA-4.0, `...v5_cis-base` tagged MIT; each with a handful of downloads). They need their own preprocessing (stress, tokenization) and no runtime of ours understands them. I did not open them.
- **Python:** `torch.hub` / `pip install silero` are the supported route. There is no Silero extension in this repo (`rg -il silero core frontend extensions documentation` hits only the VAD asset names in the ONNX catalog code and tests) and none under `rsxdalv` (`gh repo list` filtered for "silero": nothing).

## 4. Served today?

**NOT SERVED.** No v3/v4/v5 Silero TTS in audio.cpp, ONNX or a Python extension in this app. The VAD file is only a name the ONNX searcher can list.

## 5. Solution

Recommended: **do not add Silero TTS by default** (license); cover the use case with models already served, and offer a Python extension only if someone wants Russian/CIS voices badly.

For the user, today (existence read from the catalogs; I did not install or run any of it):
- Russian with a permissive path: **Piper** voices through the ONNX platform. The sherpa-onnx `tts-models` release has `vits-piper-ru_RU-ruslan-medium`, `-irina-medium` and `-dmitri-medium` (each with int8 and fp16 variants; seen in the release's asset list), and the `vits` kind is one the platform runs. The audio.cpp `piper_tts` family is English only in the catalog (`piper_lessac_medium_orig`), so not there. Piper voice licenses vary per voice: check each model card. Multilingual cloning models with Apache-2.0 (ZONOS3-Mini, see #451, covers en fr de es it pt ja zh ko, **no Russian**); for Russian specifically check candidates in a later wave.
- CPU-only machines: the above run on CPU (ONNX and audio.cpp CPU rows).

If Silero v3/v5 itself is still wanted (a personal, non-commercial use is allowed by the license):
1. Python extension in its own uv environment, copying the tangoflux shape (`git show --stat 48cc1f62`): `pyproject.toml` with `torch` + `silero` (or `torch.hub.load`), `infer.py` calling `silero_tts(language='ru', speaker='v3_1_ru')` then `model.apply_tts(text=..., speaker='xenia', sample_rate=48000)`, a `ui/` page with language/model/speaker/sample-rate selects. Note the license on the card (non-commercial except `v5_cis_base*`). Small: the model files are a few tens of MB each (not measured), CPU is fine.
2. Mark the card `noncommercial` the way the audio.cpp cards do.
3. Hold off on ONNX: converting is somebody else's work and our ONNX platform has no kind for it.

## 6. Verified vs not

- Read: the issue and comment, the Silero README (licence section and table), HF API lists for "silero" repos, audio.cpp catalog and `main` tree, our ONNX platform code.
- Not done: no download or run of any Silero model; no timing; I did not confirm the exact license text of `v3_1_ru` or of `LICENSE`/`LICENSE_CIS` (the README says CC-NC-BY wording; the owner and HF tags say CC BY-NC-SA 4.0). Not checked: that the Russian Piper voices install and run in this app, or what their licenses say.

## 7. Suggested reply to the issue

> The Silero v3/v4/v5 TTS models are non-commercial (only the `v5_cis_base` ones are MIT), and they have no audio.cpp or ONNX build that the app can run, so they are not in the app. For Russian and the CIS languages with free licences, try the Piper voices in the ONNX searcher. If you want Silero for personal use, a small Python extension (torch + `silero`, CPU is fine) is easy to add; say so here and say which language/speaker you need.
