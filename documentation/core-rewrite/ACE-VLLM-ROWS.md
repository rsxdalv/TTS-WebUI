# ACE Music Flash: torch rows, vLLM and the install plan

Written 2026-12-11. Read only for the vLLM side: nothing was installed or run (no GPU here, 13 GB RAM).
Source: ACE-Music-V1-Flash `docs/INSTALL.md`, `pyproject.toml` (extras, `[tool.uv.sources]`), `acemusic/backend/README.md`.

## What Flash needs

| Machine | Python | LM runtime | Torch / vLLM |
|---|---|---|---|
| NVIDIA, Linux | 3.12+ | vLLM (PyPI, `vllm>=0.34`) | `torch>=2.14` (extras `pytorch` + `vllm`) |
| NVIDIA, Windows | **3.13** (the wheel is cp313) | vLLM 0.33.0 community wheel (URL in `[tool.uv.sources]`) | `torch==2.14.0`, `torchvision==0.29.0`, `torchaudio==2.11.0` from the **cu130** index, `triton-windows==3.8.0.post29`, `tornado>=6.1` |
| AMD, Linux | **3.14** | ROCm vLLM `0.34.0rc1.dev1108+gf8b29fab4.rocm100` from `wheels.vllm.ai/rocm/<sha>/rocm100/` (brings its own ROCm torch) | `--lm-backend nanovllm` works without it |
| AMD, Windows | 3.14 | nanovllm (captured HIP graph) | ROCm torch 2.14.0+rocm10.1.0 by hand |
| Moore Threads | | MUSA vLLM, by hand (`docs/MUSA.md`) | |
| Apple silicon | 3.12+ | MLX (`mlx`, `mlx-lm`, `mlx-dspark==0.21.3`) | no torch needed for the LM; PyTorch/MPS for nothing by default |

Memory: 8 GB card = INT4 LM + `--staged`; 10 GB = INT8 LM + `ACEMUSIC_LOW_VRAM=1`; more: the service decides.

## Can the existing rows express it?

How an own-venv engine picks its torch (`core/internal/platform/uv/entry.go`, `torchrows`):
`Create` makes the venv at the entry's `python` (catalog field `"python"`, default the platform pin), installs the
row's torch packages with `--index-url`, then torchcodec, then the requirements. The row is the GPU choice's default,
or the entry's `"torch": "<row>"`, or the capped sibling for `"torch_cap"`.

- **Python per entry: already there** (`Entry.Python`, `"python": "3.13"`), including `uv python install` of a version the platform does not pin.
- **Torch 2.14: no row.** Every row was torch 2.11.0 (cu128, cu126, cpu, rocm7.2, xpu, pypi), 2.9.1 (capped) or 2.7.1 (Kepler). The main env pins 2.11, own venvs do not share it, so a new row is enough; nothing needs to move.
- **Requirements cannot carry an index.** `validateRequirements` refuses anything option-shaped (`--extra-index-url`) and `name @ url`. A bare `https://…whl` URL is allowed, so the Windows vLLM wheel can be a requirement. The **ROCm vLLM wheel cannot** (it needs `wheels.vllm.ai` as an extra index to find its ROCm torch). That is on purpose (security), so no change was made.
- **No ROCm 2.14 row** was added: the index tag for ROCm torch 2.14 (`rocm10.x`) is not in the tree's table and was not measured.

## What changed

`core/internal/torchrows/torchrows.go`: one opt-in row **`cu130`** (Windows, Linux): `torch==2.14.0+cu130 torchvision==0.29.0 torchaudio==2.11.0`
from `https://download.pytorch.org/whl/cu130`, about 4.5 GB, no xformers, never a GPU choice's default. The pins are the
ones Flash's pyproject uses for Windows; `cudabuilds.go` already lists cu130 as carrying 2.14.0 (the existing test that checks every
CUDA row against the index table covers it). cu130 has no Pascal/Maxwell/Volta kernels, so those cards stay on their own rows and cannot run this one.
Tests: `TestNewTorchRowIsOptInOnly`, `TestNewTorchRowHasNoCappedSibling` (`go test ./torchrows ./platform/... ./serverpy/extcatalog` pass).

