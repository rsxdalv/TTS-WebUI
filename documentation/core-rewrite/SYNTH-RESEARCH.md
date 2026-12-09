# Synths and AI synths as an audio source

Researched 2026-12-08 (board LAB-180). Haiku subagents searched the web; licenses, dates and sizes were then
re-read from the GitHub, npm and Hugging Face APIs where possible. **Nothing was installed or run**, so there are no
speed measurements of our own.

Marks: **†** from general knowledge, not checked. **‡** from a subagent's reading, not re-checked.

Update 2026-12-08: step 1 (SpessaSynth and Tone.js) is built as **Tools > Synth** (`/tools/synth`, board LAB-183).
ZzFX and the AI models are not.

## Recommendation

1. **Browser instrument first.** SpessaSynth (Apache-2.0) plus the GeneralUser GS soundfont (32 MB) plays notes and
   MIDI files and renders offline, on the CPU, with no Python and no model. Add Tone.js (MIT) for subtractive/FM
   patches written as JSON, which the Assistant could author. ZzFX (MIT, a few KB) covers retro game sound effects.
2. **Then one AI synth: Magenta RealTime 2 Small through audio.cpp.** It is already in our model catalog, takes a
   piano roll as input, is 1.3-1.5 GB and CC-BY-4.0. Measure it on the GTX 1070 before building a page.
   **Foundation-1.2 Keybeds** is the other AI candidate: text to a set of samples that step 1's sampler could play.
   Its license is conditional and 8 GB of VRAM is the stated minimum, exactly what a GTX 1070 has†.
3. **Notes come from the Assistant** to begin with (no download). SkyTNT midi-model (Apache-2.0) is the model to add
   if that is not good enough.
4. **Surge XT only as an optional add-on** if real synth presets are wanted. It is GPL-3.0.

Licensing: the app is MIT. The DAW work decided to replace its LGPL dependency, so the picks above avoid LGPL and GPL.

## Browser engines

Years are first publish to latest release or version.

