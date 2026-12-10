# PlayDiffusion on CPU: trial for issue 515

Experiment only. Nothing in the app was changed.

**Result: it runs.** PlayDiffusion (speech inpainting) works end to end on a 4-vCPU / 15 GB Linux VM with no GPU,
no swap and no OOM. An 11 s clip with one word replaced takes about 2.5 to 3 minutes and peaks at about 6.1 to 6.5 GiB RAM.
The edited audio transcribes back (Whisper `small.en`) to exactly the requested sentence.

| | Edit 1: `country` -> `friends` | Edit 2: `country` -> `community` (last word) |
|---|---|---|
| Input | `clips/input_jfk_24k.wav` (same clip for both) | same |
| Output | `clips/output_jfk_edit.wav` | `clips/output_jfk_edit2_community.wav` |
| Whisper `small.en` on output | `And so, my fellow Americans, ask not what your friends can do for you. Ask what you can do for your country.` | `And so, my fellow Americans, ask not what your country can do for you. Ask what you can do for your community.` |
| Word error rate vs the requested text (punctuation and case ignored) | 0.000 | 0.000 |
| Same check on the *unedited* input | 0.045 (1 word wrong) | 0.045 |
| Wall clock | 2:58 | 2:32 |
| Max RSS (`/usr/bin/time -v`) | 6.53 GiB | 6.11 GiB |

The input is the public-domain JFK clip from the Whisper repo's tests (11 s, one male speaker, clean), resampled to 24 kHz mono.
The raw logs are in `run*_stdout.txt`, `run*_time_v.txt`, `run*_whisper_check.txt` and `run*_summary.json`.

What was and was not checked: "the rest is intact" is judged by Whisper's transcript, not by listening and not by a
speaker-similarity metric. The unedited audio tokens are copied through unchanged, so the speech outside the edited span
is the XLS-R / BigVGAN resynthesis of the original tokens, not a bit-exact copy of the input wav. Output is 48 kHz.
Only one speaker and one 11 s clip were tried. TTS and RVC modes of upstream and the Gradio demo were not run.

## Machine

4 vCPU (Xeon 2.1 GHz, AVX-512), 15 GiB RAM, no swap, 60 GB free disk, Linux 6.18, Python 3.11.18 (via `uv`), torch 2.6.0+cpu.
float32 everywhere. Lower precision was not needed, so it was not tried.

## Install (exact)

`install.sh` is the tested sequence. I ran it from scratch into an empty directory (with the weights already on disk)
and it produced a working install; edit 2 above ran from that install.

```bash
./documentation/playdiffusion-trial/install.sh /some/workdir     # needs git, curl, uv, ffmpeg; ~12 GB disk
```

It does, in order:

1. `git clone https://github.com/playht/PlayDiffusion.git` and checks out `f2204ba3f4b2aefa04d7ecaf927327772762d010` (upstream HEAD on 2026-12-10, last commit 2025-10-01), then applies `patches/0001-cpu-only-mmap-no-cuda.patch`.
2. `uv venv --python 3.11 venv`; `uv pip install torch==2.6.0 torchaudio==2.6.0 --index-url https://download.pytorch.org/whl/cpu`
3. `fairseq2==0.4.4 fairseq2n==0.4.4` from `--extra-index-url https://fair.pkg.atmeta.com/fairseq2/whl/pt2.6.0/cpu`
   (the `fairseq2n` native wheel is `0.4.4+cpu-cp311-cp311-manylinux_2_28_x86_64`; it is not on PyPI; `--index-strategy unsafe-best-match` is needed so uv looks at all indexes).
4. Upstream's pinned dependencies (`numpy==1.24.3`, `librosa==0.10.1`, `torchtune==0.6.1`, ... see the script) plus `openai-whisper` (local ASR).
5. The environment fixes below.
6. `pip install --no-deps -e upstream`, then `curl` of the six weight files from `https://huggingface.co/PlayHT/PlayDiffusion` (9.6 GiB / 10.3 GB, no token needed).

Run:

