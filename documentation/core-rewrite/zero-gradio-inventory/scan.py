"""Static scan of the fetched engine sources: which Gradio names, events and options each one uses."""
import ast, json, os, re, sys, collections

HERE = os.path.dirname(os.path.abspath(__file__))
ENG = os.environ.get("INVENTORY_DIR") or os.path.join(HERE, "_engines")

# What the shim has today (tts_webui/zero_gradio/shim/gradio/__init__.py) and what the renderer draws.
SHIM = {"Markdown", "HTML", "Textbox", "Number", "Checkbox", "Dropdown", "Radio", "Slider", "Audio", "JSON",
        "Button", "Row", "Column", "Group", "Accordion", "Tab", "Tabs", "Info", "Warning", "Error", "Progress",
        "update", "Blocks"}
RENDERER = {"Row", "Column", "Group", "Accordion", "Markdown", "Textbox", "Number", "Slider", "Checkbox", "Dropdown",
            "Radio", "Button", "Audio", "JSON"}  # + form (a wrapper); HTML, Tab, Tabs are not drawn
SHIM_EVENTS = {"click", "change", "input", "submit", "select", "blur", "focus", "upload", "then", "success"}
NOT_COMPONENTS = {"Info", "Warning", "Error", "Progress", "update", "skip", "on", "State", "Blocks", "Interface",
                  "themes", "Request", "SelectData", "EventData", "Timer", "TabbedInterface", "Server"}
EVENT_METHODS = {"click", "change", "input", "submit", "select", "blur", "focus", "upload", "then", "success",
                 "load", "stream", "clear", "key_up", "key_down", "release", "edit", "play", "pause", "stop",
                 "end", "start_recording", "stop_recording", "apply", "delete", "download", "like", "retry",
                 "undo", "double_click", "tick", "expand", "collapse", "copy", "failure", "unload", "render",
                 "attach", "queue", "launch"}
EVENT_KW = {"show_progress", "js", "queue", "concurrency_limit", "concurrency_id", "trigger_mode", "every",
            "scroll_to_output", "preprocess", "postprocess", "batch", "max_batch_size", "cancels", "show_api",
            "time_limit", "stream_every", "show_progress_on", "api_visibility", "api_description"}


def gradio_aliases(tree):
    al, names = set(), set()
    for n in ast.walk(tree):
        if isinstance(n, ast.Import):
            for a in n.names:
                if a.name == "gradio": al.add(a.asname or "gradio")
        elif isinstance(n, ast.ImportFrom) and n.module and n.module.split(".")[0] == "gradio":
            for a in n.names: names.add(a.asname or a.name)
    return al, names


def scan_file(path):
    src = open(path, encoding="utf-8", errors="replace").read()
    try: tree = ast.parse(src)
    except SyntaxError as e: return {"error": str(e)}
    al, from_names = gradio_aliases(tree)
    other = sorted({n.module for n in ast.walk(tree) if isinstance(n, ast.ImportFrom) and n.module
                    and n.module.startswith("gradio_")} |
                   {a.name for n in ast.walk(tree) if isinstance(n, ast.Import) for a in n.names
                    if a.name.startswith("gradio_")})
    if not al and not from_names and not other: return None
    attrs = collections.Counter()
    for n in ast.walk(tree):
        if isinstance(n, ast.Attribute) and isinstance(n.value, ast.Name) and n.value.id in al:
            attrs[n.attr] += 1
        elif isinstance(n, ast.Attribute) and isinstance(n.value, ast.Attribute) and isinstance(n.value.value, ast.Name) \
                and n.value.value.id in al:  # gr.themes.X
            attrs[n.value.attr + "." + n.attr] += 0
    for nm in from_names: attrs[nm] += src.count(nm)
    # event methods and their keywords
    ev, kws = collections.Counter(), collections.Counter()
    handlers = set()
    for n in ast.walk(tree):
        if isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute) and n.func.attr in EVENT_METHODS:
            ev[n.func.attr] += 1
            for k in n.keywords:
                if k.arg in EVENT_KW: kws[k.arg] += 1
            fn = None
            if n.args: fn = n.args[0]
            for k in n.keywords:
                if k.arg == "fn": fn = k.value
            if isinstance(fn, ast.Name): handlers.add(fn.id)
    # handlers that are generators
    gens = set()
    for n in ast.walk(tree):
        if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef)) and n.name in handlers:
            if any(isinstance(m, (ast.Yield, ast.YieldFrom)) for m in ast.walk(n)): gens.add(n.name)
    # component kwargs worth knowing
    ckw = collections.Counter()
    for n in ast.walk(tree):
        if isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute) and isinstance(n.func.value, ast.Name) \
                and n.func.value.id in al and n.func.attr not in NOT_COMPONENTS:
            for k in n.keywords:
                if k.arg in {"type", "sources", "streaming", "format", "show_download_button", "interactive",
                             "visible", "elem_id", "elem_classes", "scale", "min_width", "lines", "max_lines",
                             "autoplay", "waveform_options", "file_types", "file_count", "multiselect",
                             "allow_custom_value", "filterable", "buttons", "variant", "size", "open", "equal_height"}:
                    ckw[f"{n.func.attr}.{k.arg}"] += 1
    return {"attrs": dict(attrs), "events": dict(ev), "event_kw": dict(kws), "generators": sorted(gens),
            "other_gradio": other, "lines": src.count("\n") + 1, "has_queue_launch": bool(re.search(r"\.(queue|launch)\(", src)),
            "ckw": dict(ckw)}


