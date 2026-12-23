"""Static pass over the cloned engine repos: decorators, UI wiring, generators, adapters.

    python static_scan.py                 # every repo in $SURVEY_ENGINES_DIR
    python static_scan.py kokoro bark     # some of them

Reads the committed tree of each clone (and the `simple` branch of xtts_rvc_ui,
reported as xtts_simple) and writes static.json next to this file.
"""

import ast
import io
import json
import pathlib
import subprocess
import sys
import tarfile

from strip_decorators import SYSTEM_A, decorator_name

HERE = pathlib.Path(__file__).resolve().parent
ENGINES_DIR = pathlib.Path(
    __import__("os").environ.get("SURVEY_ENGINES_DIR", HERE.parents[2] / "engines")
)
BRANCHES = {"xtts_simple": ("xtts_rvc_ui", "origin/simple")}
WIRING = {"dictionarize", "dictionarize_wraps", "gradio_dict_decorator"}


def sources(repo, ref):
    """{path: source} of the Python files committed at ref."""
    data = subprocess.run(["git", "-C", str(repo), "archive", ref], capture_output=True, check=True).stdout
    with tarfile.open(fileobj=io.BytesIO(data)) as tar:
        return {
            m.name: tar.extractfile(m).read().decode("utf-8", "replace")
            for m in tar.getmembers()
            if m.isfile() and m.name.endswith(".py")
        }


def yields(fn):
    """True when fn itself yields (nested functions do not count)."""
    stack = list(fn.body)
    while stack:
        node = stack.pop()
        if isinstance(node, (ast.Yield, ast.YieldFrom)):
            return True
        if not isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.Lambda, ast.ClassDef)):
            stack.extend(ast.iter_child_nodes(node))
    return False


def name_of(node):
    if isinstance(node, ast.Name):
        return node.id
    if isinstance(node, ast.Attribute):
        return node.attr
    if isinstance(node, ast.Call):
        return f"{name_of(node.func)}(...)"
    if isinstance(node, ast.Lambda):
        return "lambda"
    return type(node).__name__


def scan_file(path, source, out):
    try:
        tree = ast.parse(source)
    except SyntaxError as e:
        out["syntax_errors"].append(f"{path}:{e.lineno}")
        return
    as_decorator = set()
    for node in ast.walk(tree):
        for dec in getattr(node, "decorator_list", []):
            as_decorator.update(id(n) for n in ast.walk(dec))
    for node in ast.walk(tree):
        # a stack composed in code (a list of decorators applied in a loop) has no "@" lines
        if isinstance(node, ast.Name) and SYSTEM_A.match(node.id) and id(node) not in as_decorator:
            out["composed_in_code"].append(f"{path}:{node.lineno} {node.id}")
        elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            system_a, private, model = [], [], None
            for dec in node.decorator_list:
                name = decorator_name(dec)
                if SYSTEM_A.match(name):
                    system_a.append(name)
                    if name.startswith("decorator_add_model_type") and isinstance(dec, ast.Call) and dec.args:
                        model = getattr(dec.args[0], "value", None)
                elif name.lstrip("_").startswith("decorator_"):
                    private.append(name)
            if system_a or private:
                out["decorated"].append(
                    {
                        "at": f"{path}:{node.lineno}",
                        "function": node.name,
                        "generator": yields(node),
                        "model_type": model,
                        "system_a": system_a,
                        "private": private,
                    }
                )
            if node.name.lstrip("_").startswith("decorator_"):
                out["private_definitions"].append(f"{path}:{node.lineno} {node.name}")
        elif isinstance(node, ast.Call):
            func = name_of(node.func)
            fn_arg = next((k.value for k in node.keywords if k.arg == "fn"), None)
            if func in WIRING:
                target = fn_arg or (node.args[0] if node.args else None)
                out["wiring"].append({"at": f"{path}:{node.lineno}", "via": func, "fn": name_of(target)})
            elif func in ("click", "submit") and fn_arg is not None:
                out["direct_click"].append({"at": f"{path}:{node.lineno}", "fn": name_of(fn_arg)})
        elif isinstance(node, ast.ImportFrom) and node.module:
            if node.module.startswith("tts_webui.decorators") or node.module.startswith(
                "tts_webui.extensions_loader.decorator_extensions"
            ):
                names = ", ".join(a.name for a in node.names)
                out["host_imports"].append(f"{path}:{node.lineno} from {node.module} import {names}")


def scan(name):
    repo, ref = BRANCHES.get(name, (name, "HEAD"))
    repo = ENGINES_DIR / repo
    out = {
        "commit": subprocess.run(
            ["git", "-C", str(repo), "rev-parse", ref], capture_output=True, text=True, check=True
        ).stdout.strip(),
        "decorated": [],
        "composed_in_code": [],
        "private_definitions": [],
        "wiring": [],
        "direct_click": [],
        "host_imports": [],
        "openai_api_adapter": [],
        "syntax_errors": [],
    }
    files = sources(repo, ref)
    for path, source in sorted(files.items()):
        if path.endswith("openai_api_adapter.py"):
            out["openai_api_adapter"].append(path)
        scan_file(path, source, out)
    return out


def main():
    names = sys.argv[1:] or sorted(p.name for p in ENGINES_DIR.iterdir() if (p / ".git").exists()) + list(BRANCHES)
    result = {name: scan(name) for name in names}
    (HERE / "static.json").write_text(json.dumps(result, indent=1) + "\n")
    print(f"{'repo':26} {'stack':>5} {'gen':>3}  {'ui':32} {'adapter':7} model types")
    for name, r in sorted(result.items()):
        stacks = [d for d in r["decorated"] if d["system_a"]] or ([{"generator": False, "model_type": None}] if r["composed_in_code"] else [])
        via = sorted({w["via"] for w in r["wiring"]}) or (["click"] if r["direct_click"] else ["-"])
        print(
            f"{name:26} {len(stacks):>5} {sum(d['generator'] for d in stacks):>3}  {','.join(via):32} "
            f"{'yes' if r['openai_api_adapter'] else '-':7} "
            f"{', '.join(sorted({d['model_type'] for d in stacks if d['model_type']}))}"
        )
    plain = [n for n, r in sorted(result.items()) if not r["composed_in_code"] and not any(d["system_a"] for d in r["decorated"])]
    print("without system A decorators:", " ".join(plain))


if __name__ == "__main__":
    main()
