# Issue triage: Orpheus TTS (#486)

| issue | verdict | effort | one line |
|---|---|---|---|
| [#486](https://github.com/rsxdalv/TTS-WebUI/issues/486) | keep | M | Still not served; the related Maya1 already is, so Orpheus is not urgent |

## #486 Add Orpheus TTS

Checked this checkout (epic/sfx) and `origin/main`, both with the Go core. Full research: [486-orpheus-tts.md](../archive/core-rewrite/model-requests/486-orpheus-tts.md) (2026-12-07). Nothing was downloaded or run.

- **Still open:** no Orpheus extension, catalog family or engine in the repo.
- **audio.cpp:** no Orpheus in code search or in the file list of [v0.9.8](https://github.com/0xShug0/audio.cpp/releases/tag/v0.9.8) (2026-12-08, newer than the research).
- **Upstream:** [canopyai/Orpheus-TTS](https://github.com/canopyai/Orpheus-TTS) is Apache-2.0 and not archived, but its last push was 2025-12-05. A search found no new open-weight release in 2026 (not exhaustive; a hosted Arabic variant on Groq has no confirmed date).
- **Model** (sizes from the 2026-12-07 research, not re-fetched): Llama-3B + SNAC, English with 8 voices and emotion tags, research-preview fr/de/ko/zh/hi/es/it. Official weights about 7.6 GB and gated; community GGUF Q4_K_M 2.09 GB, Q8_0 3.52 GB. VRAM and speed are not measured.
- **Linked FastAPI server** ([prakharsr/Orpheus-TTS-FastAPI](https://github.com/prakharsr/Orpheus-TTS-FastAPI)): needs vLLM, so a poor fit for Windows installs.
- **Closest thing today:** Maya1 through audio.cpp (6.4 GB, or 3.9 GB Q8), studio at `/audiocpp-ui/maya1`. Both packages [passed the cloud run](../audiocpp-validate/RESULTS.md) on CPU; nobody has listened to the output. It takes a written voice description, not Orpheus's named voices.
- **Corrections to the research file:** `maya1_q8_0` is now offered (`core/internal/platform/audiocpp/generated_test.go:75`), and it has been run. The FastAPI link came from a commenter, not the issue's author.

**Cheapest way to add it:** a `tts_webui_extension.orpheus` extension using llama-cpp-python, a GGUF and the SNAC decoder (no vLLM). Main risk: a CUDA build of llama-cpp-python on Windows.

**Worth it?** Only if someone wants Orpheus itself (its named voices or fine-tunes). Otherwise Maya1 covers the expressive-tags use.

**Draft reply:**

> Orpheus isn't in the app yet. For expressive speech with tags like `<laugh>` and `<sigh>`, you can try Maya1 (also Llama-3B + SNAC) through the audio.cpp engine; you describe the voice in text instead of picking a name. The linked FastAPI server relies on vLLM, which is a poor fit for Windows, so an Orpheus integration would more likely run a GGUF build with llama.cpp. Leaving this open.

## Update 2026-12-22: extension written, waiting for its repository

Run on a 4-core CPU, no GPU, Q4_K_M. Checked by transcribing with Whisper; nobody listened.

- **audio.cpp v0.9.9 (the pin) cannot run it.** No Orpheus family. The `maya1` family uses Orpheus's audio tokens and frame layout, but hardcodes the text as `<description="..."> text`. Orpheus 3B given that prompt says "description equals Tara" aloud before the sentence (3 of 3 seeds); with its own `tara: text` prompt it says the sentence (3 of 3). A prompt switch or an `orpheus` family upstream would be needed, plus a published GGUF in audio.cpp's layout.
- **The sherpa-onnx pin** has no Orpheus either.
- **The extension works** and is staged in [engine-repos/tts_webui_extension.orpheus](../../engine-repos/tts_webui_extension.orpheus): llama-cpp-python + Unsloth GGUF + SNAC, no vLLM. 10 to 20 times slower than real time on that CPU.
- **Wheels:** llama-cpp-python is source-only on PyPI, and several prebuilt wheels contain AVX-512. The catalog entry pins 0.3.36 builds that do not; the CUDA ones include Pascal kernels. No GPU run.
- **To finish:** create `rsxdalv/tts_webui_extension.orpheus` from the staged folder, then merge the catalog entry. Run it on a GPU on Windows.
