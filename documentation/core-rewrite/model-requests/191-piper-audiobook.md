# #191 Piper and Piper audiobook export

Written 2026-12-07. Read from the code, the catalogs on disk, `gh` and Hugging Face; the only things **run** are listed in section 6.

## 1. Request

[#191](https://github.com/rsxdalv/TTS-WebUI/issues/191), open, opened 2023-10-11 as "Feature Request: Possibility to add Piper and Piper Audiobook export".

- Asks for two things: **Piper** as an engine, and an **ebook to audiobook** export (piperbook, epub2tts named; "convert some ebooks into audio books with better quality").
- Comments: Rob: Piper's MIT licence fits; Coqui (and so epub2tts's default engine) does not (copyleft). Later users ask for PDF/Word/RTF/TXT input, "any progress on adding piper?". DrewThomasson points at his Piper audiobook fork (ebook2audiobookpiper-tts, Calibre converts any document to txt). Rob: Piper's pip packaging was broken ([rhasspy/piper#509](https://github.com/rhasspy/piper/issues/509)); later "Piper extension has been added, that leaves only audiobook functionality to be added" (screenshot of the extension tab). Thanks follow. The issue stayed open for the audiobook half only.
- Related, not redone here: #507 (Epub/PDF to audio, voice training), #609 (batch SRT import), #599 (silence/pause).

## 2. Model facts

| | |
|---|---|
| Upstream | `rhasspy/piper`, MIT, **archived 2025-08-26**. Development moved to `OHF-Voice/piper1-gpl`, **GPL-3.0** (pushed 2026-12-05), 6.5k stars. |
| What it is | VITS voices (one small model per voice and quality: x_low / low / medium / high), eSpeak-ng phonemes, 22.05 kHz mono (16 kHz for x_low/low in some voices), CPU real-time. No voice cloning. |
| Voices | `rhasspy/piper-voices` on Hugging Face (about 40 languages, several voices each) plus hundreds of community voices. The voice's own model card sets the licence; the training corpus of some voices is research-only (ABOUT-FINDINGS.md says so for Lessac). |
| Size | roughly 13 to 131 MB per voice archive (sherpa-onnx packaging, measured on the catalog below), so no VRAM question. |
| eSpeak-ng | GPL-3.0; the ONNX platform downloads `espeak-ng-data` at install and never redistributes it (`core/internal/platform/onnx/doc.go`). |

## 3. Coverage by engine

### audio.cpp: yes, **one** voice

- Family `piper_tts` (audio.cpp v0.9.6, status `community`, tasks `tts`, offline, language `en`). Packages: `piper_lessac_medium_orig` (GGUF, 59 MB, **offered**) and `piper_lessac_medium_decoder_rk3588` (RKNN, not GGUF, not offered).
- Only the en_US Lessac medium voice is packaged. Other voices must be converted by hand with audio.cpp's `tests/piper_tts/convert_piper_onnx.py` and `audiocpp_gguf` (upstream doc `docs/models/piper_tts.md`); the app has no such step.
- Options from the spec: `speed` 0.5 to 2, `variation`, `duration_variation`, `seed`, long-form chunking (`text_chunk_mode`, `text_chunk_size` 280). Capability `long_form`.
- Licence column in our data: MIT, commercial "Unclear".
- In this app: platform entry `audiocpp_piper_lessac_medium_orig` (`core/internal/platform/audiocpp/models.generated.json`, `offer: true`); installed on this machine (`platforms/audiocpp/models/piper_lessac_medium_orig/`). Page `/audiocpp`.

### ONNX (sherpa-onnx): yes, the whole voice library, **no Python**

