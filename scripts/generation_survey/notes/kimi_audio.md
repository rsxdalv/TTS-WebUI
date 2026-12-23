# kimi_audio

Engine commit 760dd11. Code in one file, `tts_webui_extension/kimi_audio/main.py` (line numbers below refer to it).

## Wiring
- `generate_speech` (:57): the nine system A decorators plus `log_function_time` (:47-56), `decorator_add_model_type("kimi_audio")`; no private ones. UI: `.click(randomize_seed).then(dictionarize(...))` (:265). Not a generator. Returns `audio_out`, `text_out`.
- `audio_to_text` (:109) and `audio_to_text_conversation` (:149): no decorators, `dictionarize`'d (:334-347), return `text_out` only.
- `download_model`: direct `.click` (:400).
- `get_kimi_audio_model` (:37): `manage_model_state("kimi_audio")`, stays.
- No `openai_api_adapter.py`; no other caller of the three functions found in /home/user/engines or in host code; nothing reads result keys after the call.
- Model name string equals the package name, so no override is needed.

## Stubbed result
Fake: `kimia_infer.api.kimia.KimiAudio`; the engine's own loader and functions run.
- A: import ok; callable ok (6/6 calls, with `text=""`).
- B_legacy: import ok; callable ok; matches A strictly.
- B_plain: import ok; callable ok; matches A except the position of `outputs` in the JSON.
- B_patch: import ok; callable ok; matches A except the position of `outputs` in the JSON.
- B_fixed: import ok; callable ok; matches A strictly.

Real Gradio 5.49.1 plus headless Chromium (A and patched, same fake model): clicking "Generate Speech" fails in both with `AttributeError: 'NoneType' object has no attribute 'replace'`; both speech-to-text buttons run and save nothing in both.

## Real result
- Python 3.11 and 3.12: install broken. The `kimia_infer` wheels declared in `pyproject.toml` for cp311 and cp312 (Linux and Windows) return 404 from GitHub; only the two cp310 ones exist.
- Python 3.10: the declared dependencies plus the host's resolve and install, with `torch==2.6.0+cpu` pinned by this survey (the engine declares no torch, though its `flash-attn` wheel is built for torch 2.6; unpinned it resolves torch 2.14.1).
- Import: engine module import ok and tab build ok (also needs the host's `gradio-iconbutton`, added after the first try).
- Callable: no. `kimia_infer.api.kimia`, imported at the first model load (:42), fails on a CPU-only machine: the declared CUDA `flash-attn` wheel gives `ImportError: libcudart.so.12`. No A/B comparison with the real model.
- Generation: not run. `Kimi-Audio-7B-Instruct` is 27.7 GB on disk (35+ GB with the detokenizer) and needs 22+ GB VRAM, 30 GB with it (the engine's own Info tab, :371-382); far over the CPU limits of this survey.

## Broken under A
- Speech tab in native Gradio: the text box is `visible=False` (:193), the page sends `null`, and `prompt_to_title(None)` raises in `decorator_add_base_filename.py:22`, after the model has generated. Nothing is saved or shown. Reproduced in a browser. The shim UI sends `""` for an empty textbox (`frontend/src/zero-gradio/engine.ts`, read not run), and `""` works.
- `load_detokenizer` is not part of the model cache key (:37-44): after a transcription (:122, :162) the speech tab (:72) gets the model loaded without the detokenizer. The cache behaviour is confirmed by the harness; the resulting failure with the real model is not verified.
- Every output made from the UI has an empty title (`<date>__kimi_audio__`), so two in one second overwrite each other. Follows from the code.
- `pyproject.toml`: cp311/cp312 wheels missing (above).
- `requirements` and `extension_website` in the entry point (:419, :427) still name `extension_kimi_audio`. Minor.

## Breaks only under B
Nothing breaks. Behaviour changes:
- The two speech-to-text functions are now seeded from the UI's seed (confirmed in the browser run: `torch.initial_seed()` follows the seed under B, not under A) and their parameters are printed like a generation's. They are not saved.
- A direct Python call of `generate_speech` no longer saves (no such caller found).
- `python main.py` (:432) would name outputs `unknown`, unless `TTS_WEBUI_EXTENSION_PACKAGE` is set, because `__module__` is `__main__`. Follows from `package_of`; not run.

## Patch
`documentation/core-rewrite/engine-patches/kimi_audio-0001-generation-effects.patch`: removes the ten decorators and their imports; `dictionarize` already gets `generate_speech`. No host change required. Exact key order needs the proposed `pr815-proposed-fixes.patch`.

## Cutover notes
Effort and risk: very low; deletion only, one decorated function.
For the owner: whether to fix the speech tab (one line in the host, `kwargs.get("text") or ""` in `_create_only_filename`, would cover native Gradio under B too, since `finish` uses it; not applied or tested here); whether to keep listing Python 3.11/3.12 for this engine.
