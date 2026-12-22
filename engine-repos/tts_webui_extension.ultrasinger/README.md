# tts_webui_extension.ultrasinger

[UltraSinger](https://github.com/rakuri255/UltraSinger) as a [TTS WebUI](https://github.com/rsxdalv/TTS-WebUI)
extension: a song goes in, an UltraStar karaoke folder comes out (`.txt` with lyrics, timing and notes, MIDI, and with
separation on the vocal and instrumental tracks), kept under `outputs/` and offered as a zip.

The result is a first draft to correct in an UltraStar editor. Upstream asks that UltraSinger only be used on Creative
Commons licensed songs.

## Install

Install it from TTS WebUI's Extensions page. It gets its own environment (Python 3.12) with the app's torch.

By hand, the overrides are needed. Without them upstream's requirements install torch 2.8 and three GPL packages:

```bash
uv pip install . --override overrides.txt
```

## How it works

- UltraSinger is pinned to commit `fc6877531dace230b6119a7014d738197821f266` (0.0.14.dev1). Its command line runs in a
  process of its own for each song (`worker.py`).
- **Torch.** Upstream pins torch 2.8.0 and whisperx declares `~=2.8.0`. The overrides keep the torch that is installed.
  This ran on torch 2.11 on a CPU.
- **Defaults that differ from upstream.** No lookup on musicbrainz.org unless it is turned on. pyannote's usage metrics
  are off.
- Looking up YouTube links and sheet music (MuseScore) are not offered.

## Licences

| Part | Licence |
|---|---|
| This extension, UltraSinger | MIT |
| Demucs, faster-whisper, WhisperX (BSD-2-Clause), pyannote.audio, SwiftF0 | MIT unless named |
| chardet, lameenc, num2words, soxr | LGPL, installed as separate Python packages |
| PyAV (`av`, needed by faster-whisper) | BSD-3-Clause; its binary wheels carry an FFmpeg built with x264 and x265, which are GPL |
| python-Levenshtein, Unidecode, mutagen | GPL, **not installed**: `_compat/` uses rapidfuzz (MIT) and anyascii (ISC) instead |
| Whisper models | MIT |
| Alignment models: English | MIT |
| Alignment models: French, German, Spanish, Italian | **CC BY-NC 4.0** (VoxPopuli, non-commercial) |
| Alignment models: Japanese, Chinese, Dutch, Ukrainian, Portuguese | Apache-2.0 |
| Hyphenation dictionaries (downloaded by PyHyphen from LibreOffice) | per dictionary |

The models and dictionaries are downloaded on first use. Alignment models of other languages have their own licences.

## Known limits

- Tested on Linux with a CPU only. Not tested on a GPU, Windows or macOS.
- On NVIDIA Kepler cards nothing was tried.
- French hyphenation is skipped: PyHyphen asks LibreOffice for a dictionary path that answers 404.
- Behind an HTTP proxy, NLTK refuses to download its sentence tokenizer (`punkt_tab`); set
  `NLTK_ALLOW_PROXIED_URLOPEN=1` if you trust the proxy.

## Tests

```bash
pip install pytest && pytest tests
```

`ULTRASINGER_REAL_TEST=1 ULTRASINGER_SONG=song.wav pytest tests` also runs UltraSinger itself.
