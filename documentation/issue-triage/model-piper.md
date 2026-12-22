# Issue triage: Piper and audiobook export

| issue | verdict | effort | one line |
|---|---|---|---|
| #191 | close-duplicate (of #507) | none to close; audiobook page M | Piper is done; the book-to-audio half is the same request as #507. |

## #191

Checked 2026-12-09 on `epic/sfx`, GitHub `main` (058345ce) and tag `v1.5.2`. Reading only, nothing run. Detail: [191-piper-audiobook.md](../archive/core-rewrite/model-requests/191-piper-audiobook.md) (2026-12-07).

- **Piper: done.** Python extension `tts_webui_extension.piper_tts` is in `extensions.json`. On `main`, but not in release 1.5.2 (which has no `core/internal/platform`): sherpa-onnx voices (`core/internal/platform/onnx/kinds.go`) and one audio.cpp voice with a long-text control (`frontend/src/audiocpp-ui/families/piper_tts.tsx`).
- **Audiobook export: still missing.** No epub or chapter code in Go or TypeScript. `ebook2audiobook`, `epub2tts` and `audiobook_generator` are only planned entries in `extensions.json` (around line 838 on `main`).
- The OpenAI speech listener has no ONNX or audio.cpp route (`core/internal/openaiapi` reaches audio.cpp for transcription only), so outside audiobook tools cannot use those Piper voices through it.
- Upstream: [rhasspy/piper](https://github.com/rhasspy/piper) (MIT) is archived; [piper1-gpl](https://github.com/OHF-Voice/piper1-gpl) (GPL-3.0) is active. The extension runs the old MIT build.
- Cheapest way to add the rest (under #507): an in-app long-text page for txt/epub that splits, generates per chunk and joins with ffmpeg. PDF and Word: convert first with Calibre. [ebook2audiobook](https://github.com/DrewThomasson/ebook2audiobook) (Apache-2.0, active) covers users meanwhile.

Draft reply:

> Piper is available as the Piper TTS extension. The current `main` branch (not yet in a release) also runs Piper voices without Python through sherpa-onnx, plus one English voice through audio.cpp. Book-to-audiobook export is not built yet. I'm closing this in favour of #507, which tracks it. Until then, a standalone tool such as ebook2audiobook can do the conversion.
