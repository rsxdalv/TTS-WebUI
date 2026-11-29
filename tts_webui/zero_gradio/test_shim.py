"""unittest for the gradio shim (what the "shim" engine variant runs instead of Gradio).

Run from the repo root:
    python -m unittest tts_webui.zero_gradio.test_shim

The shim is named `gradio` on purpose, so each case runs in a child python with the shim folder first on the
path and a small fake extension (below) next to it. That is also how the Go core starts the variant.
"""

import json
import os
import subprocess
import sys
import tempfile
import textwrap
import unittest
from pathlib import Path

SHIM = str(Path(__file__).parent / "shim")

FAKE_EXTENSION = """
import gradio as gr

def extension__tts_generation_webui():
    gr.Markdown("# Fake")
    with gr.Row():
        with gr.Column():
            name = gr.Textbox(label="Name", lines=1)
            voice = gr.Dropdown([("Heart", "af_heart"), ("Bella", "af_bella")], value="af_heart", label="Voice")
            speed = gr.Slider(minimum=0.5, maximum=2, value=1, step=0.1, label="Speed")
            go = gr.Button("Go", variant="primary")
        with gr.Column():
            out = gr.Textbox(label="Out", interactive=False)
            audio = gr.Audio(label="Audio")
            hidden = gr.JSON(visible=False)
    busy = gr.Button("Busy")

    def greet(n, v, s, progress=gr.Progress()):
        progress(0.5, desc="halfway")
        gr.Info("hello " + n)
        return {"out": f"{n}/{v}/{s}", "tone": (8000, __import__("numpy").zeros(800, dtype="float32"))}

    def unmap(result):
        return {out: result["out"], audio: result["tone"], hidden: {"ok": True}}

    def step(n, v, s):
        return unmap(greet(n, v, s))

    go.click(fn=step, inputs=[name, voice, speed], outputs=[out, audio, hidden], api_name="greet")
    busy.click(fn=lambda: gr.Button(value="Working...", interactive=False), outputs=[busy]).then(
        fn=lambda: None, api_name="after"
    ).then(fn=lambda: gr.Button(value="Busy", interactive=True), outputs=[busy])
    return {"package_name": "fake"}
"""

PRELUDE = """
import importlib, json, sys
import gradio as gr
mod = importlib.import_module("fake_ext.main")
with gr.Blocks() as blocks:
    mod.extension__tts_generation_webui()
cfg = blocks.config()
dep = lambda api: next(d for d in blocks.dependencies if d["api_name"] == api)
"""


def run_shim(code: str) -> dict:
    """Run `code` (after PRELUDE) in a child python under the shim; its last print is JSON."""
    with tempfile.TemporaryDirectory() as tmp:
        pkg = Path(tmp) / "fake_ext"
        pkg.mkdir()
        (pkg / "__init__.py").write_text("")
        (pkg / "main.py").write_text(FAKE_EXTENSION)
        env = dict(
            os.environ,
            PYTHONPATH=os.pathsep.join([SHIM, tmp]),
            PYTHONIOENCODING="utf-8",
        )
        r = subprocess.run(
            [sys.executable, "-c", PRELUDE + textwrap.dedent(code)],
            capture_output=True,
            text=True,
            env=env,
            timeout=60,
        )
        if r.returncode != 0:
            raise AssertionError(r.stderr)
        return json.loads(r.stdout.strip().splitlines()[-1])


def has_numpy() -> bool:
    try:
        import numpy  # noqa: F401

        return True
    except ImportError:
        return False


