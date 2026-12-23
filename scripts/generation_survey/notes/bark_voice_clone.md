# bark_voice_clone

## Wiring
- System A decorators: none. It imports bark engine helpers (`main.py:13-16`: `history_to_hash`, `npz_tools.save_npz`, `FullGeneration`, `get_audio_from_npz.get_audio_from_full_generation`); none is decorated and their modules import no decorators.
- UI: direct `generate_voice_button.click(fn=generate_voice, api_name="bark_voice_generate")` (`main.py:271-278`).
- Generator: no.
- `openai_api_adapter.py`: no.
- Saves itself: `voices/voice_from_audio_<hash>.npz` relative to the working folder, metadata inside the npz (`_type: "bark"`) (`main.py:159-175`).

## Affected by B or by deleting system A
- Nothing. `tts_webui` imports that must keep existing:
  - `main.py:10` `tts_webui.utils.date.get_date_string`
  - indirectly via bark: `tts_webui.utils.pack_metadata` (`bark/npz_tools.py:6`), `tts_webui.config.config_utils` (`bark/bark_config.py`)
- Patching the bark engine must keep those four helper modules and their names.

## Broken under A
- Nothing confirmed. `pyproject.toml` does not declare the bark extension it requires (`main.py:12-20` raises ImportError without it).