```bash
W=/some/workdir
$W/venv/bin/python documentation/playdiffusion-trial/edit_cpu.py \
  --input documentation/playdiffusion-trial/clips/input_jfk_24k.wav \
  --input-text  "And so, my fellow Americans, ask not what your country can do for you, ask what you can do for your country." \
  --output-text "And so, my fellow Americans, ask not what your friends can do for you, ask what you can do for your country." \
  --out out.wav --weights $W/weights
```

Check:

```bash
$W/venv/bin/python documentation/playdiffusion-trial/verify_whisper.py small.en "<expected text>" out.wav
```

`--input-text` is optional; without it the Whisper transcript is used. Upstream diffs the two texts with plain `jiwer`
and no normalisation, so the input and output text must use the same punctuation and casing except for the edited words.
Whisper's transcript has its own punctuation, so passing `--input-text` explicitly is more reliable.

## Patches to upstream

All in `patches/0001-cpu-only-mmap-no-cuda.patch` (4 files, +20/-32 lines). Upstream is otherwise unmodified.

| File | Change | Why |
|---|---|---|
| `models/speech_tokenizer/speech_tokenizer.py` | Removed `torch.cuda.Stream()`, the stream context and `GPUMemoryManager`; default dtype `float16` -> `float32`; `torch.load(..., mmap=True, map_location="cpu")` | `torch.cuda.Stream()` raises on a CPU build. fp32 is the safe CPU default (fp16 was not tried). mmap should avoid holding a second 3.8 GB copy of the XLS-R checkpoint in RAM (not measured without it). |
| `utils/voice_emb.py` | Removed CUDA stream in `get_voice_embeddings` | Same reason. |
| `models/vocoder/ldm_bigvgan.py` | Removed `GPUMemoryManager`; defaults `dtype=float32`, `device=cpu`; `torch.load(..., mmap=True)` | Upstream defaults to fp16 on CUDA. The memory manager calls `torch.cuda.*`. |
| `models/inpainter/masklm_text.py` | `torch.load(..., mmap=True, weights_only=False)`; default device `cpu` | The 4.4 GB `last_250k_fixed.pkl` is 3 GB optimizer state plus 1.5 GB of weights (0.37 B params). With mmap only the `model` tensors are ever paged in, so the optimizer state is never read (a plain `torch.load` would have read all 4.4 GB; not measured). |

Not patched: the fairseq2 code (`xlsr_encoder.py`, `Collater`, `get_seqs_and_padding_mask`) worked unchanged on CPU, so the
fallback of porting the encoder off fairseq2 was not needed.

## What is not a patch (our driver, `edit_cpu.py`)

- **Staged loading.** Upstream's `PlayDiffusionModelManager` loads all five models at once and downloads them from a wrong
  repo id (`PlayHT/inpainter`; the real one is `PlayHT/PlayDiffusion`). The driver bypasses both and builds `PlayDiffusion`
  with `__new__` so it can reuse upstream's `calculate_diff_words`, `calculate_diff_frames` and `do_inpaint` unchanged.
  Order: Whisper, voice encoder, XLS-R + kmeans, inpainter, vocoder. Each is deleted and `gc.collect()`ed before the next.
- **Local Whisper instead of the demo's OpenAI API.** `openai-whisper` `base.en` with `word_timestamps=True` gives the
  `{word, start, end}` list the upstream expects. No API key, no network at run time after the models are cached.
  (Not `whisper_timestamped`, which the demo uses; plain `openai-whisper` was enough.)
- Skipped `nltk.download(...)` in `PlayDiffusion.__init__` because `__init__` is not called.

## Environment fixes (not code patches)

| Problem | Fix |
|---|---|
| `pip install openai-whisper` pulls `triton 3.9`, which breaks `import torch._inductor` under torch 2.6 (via `torchtune` -> `torchao`) | `uv pip uninstall triton` (CPU torch does not need it) |
| `numpy==1.24.3` pin (upstream) clashes with the latest `pyarrow`, which needs numpy 2 | `pyarrow<18`, `pandas<2.3` |
| `librosa==0.10.1` imports `pkg_resources`, removed from new setuptools | `setuptools<81` |
| `fairseq2n` not on PyPI | Meta's index, see above |
| `/usr/bin/time` absent on the VM | `apt-get update && apt-get install -y time` (only for measuring) |

