# Audiobook

A [TTS WebUI](https://github.com/rsxdalv/TTS-WebUI) extension that turns EPUB, PDF, Word (`.docx`) and text books into
audiobooks, with any engine the app's OpenAI-compatible speech API serves.

It shows the chapters it found, you tick the ones you want, and it writes one file per chapter and one for the whole
book: WAV, or MP3 / M4B (with chapter markers) when ffmpeg is there. A job that stops partway (a crash, an engine
failure, the Stop button) continues where it left off.

MIT licensed. Its one dependency is [pypdf](https://github.com/py-pdf/pypdf) (BSD).

## Use

1. Install and start the **OpenAI TTS API** (Tools menu), and install an engine it serves, such as Kokoro.
2. Install **Audiobook**, open its page, and add a book.
3. Tick chapters, pick the model and voice, press **Make audiobook**.

Files land in `outputs/audiobooks/<book>-<id>/` under the app's folder. The same book with the same voice reuses its
folder: chapters already spoken are not spoken again (as long as their chunk audio was kept). Chapter files are numbered
by their place in the book, and a whole-book file of only some chapters says which, such as `Book (chapters 2-4).wav`.
Only a file of the same name is replaced.

Without the page:

```bash
tts-webui-audiobook chapters book.epub
tts-webui-audiobook make book.epub --model kokoro --voice af_heart --chapters "2-5" --format m4b
tts-webui-audiobook resume "outputs/audiobooks/Book-0123456789"
```

## What it does with each format

| Format | Chapters come from | Notes |
|---|---|---|
| EPUB 2 and 3 | the table of contents, else one per document, else headings | Footnotes and page numbers are left out. DRM-protected books are refused. |
| PDF | bookmarks, else headings, else ranges of 10 pages | Running heads and page numbers are removed. See the limits below. |
| Word `.docx` | heading styles, else heading-like lines | Old `.doc` files are not read. |
| Text, Markdown | headings (`Chapter 3`, `Prologue`, `# Title`, ...), else parts of about 15,000 characters | UTF-8, UTF-16 with a byte order mark, or Windows-1252. |

## Limits

- **PDF is the weakest input.** A PDF stores printed lines, not paragraphs. Multi-column layouts, footnotes, tables and
  figure captions can come out in the wrong order or be read aloud. A scan has no text and needs OCR first. A word the
  producer hyphenated at a line end is joined, so a real compound broken there ("forty-/one") loses its hyphen. An
  AES-encrypted PDF needs the `cryptography` package added to the extension's environment.
- **Heading detection in plain text is mostly English.** Check the chapter list before starting.
- **Pause tags** in a book's text, such as `[pause:500]` or `[pause:1.5s]`, are turned into silence by the speech API of
  app versions after 1.5.2. Version 1.5.2 and earlier read them aloud.
- **The speech is as good as the engine.** Nothing checks the audio against the text (no ASR verification).
- One book at a time per running extension. **Stop** takes effect after the current chunk.
- The extension runs in its own process. If you set `TTS_ENGINE_IDLE_MINUTES`, or run more engines than
  `TTS_ENGINE_MAX_RUNNING` (4) allows, the app may stop it while the page is closed. Resume continues the job.

## Disk and time

Chunk audio, chapter files and the whole-book file each take about as much room as the book itself: roughly
170 MB per hour of 24 kHz mono WAV, per copy. Untick **Keep chunk audio** to delete the chunks at the end; mp3 or m4b
also removes the chapter WAVs. A whole-book WAV over 4 GB is split into parts.

## Catalog entry

For `extensions.json` of TTS WebUI, in the `tools` group, **once the repository exists**:

```json
{
    "package_name": "tts_webui_extension.audiobook",
    "name": "Audiobook",
    "requirements": "git+https://github.com/rsxdalv/tts_webui_extension.audiobook@main",
    "description": "Turn EPUB, PDF, Word and text books into audiobooks with any engine of the OpenAI TTS API",
    "extension_type": "interface",
    "extension_class": "tools",
    "author": "rsxdalv",
    "extension_author": "rsxdalv",
    "license": "MIT",
    "website": "https://github.com/rsxdalv/tts_webui_extension.audiobook",
    "extension_website": "https://github.com/rsxdalv/tts_webui_extension.audiobook",
    "extension_platform_version": "0.0.1",
    "proxy": "native",
    "validation": "unvalidated"
}
```

The hidden `planned` entries `audiobook_generator`, `ebook2audiobook` and `epub2tts` can be removed at the same time.
The entry also needs adding to the web catalog copy if the other tools are listed there.

The app puts torch in every extension environment, the CUDA build on an NVIDIA machine, although this extension does not
use it. The download is shared with the engines on the same torch build.

### Trying it before the repository exists

Put this in `extensions.external.json` in the app's folder, then install **Audiobook** from the extension list:

```json
{
    "tabs": [
        {
            "package_name": "tts_webui_extension.audiobook",
            "name": "Audiobook",
            "requirements": "git+https://github.com/rsxdalv/TTS-WebUI@claude/fervent-einstein-bk1l4d#subdirectory=staging/tts_webui_extension.audiobook",
            "description": "Turn books into audiobooks (from the development branch)",
            "extension_type": "interface",
            "extension_class": "tools",
            "author": "rsxdalv",
            "extension_author": "rsxdalv",
            "license": "MIT",
            "website": "https://github.com/rsxdalv/TTS-WebUI",
            "extension_website": "https://github.com/rsxdalv/TTS-WebUI",
            "extension_platform_version": "0.0.1",
            "proxy": "native"
        }
    ]
}
```

## Licenses

Read from the metadata and license files of the packages installed in the extension's environment on Linux, CPU torch,
Python 3.10, on 2026-12-22.

### What this extension depends on

| Package | Version | License | Why |
|---|---|---|---|
| this extension | 0.1.0 | MIT | |
| pypdf | 7.4.2 | BSD-3-Clause | reading PDF |
| typing_extensions | 4.16.0 | PSF-2.0 | pypdf needs it below Python 3.11 |

EPUB, Word, text, WAV, the HTTP client, the chunker and the job runner use only the standard library. EbookLib,
PyMuPDF, Calibre and phonemizer are not used, and no code was taken from another audiobook tool.

**ffmpeg** is run as a separate program for MP3 and M4B, never linked or bundled. The build TTS WebUI downloads is a
**GPL** one (BtbN `gpl-shared`, configured `--enable-gpl --enable-version3`).

### What the app puts in the environment anyway

Every extension environment gets torch, torchcodec and `gradio` with `matplotlib`, `scipy`, `ffmpeg-python` and `pip`.
The extension imports Gradio for its page and nothing else of these. Most are MIT, BSD, Apache-2.0 or PSF. The ones that
are not entirely so:

| Package | License | Note |
|---|---|---|
| certifi 2026.11.20 | MPL-2.0 | file-level copyleft; comes with httpx |
| orjson 3.13.0 | MPL-2.0 AND (Apache-2.0 OR MIT) | comes with gradio |
| tqdm 4.70.2 | MPL-2.0 AND MIT | comes with huggingface-hub |
| numpy 2.2.6, scipy 1.15.3 | BSD-3-Clause | Linux wheels bundle `libquadmath` (LGPL-2.1+) and `libgfortran` (GPL with the GCC runtime exception) |

The full list in that environment: aiofiles, annotated-doc, annotated-types, anyio, brotli, certifi, click, contourpy,
cycler, exceptiongroup, fastapi, ffmpeg-python, ffmpy, filelock, fonttools, fsspec, future, gradio, gradio_client,
gradio_iconbutton, groovy, h11, hf-xet, httpcore, httpx, huggingface_hub, idna, Jinja2, kiwisolver, markdown-it-py,
MarkupSafe, matplotlib, mdurl, mpmath, networkx, numpy, opentelemetry-api, orjson, packaging, pandas, pillow, pip,
pydantic, pydantic_core, pydub, Pygments, pyparsing, pypdf, python-dateutil, python-multipart, pytz, PyYAML, rich, ruff,
safehttpx, scipy, semantic-version, setuptools, shellingham, six, starlette, sympy, tomli, tomlkit, torch, torchaudio,
torchcodec, torchvision, tqdm, typer, typing_extensions, typing-inspection, tzdata, uvicorn, websockets.

CUDA builds of torch add NVIDIA's libraries under NVIDIA's own license. Windows wheels bundle different native
libraries from the Linux ones and were not checked.

### Engines

The extension talks to engines over HTTP, so their licenses do not reach its code. They are still worth knowing: the
Kokoro engine's environment holds `phonemizer-fork` (GPL-3.0+), `espeakng-loader` (which carries the GPL `espeak-ng`
library) and `num2words` (LGPL).

## Develop

```bash
pip install -e ".[test]"
pytest
```

The fixtures (small books, a PDF writer, a fake speech API) are written in `tests/fixtures.py`.

`jobs.py` is the reusable part: it takes groups of text segments and a `synthesize(text) -> WAV bytes` function, and
knows nothing about books or HTTP.
