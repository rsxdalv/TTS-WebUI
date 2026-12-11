# ACE Music v1 Flash extension for TTS WebUI

[TTS WebUI](https://github.com/rsxdalv/TTS-WebUI) extension for
[ACE Music v1 Flash](https://github.com/ACE-Music/ACE-Music-V1-Flash): open-source full-song generation
(lyrics, vocals, 48 kHz stereo) that runs on your own computer. Upstream claims: 8 GB of VRAM is enough,
first sound in 4.4 s and a full song in 24 s on an RTX 5090.

## How it works

Upstream is not a library you call: a Rust program, `acemusic`, owns an HTTP service (queue, library) and
supervises Python model workers (torch >= 2.14, vLLM, MLX). This extension **does not reimplement or
re-package inference**. It manages that program:

| Step | What the extension does |
| --- | --- |
| Install program | downloads the release file for this computer (`acemusic-linux-x86_64.tar.gz`, `acemusic-darwin-arm64.tar.gz`, `acemusic-windows-amd64.zip`), checks the published `.sha256`, reads only the one named executable |
| Python environment | `acemusic setup` (uv): MLX on Apple silicon; PyTorch + vLLM on NVIDIA; ROCm vLLM / nanovllm on AMD. It lives outside this extension's venv, which only needs `gradio` |
| Models | `acemusic download` (Hugging Face, ModelScope as fallback): `lm-int4` + `dit` + `decoder`, about 8 GB |
| Service | `acemusic service start` / `POST /api/shutdown`, ports 23765..23784, readiness from `GET /api/info` |
| Generate | `POST /api/sessions`, poll `/events`, `GET /api/sessions/{id}/flac`; returns the audio file plus metadata |

### Backends by machine

| Machine | Runtime chosen | Notes |
| --- | --- | --- |
| Apple silicon | MLX | `--bits 4/8/16` |
| NVIDIA, Linux/Windows | vLLM LM + PyTorch DiT/decoder | `--precision int4/int8/bf16/fp8/mxfp8`; <= 9.5 GiB cards run `--staged`; 10 GB class gets `ACEMUSIC_LOW_VRAM=1` (use int8) |
| AMD, Linux | ROCm vLLM (`acemusic setup`) | `--lm-backend nanovllm` runs without the ROCm vLLM wheel |
| AMD, Windows | nanovllm (captured HIP graph) | `acemusic setup` refuses: prepare a ROCm PyTorch env (Python 3.14) and set the *Python interpreter* setting |
| Other / no GPU | `--lm-backend transformers` | slow portable baseline; Vulkan/CPU via `--backend cpp` needs upstream's C++ programs and GGUF weights |
| Developer checkout | any | `uv sync --extra mlx` / `--extra pytorch --extra vllm` and point the *Python interpreter* setting at it |

All of these are settings (tab *Settings*, file `data/ace_music_flash/settings.json`). `ACE_MUSIC_FLASH_HOME`
moves the install folder.

## Using it

Open the Gradio tab *ACE Music v1 Flash*: **Install & service -> Install everything**, then **Generate**
(the service starts by itself on the first song; loading takes a while). Every function has a Gradio
`api_name` (`ace_music_flash_generate`, `_install`, `_start`, `_stop`, `_download`, `_status`, `_save_settings`).

`ui/page.json` + `ui/extension.json` are the bundled React page. Its Generate calls the host route
`POST /api/gradio/ace_music_flash_generate` and expects `{audio, metadata}` back, like ACE-Step's. **The host
must list that route** (`core/react_ui_backend/gradio.go`, `gradio_engines.go`, `ext_pages.go`); until it does, use
the Gradio tab / Mirror / Lite stages. Fields: `caption, lyrics, audio_duration, seed, use_random_seed (omitted), abc,
bpm, keyscale, timesignature, audio_format`.

## License

* This extension: MIT.
* Upstream code: Apache-2.0.
* **Weights: ACE Music v1 Flash Community License** (TimeDomain, Inc.), *not* OSI open source. Commercial use is
  permitted, but you must notify the licensor within 30 days once annual revenue exceeds USD 500,000 (a separate
  license is needed after 90 days), and music-generation *services* need separate terms (section 4.3). Read it on
  the [model page](https://huggingface.co/ACE-Music/ACE-Music-V1-Flash) before use.

## Development

```bash
pip install -e ".[test]"   # no torch/vllm/mlx needed
pytest                     # fake local acemusic service + fake release server; no inference, no downloads
python ui-src/build_page.py  # regenerates ui/page.json
```

Not yet verified against the real program: a real install, a real song, the release asset names beyond what
upstream's `install.sh`/`INSTALL.md` document (the Windows zip name is taken from the docs).
