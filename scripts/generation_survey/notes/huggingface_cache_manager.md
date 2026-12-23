# huggingface_cache_manager
## Wiring
- In-tree: extensions/builtin/extension_huggingface_cache_manager. No system A decorators, no engine imports, no openai_api_adapter.py.
- Tool, not an engine: direct `.click` (main.py:74, 82, 111, 118): `scan_cache`, `scan_cache_json`, refresh revisions, `delete_revisions`. No generators.
- Saves no output (`delete_revisions` removes files from the HF cache).
## Affected by B or by deleting system A
- Nothing: no function goes through `dictionarize*`.
- Imports from `tts_webui.*`: none at all (only its own `scan_cache`, main.py:24).
## Broken under A
- Nothing obvious from reading (not run).
