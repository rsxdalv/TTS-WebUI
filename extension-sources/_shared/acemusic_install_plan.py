"""Install plan for ACE Music V1 Flash: which uv extras, Python, backends and precision a machine gets.

Stdlib only, so an extension can import it before its venv has anything in it, or copy the file.

    facts = detect_facts()      # what this machine has (runs nvidia-smi / reads sysfs / sysctl)
    p = plan(facts)             # a pure function of the facts: no I/O, the part the tests cover

The rules are the table in ACE-Music-V1-Flash docs/INSTALL.md ("What you need") and its install section:

  Apple silicon          MLX for all three models                       uv extra mlx
  NVIDIA, Linux          vLLM (LM) + PyTorch (DiT, decoder)             extras pytorch + vllm
  NVIDIA, Windows        vLLM community wheel, Python 3.13              extra vllm
  AMD, Linux             ROCm vLLM wheel, Python 3.14                   pre-installed wheel, then uv sync --inexact
  AMD, Windows           nanovllm (captured HIP graph), Python 3.14     ROCm torch installed by hand
  Moore Threads          MUSA vLLM build                                by hand (docs/MUSA.md)
  anything else          --backend cpp (Vulkan / CPU, GGUF weights)     extra none
  NVIDIA 10 GB           ACEMUSIC_LOW_VRAM=1 and the INT8 language model
  GPU with 8 GB          --staged (one worker at a time) and the INT4 language model

The thresholds use GiB with half a GiB of slack, because a "10 GB" card reports 9.7 to 10.0 GiB and an "8 GB" one 7.6 to 8.0.
"""

from __future__ import annotations

import glob
import os
import platform as _platform
import shutil
import subprocess
import sys

# GiB. A card at or above a bound is in that class.
VRAM_ENOUGH = 11.5  # 12 GB and up: the service picks precision and memory switches itself
VRAM_10GB = 9.5  # 10 and 11 GB: INT8 language model + ACEMUSIC_LOW_VRAM=1
VRAM_8GB = 7.5  # 8 and 9 GB: INT4 language model + --staged

# The release the plan was written against (docs/INSTALL.md). Recorded so a caller can show it.
RELEASE_NOTE = "ACE-Music-V1-Flash docs/INSTALL.md, 2026-12"

# TTS WebUI torch row (core/internal/torchrows) for an own-venv install that runs the Python package with vLLM.
TORCH_ROW_NEW = "cu130"

ROCM_VLLM_LINUX = (
    "vllm==0.34.0rc1.dev1108+gf8b29fab4.rocm100",
    "https://wheels.vllm.ai/rocm/f8b29fab414884206460fe63b983ca34fc6e3e9b/rocm100/",
)


def detect_facts() -> dict:
    """What this machine has. Never raises: a failed probe leaves its field at the "none" answer.

    Keys: platform (sys.platform), machine (platform.machine()), gpu ("nvidia" | "amd" | "apple" | "musa" | "none"),
    gpu_name, vram_gb (GiB of the card, unified memory on Apple, None when unknown), compute_cap ("8.6" or None).
    """
    facts = {
        "platform": sys.platform,
        "machine": _platform.machine(),
        "gpu": "none",
        "gpu_name": None,
        "vram_gb": None,
        "compute_cap": None,
    }
    if sys.platform == "darwin" and facts["machine"] in ("arm64", "aarch64"):
        facts.update(gpu="apple", gpu_name="Apple silicon")
        mem = _run(["sysctl", "-n", "hw.memsize"])
        if mem and mem.strip().isdigit():
            facts["vram_gb"] = int(mem.strip()) / 2**30
        return facts
    nv = _nvidia()
    if nv:
        facts.update(gpu="nvidia", **nv)
        return facts
    if sys.platform.startswith("linux"):
        if glob.glob("/dev/mtgpu*") or shutil.which("mthreads-gmi"):
            facts.update(gpu="musa", gpu_name="Moore Threads")
            return facts
        amd = _amd_sysfs()
        if amd:
            facts.update(gpu="amd", **amd)
            return facts
    elif sys.platform == "win32":
        name = _windows_gpu_names()
        if name and ("radeon" in name.lower() or "amd" in name.lower()):
            facts.update(gpu="amd", gpu_name=name)
    return facts


