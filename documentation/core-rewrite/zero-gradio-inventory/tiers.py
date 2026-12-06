import json, os, collections
HERE = os.path.dirname(os.path.abspath(__file__))
scan = json.load(open(os.path.join(HERE, "scan.json")))
GROUPS = [  # (step name, gradio names it covers)
    ("Tab / Tabs / TabItem", {"Tab", "Tabs", "TabItem"}),
    ("Audio as an input (upload / microphone)", {"__audioin__"}),
    ("simple inputs: TextArea, CheckboxGroup, Label, DownloadButton", {"TextArea", "CheckboxGroup", "Label", "DownloadButton"}),
    ("State", {"State"}),
    ("File / Files uploads", {"File", "Files"}),
    ("Image, Gallery", {"Image", "Gallery"}),
    ("Dataframe", {"Dataframe"}),
    ("Examples", {"Examples"}),
    ("HTML (sandboxed iframe)", {"HTML"}),
    ("generator handlers (stream every yield)", {"__gen__"}),
]
IGNORE = {"SelectData", "List", "themes", "themes.Soft"}  # type annotation / theme argument, not a component
SHIM = {"Markdown", "HTML", "Textbox", "Number", "Checkbox", "Dropdown", "Radio", "Slider", "Audio", "JSON", "Button", "Row",
        "Column", "Group", "Accordion", "Tab", "Tabs", "Info", "Warning", "Error", "Progress", "update", "Blocks", "Examples"}
NOTCOMP = {"Info", "Warning", "Error", "Progress", "update", "Blocks", "Row", "Column", "Group", "Accordion", "Markdown", "Textbox",
           "Number", "Checkbox", "Dropdown", "Radio", "Slider", "Button", "Audio", "JSON"}
import ast
ENG = os.environ.get("INVENTORY_DIR") or os.path.join(HERE, "_engines")
def _names(n): return {x.id for x in ast.walk(n) if isinstance(x, ast.Name)}
audio_in = set()
for dp, _, fs in os.walk(ENG):
    for f in fs:
        if not f.endswith(".py"): continue
        try: t = ast.parse(open(os.path.join(dp, f), encoding="utf-8", errors="replace").read())
        except SyntaxError: continue
        eng = os.path.relpath(dp, ENG).split(os.sep)[0].replace("tts_webui_extension.", "")
        a = {tg.id for x in ast.walk(t) if isinstance(x, ast.Assign) and isinstance(x.value, ast.Call)
             and isinstance(x.value.func, ast.Attribute) and x.value.func.attr == "Audio"
             for tg in x.targets if isinstance(tg, ast.Name)}
        u = set()
        for x in ast.walk(t):
            if isinstance(x, ast.Call):
                for k in x.keywords:
                    if k.arg == "inputs": u |= _names(k.value)
        if a & u: audio_in.add(eng)
need = {}
for pkg, files in scan.items():
    s = set()
    for r in files.values():
        if "error" in r: continue
        s |= {a for a in r["attrs"] if a not in IGNORE and a not in NOTCOMP and "." not in a}
        if r["generators"]: s.add("__gen__")
    if pkg.replace("tts_webui_extension.", "") in audio_in: s.add("__audioin__")
    need[pkg.replace("tts_webui_extension.", "")] = s
# only the needs matter: names that are neither supported by the renderer nor the shim
done = set(); covered = set()
print(f"{'step':58} engines fully covered after it (cumulative / new)")
prev = 0
for name, names in GROUPS:
    done |= names
    clean = sorted(k for k, s in need.items() if s <= done)
    new = [k for k in clean if k not in covered]
    covered |= set(clean)
    print(f"{name:58} {len(clean):2} / +{len(new):<2} {new}")
print("\nengines needing nothing beyond what exists today:", sorted(k for k, s in need.items() if not s))
print("\nwhat each engine needs (beyond what exists today):")
for k, s in sorted(need.items()):
    print(f"  {k:18} {sorted(s)}")
cnt = collections.Counter(n for s in need.values() for n in s)
print("\nengines per needed feature:", dict(cnt.most_common()))
