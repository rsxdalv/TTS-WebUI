# tts_webui_extension.magenta_rt3

[Magenta RealTime 3](https://huggingface.co/google/magenta-realtime-3) (Google DeepMind) as a TTS WebUI extension: **text-prompt music**, 48 kHz stereo, mostly instrumental, from the official
[`magenta-realtime`](https://github.com/magenta/magenta-realtime) package (3.0.0) in its own venv (it needs Python 3.12 or newer).

**It cannot play along with a track.** That is what the model is made for, but the official code only offers it on Apple Silicon (MLX); its JAX backend, the one used here on Linux, takes style tokens only. For a track use the
audio.cpp build in TTS WebUI (Magenta RealTime 3 studio page), once the app's audio.cpp release has the model.

## Platforms

| Platform | Backend | Status |
|---|---|---|
| Linux, WSL2 (CPU) | JAX | **Run**: Linux x86-64, CPU, 4 vCPU, 15 GiB RAM |
| Linux with an NVIDIA GPU | JAX (`jax[cuda13]`) | **Not run** |
| macOS, Apple Silicon | MLX (`magenta-rt[mlx]`) | **Not run**: written from Google's A2A guide, text-only (no track), no Mac was available |
| Windows (native) | none | refused with a message: JAX has no Windows GPU wheel and the package lists only Linux and macOS. Use WSL2 or audio.cpp |

## Licence

MIT for this extension. Magenta RealTime 3: weights **CC-BY-4.0** (attribute Google and the Magenta RealTime 3 authors), code Apache-2.0, plus the model card's terms of use (no outputs that infringe others' rights).
See the [model card](https://github.com/magenta/magenta-realtime/blob/main/MODEL-MRT3.md).

## Install

From the TTS WebUI Extensions page, or:

```
pip install "git+https://github.com/rsxdalv/TTS-WebUI@main#subdirectory=engine-repos/tts_webui_extension.magenta_rt3"
```

That installs a CPU JAX on Linux. For an NVIDIA GPU also ask for `jax[cuda13]` (the package's own advice). The first generation downloads about **10.9 GB** (the 9.47 GB fp32 checkpoint and 1.4 GB of shared files) into
`$MAGENTA_HOME/magenta-rt-v3` (default `~/.cache/tts_webui/magenta_rt3`); `python -m tts_webui_extension.magenta_rt3.cli --download` does it up front.

## Memory and speed (measured)

4-vCPU Xeon 2.3 GHz, 15 GiB RAM (about 13.1 GiB usable), no GPU:

- **As shipped, the package does not fit** on this machine: it was killed at 13.1 GiB while loading, and with bf16 weights at the first step. `compiled.memory_analysis()` showed the bf16 step needs 4.4 GiB of weights and **8.5 GiB of
  temporaries**, because XLA's CPU backend has no bf16 matmul and upcasts. On a CPU this extension therefore streams the checkpoint in as fp32 and computes in fp32 (`MagentaRTA2A.compute_dtype`, `_load_jax_weights`; see `api.py`):
  8.8 GiB of weights and 1.1 GiB of temporaries, **10.5 GiB steady** (13.3 GiB while loading, because the memory-mapped file counts). It refuses to start with less than 11.5 GiB free.
- Speed: 2.0 s of music in 62 to 84 s, about **0.6 frames per second against the 25 a live stream needs**: 30 to 40 times slower than real time.
- Output of a 2 s clip: 48 kHz stereo, no repeated frames, 71% of the energy below 150 Hz, like the authors' demos. **Not listened to.**
- On a GPU JAX keeps the package's bf16 setting (not patched). The authors measured 16.9 GiB of VRAM on an RTX 5090.
- **No seed**: the package fixes its sampler key, so the same words and settings give the same music (a repeat run gave identical output statistics).

## Use

Gradio API names: `magenta_rt3_generate` (text, duration, temperature, top_k, guidance_scale, use_mapper), `magenta_rt3_unload`. The extension's own page (`ui/`) is the one in the menu under Audio/Music Generation.
Without the app: `python -m tts_webui_extension.magenta_rt3.cli "warm bass and brushed drums" out.wav --duration 4`.

## Tests

```bash
pip install -e ".[test]"
pytest tests -q                                    # refusals, platform choice, page files; no model
MAGENTA_RT3_REAL=1 pytest tests -q -k real         # needs the files in MAGENTA_HOME and 12 GiB of free RAM; minutes
```

## Not verified

The Gradio layer (`main.py`) and the page against a running TTS WebUI (the page passes the frontend's own check and draws; the generate round trip was not run), CUDA, macOS and WSL, a track as input, and how the music sounds.
