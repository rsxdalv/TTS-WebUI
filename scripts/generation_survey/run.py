"""Run an engine through system A and system B and compare.

    python run.py <name> [<name> ...]     # specs in engines/<name>.py
    python run.py --all
    python run.py kokoro --real --python /path/to/engine-venv/bin/python

Variants:
    A         published engine,                    host = main before PR 815
    B_legacy  published engine,                    host = this branch
    B_plain   decorator lines removed,             host = this branch
    B_patch   engine-patches/<name>-*-generation-effects.patch applied, host = this branch
    B_fixed   patched engine (decorator lines removed if there is no patch),
              host = this branch + documentation/core-rewrite/pr815-proposed-fixes.patch

matches_A is strict. matches_A_but_outputs_position says the only differences are
where "outputs": null sits in the metadata JSON.
"""

import argparse
import contextlib
import fcntl
import json
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile
import time

HERE = pathlib.Path(__file__).resolve().parent
REPO = HERE.parents[1]
PATCHES = REPO / "documentation" / "core-rewrite" / "engine-patches"
HOST_A_REF = "6b25d5a08b34db7b8f603a42c8fcee9672406caf"  # main as surveyed
HOST_FIXES = REPO / "documentation" / "core-rewrite" / "pr815-proposed-fixes.patch"
ENGINES_DIR = pathlib.Path(os.environ.get("SURVEY_ENGINES_DIR", REPO.parent / "engines"))
# specs that read a sibling clone (an adapter in openai_tts_api) find it through this
os.environ.setdefault("SURVEY_ENGINES_DIR", str(ENGINES_DIR))
VARIANTS = ["A", "B_legacy", "B_plain", "B_patch", "B_fixed"]

sys.path.insert(0, str(HERE))
from child import load_spec  # noqa: E402
from strip_decorators import strip_tree  # noqa: E402


def archive(repo, ref, dest, *paths):
    dest.mkdir(parents=True)
    git = subprocess.Popen(["git", "-C", str(repo), "archive", ref, *paths], stdout=subprocess.PIPE)
    subprocess.run(["tar", "-x", "-C", str(dest)], stdin=git.stdout, check=True)
    if git.wait():
        raise RuntimeError(f"git archive {ref} failed in {repo}")


def engine_tree(spec, name, variant, dest):
    """A copy of the engine as this variant runs it; None when there is no patch."""
    repo = ENGINES_DIR / getattr(spec, "REPO", name)
    ref = getattr(spec, "REF", "HEAD")
    patches = sorted(PATCHES.glob(f"{getattr(spec, 'PATCH_PREFIX', name)}-*-generation-effects.patch"))
    if variant == "B_patch" and not patches:
        return None, []
    archive(repo, ref, dest)
    info = []
    if variant == "B_plain" or (variant == "B_fixed" and not patches):
        info = strip_tree(dest, getattr(spec, "STRIP_EXTRA", ()))
    if variant in ("B_patch", "B_fixed") and patches:
        for patch in patches:
            # a repository above `dest` would make git apply skip the files
            env = {**os.environ, "GIT_CEILING_DIRECTORIES": str(dest.parent)}
            subprocess.run(["git", "apply", "--whitespace=nowarn", str(patch)], cwd=dest, env=env, check=True)
            info.append(patch.name)
    return dest, info


@contextlib.contextmanager
def slot():
    """At most SURVEY_SLOTS engine processes at once on this machine (torch and gradio are not small)."""
    slots = int(os.environ.get("SURVEY_SLOTS", "3"))
    while True:
        for i in range(slots):
            handle = open(os.path.join("/tmp" if os.path.isdir("/tmp") else tempfile.gettempdir(), f"survey-slot-{i}.lock"), "w")
            try:
                fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except OSError:
                handle.close()
                continue
            try:
                yield
            finally:
                handle.close()
            return
        time.sleep(1)


