# Magenta RealTime 3 in Python: the JAX spike (2026-12-10)

Question: can the official `magenta-realtime` package (3.0.0 on PyPI) run `mrt3_base` on Linux without heroics, so a Python extension is worth writing?
Answer: **not on a 15 GB CPU machine, and not with audio input anywhere but Apple Silicon.** Done in a cloud container (4 vCPU Xeon 2.3 GHz with AMX/AVX-512, 15 GiB RAM, a cgroup limit that killed processes at about 13.1 GiB, no GPU).

## What worked
- `uv venv --python 3.12`, `uv pip install magenta-rt jax` (CPU wheel, jax 0.12.1): installs cleanly on Linux, no compiler needed.
- `mrt models init --a2a` (1.4 GB: MusicCoCa `.tflite` files, SpectroStream) and `mrt checkpoints download mrt3_base --a2a` (**9.47 GB**, one fp32 `mrt3_base.safetensors`): both from Hugging Face, about 40 s together. Assets go under `$MAGENTA_HOME/magenta-rt-v3` (default `~/Documents/Magenta`).
- The JAX CLI starts: `mrt jax generate --model mrt3_base --use-a2a` builds the model and logs "Compilation time: 20 to 22 s".

## What did not
1. **Stock command: killed (exit -9).** `safetensors_flax.load_file` reads the whole fp32 file; peak RSS reached 13.1 GiB (the limit) during load and compile, before any audio.
2. **Patched to stream the weights and cast to bf16** (4.7 GB of parameters, a loader of about ten lines; not an official option, the code has no dtype setting): load and compile took 38 s and RSS settled at 5.5 to 5.9 GiB. Then the **first generation step** grew anonymous memory from 5.5 to over 13 GiB within two seconds and was killed. The same with a 0.4 s request, so it does not depend on length. Cause not confirmed; XLA's CPU backend making fp32 temporary copies of the bf16 weights (about 9 GB) fits the numbers.
3. So no audio from JAX was produced here, and CPU speed is unknown. A machine with 24 GB or more may do it; not tried.

## What the code says (read, not run)
- JAX `mrt jax generate --use-a2a` takes no input audio. `MagentaRTSystem.generate` takes style tokens only; there is no stream state or input encoder in the JAX system. The audio-in path (`MagentaRTSystemA2AMlxfn`, `A2AStreamState`, `spectrostream_encoder_step.mlxfn`) is MLX, Apple Silicon only.
- The authors' own table (audio.cpp's model card, RTX 5090): official Python on JAX CUDA needs **16.9 GiB of VRAM** for text-only and for accompaniment; audio.cpp Q8 4.0 GiB, F16 6.0 GiB.
- Windows is not a listed platform; JAX has no native Windows GPU wheel.

## Verdict
A Python/JAX extension for Linux would give text-prompt music only (no track), with 24 GB or more of RAM on CPU or a 24 GB GPU. audio.cpp does the same in 3.3 GiB (Q8_0) and also takes a track. Not worth building until Google ships an audio-in path outside MLX, or the JAX path is shown to run in less memory.

## audio.cpp on the same machine, for comparison (generic CPU build of audio.cpp main `7d0b898`, 4 threads, 9.56 s accompaniment, `audiocpp_cli`)
| Package | Wall time | Real-time factor | First audio | Peak RSS |
|---|---:|---:|---:|---:|
| Q8_0 (3.6 GB file) | 88.5 s | 9.3 | 1.3 s | 3.31 GiB |
| F16 (5.7 GB file) | 122.2 s | 12.8 | 1.3 s | 5.28 GiB |

Through the app (`Server.Speak`, the server's 2 threads): 171 s for the same clip (18x). A build with `-march=native` on this AMX/AVX-512 machine gave a frozen 40 ms frame instead of music; `--native-cpu OFF` fixed it.
