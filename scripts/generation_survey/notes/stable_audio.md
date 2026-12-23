# stable_audio
## Wiring
- No system A decorators, no import of another engine's functions, no openai_api_adapter.py.
- Direct `.click(...).then(...)` chain (main.py:999-1017): `generate_cond_lazy` (api `stable_audio_generate` / `stable_audio_inpaint`), then `save_result` (`stable_audio_save` / `_save_inpaint`), then `torch_clear_memory`.
- Not a generator. Model load/status/download are also direct `.click`.
- Saves its own output in `save_result` (main.py:611-650): `outputs-rvc/Stable Audio/<date>_<title>/<name>.wav` + `<name>.json` (own keys, e.g. `seed_textbox`). `generate_cond` also overwrites `output.wav` in the cwd (main.py:257).
## Affected by B or by deleting system A
- Nothing: no function goes through `dictionarize*`, so B adds no effects. A direct API call of `stable_audio_generate` alone saves no history, before and after B.
- Imports from `tts_webui.decorators` / `decorator_extensions`: none.
- Keep these utils: open_folder (main.py:11), get_path_from_root (12), torch_clear_memory (13), prompt_to_title (14), OpenFolderButton (15), date (608). All exist on origin/main.
## Broken under A
- Nothing confirmed (not run). The Go host maps `stable_audio_download` to the engine's `stable_audio_model_download` (core/react_ui_backend/gradio/gradio.go:894), so that name difference is handled.
- Unused code only: `create_uncond_sampling_ui` (main.py:653) is never called. UI needs `data/models/stable-audio/diffusion_cond.json` relative to cwd (main.py:479; tracked on origin/main).
