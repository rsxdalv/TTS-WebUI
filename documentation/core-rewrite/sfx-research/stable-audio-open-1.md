# Stable Audio Open 1.0 (and Open Small): can we integrate it, and how

Researched 2026-12-06. Research only: nothing was run, built or downloaded.

**Verdict: integrate with work.** It is already wired as a Python extension (`tts_webui_extension.stable_audio`, 0.2.0, engine route `stable_audio_generate`), but the React page cannot download or load a model, so a fresh user cannot generate at all. Fix that, a likely sample-rate bug and the gated/licence handling first. audio.cpp and ONNX offer no runner for Open 1.0 today. Open Small is the same extension with a different checkpoint (to be confirmed by running it).

## 1. Licence

| Item | State | Source |
|---|---|---|
| Code, `stable-audio-tools` | MIT (GitHub API `license.spdx_id` = MIT; repo pushed 2026-11-01, not archived) | https://github.com/Stability-AI/stable-audio-tools |
| Weights, `stabilityai/stable-audio-open-1.0` | HF card metadata `license: other`, `license_name: stable-audio-community`, `license_link: LICENSE`. Gated, `gated: auto` (accept terms on the Hub, logged in; the form asks name, email, country, organisation). The card says for commercial use see https://stability.ai/membership | https://huggingface.co/stabilityai/stable-audio-open-1.0 |
| Weights, `stabilityai/stable-audio-open-small` (up to 11 s per the about-library file) | `license_name: stability-ai-community`, gated `auto`, 1.68 GB checkpoint, plus ARM tflite files | https://huggingface.co/stabilityai/stable-audio-open-small |
| Stability AI Community License (current text, read 2026-12-06) | Free for commercial use only below US$1,000,000 annual revenue (You plus affiliates, direct or indirect); a commercial purpose needs registration with Stability AI; above the threshold licences end and an Enterprise licence is needed; redistribution needs the licence copy, a NOTICE line and a prominent "Powered by Stability AI"; outputs may not be used to create or improve a foundational generative model; the AUP applies | https://stability.ai/community-license-agreement |

Two traps found:

1. **The ungated mirror is under the old non-commercial licence.** The extension's download tab defaults to `audo/stable-audio-open-1.0` (see `ABOUT-FINDINGS.md` line 41). That repo is a third-party copy, not gated, and its LICENSE is the "Stability AI Non-Commercial Research Community License Agreement, dated June 5, 2024" (card `license_name: stable-audio-nc-community`): non-commercial use only unless you subscribe to a Stability membership; personal creative use counts as non-commercial. Whether a user reaches commercial use through that mirror is their problem, but the app should not default to a mirror that carries a stricter, older licence than the official repo. I could not read the official `LICENSE.md` (it is gated, HTTP 401), so I did not compare the two texts; the current community-licence page is the one quoted above.
2. The community licence also says outputs may not be used to create or improve a foundational generative model (quoted above); the full definition of Derivative Work in it was not read to the end.

Posture for the app (facts, not legal advice): the user accepts the terms on huggingface.co and downloads with their own token; the app should show the licence name and the revenue threshold at the download step, and not bundle or mirror the weights.

## 2. What exists today (verified in code)

