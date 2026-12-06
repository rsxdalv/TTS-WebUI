"""Runs one generation without Gradio and prints timing and memory: python -m tts_webui_extension.mmaudio.generate_cli "rain" --variant small_16k"""

import argparse
import json
import os
import time

from . import generate as mm


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("prompt")
    p.add_argument("--variant", default="small_16k")
    p.add_argument("--duration", type=float, default=8.0)
    p.add_argument("--seed", type=int, default=42)
    p.add_argument("--steps", type=int, default=25)
    p.add_argument("--precision", default=None)
    p.add_argument("--out", default=None, help="wav path to write")
    p.add_argument("--runs", type=int, default=1, help="repeat the generation (the first run includes warm-up)")
    a = p.parse_args()

    import psutil
    import soundfile as sf
    import torch

    proc = psutil.Process()
    results = []
    for i in range(a.runs):
        r = mm.generate(a.prompt, variant=a.variant, duration=a.duration, seed=a.seed + i, num_steps=a.steps, precision=a.precision)
        results.append({k: v for k, v in r.items() if k != "audio"})
        if a.out and i == 0:
            sf.write(a.out, r["audio"], r["sample_rate"])
        results[-1]["samples"] = int(r["audio"].shape[-1])
        results[-1]["abs_peak"] = float(abs(r["audio"]).max())
        results[-1]["rms"] = float((r["audio"] ** 2).mean() ** 0.5)
    mem = proc.memory_info()
    out = {
        "runs": results,
        "gpu_peak_allocated_mb": round(torch.cuda.max_memory_allocated() / 2**20) if torch.cuda.is_available() else None,
        "gpu_peak_reserved_mb": round(torch.cuda.max_memory_reserved() / 2**20) if torch.cuda.is_available() else None,
        "ram_peak_working_set_mb": round(getattr(mem, "peak_wset", mem.rss) / 2**20),
        "gpu": torch.cuda.get_device_name(0) if torch.cuda.is_available() else None,
    }
    print(json.dumps(out, indent=2))


if __name__ == "__main__":
    main()