A catalog entry that runs the Python package in its own venv on NVIDIA then reads:

```json
{"package_name": "tts_webui_extension.ace_music_flash", "proxy": "native", "torch": "cu130", "python": "3.13"}
```

`"python": "3.13"` suits Windows and works on Linux; 3.12 is the Linux floor. A single `python` per entry cannot say
"3.13 on Windows, 3.12 on Linux", which is fine because 3.13 satisfies both.

## Not verified / open

- `vllm>=0.34` on Linux and `vllm==0.33.0` on Windows both pin a torch; that it is exactly 2.14.0 is inferred from the Windows pins, not read from the vLLM wheel.
- `torchcodec` takes "the newest" (`Torchcodec` empty): whether it loads against torch 2.14 is untested (the Kepler and cap rows pin it because newest broke there).
- AMD Linux and the Windows vLLM wheel (a third-party GitHub release URL, one cp313 wheel) were not installed.
- **Better route for AMD, MUSA and anything unusual:** do not use a torch row at all. Flash's own `acemusic setup` builds its uv environment (it knows the ROCm wheel and the index). The extension can install the prebuilt `acemusic` program and run `acemusic setup`, and let the core only supervise the service. The torch row is for the "run the Python package in an own venv" route.

## The install plan helper

`extension-sources/_shared/acemusic_install_plan.py` (stdlib only; tests in `_shared/tests`, 17 pass):

- `detect_facts() -> dict`: `platform, machine, gpu (nvidia|amd|apple|musa|none), gpu_name, vram_gb, compute_cap`. NVIDIA from `nvidia-smi`, AMD from `/sys/class/drm/card*/device` (`vendor` 0x1002, `mem_info_vram_total`), Moore Threads from `/dev/mtgpu*`, Apple from `hw.memsize`, Windows AMD by video-controller name.
- `plan(facts) -> dict`: a pure function. Fields: `supported, reason, manual, backend, lm_backend, extras, python, pre_install, extra_index_url, precision_dir, bits, flags, env, torch_row, models, notes`.
- `service_args(plan)` gives the `--backend/--lm-backend/--bits/--staged` part of `acemusic service start`.

Memory classes (GiB, with half a GiB of slack): `>=11.5` defaults, `>=9.5` INT8 + `ACEMUSIC_LOW_VRAM=1`, `>=7.5` INT4 + `--staged`, below that the same with a warning (the release states 8 GB as the minimum). An unknown VRAM is not guessed. A card below compute capability 7.5 is `supported: false` for the CUDA 13 build.

## Option 3: the row per GPU choice (`torch_by_gpu`) and Python 3.13

The ACE Music Flash entry asks for its own venv on Python 3.13 and the cu130 row (torch 2.14.0, torchvision 0.29.0,
torchaudio 2.11.0), but only where that row is right. Two entry fields, both app-owned (the app's `extensions.json` decides
them whatever a catalog layer says, like `torch_cap`; `extcatalog/appfields.go`):

- `"python": "3.13"`: the venv's interpreter (`uv python install 3.13`, `uv venv --python 3.13 --managed-python`). The
  wheel cache is shared with the other venvs; only the interpreter is another one. Any `3.x` or `3.x.y` passes `checkVersion`.
