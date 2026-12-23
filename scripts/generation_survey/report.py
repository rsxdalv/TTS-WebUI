"""Markdown tables from results/*.json.

    python report.py

strict   same files, JSON (but for `date`), key order and UI values as A
order    only the position of "outputs": null in the metadata JSON differs
differs  anything else
fails    a call failed
"""

import json
import pathlib

HERE = pathlib.Path(__file__).resolve().parent
ORDER = ["B_legacy", "B_plain", "B_patch", "B_fixed"]


def verdict(variant):
    if variant is None:
        return "-"
    if not variant.get("import_ok"):
        return "no import"
    if not variant.get("callable"):
        calls = variant.get("calls", {})
        good = sum(v == "ok" for v in calls.values())
        return f"fails {len(calls) - good}/{len(calls)}" if calls else "fails"
    if variant.get("matches_A"):
        return "strict"
    if variant.get("matches_A_but_outputs_position"):
        return "order"
    return "differs"


def a_verdict(a):
    if a is None:
        return "-"
    if not a.get("import_ok"):
        return "no import"
    calls = a.get("calls", {})
    good = sum(v == "ok" for v in calls.values())
    return f"{good}/{len(calls)}"


def table(pattern_real):
    print("| Spec | Commit | A: import, calls ok | " + " | ".join(ORDER) + " |")
    print("|---|---|---|" + "---|" * len(ORDER))
    for path in sorted((HERE / "results").glob("*.json")):
        is_real = path.name.endswith(".real.json")
        if is_real != pattern_real or path.name.count(".") > (2 if is_real else 1):
            continue
        report = json.loads(path.read_text())
        variants = report["variants"]
        cells = [verdict(variants.get(v)) for v in ORDER]
        note = ""
        if is_real and report.get("a_is_deterministic") is False:
            note = " (A not repeatable)"
        print(
            f"| {report['engine']}{note} | `{report['commit'][:7]}` | {a_verdict(variants.get('A'))} | "
            + " | ".join(cells)
            + " |"
        )


if __name__ == "__main__":
    print("Stubbed (wiring only, not the model)\n")
    table(False)
    print("\nReal dependencies and real model\n")
    table(True)