| Piece | Where | State |
|---|---|---|
| Extension catalog entry | `extensions.json` line 445 (`tts_webui_extension.stable_audio`, `recommended: true`, class `audio-music-generation`, MIT = the wrapper's licence, not the weights) | present |
| Extension code | https://github.com/rsxdalv/tts_webui_extension.stable_audio, `main` at 2026-12-01 (0.2.0, "React page as a Bundled page"); `main.py` wraps `stable_audio_tools.interface.gradio` (`generate_diffusion_cond`), depends on the fork wheel `stable-audio-tools 0.0.23` from `rsxdalv/stable-audio-tools`, `tts-webui.descript-audiotools`, `protobuf==4.25.3`, `setuptools<70`, `sentencepiece==0.2.0`, `aeiou` | present |
| Venv | `.venvs/` has musicgen, magnet, bark... **no `tts_webui_extension.stable_audio`**: it is not installed on this machine. `EXT-PAGES.md` line 315 says the Stable Audio page "was not opened against a live engine" | never run here |
| Host route | `core/react_ui_backend/gradio.go:830` `stableAudioGenerate` -> `gradioPredict("/stable_audio_generate", ...)`, answer `{audio, gallery}`; registered at `gradio.go:1155`, owner in `gradio_engines.go:47`, allowlisted in `ext_pages.go:94`. Same `/api/gradio/<name>` pattern as musicgen | wired |
| Page | `frontend/examples/ext-page-stable-audio-react/` (and the extension's `ui/page.json`, `ui-src/page.tsx`): prompt, negative prompt, seconds start/total (0..512), CFG, steps, sampler, init audio, history. `views.json` prefers `bundled`, then `lite`, `classic` | present |
| Model list in the app | `frontend/src/data/models.ts:132` "Stable Audio" -> `enginePageHref(ext("stable_audio"))`; its description is a copy of MAGNeT's (`ABOUT-FINDINGS.md` line 47) | wrong text |
| About page | `frontend/public/about-library/stable-audio.json`: caution text matches the licence above | ok |
| Weights on disk | `data/models/stable-audio/` holds only `diffusion_cond.json` (the extension's config resource); no model folder | none |

### Gaps in the existing path

1. **No way to download or load a model from the React page.** The extension only exposes model download (`api_name="model_download"`), model list, refresh, unload and *load* (a Dropdown plus a button wired to `load_model_helper`, no `api_name`) in its Gradio tab. The bundled page has no model control and the host has no route for them (`grep` of `core/` for `stable_audio_open_models`, `model_download`, `stable_audio_unload` finds nothing). `stableAudioGenerate` therefore runs against whatever model the Gradio process has loaded; with none loaded `generate_cond_lazy` raises "Model not loaded". A React-only user is stuck. The Gradio "classic" view is still listed in `views.json`, so loading from there is possible as a workaround (not tried).
2. **Download route exists but is generic.** `POST /api/go-data/model-download` (`core/react_ui_backend/go_model_download.go`) takes `{model_type, repo, token}`, sends the token as a Bearer header to huggingface.co only, and on a 401/403 says "private or gated, so a token with access is needed" (line 250). It fetches **every file of the repo**: for Open 1.0 that is **15.7 GB** (`model.ckpt` 4.85 + `model.safetensors` 4.85 + diffusers copy `transformer/` 4.23, `vae/` 0.62, `text_encoder/` 0.44, `vae_model.ckpt` 0.62). The extension needs only `model_config.json` plus one of `model.safetensors`/`model.ckpt` (~4.85 GB). Open Small: 6.4 GB total, ~1.7 GB needed. The generic route has no file filter, so either add an allow-list option or write a dedicated route. It also does not know the repo is gated until it gets the 401, and there is no token setting in the UI; the user types it on every download.
3. **Likely wrong sample rate / length.** `main.py` hardcodes `sample_rate = 32000` and `sample_size = 1920000` (lines ~619-620) and never reads them from the loaded model's config; the page default `seconds_total` 60 comes from `sample_size // sample_rate`. Open 1.0 is 44.1 kHz stereo, up to 47 s (model card), so output saved with `torchaudio.save("output.wav", audio, 32000)` would play ~27 % slow and low, and a request over 47 s exceeds the model's trained window. I did not run it, so this is a code reading, not an observed fault. The page allows 0..512 s regardless.
4. `seconds_total` max 512 and steps default 100 are generic; Open 1.0 card suggests up to 47 s.
5. **Bug noted by the extension itself:** half precision (default on) breaks init audio and inpainting (stable-audio-tools issue 80); the page's `use_init`/`init_audio` fields will fail unless half precision is off, and the page has no "half precision" control.
6. The inpainting tab is `visible=False` and has no page.
7. Output goes to `output.wav` in the working directory (overwritten each run, same pattern as Riffusion in `ABOUT-FINDINGS.md`); the page's history keeps a copy via the host, but the file path is shared across concurrent calls.
8. Default download repo points at the NC-licensed mirror (licence trap above).
9. The extension depends on a personal fork wheel and pins (`protobuf==4.25.3`, `setuptools<70`), so it may not resolve on the app's uv Python; unknown until installed.

## 3. Engines and backends

| Engine | Open 1.0 / Open Small | Evidence | Verdict |
|---|---|---|---|
| Python extension via uv (`stable_audio`) | Yes, 1.0 and Small both load with stable-audio-tools (the card's own usage is `get_pretrained_model`); CPU works, CUDA recommended | `main.py`, HF cards | **The only working route**, needs the gaps above fixed |
| audio.cpp (v0.9.6) | **No Open 1.0 / Small.** Catalog family `stable_audio` is **Stable Audio 3** (tasks music, sfx, edit; packages Medium Q8_0/F16, Small Music, Small SFX; tags `gated`, `commercial-conditional`, `not-gguf`, `third-party`; weights `stabilityai/stable-audio-3-small-sfx`). No "open" entry anywhere in `catalog.json` or `models.generated.json` | `core/internal/platform/audiocpp/modelsearch/catalog.json` ~15124 | Not available; SA3 is a different model, covered by another fork |
| ONNX platform (`platforms/onnx`, runtime sherpa-onnx v1.13.8) | **No runner.** The catalog only maps the HF tag `text-to-audio` to task `audio-gen` for filtering (`modelcatalog/tasks.go:49`); nothing in `core/` executes it. Community exports exist and are ungated: `jeffmhopkins/stable-audio-open-1.0-onnx` (cond 221 MB, decoder 312 MB, dit 4.2 GB, `license:other`) and `atauser001/stable-audio-open-small-onnx` (cond 440 MB, dec 313 MB, dit 1.36 GB) | `huggingface-onnx.json`, HF API | Browse only; a runner would need the diffusion sampler loop outside sherpa-onnx. Both are redistributions of gated weights, so check their LICENSE before offering |
| Diffusers pipeline (`StableAudioPipeline`) | The official repo carries a diffusers layout (`model_index.json`, `transformer/`, `vae/`, `text_encoder/`), so a different Python extension could use it without stable-audio-tools | HF file list; https://huggingface.co/docs/diffusers/api/pipelines/stable_audio | Option if the stable-audio-tools fork wheel becomes a maintenance problem; not in the repo |
| Open Small tflite ARM path | Arm CPU files only (`tflite-arm-path/`) | HF file list | Not useful on this Windows x86 app |

## 4. Next steps (smallest first)

1. Install the extension in a scratch venv and run one 5 s generation on CPU to confirm gap 3 (sample rate) and gap 9 (resolves on the app's Python). Do not download the 15 GB repo: fetch `model_config.json` and `model.safetensors` of Open 1.0 only, or use Open Small (1.7 GB), after Rob's go on size.
2. Fix `sample_rate`/`sample_size` in `tts_webui_extension/stable_audio/main.py` to read the loaded model config (repo `rsxdalv/tts_webui_extension.stable_audio`), clamp `seconds_total` to the model's `sample_size / sample_rate`.
3. Give the page a model control: host routes in `core/react_ui_backend/gradio.go` (+ `gradio_engines.go` owner, `ext_pages.go` allowlist) for the extension's `stable_audio_open_models`, `stable_audio_refresh_models`, `stable_audio_unload_model`, plus an `api_name` on the load button, and the model dropdown/Load/Unload/half-precision controls in `ui-src/page.tsx` and `frontend/examples/ext-page-stable-audio-react/page.tsx`.
4. Download: either a `files` allow-list on `/api/go-data/model-download` (`go_model_download.go`) so Open 1.0 pulls `model_config.json` + `model.safetensors` (4.85 GB, not 15.7), or call the extension's `model_download`. Default repo `stabilityai/stable-audio-open-1.0` (and offer `stabilityai/stable-audio-open-small`), not `audo/...`; show "gated: accept the licence on huggingface.co, then paste a token" and the licence name with the US$1M threshold before downloading; a stored HF token setting would remove the retyping (none exists in `frontend/src` or `core`).
5. Correct the model description in `frontend/src/data/models.ts:132` (copied from MAGNeT).
6. Decide with Rob whether Open 1.0 stays a first-class entry now that Stable Audio 3 (small-sfx, CPU-capable, audio.cpp-supported, same licence family) is available; for SFX use SA3 small-sfx is the better target, Open 1.0 remains useful for drum loops/textures and for community fine-tunes (RoyalCities Vocal_Textures, RC_Infinite_Pianos, named in the extension's download tab; their licences are their own and not checked here).

## Sources

- https://huggingface.co/stabilityai/stable-audio-open-1.0 (card metadata via `https://huggingface.co/api/models/stabilityai/stable-audio-open-1.0?blobs=true`: gated auto, licence name, file sizes)
- https://huggingface.co/stabilityai/stable-audio-open-small (same API; card body is gated)
- https://huggingface.co/audo/stable-audio-open-1.0 (README and LICENSE read directly: NC research community licence, dated June 5, 2024)
- https://stability.ai/community-license-agreement (revenue threshold, registration, "Powered by Stability AI", no use of outputs to train foundation models)
- https://github.com/Stability-AI/stable-audio-tools (MIT per GitHub API)
- https://github.com/rsxdalv/tts_webui_extension.stable_audio (read via `gh api`: `pyproject.toml`, `main.py`, `ui/views.json`)
- https://arxiv.org/abs/2407.14358 (Stable Audio Open paper, via the repo's about-library link)
- https://huggingface.co/jeffmhopkins/stable-audio-open-1.0-onnx and https://huggingface.co/atauser001/stable-audio-open-small-onnx (HF API file lists)
- https://huggingface.co/docs/diffusers/api/pipelines/stable_audio
