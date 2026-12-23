# bark_legacy
## Wiring
- No system A decorators, no import of another engine's decorated functions, no openai_api_adapter.py. Not listed in extensions.json.
- Direct `.click`/`.submit` of `generate_multi(...)` (main.py:701, 719), a generator yielding component dicts; it calls plain `generate` (main.py:49). No api_name.
- Saves its own output: `outputs/<date>__bark__<title>/<same>.{wav,png,json,npz}` (main.py:136-217; long prompts add a `long` folder, main.py:224-251).
## Affected by B or by deleting system A
- Nothing: no function goes through `dictionarize*`.
- Imports from `tts_webui.decorators` / `decorator_extensions`: none.
- Keep (exist on origin/main): create_base_filename (main.py:10), date (main.py:21, clone/tab_voice_clone.py:4), save_waveform_plot (main.py:25), config.config (main.py:27, get_audio_from_npz.py:10, settings_tab_bark.py:3), set_seed (main.py:28, parse_or_set_seed.py:3).
## Broken under A (all missing on origin/main)
- main.py:11 `tts_webui.history_tab.save_to_favorites`: the extension fails to import, so it does not load at all.
- settings_tab_bark.py:4 `config.save_config_bark`, :5 `model_manager`, :6 and :106 `utils.setup_or_recover` (file is not imported by main.py).
- clone/tab_voice_clone.py:186 `gr.Audio(source=...)` is the old Gradio API (also not imported by main.py).
- setup.py leaves `suno-bark` commented out of install_requires.
