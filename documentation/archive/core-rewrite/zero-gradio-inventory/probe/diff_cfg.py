import json, sys, collections
r = json.load(open(sys.argv[1])); s = json.load(open(sys.argv[2]))
def comps(c): return {x["id"]: x for x in c["components"]}
rc, sc = comps(r), comps(s)
print("types real :", dict(collections.Counter(x["type"] for x in rc.values())))
print("types shim :", dict(collections.Counter(x["type"] for x in sc.values())))
def deps(c, cm):
    out = []
    for d in c["dependencies"]:
        out.append((d.get("api_name"), [(cm[t[0]]["type"]+":"+str(cm[t[0]]["props"].get("label") or cm[t[0]]["props"].get("value"))[:20] if t[0] in cm else "none")+"/"+str(t[1]) for t in d["targets"]],
                    len(d["inputs"]), len(d["outputs"]), d.get("trigger_after"), d.get("trigger_only_on_success")))
    return out
print("REAL deps"); [print(" ", x) for x in deps(r, rc)]
print("SHIM deps"); [print(" ", x) for x in deps(s, sc)]
# prop-level diff on matched comps by (type,label)
def key(x): return (x["type"], x["props"].get("label"), str(x["props"].get("value"))[:30] if x["type"] in ("markdown","button") else None)
rk = collections.defaultdict(list); sk = collections.defaultdict(list)
for x in rc.values():
    if x["type"]!="form": rk[key(x)].append(x)
for x in sc.values(): sk[key(x)].append(x)
print("only real:", [k for k in rk if k not in sk]); print("only shim:", [k for k in sk if k not in rk])
n=0
for k in rk:
    if k in sk:
        a, b = rk[k][0]["props"], sk[k][0]["props"]
        for p in sorted(set(a)|set(b)):
            if p in a and p in b and a[p]!=b[p]: print("DIFF", k, p, repr(a[p])[:60], "!=", repr(b[p])[:60]); n+=1
print(n, "prop value diffs;", "props only in real (keys):", sorted({p for k in rk if k in sk for p in rk[k][0]['props'] if p not in sk[k][0]['props']}))
