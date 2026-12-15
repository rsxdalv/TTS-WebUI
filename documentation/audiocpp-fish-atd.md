# Fish Realtime1-Mini ATD in audio.cpp (source build)

Status: experimental, not in the app. The audio.cpp release pinned in `core/internal/platform/audiocpp/pin.go` (v0.9.6) does not include the `fish_atd` family, so the app cannot install or run it yet. This page records how to build it from audio.cpp `main` and check it against Fish's reference outputs. The pin is unchanged.

## Pins

| Item | Value |
|---|---|
| audio.cpp source | `https://github.com/0xShug0/audio.cpp` at `aa56a5b3ca2b82ef636f75829d7fc0b561c4a4e6` (main, 2026-12-14). Contains PR #1696 (Fish Realtime ATD and Thinker) and PR #1703 (160 ms playback rounding fix and GGUF package registration). |
| ATD weights | Hugging Face `Jmica/Fish-Realtime1-Mini-ATD-GGUF-audiocpp` at `c8734a973803d59375794bd113e454630ebb3bb6`, file `Fish-Realtime1-Mini-ATD-Q8_0.gguf`, 6,383,142,208 bytes, SHA-256 `41f3b923b3e5e6f5b27d0c38f3d224d0064e37395d589fe9e5c25fe6fda9f68c` |
| Reference examples | Hugging Face `fishaudio/realtime1-mini-atd` at `86d58f08907d3c9f304eff936109f586516fb2d2`, only the `examples/` folder (five files, about 1.5 MB). They are not committed here; they come from Fish's repository and keep its license. |

The Thinker models are not needed for turn detection. They are 17 to 37 GB each.

## Build audio.cpp from source

Needs GCC 13 or newer, CMake, Ninja or Make, and git. This recipe is CPU only.

```bash
git clone --recurse-submodules https://github.com/0xShug0/audio.cpp
cd audio.cpp
git checkout aa56a5b3ca2b82ef636f75829d7fc0b561c4a4e6
git submodule update --init --recursive
scripts/build_linux.sh --deployment-build --backend cpu --model-set custom --models fish_realtime --target audiocpp_cli
```

The binary is `build/linux-cpu-release/bin/audiocpp_cli`. `audiocpp_cli --version` should print `git: aa56a5b3`.

## Download the files

```bash
mkdir -p models/fish-atd
curl -L -o models/fish-atd/Fish-Realtime1-Mini-ATD-Q8_0.gguf \
  "https://huggingface.co/Jmica/Fish-Realtime1-Mini-ATD-GGUF-audiocpp/resolve/c8734a973803d59375794bd113e454630ebb3bb6/Fish-Realtime1-Mini-ATD-Q8_0.gguf"
sha256sum models/fish-atd/Fish-Realtime1-Mini-ATD-Q8_0.gguf
```

```bash
mkdir -p fish-atd-source/examples
for f in sample_speech.wav sample_multiturn.wav reference_chunks_preroll0.jsonl reference_chunks_preroll4.jsonl reference_chunks_multiturn_reset.jsonl; do
  curl -L -o "fish-atd-source/examples/$f" \
    "https://huggingface.co/fishaudio/realtime1-mini-atd/resolve/86d58f08907d3c9f304eff936109f586516fb2d2/examples/$f"
done
```

## Reference check

Run from the audio.cpp source directory. The script uses only the Python standard library.

```bash
uv run --no-project python tests/fish_realtime/atd_reference.py \
  --source /path/to/fish-atd-source --cli build/linux-cpu-release/bin/audiocpp_cli \
  --model /path/to/models/fish-atd/Fish-Realtime1-Mini-ATD-Q8_0.gguf --backend cpu
```

Add `--streaming` to run the same recordings in chunks. The script first checks playback at the 160 ms boundary (`sample_speech.wav` with `reply_spans=[[1.28,1.44],[1.60,1.7599375],[1.92,2.0800625],[2.4,2.56]]` must play on chunks 4, 6 and 7), then compares three replays with Fish's saved decisions, states, resets and probabilities. It fails on any field mismatch, or when a probability differs by more than 0.05.

## Result

Run on 2026-12-15 on a Linux x86_64 cloud VM (4 CPUs, 15 GB RAM), CPU backend, audio.cpp `aa56a5b3`. Both modes exit 0 and print:

```
reference_chunks_preroll0.jsonl: 26 chunks, 0 field mismatches, mean probability error 0.000178, max 0.009780
reference_chunks_preroll4.jsonl: 26 chunks, 0 field mismatches, mean probability error 0.000097, max 0.004550
reference_chunks_multiturn_reset.jsonl: 107 chunks, 0 field mismatches, mean probability error 0.000269, max 0.023590
```

Each mode took 353 s for the whole script on this VM (four CLI runs, each loading the 6.4 GB model). The 160 ms boundary check gives `playing_chunk_indices=[4, 6, 7]` in both offline and streaming mode.

## Not verified

- No GPU backend (CUDA, Vulkan, HIP, Metal). Only `--backend cpu` was run.
- Thinker (`fish_realtime` task `asr`) was not downloaded or run.
- Nothing in the app: no install, no route, no UI. This page covers the CLI only.
- Real-time latency was not measured.