def plan(facts: dict) -> dict:
    """The install plan for facts (see detect_facts). A pure function.

    Returns a dict:
      supported     bool   False only when nothing here can run it; "reason" says why
      manual        bool   the environment must be prepared by hand (AMD on Windows, Moore Threads): "notes" says how
      backend       str    acemusic --backend: "mlx" | "pytorch" | "cpp"
      lm_backend    str|None  acemusic --lm-backend: "vllm" | "nanovllm" | None (the backend's own)
      extras        list   uv sync --extra values ([] for none)
      python        str    Python version for the venv ("3.12", "3.13", "3.14")
      pre_install   list   pip requirements to install before `uv sync --inexact` (the ROCm vLLM wheel), with "extra_index_url"
      extra_index_url str|None
      precision_dir str|None  the language model directory to download and load: lm | lm-int8 | lm-int4 | lm-fp8; None = service chooses
      bits          int|None  MLX quantization (--bits)
      flags         list   extra `acemusic service start` arguments
      env           dict   extra environment for the service
      torch_row     str|None  TTS WebUI torch row for an own-venv Python install ("cu130" = torch 2.14, vLLM)
      models        list   model directories to download (config.json is always needed)
      notes         list   what to tell the user
    """
    plat = facts.get("platform", "")
    machine = (facts.get("machine") or "").lower()
    gpu = facts.get("gpu") or "none"
    vram = facts.get("vram_gb")
    is_win = plat == "win32"
    is_linux = plat.startswith("linux")
    is_mac = plat == "darwin"

    out = {
        "supported": True,
        "reason": "",
        "manual": False,
        "backend": "cpp",
        "lm_backend": None,
        "extras": [],
        "python": "3.12",
        "pre_install": [],
        "extra_index_url": None,
        "precision_dir": None,
        "bits": None,
        "flags": [],
        "env": {},
        "torch_row": None,
        "models": ["decoder", "dit"],
        "notes": [],
        "release": RELEASE_NOTE,
    }
    notes = out["notes"]

    if is_mac:
        if machine not in ("arm64", "aarch64"):
            out.update(supported=False, reason="Intel Macs are outside the release's lock file and have no MLX")
            return out
        out.update(backend="mlx", extras=["mlx"], bits=4, precision_dir="lm", models=["decoder", "dit", "lm", "drafter"])
        notes.append("MLX quantizes lm/ to 4 bits as it loads; the full drafter/ is used (about 3.1 GB).")
        if vram is not None and vram < 16:
            notes.append(f"{vram:.0f} GiB of unified memory: the release measured 7.9 GB (LM) + 17 GB (DiT, decoder, cache) on an M5 Max. Expect swapping.")
        return out

    if gpu == "nvidia" and (is_win or is_linux):
        if is_win:
            out.update(python="3.13", extras=["vllm"])
            notes.append("Windows vLLM is a community wheel built for Python 3.13 and CUDA 13 (uv takes it from [tool.uv.sources]).")
        else:
            out.update(python="3.12", extras=["pytorch", "vllm"])
        out.update(backend="pytorch", lm_backend="vllm", torch_row=TORCH_ROW_NEW)
        cap = _parse_cap(facts.get("compute_cap"))
        if cap is not None and cap < (7, 5):
            # CUDA 13 wheels carry no Pascal/Maxwell/Volta kernels (core/internal/torchrows/cudabuilds.go).
            out.update(supported=False, reason=f"compute capability {facts['compute_cap']} is below Turing (7.5); the torch 2.14 CUDA 13 build has no kernels for it")
            return out
        _by_vram(out, vram, "nvidia")
        return out

    if gpu == "amd" and is_linux:
        out.update(
            python="3.14",
            backend="pytorch",
            lm_backend="vllm",
            extras=["pytorch"],
            pre_install=[ROCM_VLLM_LINUX[0]],
            extra_index_url=ROCM_VLLM_LINUX[1],
        )
        notes.append("Install the ROCm vLLM wheel first (it brings ROCm PyTorch), then `uv sync --inexact`. "
                     "`--lm-backend nanovllm` runs without the ROCm vLLM wheel.")
        notes.append("Triton builds the language model's kernels: a C compiler with the C library headers is needed (sudo apt install gcc).")
        _by_vram(out, vram, "amd")
        return out

    if gpu == "amd" and is_win:
        out.update(python="3.14", backend="pytorch", lm_backend="nanovllm", extras=["pytorch"], manual=True)
        notes.append("Windows has no vLLM build. Install the ROCm build of PyTorch (torch 2.14.0+rocm10.1.0, rocm-sdk 10.1.0 wheels, triton-windows 3.9) "
                     "into a Python 3.14 venv, then `uv pip install -e .[pytorch]`, and set ACEMUSIC_PYTHON to that venv's python.")
        _by_vram(out, vram, "amd")
        return out

    if gpu == "musa" and is_linux:
        out.update(python="3.12", backend="pytorch", lm_backend="vllm", extras=[], manual=True)
        notes.append("Moore Threads has no uv extra: prepare the MUSA environment with pip (docs/MUSA.md), then set ACEMUSIC_PYTHON.")
        return out

    # Other GPUs (Vulkan) and CPU: the C++ backend, which you ask for. It needs the GGUF weights converted/prebuilt programs.
    out.update(backend="cpp", extras=[], models=["decoder", "dit", "lm"], precision_dir="lm")
    notes.append("No supported accelerator found: `--backend cpp` (Vulkan or CPU). It needs the prebuilt C++ programs and GGUF weights; "
                 "expect it to be slow on a CPU.")
    return out


