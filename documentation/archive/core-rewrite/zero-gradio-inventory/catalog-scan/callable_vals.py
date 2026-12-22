import ast, os, sys, json
root = sys.argv[1]; hits = []
for pkg in sorted(os.listdir(root)):
    for dp, dn, fs in os.walk(os.path.join(root, pkg)):
        dn[:] = [d for d in dn if d not in (".git", "tests", "examples", "node_modules")]
        for f in fs:
            if not f.endswith(".py"): continue
            p = os.path.join(dp, f)
            try: t = ast.parse(open(p, encoding="utf-8", errors="replace").read())
            except SyntaxError: continue
            defs = {n.name for n in ast.walk(t) if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef))}
            for n in ast.walk(t):
                if isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute) and isinstance(n.func.value, ast.Name) and n.func.value.id in ("gr", "gradio"):
                    for k in n.keywords:
                        if k.arg in ("value", "choices", "label", "visible", "interactive") and (isinstance(k.value, ast.Lambda) or (isinstance(k.value, ast.Name) and k.value.id in defs)):
                            hits.append((pkg.replace("tts_webui_extension.", ""), os.path.relpath(p, os.path.join(root, pkg)).split("/")[-1], n.lineno, f"gr.{n.func.attr}({k.arg}=<callable>)"))
                        if k.arg in ("every",): hits.append((pkg, f, n.lineno, f"gr.{n.func.attr}(every=)"))
for h in hits: print(h)
print(len(hits), "callable-valued props")