- The live sherpa-onnx `tts-models` list cached in `platforms/onnx/catalog/sherpa-onnx-tts-models.json` (fetched 2026-11-30, 646 assets) holds **536 `vits-piper-*` archives**: 47 locales (en_US 85, de_DE 51, en_GB 47, fr_FR 27, pl_PL 24, pt_BR 18, ar_JO 15, fa_IR 15, es_ES 15, nl_NL 15, ru_RU 12, it_IT 12, ...), 13 to 131 MB each.
- `core/internal/platform/onnx/kinds.go` (`NeedFor`) runs kind `vits` of family `piper` on sherpa-onnx v1.13.8 (CPU, Windows x64). The **175 `-fp16` archives are refused** ("not tried on the CPU runtime"); so about 361 are installable. An archive with more than one `.onnx` file is refused by `discoverCommon`.
- Install: sidebar **ONNX** (`/onnx`) lists installed ones; **Onnx searcher** (`/onnx-search`) searches the live list and has an Install action (the page checks the sha256 GitHub lists).
- Installed here: `piper-en_US-amy-low` and `piper-en_US-amy-low-int8` (`platforms/onnx/models/*/entry.json`, installed 2026-11-30). Option `speed` is mapped to `--vits-length-scale`.
- The Hugging Face side (`huggingface-onnx.json`, 2853 entries, top 1000 per pipeline) has hundreds more community Piper/VITS repos (`speaches-ai/piper-*`, `Phoonnx/*`, ...). They show as "a Hugging Face repo needs its own engine, which is not built yet" (`Annotate` in `kinds.go`): **not installable**.

### Python: yes, an extension exists

- `tts_webui_extension.piper_tts` (rsxdalv, MIT, v0.2.0, last push 2026-05-01). Catalog card "Piper TTS" in `extensions.json` and `core/internal/serverpy/extcatalog/catalogdata/extensions.json` (group text-to-speech, "extension_platform_version 0.0.1"); About row `piper` in `frontend/src/data/families.ts`.
- Dependencies (pyproject): `piper-phonemize-fix==1.2.1`, `onnxruntime-gpu==1.21.1` (its own comment: "problem on mac"), `piper-tts` from `rsxdalv/piper` release wheel `piper_tts-1.2.0`, `scipy==1.15.3`, `tts_webui_extension.openai_tts_api>=1.3.4`. So it runs the **archived MIT code**, not the GPL successor.
- The zero-Gradio inventory lists `piper_tts` among the extensions that still use Tab/Tabs (ZERO-GRADIO.md line 248).

## 4. Served today?

- **Piper TTS: SERVED**, three ways. Best fit: **ONNX** for variety (361 runnable voices, no venv), **audio.cpp** for the one Lessac voice with the same page as other audio.cpp models, **Python extension** for the old Gradio tab and the OpenAI route.
- **Audiobook export (epub/pdf/docx to audio): NOT SERVED.** Evidence: `extensions.json` lists `ebook2audiobook`, `epub2tts`, `audiobook_generator` only under `"planned"`, and the three repos `rsxdalv/tts_webui_extension.{ebook2audiobook,epub2tts,audiobook_generator}` do not exist (`gh repo view` answers "Could not resolve"). `rg -i "audiobook|epub"` over `core/` and `frontend/src/` finds only a mime-type helper (`react_ui_backend/mime_node.go`) and `Metadata.tsx`. No page splits a long text into chapters.

## 5. Solution

### Engine half (close the issue's first request)

Instructions for a user today:

1. **ONNX route (recommended, any language):** sidebar *Onnx searcher* (`/onnx-search`), search "piper" plus a locale (for example `en_US`, `de_DE`), pick an archive **without `fp16`** (the `int8` build is smaller; plain is the default), press Install (first install also downloads the sherpa-onnx runtime). Then *ONNX* (`/onnx`), choose the model, type text, Generate; speed slider 0.5 to 2.
2. **audio.cpp route (English, Lessac):** *audio.cpp searcher* (`/audiocpp-search`) or *audio.cpp* (`/audiocpp`): install `Piper Lessac Medium`, choose it, Generate. Also exposes `speed`/`variation`/`seed`.
3. **Python route (old tab, OpenAI route):** Extensions page, install **Piper TTS**. Needs the uv Python platform and a compatible `onnxruntime-gpu`; not run by me.

