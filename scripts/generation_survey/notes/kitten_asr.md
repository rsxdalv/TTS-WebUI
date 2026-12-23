# kitten_asr

## Wiring
- No system A decorator and no `tts_webui` import at all (api.py states this, and it holds for main.py and cli.py).
- Direct `.click`: `transcribe` main.py:68, `unload` :69, hidden `transcribe_detailed` call API :80-84.
  No dictionarize/gradio_dict_decorator.
- Not a generator. No openai_api_adapter.py. Speech-to-text: audio in, text/JSON out.
- Saves nothing.

## Affected by B or by deleting system A
- Nothing.
- Note for the generic `/models` step: it keeps its own model cache (`_cache`, api.py), not `manage_model_state`,
  so host-side unload does not see it; `kitten_asr_unload` is its only unload.

## Broken under A
- Nothing obvious. Pins `transformers<5` for a known kittenml issue (pyproject.toml). Repo has tests, not run here.
