"""Magenta RealTime 3 (Google Magenta) behind a small, host-independent API.

Nothing here imports `tts_webui`, so the module runs (and is tested) in a clean venv. `main.py` puts the Gradio tab on top.

What it does: text-prompt music from the official `magenta-realtime` package (JAX backend on Linux, 48 kHz stereo).
What it does not: take a track to play along with. The official code only offers that on Apple Silicon (MLX), see the README.

Measured on a 4-vCPU Linux box with 15 GiB of RAM (see README): on a CPU the model only fits with fp32 weights and fp32
compute (10.5 GiB), and then runs at about 0.6 frames/s against the 25 a live stream needs. On a GPU JAX uses the
package's own bf16 setting.
"""

from __future__ import annotations

import os
import platform
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

MODEL = "mrt3_base"
SAMPLE_RATE = 48000
FRAME_RATE = 25  # frames per second of the model (one frame is 40 ms)
MAX_DURATION = 60
# What the CPU run needs with fp32 weights and fp32 compute: 10.5 GiB steady (measured), a little more while loading.
CPU_NEEDS_GIB = 11.5
# The checkpoint is 9.47 GB and the shared resources 1.4 GB.
DOWNLOAD_GB = 10.9


class MagentaError(ValueError):
    """A refused request: the message is for the user."""


def data_home() -> Path:
    """Where the weights live: MAGENTA_HOME if set, else ~/.cache/tts_webui/magenta_rt3."""
    return Path(os.environ.get("MAGENTA_HOME") or Path.home() / ".cache" / "tts_webui" / "magenta_rt3")


def _assets_root() -> Path:
    return data_home() / "magenta-rt-v3"


def checkpoint_path() -> Path:
    return _assets_root() / "checkpoints" / f"{MODEL}.safetensors"


def resources_ready() -> bool:
    r = _assets_root() / "resources"
    return (r / "musiccoca" / "text_encoder.tflite").is_file() and (r / "spectrostream" / "decoder.safetensors").is_file()


def assets_ready() -> bool:
    return checkpoint_path().is_file() and resources_ready()


def backend() -> str:
    """"jax" on Linux (and WSL), "mlx" on an Apple Silicon Mac, "" where the package has no backend."""
    system = platform.system()
    if system == "Linux":
        return "jax"
    if system == "Darwin" and platform.machine() == "arm64":
        return "mlx"
    return ""


def unsupported_reason() -> str:
    b = backend()
    if b:
        return ""
    system = platform.system()
    if system == "Windows":
        return "Magenta RealTime 3 has no native Windows build (JAX has no Windows GPU wheel and the package lists only Linux and macOS). Use WSL2, or run it through audio.cpp."
    return f"Magenta RealTime 3 runs on Linux (JAX) and Apple Silicon (MLX); this is {system} {platform.machine()}."


def available_memory_gib() -> float | None:
    """MemAvailable of this machine, or of the container's cgroup when that is lower; None when unknown."""
    free = None
    try:
        for line in Path("/proc/meminfo").read_text().splitlines():
            if line.startswith("MemAvailable:"):
                free = int(line.split()[1]) / 2**20
    except OSError:
        pass
    for limit, used in (
        ("/sys/fs/cgroup/memory.max", "/sys/fs/cgroup/memory.current"),
        ("/sys/fs/cgroup/memory/memory.limit_in_bytes", "/sys/fs/cgroup/memory/memory.usage_in_bytes"),
    ):
        try:
            cap = Path(limit).read_text().strip()
            if cap.isdigit() and int(cap) < 2**50:
                left = (int(cap) - int(Path(used).read_text().strip())) / 2**30
                free = left if free is None else min(free, left)
        except (OSError, ValueError):
            pass
    return free


def status() -> dict[str, Any]:
    return {
        "backend": backend(),
        "unsupported": unsupported_reason(),
        "assets_ready": assets_ready(),
        "data_home": str(data_home()),
        "available_gib": available_memory_gib(),
        "download_gb": DOWNLOAD_GB,
    }


def check_request(prompt: str, duration: float, temperature: float, top_k: int, guidance: float) -> None:
    if unsupported_reason():
        raise MagentaError(unsupported_reason())
    if duration < 0.04 or duration > MAX_DURATION:
        raise MagentaError(f"duration must be between 0.04 and {MAX_DURATION} seconds")
    if temperature < 0:
        raise MagentaError("temperature must not be negative")
    if not 0 <= top_k <= 1024:
        raise MagentaError("top_k must be between 0 and 1024")
    if not -1 <= guidance <= 4:
        raise MagentaError("style guidance must be between -1 and 4")


