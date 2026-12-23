"""One variant of one engine, in its own process. Started by run.py.

    child.py <spec.py> <result.json> [--real]

Imports the engine, builds its tab inside real gradio.Blocks, finds the handlers
the buttons call and calls them with the components' default values overridden by
the spec. Then records everything that was written under the working directory
and everything that went back to the UI.
"""

import asyncio
import hashlib
import importlib
import importlib.util
import inspect
import io
import json
import os
import re
import sys
import time
import traceback

HERE = os.path.dirname(os.path.abspath(__file__))

DATE_FILE = re.compile(r"\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}")
DATE_ISO = re.compile(r"\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d+)?")


def load_spec(path):
    spec = importlib.util.spec_from_file_location("engine_spec", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def sha(data):
    return hashlib.sha256(data).hexdigest()[:16]


def norm_text(text):
    return DATE_ISO.sub("<date>", DATE_FILE.sub("<date>", text))


def norm(value):
    """Anything the UI or a file holds, as JSON without the dates."""
    import numpy as np

    if isinstance(value, dict):
        return {str(k): norm(v) for k, v in value.items() if k != "date"}
    if isinstance(value, (list, tuple)):
        return [norm(v) for v in value]
    if isinstance(value, np.ndarray):
        return {"ndarray": sha(value.tobytes()), "dtype": str(value.dtype), "shape": list(value.shape)}
    if isinstance(value, str):
        return norm_text(value)
    if value is None or isinstance(value, (bool, int, float)):
        return value
    if isinstance(value, np.generic):
        return value.item()
    if hasattr(value, "value") and type(value).__module__.startswith("gradio"):
        return {"component": type(value).__name__, "value": norm(value.value)}
    return f"<{type(value).__name__}>"


def key_order(value):
    if isinstance(value, dict):
        return [[k, key_order(v)] for k, v in value.items() if k != "date"]
    return None


def describe_file(path):
    with open(path, "rb") as f:
        data = f.read()
    if path.endswith(".json"):
        try:
            parsed = json.loads(data)
        except ValueError:
            return {"text": sha(data)}
        return {"json": norm(parsed), "key_order": key_order(parsed)}
    if path.endswith(".npz"):
        import numpy as np

        out = {}
        with np.load(io.BytesIO(data), allow_pickle=True) as npz:
            for name in npz.files:
                arr = npz[name]
                if name == "metadata":
                    try:
                        # pack_metadata writes one 0-d string; older files hold characters or code points
                        if arr.ndim == 0:
                            text = str(arr.item())
                        elif arr.dtype.kind == "U":
                            text = "".join(arr.tolist())
                        else:
                            text = "".join(chr(int(c)) for c in arr)
                        parsed = json.loads(text)
                        out[name] = {"json": norm(parsed), "key_order": key_order(parsed)}
                        continue
                    except Exception:
                        pass
                out[name] = norm(arr)
        return {"npz": out}
    return {"sha": sha(data), "size": len(data)}


def snapshot(root):
    """{path with dates removed: contents}. Several folders with one name get #2, #3."""
    files = {}
    seen_folders = {}
    for folder, dirs, names in os.walk(root):
        dirs[:] = sorted(d for d in dirs if d not in ("__pycache__", ".gradio", "flagged"))
        for name in sorted(names):
            if name == "config.json" and folder == root:
                continue  # written by tts_webui.config on import
            path = os.path.join(folder, name)
            rel = os.path.relpath(path, root)
            key = norm_text(rel)
            real_dir = os.path.dirname(rel)
            dirs_with_key = seen_folders.setdefault(norm_text(real_dir), [])
            if real_dir not in dirs_with_key:
                dirs_with_key.append(real_dir)
            n = dirs_with_key.index(real_dir)
            if n:
                key = f"{key} #{n + 1}"
            files[key] = describe_file(path)
    return files


class Context:
    """What a spec's fakes(ctx) gets."""

    def __init__(self, spec, module, real):
        self.spec = spec
        self.module = module
        self.real = real

    def import_(self, name):
        return importlib.import_module(name)

    def wave(self, key="", n=2400, random=True):
        """Deterministic float32 audio from `key`, plus seeded noise from torch, numpy and random.

        With random=True two runs agree only if both seeded the generators the same
        way, so use it for engines whose call has a seed. Otherwise pass random=False.
        """
        import numpy as np

        h = int.from_bytes(hashlib.sha256(str(key).encode()).digest()[:4], "little")
        out = (0.2 * np.sin(np.arange(n) * (0.01 + (h % 1000) / 20000.0))).astype(np.float32)
        if random:
            import random as pyrandom

            import torch

            out = out + 0.01 * torch.rand(n).numpy().astype(np.float32)
            out = out + 0.01 * np.random.rand(n).astype(np.float32)
            out = out + np.float32(0.01 * pyrandom.random())
        return out

    def chunk_delay(self):
        """Call between fake chunks: real chunks take longer than the folder name's one second."""
        if not self.real:
            time.sleep(1.05)


def find_handler(blocks, call):
    """The BlockFunction for a call: by api_name, by match(names, fn), or by input names."""
    found = []
    for block_fn in blocks.fns.values():
        fn = block_fn.fn
        if fn is None:
            continue
        try:
            names = list(inspect.signature(fn).parameters)
        except (TypeError, ValueError):
            names = []
        if call.get("api_name") is not None:
            if block_fn.api_name == call["api_name"]:
                found.append((block_fn, names))
        elif call.get("match") is not None:
            if call["match"](names, fn):
                found.append((block_fn, names))
        else:
            if set(call.get("needs", ["text"])) <= set(names):
                found.append((block_fn, names))
    if not found:
        listing = [(f.api_name, getattr(f.fn, "__name__", None)) for f in blocks.fns.values()]
        raise LookupError(f"no handler for {call.get('name')}; handlers: {listing}")
    return found[call.get("index", 0)]


def invoke(blocks, call):
    block_fn, names = find_handler(blocks, call)
    kwargs = call.get("kwargs", {})
    args = []
    for i, component in enumerate(block_fn.inputs):
        name = names[i] if i < len(names) else None
        label = getattr(component, "label", None)
        if name in kwargs:
            args.append(kwargs[name])
        elif label in kwargs:
            args.append(kwargs[label])
        else:
            value = getattr(component, "value", None)
            args.append(None if callable(value) else value)
    unused = [k for k in kwargs if k not in names and k not in [getattr(c, "label", None) for c in block_fn.inputs]]
    if unused:
        raise LookupError(f"{call.get('name')}: kwargs {unused} match no input of {names}")

    fn = block_fn.fn
    if inspect.isasyncgenfunction(fn):

        async def drain():
            return [x async for x in fn(*args)]

        results = asyncio.run(drain())
    elif inspect.iscoroutinefunction(fn):
        results = [asyncio.run(fn(*args))]
    elif inspect.isgeneratorfunction(fn):
        results = list(fn(*args))
    else:
        results = [fn(*args)]

    def ui_value(result):
        outputs = block_fn.outputs
        if isinstance(result, dict):
            by_id = {getattr(k, "_id", None): v for k, v in result.items()}
            values = [by_id.get(c._id, "<not set>") for c in outputs]
        elif len(outputs) > 1 and isinstance(result, (list, tuple)):
            values = list(result)
        else:
            values = [result]
        return [
            {"to": f"{type(c).__name__}:{getattr(c, 'label', None)}", "value": norm(v)}
            for c, v in zip(outputs, values)
        ]

    return {"inputs": names, "yields": [ui_value(r) for r in results]}


def error_text():
    return norm_text(traceback.format_exc())[-3000:]


def main():
    spec_path, result_path = sys.argv[1], sys.argv[2]
    real = "--real" in sys.argv
    result = {"import_ok": False, "build_ok": False, "calls": {}, "files": {}, "stubbed": []}
    sys.path = [p for p in sys.path if os.path.abspath(p or ".") != HERE]
    workdir = os.getcwd()

    def done():
        if not real:
            result["stubbed"] = sorted({m.split(".")[0] for m in stubs.STUBBED if not m.startswith("tts_webui_extension")})
            result["stubbed"] += sorted(m for m in stubs.STUBBED if m.startswith("tts_webui_extension"))
        result["files"] = snapshot(workdir)
        with open(result_path, "w") as f:
            json.dump(result, f, indent=1)

    spec = load_spec(spec_path)
    stubs = None
    if not real:
        stub_spec = importlib.util.spec_from_file_location("survey_stubs", os.path.join(HERE, "stubs.py"))
        stubs = importlib.util.module_from_spec(stub_spec)
        stub_spec.loader.exec_module(stubs)
        stubs.install(spec.PACKAGE, os.environ["SURVEY_ENGINE_ROOT"], getattr(spec, "EXTRA_STUBS", ()))

    try:
        import gradio as gr

        module = importlib.import_module(spec.MODULE)
        result["import_ok"] = True
    except BaseException:
        result["import_error"] = error_text()
        return done()

    try:
        ctx = Context(spec, module, real)
        if not real and hasattr(spec, "fakes"):
            spec.fakes(ctx)
        with gr.Blocks() as blocks:
            if hasattr(spec, "build"):
                spec.build(ctx)
            else:
                module.extension__tts_generation_webui()
        result["build_ok"] = True
    except BaseException:
        result["build_error"] = error_text()
        return done()

    calls = getattr(spec, "REAL_CALLS", None) if real else None
    for call in calls or spec.CALLS:
        entry = {"ok": False}
        result["calls"][call["name"]] = entry
        try:
            started = time.time()
            if call.get("direct") is not None:
                value = call["direct"](ctx)
                if inspect.isgenerator(value):
                    value = [norm(v) for v in value]
                entry["returned"] = norm(value)
            else:
                entry.update(invoke(blocks, call))
            entry["ok"] = True
            entry["seconds"] = round(time.time() - started, 2)
        except BaseException:
            entry["error"] = error_text()
    done()


if __name__ == "__main__":
    main()
    os._exit(0)  # engines may leave server or worker threads behind
