# Magenta RealTime 3 in Python: the JAX spike (2026-12-10)

Question: can the official `magenta-realtime` package (3.0.0 on PyPI) run `mrt3_base` on Linux without heroics, so a Python extension is worth writing?
Answer: **it runs on a 15 GB CPU machine only after a change to its dtypes (fp32 weights and compute), at about 40x slower than real time, and it takes no audio input anywhere but Apple Silicon.** Done in a cloud container (4 vCPU Xeon 2.3 GHz with AMX/AVX-512, 15 GiB RAM, a cgroup limit that killed processes at about 13.1 GiB, no GPU).

## What worked
- `uv venv --python 3.12`, `uv pip install magenta-rt jax` (CPU wheel, jax 0.12.1): installs cleanly on Linux, no compiler needed.
- `mrt models init --a2a` (1.4 GB: MusicCoCa `.tflite` files, SpectroStream) and `mrt checkpoints download mrt3_base --a2a` (**9.47 GB**, one fp32 `mrt3_base.safetensors`): both from Hugging Face, about 40 s together. Assets go under `$MAGENTA_HOME/magenta-rt-v3` (default `~/Documents/Magenta`).
- The JAX CLI starts: `mrt jax generate --model mrt3_base --use-a2a` builds the model and logs "Compilation time: 20 to 22 s".

## What did not, and why
1. **Stock command: killed (exit -9).** `safetensors_flax.load_file` reads the whole fp32 file; peak RSS reached 13.1 GiB (the limit) during load and compile, before any audio.
2. **bf16 weights, streamed in (a loader of about ten lines; not an official option):** load and compile 38 s, 5.5 GiB. The first generation step then grew memory past 13 GiB and was killed. **Cause, measured with `compiled.memory_analysis()`: the compiled step needs 4.4 GiB of arguments and 8.46 GiB of temporaries.** XLA's CPU backend has no native bf16 matmul, so it upcasts the weights to fp32 as temporaries (about twice the bf16 size).

## What worked: fp32 weights and fp32 compute
`MagentaRTA2A.compute_dtype = jnp.float32` (a class attribute) plus streaming the checkpoint in as fp32: nothing needs converting, so the compiled step needs 8.83 GiB of arguments and **1.10 GiB** of temporaries. Steady RSS is **10.5 GiB** (13.3 GiB peak while loading, because the memory-mapped file counts).
- Speed, 4 vCPU: 2.0 s of audio in 79 to 84 s, **0.6 frames/s against 25 for real time: about 40x slower than real time** (audio.cpp Q8, same machine, 4 threads: 9x).
- The clip is real audio: 48 kHz stereo, no repeated frames, 71% of the energy under 150 Hz (the authors' demos: 65 to 71%). Not listened to. Prompt: the authors' acoustic-groove prompt, text only, no track.
- JAX CUDA would not need the fp32 setting (the GPU does bf16 natively); the authors measured 16.9 GiB of VRAM.

## Offloading
JAX has host offloading (memory kinds such as `pinned_host`, used to park weights or activations in host RAM next to a GPU or TPU). A CPU has no second tier of RAM, and JAX has no disk offload. This model reads every weight on every 40 ms frame, so re-reading from disk would mean about 9 GB of I/O per frame (a 10-second clip is 250 frames); the OS page cache already does that for a memory-mapped file. Not tried, and not a good fit. Lower memory needs fewer weights in memory (lower precision), which the CPU backend does not reward here; audio.cpp's Q8 does (3.3 GiB).

## What the code says (read, not run)
- JAX `mrt jax generate --use-a2a` takes no input audio. `MagentaRTSystem.generate` takes style tokens only; there is no stream state or input encoder in the JAX system. The audio-in path (`MagentaRTSystemA2AMlxfn`, `A2AStreamState`, `spectrostream_encoder_step.mlxfn`) is MLX, Apple Silicon only.
- The authors' own table (audio.cpp's model card, RTX 5090): official Python on JAX CUDA needs **16.9 GiB of VRAM** for text-only and for accompaniment; audio.cpp Q8 4.0 GiB, F16 6.0 GiB.
- Windows is not a listed platform; JAX has no native Windows GPU wheel.

## Verdict
A Python/JAX extension for Linux would give text-prompt music only (no track), needing about 11 GiB of RAM and a patched dtype setting on CPU (40x slower than real time), or a 24 GB GPU. audio.cpp does the same in 3.3 GiB (Q8_0), about 4x faster, and also takes a track. Still not worth building until Google ships an audio-in path outside MLX.

## audio.cpp on the same machine, for comparison (generic CPU build of audio.cpp main `7d0b898`, 4 threads, 9.56 s accompaniment, `audiocpp_cli`)
| Package | Wall time | Real-time factor | First audio | Peak RSS |
|---|---:|---:|---:|---:|
| Q8_0 (3.6 GB file) | 88.5 s | 9.3 | 1.3 s | 3.31 GiB |
| F16 (5.7 GB file) | 122.2 s | 12.8 | 1.3 s | 5.28 GiB |

Through the app (`Server.Speak`, the server's 2 threads): 171 s for the same clip (18x). A build with `-march=native` on this AMX/AVX-512 machine gave a frozen 40 ms frame instead of music; `--native-cpu OFF` fixed it.