`pip-freeze.txt` is the full resolved environment.

## Peak RAM

Measured with `/usr/bin/time -v`: max RSS **6.53 GiB** (6 845 364 KiB, edit 1) and **6.11 GiB** (6 406 924 KiB, edit 2), 0 swaps. All figures below are GiB.
The driver's own per-stage tracking (`getrusage`, run 1):

| Stage | Peak RSS so far | RSS after the stage's model is freed |
|---|---|---|
| 0 Whisper `base.en` | 0.96 GiB | 0.64 GiB |
| 1 Voice encoder | 1.35 GiB | 0.74 GiB |
| 2 XLS-R (35 layers, 0.97 B params) | **6.07 GiB** | 1.70 GiB |
| 3 Inpainter | 6.07 GiB | 2.68 GiB |
| 4 Vocoder | 6.53 GiB | 3.30 GiB |

The peak comes from XLS-R: about 3 GB of freshly built fp32 model plus up to 3 GB of mmap'd checkpoint pages.
Caveats on this number: RSS counts file-backed mmap pages, which the kernel can drop under pressure, so the true
anonymous footprint is lower than the figure. I did not test under a memory cgroup limit, so "fits in 8 GB" is
plausible but not shown. RSS after each stage never returns to the starting level (glibc keeps freed heap), but it
stays far below the peak.

## Disk

- Weights: 9.6 GiB (10.3 GB) in 6 files. About 3 GB of that (optimizer state inside `last_250k_fixed.pkl`) is never read.
- venv: 1.6 GiB (CPU torch, fairseq2, torchtune, whisper, ...).
- Whisper models: `base.en` 139 MB (timings) + `small.en` 461 MB (only for `verify_whisper.py`), in `~/.cache/whisper`.
- Total about 12 GiB. No swap file and no disk offload were needed.

## Time per stage

4 threads, 11 s clip, weights already in the OS page cache (a cold first run will add disk read time).

| Stage | Edit 1 | Edit 2 |
|---|---|---|
| 0 Whisper `base.en` word timings | 4.5 s | 7.1 s |
| 1 Voice encoder (incl. importing upstream) | 14.0 s | 18.3 s |
| 2 XLS-R tokens | 17.8 s | 20.0 s |
| 3 Inpainter (load 1.5 GB, 30 diffusion steps; context window 7.8 s / 3.6 s, of which 1.3 s / 2.2 s regenerated) | 74.7 s | 41.9 s |
| 4 Vocoder (load + BigVGAN on 557 tokens -> 11 s at 48 kHz) | 64.0 s | 57.1 s |
| **Total** | **175 s** | **145 s** |
| Wall clock incl. interpreter start and exit (`time -v`) | 178 s | 152 s |

The vocoder and the diffusion steps dominate. The inpainter cost follows the length of the context window handed to the
model (edit 1: 5 words of context either side gave a 7.8 s window; edit 2 is at the end of the clip, so the window was
3.6 s), the vocoder cost follows the total clip length. No repeat runs of the same edit were made, so run-to-run noise on
this shared VM is unknown.

## Not tried, and open points

- bf16/fp16 or int8: not needed for memory, so not tried; speed on this CPU was not explored beyond the defaults.
- Clips longer than 15 s (`max_audio_frames = 750`), multiple edits in one clip, non-English, noisy audio.
- Quality beyond the Whisper check: no listening test or speaker-similarity score was done.
- Upstream is archived (no fixes coming), pins Python 3.11 and torch 2.6.0, and `fairseq2n` 0.4.x CPU wheels exist only for
  Linux x86_64 and macOS arm64; there is no Windows wheel, as the triage noted. This trial says nothing about whether it
  belongs in the app.
