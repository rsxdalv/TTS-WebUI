# Zero-Gradio engine inventory (static scan, 2026-11-29)

Reads the Python sources of the 40 `proxy: native` engines of `extensions.json` from GitHub (public, read-only) and
counts which Gradio components, events and options each one uses, against what the shim
(`tts_webui/zero_gradio/shim/gradio`) and the renderer (`SUPPORTED_TYPES` in `frontend/src/zero-gradio/ConfigRenderer.tsx`) have.
Results and how to read them: ZERO-GRADIO.md, section "Inventory".

```
python -I fetch.py     # needs gh (logged in); writes _engines/<package>/... (set INVENTORY_DIR to put it elsewhere)
python -I scan.py      # gradio names, events, kwargs, generator handlers per engine (writes scan.json)
python -I scan2.py     # Tab nesting, tts_webui helpers the engines import and the gradio names they use
python -I tiers.py     # which engines are fully covered after each feature (reads scan.json)
```

`scan.txt`, `scan2.txt`, `tiers.txt` are the outputs of the run in the doc. `SHIM` and `RENDERER` at the top of the scripts
are copies of what the code supports; update them when the shim or the renderer grows. Counts are whole-file (an upper bound:
they include standalone `__main__` demo blocks) and static: nothing was run.
