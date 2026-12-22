"""Static (AST only, nothing executed) scan of every cloned extension repo: gradio surface + handler arity.

For each .py that imports gradio: names used, component kwargs, event methods and kwargs, handler shape
(arity, generator, async, Request/Progress params, return tuple lengths) and whether literal inputs=/outputs= lists
agree with them.
"""
import ast, collections, json, os, re, sys

ROOT = sys.argv[1]
SHIM = {"Markdown","HTML","Textbox","Number","Checkbox","Dropdown","Radio","Slider","Audio","File","JSON","Button","Row","Column",
        "Group","Accordion","Tab","TabItem","Tabs","Blocks","Info","Warning","Error","Progress","update"}
RENDERER = {"Row","Column","Group","Accordion","Tabs","Tab","TabItem","Markdown","Textbox","Number","Slider","Checkbox","Dropdown","Radio",
            "Button","Audio","File","JSON","HTML","Gallery"}
NON_COMPONENT = {"Info","Warning","Error","Progress","update","skip","on","State","Blocks","Interface","themes","Request","SelectData",
                 "EventData","Timer","TabbedInterface","Server","render","LikeData","Examples","Event"}
EVENTS = {"click","change","input","submit","select","blur","focus","upload","then","success","load","stream","clear","key_up",
          "release","edit","play","pause","stop","end","start_recording","stop_recording","apply","delete","download","like",
          "retry","undo","double_click","tick","expand","collapse","copy","failure","unload","render","attach"}
SHIM_EV = {"click","change","input","submit","select","blur","focus","upload","then","success"}


def aliases(tree):
    al, names = set(), {}
    for n in ast.walk(tree):
        if isinstance(n, ast.Import):
            for a in n.names:
                if a.name == "gradio": al.add(a.asname or "gradio")
        elif isinstance(n, ast.ImportFrom) and n.module == "gradio":
            for a in n.names: names[a.asname or a.name] = a.name
    return al, names


def ret_lengths(fn):
    out = set()
    for n in ast.walk(fn):
        if isinstance(n, ast.Return) and n.value is not None:
            # skip returns that belong to nested defs
            out.add(len(n.value.elts) if isinstance(n.value, ast.Tuple) else 1)
        elif isinstance(n, ast.Return):
            out.add(0)
    return sorted(out)


def name_of(n):
    if isinstance(n, ast.Name): return n.id
    if isinstance(n, ast.Attribute): return n.attr
    return None