- `"torch_by_gpu": {"NVIDIA GPU": "cu130"}`: a torch row per GPU choice (the key is the choice's label, `gpu.Label`). A choice
  not listed gets its default row as before: a card older than Turing stays on cu126 (CUDA 13 has no kernels for it), an AMD
  card on ROCm, a CPU install on cpu, a Mac on the stock row. An explicit `"torch"` still wins. A listed row that does not
  exist on the OS is an error that names it (`unknown torch row "cu130" on darwin`), never a fallback.

On the machines that keep their default row the venv holds torch 2.11 (or none that ACE uses): the extension must not need
the venv's torch there. Its fallback is the upstream `acemusic setup` route (its own uv environment), as in the plan helper.

Open: the cu130 row installs `torchcodec` unpinned from the CPU index, like every default row; whether the newest torchcodec
loads against torch 2.14 is unverified (the row has no `Torchcodec` pin). Nothing was downloaded or installed for this.

## `requirements_by_gpu`: heavy packages for the GPU choices that can run them

`torch_by_gpu` picks the torch row per GPU choice, but the packages on top of the row came from one list, so every
Linux or Windows venv of the ACE entry got `acemusic[pytorch,vllm]`: on an AMD card uv would replace the ROCm torch with
a CUDA one for a vLLM it cannot drive. A dependency marker in the extension's `pyproject.toml` cannot help: it sees the OS,
not the GPU vendor. So the extension now depends on `gradio` only, and the entry carries:

```json
"requirements_by_gpu": {
  "NVIDIA GPU|linux":   ["git+https://github.com/ACE-Music/ACE-Music-V1-Flash@<sha>#egg=acemusic[pytorch,vllm]", "vllm==0.34.0"],
  "NVIDIA GPU|windows": ["git+...@<sha>#egg=acemusic[pytorch]", "https://github.com/aivrar/vllm-windows-build/.../vllm-0.33.0-cp313-cp313-win_amd64.whl", "triton-windows==3.8.0.post29"],
  "Apple M Series Chip": ["git+...@<sha>#egg=acemusic[mlx]"]
}
```

- **Semantics.** The key is a GPU choice's label (`gpu.Label`), optionally followed by `|linux`, `|windows` or `|darwin`.
  The uv platform appends, to the entry's own requirements, first the tokens of the label, then those of label and OS
  (`Platform.requirementsFor`, `platform/uv/entry.go`). A choice that is not listed gets the entry's requirements alone:
  AMD, Intel, CPU, NVIDIA older than Turing (Pascal, Volta), Kepler, Custom, Moore Threads. Those venvs hold only the
  extension, and the extension runs its fallback (`acemusic setup`, `python_mode() == "setup"` in `installer.py`). The
  stream says `N more requirement(s) for this GPU choice` when anything was appended. The OS is in the key because the
  tokens may not carry environment markers.
- **Same whitelist as the entry's own requirements.** `entryRequirementsByGPU` (`extcatalog/install.go`) puts every token
  through `checkRequirement`: a plain name with extras and specifiers, or an `https` / `git+https` URL; no markers, no
  `name @ url`, no options, no paths. Nothing was relaxed, and `SECURITY-NOTES.md` needs no change. A list of another shape or a
  refused token is an error and `venvSetupTokens` refuses the install (it does not run without the packages). The
  field is an app-owned key (`appfields.go`), so a catalog layer cannot drop or replace it.
- **Extras without `name @ url`.** `git+https://...@<sha>#egg=acemusic[pytorch,vllm]` passes the whitelist, and uv keeps the
  extras of the fragment: `uv pip compile` (uv 0.11.32, metadata only, nothing installed, outputs in the session scratch
  folder `resolve2/`) resolved it to `acemusic @ git+...#egg=acemusic` plus vllm 0.34.0 and torch 2.14.0+cu130 on Linux
  (3.13, `--extra-index-url .../cu130`, the row's three pins as constraints), torch 2.14.0+cu130, the cp313 vLLM 0.33.0 wheel,
  triton-windows 3.8.0.post29 and apache-tvm-ffi 0.1.16 on Windows, and mlx 0.32.5, mlx-lm 0.32.2, mlx-dspark 0.21.3 on
  a Mac (`--universal`). The same token without the `#egg=` fragment brings no mlx, vllm or torch: the fragment is what
  carries the extras.
- **Not verified.** Nothing was installed, so a real venv build, a real vLLM load and the install on Windows and a Mac are still
  open. The fallback on AMD (`acemusic setup` on a Radeon) is as untested as before. `acemusic`'s own `vllm==0.33.0` on
  Windows is met by the direct-URL wheel (the earlier compile showed that).
