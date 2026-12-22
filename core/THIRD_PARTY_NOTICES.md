# Third-party notices

The core is MIT licensed (see `../LICENSE`). Its Go dependencies keep their own
licenses. This file lists the ones whose license asks for a notice to travel with the
binary. **A release that ships the `tts-webui` executable must ship this file and
`third_party/licenses/` with it.** The full texts are in `third_party/licenses/`.

## Audio encoders (`internal/audioenc`)

Pure Go, no cgo. Decision D23 says why these and not others.

| Module | Used for | License | Text |
|---|---|---|---|
| `github.com/mewkiz/flac` | FLAC encoder | Unlicense (public domain) | `third_party/licenses/mewkiz-flac.UNLICENSE` |
| `github.com/mewkiz/pkg`, `github.com/mewpkg/term` | helpers of the FLAC encoder | Unlicense (public domain) | `third_party/licenses/mewkiz-pkg.UNLICENSE`, `third_party/licenses/mewpkg-term.UNLICENSE` |
| `github.com/icza/bitio` | bit writer of the FLAC encoder | Apache-2.0 | `third_party/licenses/icza-bitio.Apache-2.0` |
| `github.com/thesyncim/gopus` | Opus encoder and Ogg writer | BSD-3-Clause, copyright The gopus Authors | `third_party/licenses/thesyncim-gopus.BSD-3-Clause` |
| libopus (Xiph.Org) | see below | BSD-3-Clause | `third_party/licenses/libopus.COPYING` |

### Why libopus is listed

gopus describes itself as a Go port of libopus: its source comments say that tables and
functions are copied or "ported from" named libopus C files (for example
`celt/modes.c`, `celt/cwrs.c`, `silk/NLSF_unpack.c`), and its `LICENSE` carries no Xiph
notice. Whether that makes it a derivative work is a legal question we did not settle; the
libopus license (BSD-3-Clause) asks that redistributions in binary form reproduce its
copyright notice and disclaimer, so we reproduce it:

> Copyright 2001-2023 Xiph.Org, Skype Limited, Octasic, Jean-Marc Valin, Timothy B.
> Terriberry, CSIRO, Gregory Maxwell, Mark Borgerding, Erik de Castro Lopo, Mozilla, Amazon
>
> The full BSD-3-Clause text, with its disclaimer, is in `third_party/licenses/libopus.COPYING`.

Opus is also subject to royalty-free patent licenses from Xiph.Org, Microsoft and Broadcom;
the links are at the end of that file.

## Audio to MIDI (`internal/platform/onnx/basicpitch`)

The note and MIDI code is a Go translation of parts of [spotify/basic-pitch](https://github.com/spotify/basic-pitch) 0.4.0,
Apache-2.0, copyright 2022 Spotify AB. The model (`nmp.onnx`, same license) is not in the binary: the onnx platform
downloads it when the user installs it.

| What | License | Text |
|---|---|---|
| Basic Pitch | Apache-2.0 | `third_party/licenses/spotify-basic-pitch.Apache-2.0`, `third_party/licenses/spotify-basic-pitch.NOTICE` |

## Not included on purpose

- **mp3 and aac.** The only pure-Go encoders for them (`braheezy/shine-mp3`, LGPL-2.0;
  `tphakala/go-aac`, LGPL-2.1+) are LGPL. Linking them would make the executable a work
  covered by the LGPL. mp3 and aac stay with ffmpeg, run as a separate process.
- **waveform-data (LGPL-3.0)** in the frontend. The DAW page replaces it with its own MIT code; the frontend's notices are in `../frontend/THIRD_PARTY_NOTICES.md`.
