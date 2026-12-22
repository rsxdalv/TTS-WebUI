import json, collections, sys
# usage: python -I report.py scan.json
SHIM = {"Markdown","HTML","Textbox","Number","Checkbox","Dropdown","Radio","Slider","Audio","File","JSON","Button","Row","Column","Group","Accordion","Tab","TabItem","Tabs","Blocks","Info","Warning","Error","Progress","update"}
RENDERER = {"Row","Column","Group","Accordion","Tabs","Tab","TabItem","Markdown","Textbox","Number","Slider","Checkbox","Dropdown","Radio","Button","Audio","File","JSON","HTML","Gallery"}
NONC = {"Info","Warning","Error","Progress","update","skip","on","State","Blocks","Interface","themes","Request","SelectData","EventData","Timer","TabbedInterface","Server","render","LikeData","Examples","Event"}
SHIM_EV = {"click","change","input","submit","select","blur","focus","upload","then","success"}
d = json.load(open(sys.argv[1] if len(sys.argv) > 1 else 'scan.json'))
usesg = {p:v for p,v in d.items() if v["files"]}
print("repos", len(d), "with gradio", len(usesg), "with bundled ui/page.json", sum(v["bundled_ui"] for v in d.values()))
names, evs, evkw, flags, ckw = [collections.Counter() for _ in range(5)]
mism = []; gens=[]; kinds=collections.Counter(); customs=collections.Counter()
for p,v in usesg.items():
    seen=[set() for _ in range(5)]
    for f,x in v["files"].items():
        if "error" in x: print("PARSE ERROR", p, f, x["error"]); continue
        for k in x["names"]: seen[0].add(k)
        for k in x["events"]: seen[1].add(k)
        for k in x["evkw"]: seen[2].add(k)
        for k in x["flags"]: seen[3].add(k)
        for k in x["ckw"]: seen[4].add(k)
        for c in x["customs"]: customs[c]+=1
        for h in x["handlers"]:
            kinds[h["kind"].split(":")[0]]+=1
            if h["kind"]=="def":
                if h.get("gen"): gens.append((p,f,h["fn"]))
                if h["inputs"] is not None and not h["varargs"] and (h["inputs"]>h["params"] or h["inputs"]<h["required"]):
                    mism.append(("INPUT-ARITY",p.split(".",1)[1],f,h["line"],h["fn"],f'inputs={h["inputs"]} params={h["params"]} required={h["required"]}'))
                if h["outputs"] is not None and h["outputs"]>1 and h["rets"] and not h.get("gen") and any(r not in (h["outputs"],) and r!=0 for r in h["rets"]):
                    mism.append(("OUTPUT-ARITY",p.split(".",1)[1],f,h["line"],h["fn"],f'outputs={h["outputs"]} returns={h["rets"]}'))
    for c,s in zip((names,evs,evkw,flags,ckw),seen):
        for k in s: c[k]+=1
print("\n== gradio names (repos using; S=shim, R=renderer)")
for k,n in sorted(names.items(), key=lambda kv: (-kv[1], kv[0])):
    tag = ("S" if k in SHIM else "-")+("R" if k in RENDERER else "-") if k not in NONC or k in SHIM else "--"
    print(f"  {k:22}{n:3} {tag}")
print("\n== events"); [print(f"  {k:16}{n:3} {'shim' if k in SHIM_EV else 'NO SHIM'}") for k,n in sorted(evs.items(), key=lambda kv: (-kv[1], kv[0]))]
print("\n== event kwargs"); [print(f"  {k:20}{n:3}") for k,n in sorted(evkw.items(), key=lambda kv: (-kv[1], kv[0]))]
print("\n== flags"); [print(f"  {k:20}{n:3}") for k,n in sorted(flags.items(), key=lambda kv: (-kv[1], kv[0]))]
print("\n== handler kinds", dict(kinds)); print("generators:", len(gens)); [print("  ",g) for g in gens]
print("\n== custom gradio_* packages", dict(customs))
print("\n== most-used component kwargs"); [print(f"  {k:30}{n:3}") for k,n in sorted(ckw.items(), key=lambda kv: (-kv[1], kv[0]))[:60]]
print("\n== arity mismatches (static)", len(mism)); [print(" ", m) for m in mism]
print("\n== repos without gradio files:", [p.replace("tts_webui_extension.","") for p,v in d.items() if not v["files"]])
print("== has_entry false (gradio but no extension__tts_generation_webui):", [p.replace("tts_webui_extension.","") for p,v in usesg.items() if not v["has_entry"]])
