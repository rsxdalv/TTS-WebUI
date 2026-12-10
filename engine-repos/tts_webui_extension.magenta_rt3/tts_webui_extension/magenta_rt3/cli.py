"""python -m tts_webui_extension.magenta_rt3.cli "warm bass and brushed drums" out.wav [--duration 10] [--download]"""

import argparse
import sys

from . import api


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("prompt", nargs="?", default="")
    p.add_argument("out", nargs="?", default="magenta_rt3.wav")
    p.add_argument("--duration", type=float, default=10.0)
    p.add_argument("--temperature", type=float, default=1.0)
    p.add_argument("--top-k", type=int, default=30)
    p.add_argument("--guidance", type=float, default=1.4)
    p.add_argument("--status", action="store_true", help="print what this machine can do and exit")
    p.add_argument("--download", action="store_true", help="fetch the model files and exit")
    a = p.parse_args(argv)
    try:
        if a.status:
            print(api.status())
            return 0
        if a.download:
            api.download()
            return 0
        import soundfile as sf

        sr, audio, timing = api.generate(a.prompt, a.duration, a.temperature, a.top_k, a.guidance)
        sf.write(a.out, audio, sr)
        print(f"{a.out}: {len(audio) / sr:.1f} s in {timing['seconds']} s ({timing['realtime_factor']}x the audio's length)")
        return 0
    except api.MagentaError as e:
        print(e, file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