def download(log=print) -> None:
    """Fetch the shared resources and the mrt3_base checkpoint with the package's own CLI (about 10.9 GB, resumable)."""
    if unsupported_reason():
        raise MagentaError(unsupported_reason())
    root = _assets_root()
    root.mkdir(parents=True, exist_ok=True)
    env = {**os.environ, "MAGENTA_HOME": str(data_home())}
    base = [sys.executable, "-c", "from magenta_rt.cli import main; main()"]
    for args in (["models", "init", "--a2a"], ["checkpoints", "download", MODEL, "--a2a"]):
        if args[0] == "models" and resources_ready():
            continue
        if args[0] == "checkpoints" and checkpoint_path().is_file():
            continue
        log("magenta-rt " + " ".join(args))
        p = subprocess.run(base + args + ["--download-path", str(root)], env=env, capture_output=True, text=True)
        if p.returncode != 0:
            raise MagentaError(f"`mrt {' '.join(args)}` failed: {(p.stderr or p.stdout).strip()[-600:]}")


_system: Any = None


def unload() -> None:
    global _system
    _system = None
    import gc

    gc.collect()


def _patch_for_cpu() -> None:
    """The package as shipped does not fit in 15 GiB on a CPU (measured: killed at 13 GiB, twice).

    Two reasons. `safetensors_flax.load_file` reads the 9.5 GB fp32 file and copies it, and XLA's CPU backend has no bf16
    matmul, so it turns the weights into fp32 temporaries (8.5 GiB on top of 4.4 GiB of bf16 weights, by
    `compiled.memory_analysis()`). With fp32 weights streamed in one tensor at a time and fp32 compute nothing is converted:
    8.8 GiB of weights, 1.1 GiB of temporaries, 10.5 GiB steady.
    """
    import jax.numpy as jnp
    import magenta_rt.jax.model as model
    import magenta_rt.jax.system as system
    from flax import traverse_util
    from safetensors import safe_open

    def load_streaming(path):
        flat = {}
        with safe_open(str(path), "numpy") as f:
            for k in f.keys():
                flat[tuple(k.split("/"))] = jnp.asarray(f.get_tensor(k))
        return traverse_util.unflatten_dict(flat)

    system._load_jax_weights = load_streaming
    model.MagentaRTA2A.compute_dtype = jnp.float32


def _load(temperature: float, top_k: int, guidance: float):
    global _system
    os.environ.setdefault("MAGENTA_HOME", str(data_home()))
    if backend() == "jax":
        import jax

        if jax.default_backend() == "cpu":
            need, have = CPU_NEEDS_GIB, available_memory_gib()
            if have is not None and have < need:
                raise MagentaError(
                    f"Not enough free memory: on a CPU the model needs about {need:.0f} GiB and {have:.1f} GiB is free. "
                    "Close other programs, or use audio.cpp (3.3 GiB)."
                )
            _patch_for_cpu()
        from magenta_rt import MagentaRTJax

        _system = MagentaRTJax(
            size=MODEL, temperature=temperature, top_k=top_k, cfg_scales={"musiccoca": guidance, "audio": 0.6}
        )
    else:
        from magenta_rt import MagentaRTA2AMlxfn  # not run in this extension's tests: no Mac was available

        _system = MagentaRTA2AMlxfn(
            size=MODEL, temperature=temperature, top_k=top_k, cfg_scales={"musiccoca": guidance, "audio": 0.6, "role": 3.6}
        )
    return _system


def generate(
    prompt: str,
    duration: float = 10.0,
    temperature: float = 1.0,
    top_k: int = 30,
    guidance: float = 1.4,
    use_mapper: bool = True,
    auto_download: bool = True,
) -> tuple[int, Any, dict]:
    """Make `duration` seconds of music from a text style. Returns (48000, float32 array (samples, 2), timing)."""
    import numpy as np

    check_request(prompt, duration, temperature, top_k, guidance)
    if not assets_ready():
        if not auto_download:
            raise MagentaError(f"The model files are not downloaded yet (about {DOWNLOAD_GB:.0f} GB).")
        download()
    # The sampler's settings are fixed when the system is built; the package has no seed option (its sampler key is fixed).
    key = (temperature, top_k, guidance)
    if _system is None or getattr(_system, "_tts_webui_key", None) != key:
        unload()
        s = _load(temperature, top_k, guidance)
        s._tts_webui_key = key
    s = _system
    style = s.embed_style((prompt or "").strip() or "music", use_mapper=use_mapper)
    frames = max(1, round(duration * FRAME_RATE))
    t0 = time.time()
    if backend() == "jax":
        from magenta_rt.config import MUSICCOCA

        wav, _ = s.generate(conditioning={MUSICCOCA.key: style}, frames=frames)
    else:
        wav, _ = s.generate(None, style=style, frames=frames)  # masked: no input track
    elapsed = time.time() - t0
    samples = np.asarray(wav.samples, dtype=np.float32)
    if samples.ndim == 1:
        samples = np.stack([samples, samples], axis=1)
    return SAMPLE_RATE, samples, {"frames": frames, "seconds": round(elapsed, 1), "realtime_factor": round(elapsed / (frames / FRAME_RATE), 1)}
