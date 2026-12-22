# Issue triage: Stable Audio and MusicGen

Checked 2026-12-09 by reading code. Nothing was run, so no VRAM or generation behaviour was measured.

| issue | verdict | effort | one line |
|---|---|---|---|
| [#527](https://github.com/rsxdalv/TTS-WebUI/issues/527) Unload Model for Stable Audio | fix | S | The published button frees no weights; the fix is written locally but not pushed. |
| [#423](https://github.com/rsxdalv/TTS-WebUI/issues/423) MusicGen with numpy > 2 | close-fixed | - | Every MusicGen/MAGNeT package now holds numpy below 2. |

## #527 Unload Model button

**Published code still has the bug** ([extension `main`](https://github.com/rsxdalv/tts_webui_extension.stable_audio/blob/main/tts_webui_extension/stable_audio/main.py), 0.2.0, lines 328-332). `unload_model()` imports `model` from `stable_audio_tools.interface.gradio` and runs `del model`. That removes only the local name; the module global (`model = None`, set by `load_model`, `interface/gradio.py:24-30` in [rsxdalv/stable-audio-tools](https://github.com/rsxdalv/stable-audio-tools/blob/main/stable_audio_tools/interface/gradio.py)) still holds the weights. The "about half" freed in the issue is therefore likely cached generation memory returned by `empty_cache()`, not the model (inference, not measured). This replaces the earlier explanation that stable-audio-tools itself needs fixing.

**Fix exists, unpublished.** `C:\Users\admin\Desktop\tts-webui-extension-repos\tts_webui_extension.stable_audio` is 3 commits ahead of GitHub (`72b008e` has the fix: sets `sat.model = None`, `gc.collect()`, `empty_cache()`), with an uncommitted `pyproject.toml` (0.3.0, changed dependency pins). The copy installed in `.venvs` here is that 0.3.0.

- Both the released app (v1.5.2) and `main` install the extension from GitHub `@main`, so users have the old button.
- Pushing also changes dependencies for v1.5.2 users, who share one environment (protobuf pin removed, `tensorboard<2.17`, `sentry-sdk<2`). Not tested there.
- Related: this repo's host already has `stable_audio_status` / `stable_audio_load_model` routes (`core/react_ui_backend/gradio.go:1187-1188`) that the published 0.2.0 does not provide.
- Unreleased Go app: the engine page's Stop button ends the engine process, which releases its memory (`frontend/src/pages/engines/engine.tsx:154-213`).

Draft reply (post after pushing, and after one real unload check):

> The old button only dropped a temporary reference, so the model stayed on the GPU. This is fixed in the updated Stable Audio extension: please upgrade the extension, then Unload should release the model. The GPU may still show a few hundred MB held by PyTorch itself until the app is restarted.

## #423 MusicGen with numpy 2

- `numpy<2` is pinned in [musicgen](https://github.com/rsxdalv/tts_webui_extension.musicgen/blob/main/pyproject.toml), magnet and the older combined audiocraft extension (the one v1.5.2 installs), and `numpy<2.0.0` in the Mac fork's `requirements.txt`.
- The MusicGen environment installed here has numpy 1.26.4.
- This avoids the error; it does not port audiocraft to numpy 2. On `main` the engine has its own environment, so the pin is contained. On v1.5.2 it holds numpy back for the shared environment.

Draft reply:

> The MusicGen and MAGNeT extensions now require numpy below 2, so installing or upgrading them no longer hits this error. Closing; please reopen if you still see it.