def service_args(p: dict) -> list:
    """`acemusic service start` arguments for a plan (without --models/--out, which the caller supplies)."""
    args = ["--backend", p["backend"]]
    if p.get("lm_backend"):
        args += ["--lm-backend", p["lm_backend"]]
    if p.get("bits"):
        args += ["--bits", str(p["bits"])]
    return args + list(p.get("flags", []))


# ---- helpers ---------------------------------------------------------------------------------------------------------


def _by_vram(out: dict, vram, vendor: str) -> None:
    """Precision and memory switches from the card's memory (docs/INSTALL.md rows for 8 GB and 10 GB cards)."""
    notes = out["notes"]
    models = ["decoder", "dit"]
    if vram is None:
        out["models"] = models + ["lm"]
        notes.append("The card's memory is unknown: the service picks the precision itself (`acemusic hardware` shows what it chose).")
        return
    if vram >= VRAM_ENOUGH:
        out["models"] = models + ["lm"]
        out["precision_dir"] = None  # the service chooses from the card
    elif vram >= VRAM_10GB:
        out.update(precision_dir="lm-int8", models=models + ["lm-int8"])
        out["env"]["ACEMUSIC_LOW_VRAM"] = "1"
        notes.append("About 10 GB: INT8 language model and ACEMUSIC_LOW_VRAM=1 (measured 4.2 GiB + 4.2 GiB at once on an RTX 3080).")
    elif vram >= VRAM_8GB:
        out.update(precision_dir="lm-int4", models=models + ["lm-int4"])
        out["flags"].append("--staged")
        notes.append("About 8 GB: INT4 language model and --staged (one worker at a time, 4.2 GiB).")
    else:
        out.update(precision_dir="lm-int4", models=models + ["lm-int4"])
        out["flags"].append("--staged")
        notes.append(f"{vram:.1f} GiB is below the 8 GB the release states as the minimum. It may run out of memory; "
                     "`--backend cpp` (Vulkan) is the other route.")
    if vendor == "amd" and out["precision_dir"] is None:
        notes.append("AMD: the service sizes the KV cache and memory share to the card (2 GiB and 0.5 of a 16 GiB one).")


def _parse_cap(s):
    try:
        a, b = str(s).strip().split(".")
        return int(a), int(b)
    except (ValueError, AttributeError):
        return None


def _run(argv, timeout=10):
    try:
        r = subprocess.run(argv, capture_output=True, text=True, timeout=timeout)
    except (OSError, subprocess.SubprocessError):
        return None
    return r.stdout if r.returncode == 0 else None


def _nvidia():
    smi = shutil.which("nvidia-smi")
    if not smi:
        return None
    out = _run([smi, "--query-gpu=name,memory.total,compute_cap", "--format=csv,noheader,nounits"])
    if not out or not out.strip():
        # older drivers do not know compute_cap
        out = _run([smi, "--query-gpu=name,memory.total", "--format=csv,noheader,nounits"])
        if not out or not out.strip():
            return None
    parts = [x.strip() for x in out.strip().splitlines()[0].split(",")]
    res = {"gpu_name": parts[0], "vram_gb": None, "compute_cap": None}
    if len(parts) > 1 and parts[1].replace(".", "", 1).isdigit():
        res["vram_gb"] = float(parts[1]) / 1024  # MiB
    if len(parts) > 2 and _parse_cap(parts[2]):
        res["compute_cap"] = parts[2]
    return res


def _amd_sysfs():
    """The first AMD card under /sys/class/drm (vendor 0x1002), as the release's own detection does."""
    for dev in sorted(glob.glob("/sys/class/drm/card[0-9]*/device")):
        if _read(os.path.join(dev, "vendor")) != "0x1002":
            continue
        total = _read(os.path.join(dev, "mem_info_vram_total"))
        return {
            "gpu_name": _read(os.path.join(dev, "product_name")) or "AMD GPU",
            "vram_gb": int(total) / 2**30 if total and total.isdigit() else None,
            "compute_cap": None,
        }
    return None


def _read(path):
    try:
        with open(path, encoding="utf-8") as f:
            return f.read().strip()
    except OSError:
        return None


def _windows_gpu_names():
    out = _run(["powershell", "-NoProfile", "-Command", "(Get-CimInstance Win32_VideoController).Name -join '; '"])
    return out.strip() if out else None


if __name__ == "__main__":
    import json

    f = detect_facts()
    print(json.dumps({"facts": f, "plan": plan(f)}, indent=2))
