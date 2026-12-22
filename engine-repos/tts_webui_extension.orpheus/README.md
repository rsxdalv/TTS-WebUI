# tts_webui_extension.orpheus

[Orpheus TTS](https://github.com/canopyai/Orpheus-TTS) 3B for [TTS WebUI](https://github.com/rsxdalv/TTS-WebUI): English speech in eight voices with emotion tags, run in its own venv with [`llama-cpp-python`](https://github.com/abetlen/llama-cpp-python) and the [SNAC](https://github.com/hubertsiuzdak/snac) decoder. No vLLM.

| Model file | Download | Notes |
|---|---|---|
| `Q4_K_M` (default) | 2.1 GB | |
| `Q8_0` | 3.5 GB | closer to the original weights |

Both are [Unsloth's GGUF quantisations](https://huggingface.co/unsloth/orpheus-3b-0.1-ft-GGUF) of `canopylabs/orpheus-3b-0.1-ft`, pinned to one revision. The SNAC decoder is another 80 MB.

## Use

Install it from the Extensions page (own venv), open its page, pick a voice, type text, Generate.

- **Voices**: tara, leah, jess, leo, dan, mia, zac, zoe.
- **Emotion tags** in the text: `<laugh>` `<chuckle>` `<sigh>` `<cough>` `<sniffle>` `<groan>` `<yawn>` `<gasp>`.
- **Long text** is cut at sentence ends into parts of at most 30 words, and the parts are joined with a short pause.
- **Repetition penalty** should stay at 1.1 or above (Canopy Labs' advice for stable output).
- **Seed**: the same seed and settings give the same audio on the same machine.
- Gradio api name: `orpheus_tts_generate`. The Go route is `/api/gradio/orpheus_tts_generate`.
- **OpenAI-compatible API**: model id `orpheus-tts` (`/v1/audio/speech`), `voice` is one of the voices above, `speed` is ignored.

Without the app: `python -m tts_webui_extension.orpheus.infer "Hello <laugh> there." --voice leo --out hello.wav` (needs `llama-cpp-python`, `snac`, `torch`, `huggingface_hub` and `soundfile`).

No cloning from your own audio: the finetuned model has no way to take it.

## The llama.cpp wheel

`llama-cpp-python` is source-only on PyPI, so the TTS WebUI catalog entry names a prebuilt wheel per OS and GPU (`requirements_by_gpu`), all version 0.3.36. The version is chosen with care: on 2026-12-22 the Windows CPU wheel 0.3.38, the `cu125` wheels 0.3.36 and 0.3.37 (Windows and Linux) and the Linux `cu124` wheel 0.3.35 had AVX-512 instructions in them, which stop with "illegal instruction" on most consumer CPUs. **Check a newer version the same way before raising it** (`objdump -d ggml-cpu.dll | grep -c zmm` should print 0).

| GPU choice | Wheel | Runs on |
|---|---|---|
| NVIDIA | `cu124` | GPU (its kernels include Pascal, so a GTX 10xx is covered). Uses the CUDA libraries of the venv's torch |
| Apple Silicon | `macosx_11_0_arm64` | |
| CPU, AMD, Intel | CPU | CPU |

The wheels are x86-64 (arm64 on macOS): on Linux arm64 or Windows arm64 the install fails. The Linux CUDA wheel needs glibc 2.35 or newer (Ubuntu 22.04).

## Licences

- The model is published as **Apache-2.0** and is a finetune of **Llama 3.2**, so the Llama licence terms apply to it as well: **built with Llama**. Read both before commercial use.
- SNAC (code and weights): MIT. `llama-cpp-python` and llama.cpp: MIT. This extension's code: MIT.
- Generated speech can sound like a real person: say that it is generated, and do not impersonate anyone.

## What was checked (2026-12-22) and what was not

Checked, on Linux x86-64, 4 CPU cores, no GPU, Python 3.11, torch 2.14.0+cpu, `llama-cpp-python` 0.3.36, Q4_K_M:

- Installed by the app's own installer into its own venv (Python 3.10.11, torch 2.11.0+cpu, the pinned CPU wheel), from the branch this folder was written on; the app route `/api/gradio/orpheus_tts_generate` and `/v1/audio/speech` with model `orpheus-tts` both answered with audio that transcribed word for word.
- Each of the eight voices says a test sentence; a 57-word text comes out as 3 parts, word for word; a text with `<laugh>` and `<sigh>` does not read the tags aloud. Checked by transcribing the audio with Whisper `small.en` (one of the eight voices was transcribed with one wrong word).
- The page in Chromium, on the app's normal port: Generate shows the audio in the player, then Unload Model answers.
- Speed: 10 to 20 times slower than real time (18 s of speech in 311 s with llama.cpp's default 2 threads).
- `pytest tests` (13 tests, `ORPHEUS_REAL_TEST=1` for the one that runs the model).

**Not checked:** whether the emotion tags produce the sound they name (only that they are not read aloud); any GPU (the CUDA wheels were only inspected, never run; speed and VRAM unknown); Windows; macOS; the `Q8_0` file; how the voices and the emotion sounds sound (**nobody has listened** to the output).
