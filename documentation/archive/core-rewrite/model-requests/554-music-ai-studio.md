# #554 "Implement Music AI Studio features without disrupting current project"

Research note, 2026-12-07. Read only: nothing was run for this note.

## 1. Request

- Issue: [rsxdalv/TTS-WebUI#554](https://github.com/rsxdalv/TTS-WebUI/issues/554), open, opened 2025-08-17 by `3odawav`. Looks machine-written (a template with a placeholder link).
- Asks: integrate "all the features of the Music AI Studio prototype repository": a **dashboard**, a **multitrack editor**, **AI composition** (mock or real), **Arabic lyrics processing**; Gradio or similar UI, Python backend, utilities for music and text; must not break TTS-WebUI; document everything; say what cannot be ported safely.
- The only comment is the maintainer's: "Could you please check the link? It appears to be broken." No reply since. The link in the issue is the literal placeholder `http://link-to-repo-or-description`.
- I could not identify the prototype: GitHub search for "Music AI Studio" returns unrelated repositories (an ABC-notation app, a Windows installer feed, others), and the requester's public repositories hold nothing matching. So the feature list above is the whole spec; nothing can be ported from a repo nobody can see.
- Not a model request. It asks for a product. It is a bundle of four features that map onto models and tools we already have or can name.

## 2. Feature map

| Feature asked | Served today? | Where / what |
|---|---|---|
| **Multitrack editor** | **SERVED** | Tools > DAW at `/tools/daw`: multitrack editing, recording, mix, export to History. Merged as #799 (`516c645a`), docs `documentation/core-rewrite/DAW.md`, code `frontend/src/daw/`, `core/internal/daw/`, routes `/api/daw/...`. Not run by me in this check |
| **Dashboard** | **PARTLY** | Home (`frontend/src/pages/index.tsx`) is a grid of model cards with an installed count and a search; `/outputs` is the history of generations; Chains (`/chains`, node graph) and Pipeline pages chain steps. There is no music-project dashboard (projects, songs, recent compositions); the DAW has a project list (`GET /api/daw/projects`) which is the nearest thing |
| **AI composition (real)** | **SERVED** (Python) / **INSTALLABLE** (audio.cpp, Stable Audio only) | See section 3 |
| **Arabic lyrics processing** | **NOT SERVED** as a feature | See section 4 |
| "Modular, doesn't break TTS-WebUI" | Already how the app works | Models are extensions with their own environment and their own UI page (`ui/` folder); one failing engine cannot break the others |
| "Document all" | n/a | The `documentation/core-rewrite` notes |

## 3. AI composition: which music models we serve

| Model | Route | State |
|---|---|---|
| ACE-Step (v1, via `ace-step @ rsxdalv/ACE-Step@loose-3`) | Python extension `tts_webui_extension.ace_step` 0.5.0, page `/python/ace_step` (Bundled UI) | In the catalog and installed on the dev machine; text + lyrics to song, edit routes in the upstream; multilingual lyrics. Not re-run for this note |
| ACE-Step **1.5** | Python extension `tts_webui_extension.acestep15` (rsxdalv, 2026-02-19, wraps his fork `tts-webui.ACE-Step-1.5`), in `extensions.external.json` | Listed as "external", featured. Upstream claims 50+ lyric languages, under 4 GB VRAM with LM disabled (README of ACE-Step-1.5); I did not check that its page works in this app |
| MusicGen, MAGNeT | Python extensions `tts_webui_extension.musicgen`, `.magnet` | Installed; there was a xformers failure (`MUSICGEN-XFORMERS-PROMPT.md`, patch `sfx-research/patches/audiocraft-torch-attention.patch`, "untested on weights") |
| Stable Audio (Open 1.0) | Python extension `tts_webui_extension.stable_audio` | Catalog; sfx note in `sfx-research/stable-audio-open-1.md` |
| Stable Audio 3 (small music, medium) | audio.cpp platform, packages `stable_audio_3_small_music_q8_0` (1.6 GB), `stable_audio_3_medium_q8_0` (3.4 GB) | **INSTALLABLE** from Extensions > audio.cpp (music task through the generic gen route); notes in `sfx-research/stable-audio-3.md` |
| **YuE2** | audio.cpp family `yue2` | **SEARCHABLE ONLY**; see `498-yue.md` |
| **ACE-Step 1.5 (GGUF)** | audio.cpp family `ace_step`: `ace_step_turbo_q8_0` 5.9 GB, `ace_step_turbo_bf16` 9.6 GB (default), base, XL variants (14.6 GB, third-party repo) | **SEARCHABLE ONLY.** Routes `text2music`, `cover`, `repaint`, `extract`, `lego`, `complete`; `lyrics` and `language` options |
| **HeartMuLa** | audio.cpp family `heartmula`, `heartmula_q8_0` 7.3 GB | **SEARCHABLE ONLY**; Apache-2.0, "multilingual" |
| MiniMax Music 3 | audio.cpp `minimax_music3`, q4_0 8.0 GB, several GGUF, community licence | SEARCHABLE ONLY (the platform does offer MiniMax **H3** as TTS/music/sfx; Music 3 is another family) |
| Magenta RealTime 2 | audio.cpp `magenta_realtime_2`, small f16 1.5 GB (`audio-cpp/Magenta-RealTime-2-GGUF`), CC-BY-4.0, offline and streaming | SEARCHABLE ONLY |
| MuLaCover (cover songs), MiDashengLM-Gen | audio.cpp | SEARCHABLE ONLY; MuLaCover is non-commercial |
| MuScriptor, SheetSage2 (audio to MIDI / ABC) | audio.cpp task `midi` | SEARCHABLE ONLY (the platform runs only `tts`, `sfx`, `music`) |
| Demucs, BS-RoFormer, MelBand-RoFormer (stems) | Python Demucs extension; audio.cpp `sep` families | Demucs served; the audio.cpp ones searchable only |
| Whisper (lyrics from audio) | Python extension `tts_webui_extension.whisper` | Served |

**Mock composition** (the issue says "mock or real") is pointless here: real models exist.

## 4. Arabic lyrics processing

The issue does not say what "processing" means. Plausible readings, each mapped:
- **Sung Arabic lyrics.** Needs a model that takes Arabic lyrics. ACE-Step 1.5 says 50+ languages (Arabic not named in the README parts I read, so unverified); HeartMuLa is "multilingual" per audio.cpp's spec; YuE2 is `en` in audio.cpp's spec. Nobody has tried Arabic in this app.
- **Text handling:** right-to-left display, diacritics (tashkeel), normalising letters, transliteration. Nothing of this exists in the app (`rg -i arabic core frontend/src` finds only language lists of Chatterbox, MMS and the ONNX catalog search, no text utility). It would be a text utility, and the model's own tokenizer decides what it understands, so a diacritiser in front of ACE-Step may help or hurt: not tested.
- **Transcribing Arabic singing/speech to lyrics:** Whisper extension (multilingual); MOSS/other ASR families exist in audio.cpp; not checked for Arabic quality.

## 5. Solution

This is not one change. Suggested answer and, if the maintainer wants to act, the order:

1. **Ask the requester for the prototype** (a working link or a list of screens). Without it nothing can be matched. No code in this app depends on it.
2. **Tell the user what already covers each point** (section 2): Tools > DAW is the multitrack editor; Extensions > ACE-Step / ACE-Step 1.5, MusicGen, Stable Audio for composition; History (`/outputs`) and DAW projects for "dashboard".
3. **Close the audio.cpp music gap** (shared with #498): add `ace_step`, `heartmula`, `yue2` (and maybe `magenta_realtime_2`) to the generator's `-add-family` list. `Server.generate` and the audio.cpp page are generic over the spec's request options, so the cost is the generator change plus per-family checks: `ace_step` single 9.6 GB GGUF is over the GTX 1070's 8 GB (use `ace_step_turbo_q8_0`, 5.9 GB, by `-also-offer`); `yue2` needs its VAE in the package; ace_step's `reference_audio` option is a server-side path, so it cannot take an upload today.
4. **Optional, later:** a "Send to DAW" from the audio.cpp / extension pages (the DAW notes already mention the case), and an Arabic test of ACE-Step 1.5 / HeartMuLa before promising Arabic. A text utility for Arabic only if someone shows what it must do.

I would not build a "Music AI Studio" page: the DAW plus the model pages are the parts, and Rob has said the DAW work is paused/ask-first (memory: daw-handoff), so any new DAW feature is his call.

## 6. Verified vs not

- Read: the issue and comment; `catalog.json` / `models.generated.json`; audio.cpp specs of `ace_step`, `heartmula`, `yue2`; `extensions.json` catalogs; DAW.md; the frontend routes and Home page; ACE-Step-1.5 README.
- **Not run:** no extension, model page, DAW or audio.cpp music model was started for this note. "Installed" for ACE-Step means the venv `.venvs/tts_webui_extension.ace_step` exists on this machine, not that a song was generated.
- Arabic support of every model above is unverified.

## 7. Suggested reply to the issue

> Thanks for the request. The Music AI Studio link in the issue is the placeholder text (`link-to-repo-or-description`), so I cannot see what the prototype contains: please post the repository or screenshots. Meanwhile, most of the list exists: Tools > DAW is a multitrack editor (record, edit, mix, export); real song generation is available from Extensions (ACE-Step, ACE-Step 1.5, MusicGen, Stable Audio), and audio.cpp can run more music models (HeartMuLa, YuE2, ACE-Step GGUF) that we are still adding. Arabic lyrics are untested: ACE-Step 1.5 advertises 50+ languages. If "Arabic lyrics processing" means something specific (diacritics, right-to-left display, transliteration), please describe it and an example input.