result = {}
for pkg in sorted(os.listdir(ENG)):
    root = os.path.join(ENG, pkg)
    if not os.path.isdir(root): continue
    files = {}
    for dp, _, fs in os.walk(root):
        for f in fs:
            if f.endswith(".py"):
                r = scan_file(os.path.join(dp, f))
                if r: files[os.path.relpath(os.path.join(dp, f), root).replace("\\", "/")] = r
    result[pkg] = files
json.dump(result, open(os.path.join(HERE, "scan.json"), "w"), indent=1)

# ---- per-engine summary
rows = []
tot_comp = collections.Counter(); tot_ev = collections.Counter(); tot_kw = collections.Counter(); tot_other = collections.Counter()
for pkg, files in result.items():
    comp, ev, kw, gens, other = collections.Counter(), collections.Counter(), collections.Counter(), set(), set()
    errs = [f for f, r in files.items() if "error" in r]
    for f, r in files.items():
        if "error" in r: continue
        for a, n in r["attrs"].items(): comp[a] += n
        for a, n in r["events"].items(): ev[a] += n
        for a, n in r["event_kw"].items(): kw[a] += n
        gens |= set(r["generators"]); other |= set(r["other_gradio"])
    short = pkg.replace("tts_webui_extension.", "")
    miss_shim = sorted(a for a in comp if "." not in a and a not in SHIM)
    miss_rend = sorted(a for a in comp if a in SHIM and a not in RENDERER and a not in NOT_COMPONENTS and a != "Blocks")
    miss_ev = sorted(e for e in ev if e not in SHIM_EVENTS)
    rows.append((short, len(files), miss_shim, miss_rend, miss_ev, sorted(kw), sorted(gens), sorted(other), errs))
    for a in comp: tot_comp[a] += 1
    for a in ev: tot_ev[a] += 1
    for a in kw: tot_kw[a] += 1
    for a in other: tot_other[a] += 1

print("ENGINES with gradio code:", sum(1 for r in rows if r[1]), "of", len(rows))
print("\n== per engine: files | names the SHIM lacks | in shim but not drawn | events the shim lacks | event kwargs | generator handlers | other gradio_ pkgs")
for r in rows:
    print(f"{r[0]:16} f={r[1]:2} shim-lacks={r[2]} not-drawn={r[3]} ev-lacks={r[4]} kw={r[5]} gen={len(r[6])} other={r[7]} parse-errors={r[8]}")
print("\n== engines using each gradio name (all):")
for a, n in sorted(tot_comp.items(), key=lambda kv: -kv[1]): print(f"  {a:28} {n:3}  {'shim' if a in SHIM else 'NO SHIM':8} {'drawn' if a in RENDERER else ''}")
print("\n== engines using each event method:")
for a, n in sorted(tot_ev.items(), key=lambda kv: -kv[1]): print(f"  {a:16} {n:3} {'shim' if a in SHIM_EVENTS else 'NO SHIM'}")
print("\n== engines using each event kwarg:")
for a, n in sorted(tot_kw.items(), key=lambda kv: -kv[1]): print(f"  {a:20} {n:3}")
print("\n== other gradio_* packages:", dict(tot_other))
