# Issue triage: UltraSinger (#500)

Checked 2026-12-09 against origin/main, release v1.5.2 and upstream GitHub. Longer research: [500](../archive/core-rewrite/model-requests/500-ultrasinger.md). Nothing installed, built or run.

| issue | verdict | effort | one line |
|---|---|---|---|
| #500 | keep | M-L | The packaging error is fixed upstream; the app still has no UltraSinger, and its torch 2.8 pin clashes with the app's 2.11 |

## #500 add UltraSinger

- **Not in the app:** no mention of UltraSinger outside `documentation/` on origin/main or in v1.5.2.
- **Reported blocker gone:** `pyproject.toml` now has a `version` ([upstream](https://github.com/rakuri255/UltraSinger/blob/main/pyproject.toml), `0.0.14.dev1`). Read, not built.
- **New blocker:** upstream needs Python 3.12-3.13 and `torch==2.8.0`; the app's torch rows pin 2.11.0 (`core/internal/torchrows/torchrows.go:21` on main). An extension needs its own venv and a way to override that pin (not tried).
- **Upstream:** MIT, 573 stars, maintained (pushed 2026-12-03, release v0.0.13 on 2026-12-02). Command-line tool that turns a song into UltraStar karaoke files; upstream asks that it be used on Creative Commons songs only.
- **Needs:** NVIDIA GPU recommended, Whisper large wants more than 8 GB VRAM (smaller models or CPU otherwise). Total download size not confirmed. Default lyric alignment covers en, fr, de, es, it, ja, zh, nl, uk, pt.
- **Partly covered:** vocal separation exists (Demucs extension; HTDemucs and RoFormer through audio.cpp on main, unreleased). Pitch-to-notes and the UltraStar writer do not.
- **Cheapest way to add:** a `tts_webui_extension.ultrasinger` that runs a pinned upstream commit in its own venv: audio in, files out. Worth it only if karaoke files are wanted; it is a niche with a heavy dependency stack.
- **Correction to the 2026-12-07 note:** upstream does have GitHub releases, and audio.cpp separation is now runnable in the app.

Draft reply:
> The packaging error described here is fixed upstream. UltraSinger is still not in TTS WebUI: it pins torch 2.8 and Python 3.12+, which does not match the app's environments, so it would need its own extension setup. Keeping this open at low priority. In the meantime it runs from its own install (see its README).

## Follow-up (2026-12-22): built as an extension

- **Extension:** [`rsxdalv/tts_webui_extension.ultrasinger`](https://github.com/rsxdalv/tts_webui_extension.ultrasinger), which the catalog entry installs.
- **Torch:** no new torch rows. The entry's `overrides` keep the row's torch over upstream's `torch==2.8.0`; the pipeline ran on torch 2.11 on a CPU.
- **Licences (new finding):** upstream requires python-Levenshtein, Unidecode and, through `yt-dlp[default]`, mutagen, all GPL. The entry's `overrides` keep them out; the extension brings rapidfuzz and anyascii stand-ins for the two that are imported. The alignment models for French, German, Spanish and Italian are CC BY-NC 4.0.
- **Run:** installed and generated through the app on Linux, CPU only, on a 12 s speech clip with the `tiny` Whisper model.
- **Not run:** any GPU, Windows, macOS; no real song.
