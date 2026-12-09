# Issue triage: model downloads, storage and memory

Checked 2026-12-09 by reading code on `epic/sfx` / `origin/main` (Go app), release `v1.5.2` (old Python app) and the extension repos. Nothing was run.

| issue | verdict | effort | one line |
|---|---|---|---|
| [670](https://github.com/rsxdalv/TTS-WebUI/issues/670) | close-fixed | - | Fixed on main (#748); not in v1.5.2 |
| [568](https://github.com/rsxdalv/TTS-WebUI/issues/568) | keep | S (Chatterbox, StyleTTS2), L (all engines) | Cache folder is configurable; those two still cannot load local weights from the UI |
| [488](https://github.com/rsxdalv/TTS-WebUI/issues/488) | keep | M | "Loading" is shown, "downloading" is still only in engine output |
| [461](https://github.com/rsxdalv/TTS-WebUI/issues/461) | keep | L | Native engines download at install with sizes stated; Python engines still download on first use |
| [394](https://github.com/rsxdalv/TTS-WebUI/issues/394) | close-duplicate | - | Fold into 488, adding generation progress and the Docker case |
| [303](https://github.com/rsxdalv/TTS-WebUI/issues/303) | fix | S | No cleanup after a failed generation; main can stop one engine instead of the whole app |

## 670: HF Cache Manager with huggingface_hub >= 1.0

- `extensions/builtin/extension_huggingface_cache_manager/scan_cache.py:30` now tries the old import and falls back to its own `ANSI` / `tabulate` (1ab9437c, 2026-11-25).
- `v1.5.2` still has the bare import at `scan_cache.py:27`.
- The Go app's cache page does not use `huggingface_hub` at all (`core/internal/hfcache`).
- Aside: `extensions.json:721` names a repo (`tts_webui_extension.huggingface_cache_manager`) that GitHub answers 404 for.

Draft reply:
> Fixed on main in #748: the extension now falls back to its own copy of the two helpers. It is not in v1.5.2 and will ship with the next release. Until then, installing `huggingface_hub<1.0` should work around it (not tested).

## 568: use my own weights, no forced HF download

- Moving the cache off the OS drive is covered: the Model Location tab in v1.5.2, Settings > model locations on main (`frontend/src/components/settings/ModelLocationSettings.tsx`).
- Chatterbox still only calls `from_pretrained` (`tts_webui_extension.chatterbox`, `api.py` `get_model`). Upstream has `ChatterboxTTS.from_local(ckpt_dir, device)` (`resemble-ai/chatterbox`, `src/chatterbox/tts.py:129`), so a local folder option is small.
- StyleTTS2's `get_model(model_name)` already accepts a checkpoint path, but every caller passes `""` (`tts_webui_extension.styletts2`, `main.py:25-40`, `:63`).
- The comment that F5 has no API is out of date: `extensions.json:94` gives it `openai_model: f5-tts`.

Draft reply:
> The cache location can be changed (Model Location settings), so downloads need not land on the OS drive. Loading your own checkpoint folder is still not supported for Chatterbox or StyleTTS2; both are small changes and this stays open for them. A general local-weights option for every engine is a much larger job.

## 488: show model downloads in the UI

- v1.5.2: `tts_webui/utils/manage_model_state.py:44` shows "Loading model ..." with `gr.Info`; it does not say whether it is downloading.
- Main: the Model Downloader page has a byte progress bar (`core/react_ui_backend/go_model_download.go`) and each engine has a console with its output (`frontend/src/pages/engines/EngineConsole.tsx`). Neither tells the generate page that a first-use download is running.
- Cheapest route: have the Go core watch the engine's output or the HF cache size and show a "downloading" state.

Draft reply:
> Partly there: the Model Downloader shows progress and each engine page has a console with the download output. A clear "downloading" state while you generate is still missing.

## 461: explicit downloader for default models

- Main: audio.cpp and ONNX catalog entries state their size and fetch pinned, checksummed files at install (`extensions.json`, e.g. the audio.cpp Kokoro and Kitten entries).
- Python engines still pull weights on first use through their own `from_pretrained`. Doing this for them needs a per-engine list of default repos and sizes in the catalog.

Draft reply:
> The native (audio.cpp / ONNX) engines now download their models as an explicit install step with the size shown. Python engines still download on first use; this stays open for those.

## 394: progress for downloads and generation (Docker)

- Same download gap as 488. Generation progress depends on each engine.
- The Docker image on main runs the Go app, but the engine console route is `LocalOnly` (`core/react_ui_backend/core_engine_logs.go`) and `docker-compose.yml` publishes only 7770, so a Docker user probably cannot read it in the browser (read from code, not run).

Draft reply:
> Closing in favour of #488, which tracks download feedback. Generation progress and the Docker case (no terminal to watch) are noted there.

## 303: VRAM not freed after errors

- Still true in-process: nothing under `tts_webui/decorators` frees memory when a generation raises, and `torch_clear_memory` runs only on unload or model switch (`manage_model_state.py`).
- Main softens it: each engine is its own process, the engine page's Stop frees all its VRAM (`frontend/src/pages/engines/engine.tsx:154`), and `TTS_ENGINE_IDLE_MINUTES` can stop idle engines (`core/internal/launcher/engine_limits.go:9`). Stop is a privileged route, so it may be refused for Docker or LAN users on the UI port.
- Small fix: a shared decorator that runs `torch_clear_memory()` when a generation fails. Whether that releases everything after an out-of-memory error is not verified.

Draft reply:
> On main each engine runs in its own process, so you can stop just that engine to get its VRAM back without restarting the app. Cleaning up automatically after a failed generation is still to do.