def run_variant(spec, spec_path, name, variant, work, args):
    tree, info = engine_tree(spec, name, variant, work / f"engine-{variant}")
    if tree is None:
        return None
    host = {"A": work / "host-a", "B_fixed": work / "host-fixed"}.get(variant, REPO)
    cwd = work / f"cwd-{variant}"
    cwd.mkdir()
    result_path = work / f"{variant}.json"
    src = tree / getattr(spec, "SRC_SUBDIR", "")
    env = {
        k: v for k, v in os.environ.items() if not k.startswith(("TTS_", "OPENAI_"))
    }
    env.update(
        PYTHONPATH=os.pathsep.join([str(host), str(src), *[str(tree / p) for p in getattr(spec, "EXTRA_PATH", ())]]),
        PYTHONDONTWRITEBYTECODE="1",
        TTS_WEBUI_EXTENSION_PACKAGE=spec.PACKAGE,
        SURVEY_ENGINE_ROOT=str(tree),
        TTS_WEBUI_DECORATORS=json.dumps({"outer": {"extensions": []}, "inner": {"extensions": []}}),
        GRADIO_ANALYTICS_ENABLED="False",
    )
    if not args.real:
        env["HF_HUB_OFFLINE"] = "1"
    env.update(getattr(spec, "ENV", {}))
    cmd = [args.python, str(HERE / "child.py"), str(spec_path), str(result_path)]
    if args.real:
        cmd.append("--real")
    try:
        with slot():
            proc = subprocess.run(cmd, cwd=cwd, env=env, capture_output=True, text=True, timeout=args.timeout)
        log = proc.stdout + proc.stderr
    except subprocess.TimeoutExpired as e:
        log = f"timeout after {e.timeout}s"
    (work / f"{variant}.log").write_text(log)
    if not result_path.exists():
        return {"import_ok": False, "build_ok": False, "calls": {}, "files": {}, "crash": log[-3000:]}
    result = json.loads(result_path.read_text())
    result["engine_changes"] = info
    return result


def diff(a, b, path="", out=None, limit=40):
    out = [] if out is None else out
    if len(out) >= limit:
        return out
    if isinstance(a, dict) and isinstance(b, dict):
        for k in sorted(set(a) | set(b)):
            if k in ("seconds", "inputs"):
                continue
            if k not in a:
                out.append(f"only in B: {path}/{k}")
            elif k not in b:
                out.append(f"only in A: {path}/{k}")
            else:
                diff(a[k], b[k], f"{path}/{k}", out, limit)
    elif isinstance(a, list) and isinstance(b, list) and len(a) == len(b):
        for i, (x, y) in enumerate(zip(a, b)):
            diff(x, y, f"{path}[{i}]", out, limit)
    elif a != b:
        out.append(f"{path}: A={json.dumps(a)[:160]} B={json.dumps(b)[:160]}")
    return out


def summarise(result):
    calls = result.get("calls", {})
    summary = {
        "import_ok": result.get("import_ok", False),
        "callable": bool(calls) and all(c["ok"] for c in calls.values()),
        "calls": {k: ("ok" if c["ok"] else c.get("error", "")[-600:]) for k, c in calls.items()},
        "files": sorted(result.get("files", {})),
    }
    for key in ("import_error", "build_error", "crash", "stubbed", "engine_changes"):
        if result.get(key):
            summary[key] = result[key]
    return summary


def comparable(result):
    calls = {k: {kk: vv for kk, vv in c.items() if kk in ("ok", "yields", "returned")} for k, c in result["calls"].items()}
    return {"calls": calls, "files": result["files"]}


def without_outputs_position(value):
    """Drop the "outputs" entry from every recorded key order."""
    if isinstance(value, dict):
        return {
            k: [e for e in v if e[0] != "outputs"] if k == "key_order" and v else without_outputs_position(v)
            for k, v in value.items()
        }
    if isinstance(value, list):
        return [without_outputs_position(v) for v in value]
    return value


