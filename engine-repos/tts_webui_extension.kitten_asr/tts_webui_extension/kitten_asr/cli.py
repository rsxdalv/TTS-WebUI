"""python -m tts_webui_extension.kitten_asr.cli speech.wav [--model NAME] [--language English] [--json]"""

import argparse
import json
import sys

from . import api


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("audio")
    p.add_argument("--model", default=api.DEFAULT_MODEL, choices=list(api.MODELS))
    p.add_argument("--language", default="")
    p.add_argument("--context", default="")
    p.add_argument("--quantization", default="", choices=["", "int8", "int4"])
    p.add_argument("--device", default="auto", choices=list(api.DEVICES))
    p.add_argument("--json", action="store_true", help="print the whole result")
    a = p.parse_args(argv)
    r = api.transcribe_detailed(a.audio, a.model, a.language, a.context, a.quantization, a.device)
    if "error" in r:
        print(r["error"], file=sys.stderr)
        return 1
    print(json.dumps(r, ensure_ascii=False, indent=2) if a.json else r.get("enriched_text") or r["text"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
