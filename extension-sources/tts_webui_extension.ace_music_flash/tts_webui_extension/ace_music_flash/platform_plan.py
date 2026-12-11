"""Which `acemusic` runtime this computer gets, from facts about the machine.

Upstream picks the runtime by itself (`acemusic hardware` shows it); this module mirrors that
table (docs/INSTALL.md of ACE-Music-V1-Flash) only to choose the release file, the flags we
pass, and the documented from-source fallbacks. Nothing here imports torch.
"""

from __future__ import annotations

import os
import platform
import subprocess
from dataclasses import dataclass, field
from pathlib import Path
from typing import List, Optional

GIB = 1024**3


@dataclass
class Gpu:
    vendor: str  # "nvidia" | "amd" | "apple"
    name: str = ""
    vram_bytes: int = 0


@dataclass
class Plan:
    system: str  # "darwin" | "linux" | "windows"
    arch: str  # "arm64" | "x86_64" | ...
    runtime: str  # "mlx" | "vllm" | "nanovllm" | "transformers" | "unsupported"
    asset: Optional[str]  # release file, None when upstream ships no prebuilt program
    gpu: Optional[Gpu] = None
    extras: List[str] = field(default_factory=list)  # `uv sync --extra ...` for a source install
    service_args: List[str] = field(default_factory=list)  # flags the plan itself adds
    env: dict = field(default_factory=dict)
    notes: List[str] = field(default_factory=list)

    @property
    def vram_gib(self) -> float:
        return (self.gpu.vram_bytes / GIB) if self.gpu else 0.0


ASSETS = {
    ("darwin", "arm64"): "acemusic-darwin-arm64.tar.gz",
    ("linux", "x86_64"): "acemusic-linux-x86_64.tar.gz",
    ("windows", "x86_64"): "acemusic-windows-amd64.zip",
}


def _system() -> str:
    return {"Darwin": "darwin", "Linux": "linux", "Windows": "windows"}.get(
        platform.system(), platform.system().lower()
    )


def _arch() -> str:
    m = platform.machine().lower()
    return {"amd64": "x86_64", "x86_64": "x86_64", "arm64": "arm64", "aarch64": "arm64"}.get(m, m)


def detect_nvidia() -> Optional[Gpu]:
    try:
        out = subprocess.run(
            ["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader,nounits"],
            capture_output=True, text=True, timeout=15,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    if out.returncode != 0 or not out.stdout.strip():
        return None
    best = None
    for line in out.stdout.strip().splitlines():
        name, _, mib = line.rpartition(",")
        try:
            gpu = Gpu("nvidia", name.strip(), int(float(mib.strip())) * 1024 * 1024)
        except ValueError:
            continue
        if best is None or gpu.vram_bytes > best.vram_bytes:
            best = gpu
    return best


def detect_amd(drm: Path = Path("/sys/class/drm")) -> Optional[Gpu]:
    """AMD cards on Linux, read the way upstream reads them (no ROCm tool needed)."""
    try:
        cards = sorted(drm.glob("card[0-9]*/device"))
    except OSError:
        return None
    for dev in cards:
        try:
            if (dev / "vendor").read_text().strip().lower() != "0x1002":
                continue
            vram = int((dev / "mem_info_vram_total").read_text().strip())
            name = (dev / "product_name").read_text().strip() if (dev / "product_name").exists() else "AMD GPU"
            return Gpu("amd", name, vram)
        except (OSError, ValueError):
            continue
    return None


def make_plan(system: str, arch: str, gpu: Optional[Gpu]) -> Plan:
    asset = ASSETS.get((system, arch))
    plan = Plan(system=system, arch=arch, runtime="unsupported", asset=asset, gpu=gpu)

    if system == "darwin" and arch == "arm64":
        plan.runtime = "mlx"
        plan.gpu = gpu or Gpu("apple", "Apple silicon")
        plan.extras = ["mlx"]
        plan.notes.append("Apple silicon: MLX runs all three models (4-bit LM by default).")
        return plan

    if gpu and gpu.vendor == "nvidia":
        plan.runtime = "vllm"
        plan.extras = ["pytorch", "vllm"] if system == "linux" else ["vllm"]
        gib = gpu.vram_bytes / GIB
        if gib <= 9.5:
            plan.notes.append("8 GB class card: run staged (one worker at a time) with the int4 LM.")
        elif gib <= 11.5:
            plan.env["ACEMUSIC_LOW_VRAM"] = "1"
            plan.notes.append("10 GB class card: ACEMUSIC_LOW_VRAM=1 with the int8 LM.")
        return plan

    if gpu and gpu.vendor == "amd":
        if system == "linux":
            plan.runtime = "vllm"
            plan.notes.append(
                "AMD on Linux: `acemusic setup` installs the ROCm vLLM build (Python 3.14); "
                "`--lm-backend nanovllm` runs without the ROCm vLLM wheel."
            )
        else:
            plan.runtime = "nanovllm"
            plan.service_args += ["--backend", "pytorch", "--lm-backend", "nanovllm"]
            plan.notes.append(
                "AMD on Windows: `acemusic setup` refuses; prepare a ROCm PyTorch env (Python 3.14) "
                "and set the 'python' setting (ACEMUSIC_PYTHON). See docs/INSTALL.md upstream."
            )
        return plan

    # No GPU upstream recognises: the documented portable baseline.
    plan.runtime = "transformers"
    plan.extras = ["pytorch"]
    plan.service_args += ["--backend", "pytorch", "--lm-backend", "transformers"]
    plan.notes.append(
        "No supported GPU found: falling back to the slow portable Transformers baseline "
        "(`--lm-backend transformers`). Vulkan/CPU via `--backend cpp` needs the C++ programs and "
        "GGUF weights (upstream docs: backend/README.md)."
    )
    return plan


def detect_plan() -> Plan:
    system, arch = _system(), _arch()
    gpu = None
    if not (system == "darwin" and arch == "arm64"):
        gpu = detect_nvidia() or (detect_amd() if system == "linux" else None)
    return make_plan(system, arch, gpu)


def recommended_staged(plan: Plan) -> bool:
    """--staged for a card of 9.5 GiB or less (the 8 GB claim upstream is staged int4)."""
    return plan.gpu is not None and plan.gpu.vendor == "nvidia" and plan.vram_gib <= 9.5
