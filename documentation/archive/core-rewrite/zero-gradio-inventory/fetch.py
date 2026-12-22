"""Fetch the .py files of every native engine of extensions.json (read-only, public repos)."""
import json, os, re, subprocess, sys, urllib.request, concurrent.futures as cf

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", ".."))
OUT = os.environ.get("INVENTORY_DIR") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "_engines")
d = json.load(open(os.path.join(ROOT, "extensions.json"), encoding="utf-8"))
items = []
def walk(x):
    if isinstance(x, dict):
        if "package_name" in x: items.append(x)
        else:
            for y in x.values(): walk(y)
    elif isinstance(x, list):
        for y in x: walk(y)
walk(d)
nat = [e for e in items if e.get("proxy") == "native"]

def repo_of(e):
    for s in (e.get("requirements") or "", e.get("extension_website") or ""):
        m = re.search(r"github\.com/([^/\s@#]+)/([^/\s@#]+)", s)
        if m: return m.group(1), re.sub(r"\.git$", "", m.group(2))
    return None

def gh(path):
    r = subprocess.run(["gh", "api", path], capture_output=True, text=True, encoding="utf-8")
    if r.returncode: raise RuntimeError(r.stderr.strip()[:200])
    return json.loads(r.stdout)

def raw(owner, repo, ref, path):
    u = f"https://raw.githubusercontent.com/{owner}/{repo}/{ref}/{path}"
    with urllib.request.urlopen(u, timeout=30) as f:
        return f.read()

def one(e):
    pkg = e["package_name"]; r = repo_of(e)
    if not r: return pkg, "no repo", 0
    owner, repo = r
    try:
        meta = gh(f"repos/{owner}/{repo}")
        ref = meta["default_branch"]
        tree = gh(f"repos/{owner}/{repo}/git/trees/{ref}?recursive=1")
        files = [t["path"] for t in tree["tree"] if t["type"] == "blob" and t["path"].endswith(".py")
                 and not re.search(r"(^|/)(tests?|examples?|docs?)/", t["path"]) and t.get("size", 0) < 400_000]
        n = 0
        for p in files:
            dest = os.path.join(OUT, pkg, *p.split("/"))
            os.makedirs(os.path.dirname(dest), exist_ok=True)
            with open(dest, "wb") as f: f.write(raw(owner, repo, ref, p))
            n += 1
        with open(os.path.join(OUT, pkg, "_repo.txt"), "w") as f: f.write(f"{owner}/{repo}@{ref} pushed={meta.get('pushed_at')}\n")
        return pkg, f"{owner}/{repo}@{ref}", n
    except Exception as ex:
        return pkg, f"ERROR {ex}", 0

os.makedirs(OUT, exist_ok=True)
with cf.ThreadPoolExecutor(6) as ex:
    for pkg, what, n in ex.map(one, nat):
        print(f"{pkg:48} {n:4}  {what}", flush=True)
