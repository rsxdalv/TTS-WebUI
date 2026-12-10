# tts_webui_extension.kyutai_tts

[Kyutai TTS](https://github.com/kyutai-labs/delayed-streams-modeling) for [TTS WebUI](https://github.com/rsxdalv/TTS-WebUI), run in its own venv through Kyutai's [`moshi`](https://pypi.org/project/moshi/) package.

| Model | Languages | Download | Voices |
|---|---|---|---|
| `kyutai/tts-1.6b-en_fr` (1.8B parameters, the default) | English, French | about 4.1 GB | pre-computed embeddings; **dialogue between two voices** |
| `kyutai/tts-0.75b-en-public` | English | about 1.9 GB | an audio prefix from the same voices repository; one speaker |

## No voice cloning

**You cannot clone your own voice with this extension.** Kyutai deliberately did not release the encoder that makes a voice embedding for the 1.6B model: you pick a voice of [kyutai/tts-voices](https://huggingface.co/kyutai/tts-voices) (hundreds of them), by name. A voice that is a path to your own audio is refused with a message that says so. (The 0.75B model card describes voice cloning by prefixing a recording; it is not built here.)

## Licences

- The models are **CC BY 4.0**: credit Kyutai.
- This extension's code is MIT. The `moshi` package declares MIT on PyPI (it also ships a `LICENSE.audiocraft` file).
- **Each voice carries the licence of its dataset** ([README of the voices repository](https://huggingface.co/kyutai/tts-voices)): `unmute-prod-website` (Kyutai's own recordings) and `voice-donations` are CC0; `vctk`, `cml-tts` and `alba-mackenna` are CC BY 4.0; **`expresso` and `ears` are CC BY-NC 4.0: non-commercial only**. The voice menu says so in the labels, and the default voice is a CC0 one. Any other name of the repository can be typed in, and its licence is the folder's.
- Kyutai adds no watermark to the audio.

## Use

Install it from the Extensions page (own venv), open its page, pick a model, a voice, type text, Generate.

- **Dialogue** (1.6B only): switch it on, give each turn a line of its own; the first line is spoken by the first voice, the next by the second voice, and so on.
- **Long text** is cut at sentence ends into parts of at most 160 words (Kyutai trained on 120 s segments), and the parts are joined with a short pause.
- **Audio codebooks** (1.6B): 32 is the default quality; fewer is faster. The 0.75B model always uses 16.
- **Voice guidance (CFG)**: the 1.6B model was trained with CFG distillation and takes 1.0 to 4.0 in steps of 0.5; another value is moved to the nearest one.
- **Device / precision**: `auto` is CUDA when there is one, else CPU; precision `auto` is bfloat16 on a GPU that has it, float16 on an older one, float32 on the CPU.
- Gradio api name: `kyutai_tts_generate`. The Go route is `/api/gradio/kyutai_tts_generate`.
- **OpenAI-compatible API**: model id `kyutai-tts` (`/v1/audio/speech`), `voice` is a voice name of the voices repository, `speed` is ignored.

Without the app: `python -m tts_webui_extension.kyutai_tts.infer "Hello there." --model kyutai/tts-0.75b-en-public --out hello.wav` (needs `moshi`, `torch` and `scipy`, nothing else of the app).

## Why the catalog entry says `overrides`

`moshi` declares `torch>=2.2,<2.10`; the app's torch rows are 2.11. If the requirements were left alone, uv would swap the row's torch for the PyPI wheel, which on Windows is CPU-only. So the catalog entry sets `"overrides": ["torch>=2.2"]`: the uv platform writes that to `overrides.txt` in the venv and passes it to uv as `--override`, so the row's torch (CUDA, ROCm or CPU, whatever the GPU choice gave) stays. `moshi` ran on torch 2.11 on the CPU here; the pin is upstream's declaration, and nothing was seen to break. If a GPU run on torch 2.10 or later breaks, the entry can ask for `"torch_cap": "2.9"` instead (the platform then installs a torch 2.9.1 sibling of the row; ROCm and XPU have none).

`NO_TORCH_COMPILE=1` is also set (catalog `env`, and `infer.py` sets it before importing moshi): moshi otherwise wraps its hot functions in `torch.compile`, which needs a C++ compiler (and triton on a GPU); on a stock Windows install the first generation fails. It is slower than a compiled run on a machine that has the toolchain; set the variable to an empty value to turn compilation back on.

## What was checked (2026-12-10) and what was not

Checked, on Linux x86-64, 4 CPU cores, no GPU, Python 3.10.11, installed by the app's own installer into its own venv (torch row `cpu`, torch 2.11.0+cpu, `moshi`'s pin overridden; the first runs were on a torch 2.9.1 venv):

- Both models generate. The 0.75B gave 5.7 s of speech in about 46 s (float32, CPU); the 1.6B gave 2.3 s of French in about 18 s and a 5.4 s two-voice French dialogue in about 23 s with 16 codebooks.
- The audio was transcribed with Whisper `small` and the words came back right (the 0.75B wrote the name "Kyutai" as "Qtite"). In the two-voice dialogue the median pitch of the two lines differs (about 279 Hz and 110 Hz in the English one), at the line change.
- The app's route (`/api/gradio/kyutai_tts_generate`, engine started on demand) and the OpenAI-compatible `/v1/audio/speech` with `model: kyutai-tts` both answer with audio.
- `pytest tests` (23 tests, `KYUTAI_REAL_TEST=1` for the two that run a model).

**Not checked:** Windows; any GPU (CUDA, the float16 path of a pre-Ampere card, speed and VRAM); macOS; the Gradio-free "lite" page through a browser (the shim's own protocol was called directly and answered correctly); the React page in a browser; how the voices sound (**nobody has listened** to the output: it was checked by transcription and pitch only, not for quality or for whether a voice resembles its reference); moshi's CUDA paths (CUDA graphs) on torch 2.11, which the override relies on; the 1.6B model at 32 codebooks on the CPU; text of several minutes.