class ShimConfig(unittest.TestCase):
    def test_config_has_the_shape_a_renderer_reads(self):
        out = run_shim(
            """
            print(json.dumps({"cfg": cfg}))
            """
        )["cfg"]
        types = [c["type"] for c in out["components"]]
        self.assertEqual(types[:3], ["markdown", "row", "column"])
        self.assertIn("dropdown", types)
        # choices are [label, value] pairs, as Gradio's /config has them
        dd = next(c for c in out["components"] if c["type"] == "dropdown")
        self.assertEqual(
            dd["props"]["choices"], [["Heart", "af_heart"], ["Bella", "af_bella"]]
        )
        # the layout nests like the with-blocks
        row = out["layout"]["children"][1]
        self.assertEqual(len(row["children"]), 2)
        # events: ids of inputs and outputs, api names, then-chain
        names = [d["api_name"] for d in out["dependencies"]]
        self.assertEqual(names, ["greet", "lambda", "after", "lambda_1"])
        chain = out["dependencies"]
        self.assertIsNone(chain[1]["trigger_after"])
        self.assertEqual(chain[2]["trigger_after"], chain[1]["id"])
        self.assertEqual(chain[3]["trigger_after"], chain[2]["id"])

    def test_markdown_value_is_dedented_like_gradios(self):
        out = run_shim(
            '''
            with gr.Blocks() as b2:
                gr.Markdown("""
                    # Title

                    text [link](http://x)
                """)
            print(json.dumps({"v": b2.config()["components"][0]["props"]["value"]}))
            '''
        )
        self.assertEqual(out["v"], "# Title\n\ntext [link](http://x)")

    def test_tabs_are_tabs_and_tabitems_like_gradios_config(self):
        out = run_shim(
            """
            with gr.Blocks() as b3:
                with gr.Tabs(selected="two"):
                    with gr.Tab("One"):
                        gr.Textbox(label="a")
                    with gr.TabItem("Two", id="two", visible=True):
                        gr.Textbox(label="b")
            c = b3.config()
            kinds = {x["id"]: x["type"] for x in c["components"]}
            tabs = c["layout"]["children"][0]
            print(json.dumps({
                "kinds": [kinds[tabs["id"]]] + [kinds[t["id"]] for t in tabs["children"]],
                "labels": [next(x for x in c["components"] if x["id"] == t["id"])["props"]["label"] for t in tabs["children"]],
                "selected": next(x for x in c["components"] if x["id"] == tabs["id"])["props"]["selected"],
                "inner": [len(t["children"]) for t in tabs["children"]],
            }))
            """
        )
        # Gradio 5 calls gr.Tab "tabitem" in /config, and gr.TabItem is the same class
        self.assertEqual(out["kinds"], ["tabs", "tabitem", "tabitem"])
        self.assertEqual(out["labels"], ["One", "Two"])
        self.assertEqual(out["selected"], "two")
        self.assertEqual(out["inner"], [1, 1])

    def test_something_the_shim_lacks_is_named(self):
        out = run_shim(
            """
            try:
                gr.Gallery()
                print(json.dumps({"err": ""}))
            except AttributeError as e:
                print(json.dumps({"err": str(e)}))
            """
        )
        self.assertIn("Gallery", out["err"])
        self.assertIn("shim", out["err"])


@unittest.skipUnless(has_numpy(), "numpy is needed for the audio output")
class ShimCalls(unittest.TestCase):
    def test_a_call_maps_outputs_and_turns_audio_into_a_file_reference(self):
        out = run_shim(
            """
            events = []
            gr._events.set(events.append)
            seen = {}
            gr.audio_sink = lambda data, name: seen.update(bytes=len(data), name=name) or {"url": "/f/" + name}
            d = dep("greet")
            result = gr.run_dependency(blocks, d["id"], ["Rob", "af_bella", 1.5])
            print(json.dumps({"result": result, "events": events, "seen": seen, "outputs": len(d["outputs"])}))
            """
        )
        text, audio, hidden = out["result"]
        self.assertEqual(text, "Rob/af_bella/1.5")
        self.assertEqual(audio, {"url": "/f/audio.wav"})
        self.assertEqual(hidden, {"ok": True})
        # 800 samples of 16 bit PCM and a 44 byte header
        self.assertEqual(out["seen"]["bytes"], 44 + 1600)
        kinds = [e["type"] for e in out["events"]]
        self.assertEqual(kinds, ["progress", "info"])
        self.assertEqual(out["events"][0]["fraction"], 0.5)
        self.assertEqual(out["events"][1]["message"], "hello Rob")

    def test_a_handler_that_returns_a_component_is_an_update_of_its_props(self):
        out = run_shim(
            """
            first = gr.run_dependency(blocks, dep("lambda")["id"], [])
            last = gr.run_dependency(blocks, dep("lambda_1")["id"], [])
            print(json.dumps({"first": first, "last": last}))
            """
        )
        self.assertEqual(
            out["first"],
            [{"__type__": "update", "value": "Working...", "interactive": False}],
        )
        self.assertEqual(
            out["last"], [{"__type__": "update", "value": "Busy", "interactive": True}]
        )


if __name__ == "__main__":
    unittest.main()