Suggested issue state: the engine request is done; keep the issue open only for audiobook, or split that into #507 (already "Epub/PDF to audio via TTS").

### Audiobook half: the gap

Rob's earlier decision (comments, 2024) was to use outside tools for conversion: PDF/Word to epub or txt first (Calibre), then an audiobook tool. In the Go app the cheapest path that works for any engine, native or Python:

- **Option A, in-app "long text" page (recommended, smallest change that makes the issue true).** Input: `.txt` (and `.epub`, which is a zip of XHTML and can be read in Go with the standard library plus an HTML text extractor; PDF/DOCX/RTF need Calibre or pandoc, offered as "convert first" with a link, not bundled). Split by chapter or by N characters at sentence ends, call the chosen platform's existing speech route per chunk (ONNX `Generate`, audio.cpp `POST speech`, both already return WAV), join, and encode with ffmpeg (mp3 or m4b with chapter marks). Rough size: one Go package for splitting/epub read (~400 lines with tests), one job runner with progress and cancel (the platforms already cancel one clip), one frontend page. Risks: ffmpeg must be present (check what `extension_decorator_save_ffmpeg` already assumes); long jobs need resume; per-chunk loudness/pauses (#599).
- **Option B, point an existing audiobook tool at the app.** `ebook2audiobook` (DrewThomasson, Apache-2.0, 20.7k stars, pushed 2026-12-05) is a maintained standalone app with its own GUI/Docker; `epub2tts` (Apache-2.0, last push 2026-02-08) is a CLI. Whether either can call an OpenAI-compatible speech endpoint was **not checked**. Even if so, the app's OpenAI listener (`:7778`) only knows engines that **register** from a Python extension process (OPENAI-API.md); `rg` finds no ONNX or audio.cpp route in `core/internal/openaiapi`, so Piper over ONNX/audio.cpp is **not reachable** through it. Closing that gap (a native-platform adapter in the listener) would help #191, #507 and every OpenAI client; size unknown, needs a look at `openaiapi/registry.go`.
- **Option C, the three planned extensions.** Create the three repos and wrap the upstream tools as Python extensions like the others. Highest upkeep, drags in Calibre/torch dependencies; not recommended while A is smaller.

Manual workaround now: convert the book to txt/epub with Calibre (`ebook-convert book.pdf book.txt`), paste one chapter at a time into the ONNX page, join the WAVs with `ffmpeg -f concat -safe 0 -i list.txt -c:a libmp3lame out.mp3`.

## 6. Verified vs not

Verified by reading only: catalog contents (counts above computed from `platforms/onnx/catalog/sherpa-onnx-tts-models.json` and `catalog.json`), `kinds.go`, extension metadata and licence data from `gh api`, the audio.cpp `piper_tts` spec and doc at v0.9.6.

Evidence of earlier runs, not mine: AUDIOCPP-ROOT.md section 6 says Piper Lessac was run through the app's speech route (clip length checked; "nobody listened"); `real_test.go` `TestRealInstallFromCatalog` installs `vits-piper-en_US-amy-low` and generates (opt-in test); the two amy folders exist with `entry.json`.

**Not verified:** that an ONNX or audio.cpp Piper clip sounds right in the running app; the Python extension's current install on uv; whether ebook2audiobook/epub2tts accept an OpenAI-compatible endpoint; that the 361 count is all installable (an archive with several `.onnx` is refused, not counted).

## 7. Suggested reply to the issue

> Piper now works in the new app in three ways: the sherpa-onnx route (Piper voices in about 47 locales, installed from the *Onnx searcher* page, no Python needed), audio.cpp (Lessac medium), and the Piper TTS extension. What is still missing is the book-to-audiobook part: there is no epub/PDF import or chapter splitting yet. Until it exists: convert the book to text with Calibre, generate chapter by chapter, and join with ffmpeg. Tracking the audiobook page in #507.
