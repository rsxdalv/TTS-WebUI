# acestep15

## Wiring
- System A decorators: none; no `tts_webui.*` import. The extension is a wrapper (`main.py`) around the upstream UI `acestep.ui.gradio.create_gradio_interface` (`main.py:26-39`).
- The upstream fork (`rsxdalv/tts-webui.ACE-Step-1.5@tts-webui`, dcc7b76, shallow clone read) has no `tts_webui` or `dictionarize` reference.
- UI: upstream's own direct event handlers. Generator: yes, upstream `generate_with_progress`.
- `openai_api_adapter.py`: no.
- Saves itself: upstream's `gradio_outputs/` under its project root (site-packages), not the History layout.
- Catalog: `extensions.external.json`, not the root `extensions.json`.

## Affected by B or by deleting system A
- Nothing.

## Broken under A
- Nothing confirmed (not installed). The extension's own UI text says "Click Me" examples do not work (`main.py:16`).
- `main.py:46` advertises `@tts-webui` as the extension branch, the catalog uses `@main`.
