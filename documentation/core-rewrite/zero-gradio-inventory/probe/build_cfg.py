"""Build an extension's tab under whichever `gradio` is first on the path; print its config as JSON. No handler is run."""
import sys, json, importlib, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault("TTS_WEBUI_DECORATORS", json.dumps({"outer": {"extensions": []}, "inner": {"extensions": []}}))
import gradio as gr, stubs; stubs.install()
pkg, out = sys.argv[1], sys.argv[2]
m = importlib.import_module(f"{pkg}.main")
fn = getattr(m, "extension__tts_generation_webui")
with gr.Blocks() as b:
    fn()
cfg = b.get_config_file() if hasattr(b, "get_config_file") else b.config()
json.dump(cfg, open(out, "w"), default=str, indent=1)
print(gr.__version__, len(cfg["components"]), "components", len(cfg["dependencies"]), "deps")