def run_engine(name, args):
    spec_path = HERE / "engines" / f"{name}.py"
    spec = load_spec(spec_path)
    work = pathlib.Path(tempfile.mkdtemp(prefix=f"survey-{name}-"))
    archive(REPO, args.host_a, work / "host-a", "tts_webui")
    commit = subprocess.run(
        ["git", "-C", str(ENGINES_DIR / getattr(spec, "REPO", name)), "rev-parse", getattr(spec, "REF", "HEAD")],
        capture_output=True, text=True, check=True,
    ).stdout.strip()
    archive(REPO, "HEAD", work / "host-fixed", "tts_webui")
    subprocess.run(
        ["git", "apply", str(HOST_FIXES)], cwd=work / "host-fixed", check=True,
        env={**os.environ, "GIT_CEILING_DIRECTORIES": str(work)},
    )
    report = {"engine": name, "commit": commit, "mode": "real" if args.real else "stubbed", "variants": {}}
    results = {}
    for variant in args.variants:
        result = run_variant(spec, spec_path, name, variant, work, args)
        if result is None:
            continue
        results[variant] = result
        report["variants"][variant] = summarise(result)
        if args.real and variant == "A":
            # a second A run tells whether the model repeats itself at all
            again = work / "again"
            again.mkdir()
            shutil.copytree(work / "host-a", again / "host-a")
            second = run_variant(spec, spec_path, name, "A", again, args)
            # two runs that both failed agree with each other but say nothing about the model
            both_ran = summarise(result)["callable"] and summarise(second)["callable"]
            report["a_is_deterministic"] = not diff(comparable(result), comparable(second)) if both_ran else None
    for variant, result in results.items():
        if variant == "A":
            continue
        differences = diff(comparable(results["A"]), comparable(result)) if "A" in results else ["no A run"]
        ran = report["variants"].get("A", {}).get("callable") and report["variants"][variant]["callable"]
        report["variants"][variant]["matches_A"] = bool(ran) and not differences
        report["variants"][variant]["differences"] = differences
        report["variants"][variant]["matches_A_but_outputs_position"] = bool(ran) and not diff(
            without_outputs_position(comparable(results["A"])), without_outputs_position(comparable(result))
        ) if "A" in results else False
    out_dir = HERE / "results"
    out_dir.mkdir(exist_ok=True)
    out = out_dir / f"{name}{'.real' if args.real else ''}.json"
    out.write_text(json.dumps(report, indent=1) + "\n")
    for variant, s in report["variants"].items():
        extra = " (only outputs position differs)" if s.get("matches_A_but_outputs_position") and not s.get("matches_A") else ""
        print(f"{name:20} {variant:9} import={s['import_ok']!s:5} callable={s['callable']!s:5} matches_A={s.get('matches_A', '-')}{extra}")
    print(f"{name:20} work dir (logs, outputs): {work}")
    if not args.keep:
        for child_dir in work.glob("engine-*"):
            shutil.rmtree(child_dir)
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("names", nargs="*")
    parser.add_argument("--all", action="store_true")
    parser.add_argument("--real", action="store_true", help="no stubs, no fakes: needs the engine's dependencies")
    parser.add_argument("--python", default=sys.executable)
    parser.add_argument("--host-a", default=HOST_A_REF)
    parser.add_argument("--variants", nargs="+", default=VARIANTS, choices=VARIANTS)
    parser.add_argument("--timeout", type=int, default=900)
    parser.add_argument("--keep", action="store_true", help="keep the engine copies in the work dir")
    args = parser.parse_args()
    names = args.names
    if args.all:
        names = sorted(p.stem for p in (HERE / "engines").glob("*.py"))
    if not names:
        parser.error("name an engine or pass --all")
    for name in names:
        run_engine(name, args)


if __name__ == "__main__":
    main()