| Engine | Kind | License | Years | Size (npm unpacked) | Note |
|---|---|---|---|---|---|
| [SpessaSynth](https://github.com/spessasus/spessasynth_core) | SF2/SF3/DLS + MIDI | Apache-2.0 | 2024-2026 | 5.7 MB + 5.3 MB wrapper | Real-time and offline; released 2026-12-07 |
| [Tone.js](https://github.com/Tonejs/Tone.js) | Synth and effect nodes | MIT | 2014-2025 | 5.4 MB (much smaller bundled) | Patches are plain objects |
| [ZzFX](https://github.com/KilledByAPixel/ZzFX) | Game SFX synth | MIT | 2019-2026 | a few KB | A sound is one short array |
| [jsfxr](https://github.com/chr15m/jsfxr) | Game SFX synth | Unlicense | 2014-2026 | 0.1 MB | Same niche as ZzFX |
| [smplr](https://github.com/danigb/smplr) | Sample player | MIT | 2015-2026 | 1.3 MB | Sample sets have their own licenses† |
| [Elementary](https://github.com/elemaudio/elementary) | DSP graph | MIT | 2022-2024 | 0.1 MB core | Quiet since 2024 |
| [Faust WASM](https://github.com/grame-cncm/faustwasm) | DSP language | LGPL-2.1 | 2023-2026 | 34 MB | An LLM could write whole instruments |
| [webaudiofont](https://github.com/surikov/webaudiofont) | Sample player | GPL-3.0 | 2017-2022 | 5.5 MB | Skip |
| [Strudel](https://github.com/tidalcycles/strudel) | Live coding | AGPL-3.0‡ | - | - | Skip |

## Soundfonts

| Bank | License | Size | Note |
|---|---|---|---|
| [GeneralUser GS](https://github.com/mrbumpy409/GeneralUser-GS) 2.0.3 | Own permissive license | 32.3 MB | Allows use in software; the author says some sample origins are uncertain |
| FluidR3 GM | MIT‡ | about 148 MB‡ | Larger and old |

## Native engines (server-side rendering)

All run faster than real time on a CPU for ordinary patches†. None was benchmarked.

| Engine | License | Years | Windows download | Headless use |
|---|---|---|---|---|
| [Surge XT](https://github.com/surge-synthesizer/surge) | GPL-3.0 | XT from 2021; 1.3.4 is 2024, nightlies 2026 | 49 MB plugins only, 302 MB portable | Python binding (`surgepy`, GPL-3.0, build it yourself‡) |
| [Dexed](https://github.com/asb2m10/dexed) (DX7 FM) | GPL-3.0; its `msfa` core Apache-2.0‡ | 2013-2026 | 14 MB | Needs a plugin host, or use `msfa` directly |
| [FluidSynth](https://github.com/FluidSynth/fluidsynth) | LGPL-2.1 | 2000†-2026 | 2.7 MB | CLI and C API |
| [sfizz](https://github.com/sfztools/sfizz) (SFZ) | BSD-2-Clause | 2019-2024 | 8.3 MB | C API |
| [Csound](https://github.com/csound/csound) | LGPL-2.1 | 1986†-2026 | 33 MB | CLI |
| [SuperCollider](https://github.com/supercollider/supercollider) | GPL-3.0 | 1996†-2025 | 139 MB | `scsynth` CLI |
| [Cardinal](https://github.com/DISTRHO/Cardinal) (modular) | GPL-3.0 | 2021-2026 | 369 MB | Headless build‡ |
| [Vital](https://github.com/mtytel/vital) | GPL-3.0 source; presets restricted‡ | 2021†; source last pushed 2023 | not checked | None found |
| [DawDreamer](https://github.com/DBraun/DawDreamer), [pedalboard](https://github.com/spotify/pedalboard) (plugin hosts) | GPL-3.0 | 2020-2026 | not checked | Python |

## AI synths and timbre models

| Model | License (code / weights) | Years | Download | Performance | Verdict |
|---|---|---|---|---|---|
| [Magenta RealTime 2](https://github.com/magenta/magenta-realtime) | Apache-2.0 / CC-BY-4.0 + usage terms | 2026 | audio.cpp GGUF: Small 1.26 GB (Q8) or 1.46 GB (F16); Base 3.5 or 5.6 GB | Google: real-time on Apple Silicon, offline on NVIDIA‡. audio.cpp speed on our card: unknown | **Take** |
| [Foundation-1.2 Keybeds](https://huggingface.co/RoyalCities/Foundation-1) (text to instrument) | Tools MIT / Stability Community: commercial use only under $1M yearly revenue‡ | 2026 | 2.43 GB | Card: at least 8 GB VRAM; on an RTX 3090 about 8 s a sample, 50 s a full keybed‡ | **Try** |
| [Spectrogram diffusion](https://github.com/magenta/music-spectrogram-diffusion) (MIDI to audio) | Apache-2.0 / not stated‡ | 2022 | not checked | About 5x slower than real time on a TPU‡ | Archived 2026 |
| [RAVE](https://github.com/acids-ircam/RAVE) (timbre transfer) | CC-BY-NC-4.0 / CC-BY-NC-4.0‡ | 2021-2023 | not checked | Small enough for real time‡ | Non-commercial |
| [DDSP](https://github.com/magenta/ddsp) | Apache-2.0 / not checked | 2020-2023 | not checked | Light†, but TensorFlow (no native Windows GPU†) | Stale; its VST is archived |
| [CTAG](https://github.com/PapayaResearch/ctag) (text to synth sound) | MIT | 2023-2024 | CLAP checkpoint, size not checked | Optimises per sound; JAX, so CPU on Windows† | Niche experiment |
| [Syntheon](https://github.com/gudgud96/syntheon) (audio to preset) | Apache-2.0 | 2022-2026 (v0.1.0 in 2023) | not checked | not checked | Vital only; Dexed unfinished |

No model was found that reliably turns text into a Surge XT, Dexed or Vital preset. Recent work is papers without
code‡. The cheap alternative is to have the Assistant write Tone.js patch JSON; how good that sounds is untested.

### Foundation-1: what it would take

It is a fine-tune of Stable Audio Open 1.0, which the app already runs. Building a whole instrument (one prompt, many
pitches, sliced and mapped to SFZ or DecentSampler) is done by
[RC Stable Audio Tools](https://github.com/RoyalCities/RC-stable-audio-tools) (MIT), so we would reuse or port that
step. Whether our Stable Audio extension loads the checkpoint is untested.

### Magenta RealTime 2: what it would take

- audio.cpp v0.9.6 (our catalog's tag) runs it on CUDA, Vulkan or CPU, offline or streaming
  ([doc](https://github.com/0xShug0/audio.cpp/blob/v0.9.6/docs/models/magenta_realtime_2.md)).
- Notes go in as `pianoroll_file`: JSON, 128 pitch states per frame at 25 frames per second. We would convert MIDI to
  that. `drums`, `note_guidance_scale` and a text or audio style prompt are the other controls.
- It is in `modelsearch/catalog.json` but not among the models the platform runs; I found no Go code naming it. It
  uses the `music` task, which the platform already runs.
- It is a generative model guided by notes, not an exact renderer: expect it to interpret the part, not play it
  note-for-note†. Each request starts a new piece.

## MIDI sources

| Model | Does | License (code / weights) | Year | Download | Note |
|---|---|---|---|---|---|
| [SkyTNT midi-model](https://github.com/SkyTNT/midi-model) | Generate and continue MIDI | Apache-2.0 / Apache-2.0 | 2023-2024 | 468 MB (safetensors) or 938 MB (ONNX) | Best fit |
| [Text2midi](https://github.com/AMAAI-Lab/Text2midi) | Text to MIDI | MIT / Apache-2.0 | 2024 | 902 MB + FLAN-T5-large (3.1 GB) | Heavier |
| [Anticipatory Music Transformer](https://huggingface.co/stanford-crfm/music-medium-800k) | Infill and continue | not checked / Apache-2.0 | 2023 | 1.4 GB (medium) | Older |
| [Aria](https://huggingface.co/loubb/aria-medium-base) | Piano continuation | Apache-2.0‡ / Apache-2.0 | 2025 | 2.6 GB | Piano only |
| MuScriptor (in our catalog) | Audio to MIDI | CC-BY-NC-4.0 | - | 392 MB (small) | Non-commercial |
| SheetSage2 (in our catalog) | Audio to MIDI | CC-BY-NC-4.0 | - | 2.6 GB | Non-commercial |
| ROSVOT (in our catalog) | Singing to MIDI | not stated in catalog | - | 435 MB | Check license |

The platform does not run audio.cpp's `midi` task today, so the last three need that first.

## Sample generators for a drum machine or sampler

The app's existing sound-effect engines can already fill pads. Two small ones not in the app:

| Model | License | Year | Download | Note |
|---|---|---|---|---|
| [Stable Audio Open Small](https://huggingface.co/stabilityai/stable-audio-open-small) | Stability Community (free commercial use under a revenue cap†); gated | 2025 | 1.68 GB | Short clips |
| [D1D-Turbo](https://huggingface.co/sixf0ur/D1D-Turbo) (kick, snare, hat) | CC-BY-NC-4.0 | 2026 | 20-23 MB | Tiny, non-commercial |

## Singing synthesis (a separate feature)

[DiffSinger](https://github.com/openvpi/DiffSinger) (Apache-2.0, 2022-2026) and
[OpenUtau](https://github.com/stakira/OpenUtau) (MIT, 2014-2026) sing from notes plus lyrics. Voicebanks carry their
own licenses†. SoulX-Singer is already in our audio.cpp catalog (license not stated there).

## Not verified

- Any speed or VRAM figure for our hardware.
- Sound quality: nothing was listened to.
- Whether Magenta RealTime 2 follows a piano roll closely enough to be useful.
- Licenses of factory presets and sample sets other than GeneralUser GS.
