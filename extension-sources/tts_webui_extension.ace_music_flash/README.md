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
| Python environment | **This extension's own venv** when it has `acemusic` in it (see "How it installs"): the service is started with `ACEMUSIC_PYTHON` set to this interpreter and `acemusic setup` is skipped. Otherwise the fallback, `acemusic setup` (uv): ROCm vLLM / nanovllm on AMD, anything the venv does not cover |
| Models | `acemusic download` (Hugging Face, ModelScope as fallback): `lm-int4` + `dit` + `decoder`, about 8 GB |
| Service | `acemusic service start` / `POST /api/shutdown`, ports 23765..23784, readiness from `GET /api/info` |
| Generate | `POST /api/sessions`, poll `/events`, `GET /api/sessions/{id}/flac`; returns the audio file plus metadata |

### How it installs

The core builds the extension's venv with uv, and that venv is the inference environment. Which packages go
into it depends on the **GPU choice** the app was installed with, through the catalog entry's
`requirements_by_gpu` (in `extensions.json`; a key is a GPU choice's label, or `label|os`). The extension's own
`pyproject.toml` lists only `gradio`: a dependency marker can see the OS but not the GPU vendor, so heavy
dependencies there would put vLLM and a CUDA torch into the venv of an AMD card.

| GPU choice | Row and Python | Appended to the entry's requirements |
| --- | --- | --- |
| NVIDIA GPU, Linux | torch row `cu130` (torch 2.14.0+cu130, torchvision 0.29.0, torchaudio 2.11.0), Python 3.13 | `acemusic[pytorch,vllm]` from a pinned upstream commit (`git+https://...@<sha>#egg=acemusic[pytorch,vllm]`), `vllm==0.34.0` |
| NVIDIA GPU, Windows | the same row, Python 3.13 | `acemusic[pytorch]`; PyPI has no vLLM wheel, so the community cp313 build (`vllm-0.33.0`, CUDA 13) is a direct URL, plus `triton-windows==3.8.0.post29` |
| Apple M Series Chip | the default row, Python 3.13 | `acemusic[mlx]` (MLX, mlx-lm, mlx-dspark, no torch) |
| AMD, Intel, CPU, NVIDIA older than Turing or Kepler, Moore Threads, Custom | the choice's own default row | nothing: the venv holds only this package and the fallback runs, `acemusic setup` builds upstream's own environment (status text says so) |

The `#egg=acemusic[extras]` form is how a requirement token carries extras: the core accepts plain names and
https / git+https URLs only (no markers, no `name @ url`), and uv keeps the extras of the fragment. Without it,
no MLX or torch package is installed (checked below). The requirements are installed on top of the row and must
not replace its torch. Checked with `uv pip compile --python-version 3.13` (uv 0.11.32, metadata only) for
`x86_64-manylinux_2_28` and `windows` with the row's three pins as constraints and
`--extra-index-url https://download.pytorch.org/whl/cu130`: Linux resolves to torch 2.14.0+cu130 and
vllm 0.34.0; Windows to torch 2.14.0+cu130 and the vLLM 0.33.0 wheel. Apple silicon was resolved with
`--universal` (mlx 0.32.5, mlx-lm 0.32.2, mlx-dspark 0.21.3; uv's per-platform mode targets macOS 13 and the MLX
wheels start at macOS 14). Nothing was installed. vLLM 0.34 and newer pin `torch==2.14.0`, so torch 2.14.1 is
not an option on Linux. `tests/test_catalog_entry.py` keeps the entry's lists, the pinned commit and this
extension's dependencies in step. The *Install & service* tab shows which mode is in use
(`Note: Python environment: ...`).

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
