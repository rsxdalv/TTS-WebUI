"""Second pass: Tab usage (outer wrapper or real nesting), engine imports of tts_webui helpers and the
gradio names those helpers use. Reads the engines fetched by fetch.py and this repo's tts_webui/."""
import ast, collections, json, os, re

HERE = os.path.dirname(os.path.abspath(__file__))
ENG = os.environ.get("INVENTORY_DIR") or os.path.join(HERE, "_engines")
REPO = os.path.abspath(os.path.join(HERE, "..", "..", "..", ".."))
SHIM = {"Markdown", "HTML", "Textbox", "Number", "Checkbox", "Dropdown", "Radio", "Slider", "Audio", "JSON", "Button",
        "Row", "Column", "Group", "Accordion", "Tab", "Tabs", "Info", "Warning", "Error", "Progress", "update", "Blocks"}


def aliases(tree):
    al, names = set(), set()
    for n in ast.walk(tree):
        if isinstance(n, ast.Import):
            for a in n.names:
                if a.name == "gradio": al.add(a.asname or "gradio")
        elif isinstance(n, ast.ImportFrom) and n.module == "gradio":
            for a in n.names: names.add(a.asname or a.name)
    return al, names


def is_gr_call(node, al, names, attr):
    f = node.func if isinstance(node, ast.Call) else None
    if f is None: return False
    if isinstance(f, ast.Attribute) and isinstance(f.value, ast.Name) and f.value.id in al and f.attr == attr: return True
    return isinstance(f, ast.Name) and f.id in names and f.id == attr


# ---- Tab analysis: with gr.Tab(...) as the whole body of a function (wrapper) or nested inside other containers
tabs = {}
for pkg in sorted(os.listdir(ENG)):
    outer = nested = 0; where = []
    for dp, _, fs in os.walk(os.path.join(ENG, pkg)):
        for f in fs:
            if not f.endswith(".py"): continue
            try: tree = ast.parse(open(os.path.join(dp, f), encoding="utf-8", errors="replace").read())
            except SyntaxError: continue
            al, names = aliases(tree)
            if not al and not names: continue

            def visit(node, depth_in_gr):
                global outer_c, nested_c
                for ch in ast.iter_child_nodes(node):
                    d = depth_in_gr
                    if isinstance(ch, ast.With):
                        for it in ch.items:
                            ce = it.context_expr
                            if isinstance(ce, ast.Call):
                                is_tab = is_gr_call(ce, al, names, "Tab") or is_gr_call(ce, al, names, "TabItem")
                                is_cont = any(is_gr_call(ce, al, names, k) for k in ("Row", "Column", "Group", "Accordion", "Tabs", "Blocks"))
                                if is_tab:
                                    if depth_in_gr == 0: outer_c += 1
                                    else: nested_c += 1
                                    d = depth_in_gr + 1
                                elif is_cont: d = depth_in_gr + 1
                    visit(ch, d)
            outer_c = nested_c = 0
            visit(tree, 0)
            if outer_c or nested_c:
                outer += outer_c; nested += nested_c; where.append(f)
    tabs[pkg.replace("tts_webui_extension.", "")] = (outer, nested)

print("== Tab usage: with gr.Tab as the outermost container (the extension's own tab) | nested under another container (real tabs)")
for k, (o, n) in tabs.items():
    if o or n: print(f"  {k:18} outer={o} nested={n}")
print("  engines with nested tabs:", sum(1 for o, n in tabs.values() if n), " engines with only an outer Tab:", sum(1 for o, n in tabs.values() if o and not n))

# ---- helper modules of this repo that engines import, and the gradio names those helpers use
imports = collections.defaultdict(set)  # module -> engines
for pkg in sorted(os.listdir(ENG)):
    short = pkg.replace("tts_webui_extension.", "")
    for dp, _, fs in os.walk(os.path.join(ENG, pkg)):
        for f in fs:
            if not f.endswith(".py"): continue
            try: tree = ast.parse(open(os.path.join(dp, f), encoding="utf-8", errors="replace").read())
            except SyntaxError: continue
            for n in ast.walk(tree):
                if isinstance(n, ast.ImportFrom) and n.module and n.module.split(".")[0] == "tts_webui" and n.level == 0:
                    imports[n.module].add(short)
                elif isinstance(n, ast.Import):
                    for a in n.names:
                        if a.name.split(".")[0] == "tts_webui": imports[a.name].add(short)


def module_path(mod):
    p = os.path.join(REPO, *mod.split("."))
    if os.path.isfile(p + ".py"): return p + ".py"
    if os.path.isfile(os.path.join(p, "__init__.py")): return os.path.join(p, "__init__.py")
    return None


def gr_names(path):
    try: tree = ast.parse(open(path, encoding="utf-8", errors="replace").read())
    except Exception: return None
    al, names = aliases(tree)
    out = collections.Counter()
    for n in ast.walk(tree):
        if isinstance(n, ast.Attribute) and isinstance(n.value, ast.Name) and n.value.id in al: out[n.attr] += 1
    for nm in names: out[nm] += 1
    # imports of other tts_webui modules (one level of transitive use)
    deps = {n.module for n in ast.walk(tree) if isinstance(n, ast.ImportFrom) and n.module and n.module.startswith("tts_webui") and n.level == 0}
    return out, deps


print("\n== tts_webui modules imported by engines (engine count), and the gradio names each uses (transitive: 2 levels)")
rows = []
for mod, engs in sorted(imports.items(), key=lambda kv: -len(kv[1])):
    path = module_path(mod)
    if not path: rows.append((mod, len(engs), None, None)); continue
    names = collections.Counter(); seen = {path}; todo = [(path, 0)]
    while todo:
        p, d = todo.pop()
        r = gr_names(p)
        if not r: continue
        c, deps = r
        names.update(c)
        if d < 2:
            for dm in deps:
                dp = module_path(dm)
                if dp and dp not in seen: seen.add(dp); todo.append((dp, d + 1))
    rows.append((mod, len(engs), sorted(names), sorted(n for n in names if n not in SHIM)))
for mod, n, names, missing in rows:
    if names is None: print(f"  {mod:60} {n:2}  (not in this repo)")
    elif names: print(f"  {mod:60} {n:2}  gradio: {len(names)} names; shim lacks: {missing or '-'}")
print("\n(modules without gradio use in them or their 2-level imports are not listed)")
json.dump({"tabs": tabs, "imports": {k: sorted(v) for k, v in imports.items()}}, open(os.path.join(HERE, "scan2.json"), "w"), indent=1)
