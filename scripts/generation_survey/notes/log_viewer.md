# log_viewer

## Wiring
- No system A decorator and no `tts_webui` import at all.
- Direct `.click`/`.change`/`.submit` in tab_all_logs.py, tab_pip_install.py, tab_pip_uninstall.py.
  No dictionarize/gradio_dict_decorator.
- Not a generator. No openai_api_adapter.py. Not an audio engine.
- Saves nothing; reads and deletes `<cwd>/installer_scripts/logs/*.log` (utils.py), where the Go installer writes.

## Affected by B or by deleting system A
- Nothing. Drop from the runs.

## Broken under A
- Minor, by reading: after Delete / Delete All, `handle_delete*` returns the file list as the dropdown's *value*, not
  its choices (tab_all_logs.py:110-133; needs `gr.update(choices=..., value=None)`). Not run.
- `show_copy_button` (tab_all_logs.py:67, both pip tabs :57) is fine on main's gradio 5.49.1; Gradio 6 dropped it
  (from memory, not checked here).