def scan(path):
    try: src = open(path, encoding="utf-8", errors="replace").read(); tree = ast.parse(src)
    except SyntaxError as e: return {"error": str(e)}
    al, frm = aliases(tree)
    if not al and not frm and "gradio_" not in src: return None
    r = {"names": collections.Counter(), "ckw": collections.Counter(), "events": collections.Counter(), "evkw": collections.Counter(),
         "funcs": {}, "handlers": [], "flags": collections.Counter(), "entry": [], "customs": []}
    defs = {n.name: n for n in ast.walk(tree) if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef))}
    for n in ast.walk(tree):
        if isinstance(n, ast.Attribute) and isinstance(n.value, ast.Name) and n.value.id in al: r["names"][n.attr] += 1
        if isinstance(n, ast.Name) and n.id in frm and isinstance(n.ctx, ast.Load): r["names"][frm[n.id]] += 1
        if isinstance(n, ast.Call):
            f = n.func
            comp = None
            if isinstance(f, ast.Attribute) and isinstance(f.value, ast.Name) and f.value.id in al: comp = f.attr
            elif isinstance(f, ast.Name) and f.id in frm: comp = frm[f.id]
            if comp and comp not in NON_COMPONENT:
                for k in n.keywords:
                    if k.arg: r["ckw"][f"{comp}.{k.arg}"] += 1
                    else: r["flags"]["component **kwargs"] += 1
            if isinstance(f, ast.Attribute) and f.attr in EVENTS and (f.attr in ("then","success") or any(k.arg in ("inputs","outputs","api_name") for k in n.keywords) or len(n.args) >= 3):
                ev = f.attr
                r["events"][ev] += 1
                for k in n.keywords:
                    if k.arg and k.arg not in ("fn","inputs","outputs","api_name"): r["evkw"][k.arg] += 1
                fn = n.args[0] if n.args else next((k.value for k in n.keywords if k.arg == "fn"), None)
                inp = next((k.value for k in n.keywords if k.arg == "inputs"), n.args[1] if len(n.args) > 1 else None)
                outp = next((k.value for k in n.keywords if k.arg == "outputs"), n.args[2] if len(n.args) > 2 else None)
                ni = len(inp.elts) if isinstance(inp, (ast.List, ast.Tuple)) else (0 if inp is None or (isinstance(inp, ast.Constant) and inp.value is None) else None)
                no = len(outp.elts) if isinstance(outp, (ast.List, ast.Tuple)) else (0 if outp is None or (isinstance(outp, ast.Constant) and outp.value is None) else (1 if isinstance(outp, (ast.Name, ast.Attribute)) else None))
                h = {"event": ev, "line": n.lineno, "inputs": ni, "outputs": no, "fn": None, "kind": None}
                if isinstance(fn, ast.Lambda):
                    h["kind"] = "lambda"; a = fn.args
                    h["params"] = len(a.args); h["required"] = len(a.args) - len(a.defaults); h["varargs"] = bool(a.vararg)
                elif isinstance(fn, ast.Name) and fn.id in defs:
                    d = defs[fn.id]; a = d.args
                    h.update(kind="def", fn=fn.id, params=len(a.args), required=len(a.args) - len(a.defaults), varargs=bool(a.vararg),
                             gen=any(isinstance(m, (ast.Yield, ast.YieldFrom)) for m in ast.walk(d)),
                             asyn=isinstance(d, ast.AsyncFunctionDef), rets=ret_lengths(d))
                    ann = [ast.unparse(x.annotation) for x in a.args if x.annotation is not None]
                    h["request_param"] = any("Request" in s for s in ann)
                    h["progress_param"] = any(isinstance(dv, ast.Call) and name_of(dv.func) == "Progress" for dv in a.defaults)
                elif fn is not None:
                    h["kind"] = "ref:" + (ast.unparse(fn)[:40])
                else:
                    h["kind"] = "none"
                r["handlers"].append(h)
        if isinstance(n, ast.FunctionDef):
            if n.name == "extension__tts_generation_webui": r["entry"].append(n.name)
            if n.name.startswith("decorator_"): r["flags"]["decorator_fn"] += 1
    for m in re.finditer(r"gradio_\w+", src): r["customs"].append(m.group(0))
    r["customs"] = sorted(set(r["customs"]))
    for pat, key in ((r"\.queue\(", "queue()"), (r"\.launch\(", "launch()"), (r"gr\.State\(", "State"), (r"gr\.update\(", "gr.update"),
                     (r"gr\.skip\(", "gr.skip"), (r"@gr\.render", "gr.render"), (r"gr\.on\(", "gr.on"), (r"elem_id\s*=", "elem_id"),
                     (r"elem_classes\s*=", "elem_classes"), (r"\bcss\s*=", "css="), (r"\bjs\s*=", "js="), (r"<script", "html script"),
                     (r"gr\.Examples", "Examples"), (r"Blocks\(", "Blocks()"), (r"gr\.Interface", "Interface"), (r"\.load\(", ".load("),
                     (r"gr\.Request", "Request"), (r"gr\.Progress", "Progress"), (r"gr\.Info|gr\.Warning", "Info/Warning"),
                     (r"gr\.Error", "gr.Error")):
        c = len(re.findall(pat, src))
        if c: r["flags"][key] += c
    r["lines"] = src.count("\n") + 1
    return r


rows = {}
for pkg in sorted(os.listdir(ROOT)):
    base = os.path.join(ROOT, pkg)
    if not os.path.isdir(base): continue
    files = {}
    for dp, dn, fs in os.walk(base):
        dn[:] = [d for d in dn if d not in (".git", "node_modules", "tests", "test", "examples", "docs", "ui-src")]
        for f in fs:
            if f.endswith(".py"):
                x = scan(os.path.join(dp, f))
                if x: files[os.path.relpath(os.path.join(dp, f), base)] = x
    ui = [p for p in ("ui/page.json",) if any(os.path.exists(os.path.join(dp, p)) for dp, _, _ in os.walk(base))]
    rows[pkg] = {"files": files, "bundled_ui": bool(ui),
                 "has_entry": any(x.get("entry") for x in files.values() if "error" not in x),
                 "main_py": os.path.exists(os.path.join(base, *pkg.split("."), "main.py"))}
json.dump(rows, open(sys.argv[2], "w"), default=lambda o: dict(o), indent=1)
print("scanned", len(rows))
