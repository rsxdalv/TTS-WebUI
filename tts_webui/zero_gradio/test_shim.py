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

# a tab with a file input, like Tortoise's tokenizer: the function gets a path (or None)
FILE_EXTENSION = """
import gradio as gr

def extension__tts_generation_webui():
    tok = gr.File(label="Tokenizer", file_types=[".json"], type="filepath")
    many = gr.File(label="Many", file_count="multiple")
    out = gr.Textbox(label="Out")
    go = gr.Button("Go")

    def read(path, paths):
        return "none" if path is None else open(path).read() + "|" + str(len(paths or []))

    go.click(fn=read, inputs=[tok, many], outputs=[out], api_name="read")
    return {"package_name": "fake_files"}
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


def run_shim(code: str, extension: str = FAKE_EXTENSION) -> dict:
    """Run `code` (after PRELUDE) in a child python under the shim; its last print is JSON."""
    with tempfile.TemporaryDirectory() as tmp:
        pkg = Path(tmp) / "fake_ext"
        pkg.mkdir()
        (pkg / "__init__.py").write_text("")
        (pkg / "main.py").write_text(extension)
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

    def test_tab_siblings_outside_tabs_get_a_tabs_wrapper_like_gradios(self):
        out = run_shim(
            """
            with gr.Blocks() as b4:
                with gr.Tab("a"):
                    gr.Markdown("1")
                with gr.Tab("b"):
                    gr.Markdown("2")
                gr.Markdown("between")
                with gr.Tab("c"):
                    gr.Markdown("3")
                with gr.Column():
                    with gr.Tab("d"):
                        gr.Markdown("4")
            c = b4.config()
            kinds = {x["id"]: x["type"] for x in c["components"]}
            def walk(n):
                return [kinds.get(n["id"])] + [walk(k) for k in n.get("children", [])]
            ids = [x["id"] for x in c["components"]]
            print(json.dumps({"tree": walk(c["layout"]), "unique": len(ids) == len(set(ids))}))
            """
        )
        t, m = "tabitem", ["markdown"]
        self.assertEqual(
            out["tree"],
            [
                None,
                ["tabs", [t, m], [t, m]],
                m,
                ["tabs", [t, m]],
                ["column", ["tabs", [t, m]]],
            ],
        )
        self.assertTrue(out["unique"])

    def test_a_callable_object_is_named_by_its_class_in_api_names(self):
        out = run_shim(
            """
            class Pipeline:
                def __call__(self, x):
                    return x
            with gr.Blocks() as b5:
                t = gr.Textbox()
                gr.Button("go").click(Pipeline(), t, t)
            print(json.dumps([d["api_name"] for d in b5.config()["dependencies"]]))
            """
        )
        self.assertEqual(out, ["Pipeline"])

    def test_a_derived_api_name_drops_what_gradio_drops(self):
        out = run_shim(
            """
            def f(x):
                return x
            f.__name__ = "we.ird na-me!"
            with gr.Blocks() as b6:
                t = gr.Textbox()
                gr.Button("x").click(f, t, t)
                gr.Button("y").click(f, t, t, api_name="kept.as-is")
            print(json.dumps([d["api_name"] for d in b6.config()["dependencies"]]))
            """
        )
        self.assertEqual(out, ["weird na-me", "kept.as-is"])

    def test_a_button_has_gradios_default_variant_and_a_positional_label_wins(self):
        out = run_shim(
            """
            with gr.Blocks() as b2:
                plain = gr.Button("Plain")
                stop = gr.Button("Stop", variant="stop")
                both = gr.Button("Interrupt next chunk", value="Interrupt")
            comps = {c["id"]: c["props"] for c in b2.config()["components"]}
            print(json.dumps({"plain": comps[plain._id], "stop": comps[stop._id], "both": comps[both._id], "update": both.as_update()}))
            """
        )
        self.assertEqual(
            out["plain"], {"value": "Plain", "variant": "secondary", "size": "lg"}
        )
        self.assertEqual(out["stop"]["variant"], "stop")
        self.assertEqual(out["both"]["value"], "Interrupt next chunk")
        # a component a handler returns changes only what it passed
        self.assertEqual(
            out["update"], {"__type__": "update", "value": "Interrupt next chunk"}
        )

    def test_a_blocks_inside_a_blocks_is_transparent_like_gradios(self):
        # cosyvoice builds each sub-tab with its own `with gr.Blocks():` inside the outer one
        out = run_shim(
            """
            def inner(n):
                with gr.Blocks():
                    t = gr.Textbox(label=f"in{n}")
                    btn = gr.Button("go")
                    btn.click(lambda x: x, t, t, api_name=f"go{n}")
            with gr.Blocks() as app:
                gr.Markdown("top")
                with gr.Tabs():
                    with gr.Tab("a"):
                        inner(1)
                    with gr.Tab("b"):
                        inner(2)
                gr.Markdown("bottom")
            cfg = app.config()
            types = {c["id"]: (c["type"], c["props"].get("label") or c["props"].get("value")) for c in cfg["components"]}
            def walk(n):
                return [types.get(n["id"])] + [walk(k) for k in n.get("children", [])]
            print(json.dumps({"tree": walk(cfg["layout"]), "api": [d["api_name"] for d in cfg["dependencies"]],
                              "after": gr._current_blocks is None}))
            """
        )
        flat = json.dumps(out["tree"])
        self.assertLess(flat.index('"in1"'), flat.index('"in2"'))
        self.assertLess(flat.index('"in2"'), flat.index('"bottom"'))
        self.assertEqual(out["api"], ["go1", "go2"])
        self.assertTrue(out["after"])  # leaving the outer Blocks ends the build

    def test_config_props_are_normalized_like_gradios(self):
        out = run_shim(
            """
            with gr.Blocks() as b3:
                a = gr.Audio(label="A", sources="upload", elem_classes="x", value=None)
                d = gr.Dropdown(["p", "q"], label="D", info=None)
                btn = gr.Button("B", elem_classes=["q", "r"])
            comps = {c["id"]: c["props"] for c in b3.config()["components"]}
            print(json.dumps({"a": comps[a._id], "d": comps[d._id], "b": comps[btn._id], "upd": d.as_update()}))
            """
        )
        self.assertEqual(out["a"]["sources"], ["upload"])
        self.assertEqual(out["a"]["elem_classes"], ["x"])
        self.assertNotIn(
            "value", out["a"]
        )  # None props are left out, as Gradio's /config does
        self.assertNotIn("info", out["d"])
        self.assertEqual(out["b"]["elem_classes"], ["q", "r"])
        self.assertIn("info", out["upd"])  # but an update keeps an explicit None

    def test_an_icon_button_is_an_iconbutton_like_gradios_config(self):
        out = run_shim(
            """
            from gradio_iconbutton import IconButton
            with gr.Blocks() as b2:
                IconButton("refresh", size="sm")
            print(json.dumps({"c": b2.config()["components"]}))
            """
        )["c"]
        self.assertEqual(out[0]["type"], "iconbutton")
        self.assertEqual(out[0]["props"]["value"], "refresh")

    def test_something_the_shim_lacks_is_named(self):
        out = run_shim(
            """
            try:
                gr.Interface()
                print(json.dumps({"err": ""}))
            except AttributeError as e:
                print(json.dumps({"err": str(e)}))
            """
        )
        self.assertIn("Interface", out["err"])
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


# the components the catalog's tabs use that the shim did not have (found by the zero-gradio build-parity matrix)
COMPONENTS_EXTENSION = """
import gradio as gr

def extension__tts_generation_webui():
    gr.Markdown("# Components")
    area = gr.TextArea(label="Area")
    text = gr.Text(label="Text")
    many = gr.Files(label="Many")
    group = gr.CheckboxGroup(["a", ("Bee", "b")], value=["a"], label="Group")
    label = gr.Label(value={"cat": 0.25, "dog": 0.75}, label="Label")
    code = gr.Code("print(1)", language="python", label="Code")
    color = gr.ColorPicker("#ff0000", label="Color")
    frame = gr.Dataframe(value=[[1, "x"], [2, "y"]], headers=["n", "s"], label="Frame")
    image = gr.Image(label="Image", type="filepath")
    video = gr.Video(label="Video")
    gallery = gr.Gallery(label="Gallery")
    dl = gr.DownloadButton("Get it")
    counter = gr.State(0)
    shown = gr.Textbox(label="Shown")
    go = gr.Button("Count")

    def count(n, t):
        return n + 1, f"{t}:{n + 1}"

    go.click(count, [counter, shown], [counter, shown], api_name="count")
    gr.Examples([["hello", __file__], ["bye", __file__]], inputs=[shown, gr.Audio(label="Clip")])
    gr.Examples(["solo one", "solo two"], inputs=area)
    return {"package_name": "fake_components"}
"""


class ShimComponents(unittest.TestCase):
    def test_each_new_component_has_the_type_and_props_gradios_config_has(self):
        out = run_shim(
            """
            by = {c["props"].get("label"): c for c in cfg["components"] if c["props"].get("label")}
            print(json.dumps({k: [c["type"], c["props"]] for k, c in by.items()}))
            """,
            COMPONENTS_EXTENSION,
        )
        self.assertEqual(out["Area"][0], "textbox")
        self.assertEqual(
            (out["Area"][1]["lines"], out["Area"][1]["max_lines"]), (7, 20)
        )
        self.assertEqual(out["Text"][0], "textbox")
        self.assertEqual(
            (out["Many"][0], out["Many"][1]["file_count"]), ("file", "multiple")
        )
        self.assertEqual(out["Group"][0], "checkboxgroup")
        self.assertEqual(out["Group"][1]["choices"], [["a", "a"], ["Bee", "b"]])
        self.assertEqual(out["Group"][1]["value"], ["a"])
        self.assertEqual(out["Label"][0], "label")
        self.assertEqual(out["Label"][1]["value"]["label"], "dog")
        self.assertEqual(
            out["Label"][1]["value"]["confidences"],
            [
                {"label": "dog", "confidence": 0.75},
                {"label": "cat", "confidence": 0.25},
            ],
        )
        self.assertEqual(
            (out["Code"][0], out["Code"][1]["language"], out["Code"][1]["value"]),
            ("code", "python", "print(1)"),
        )
        self.assertEqual(
            (out["Color"][0], out["Color"][1]["value"]), ("colorpicker", "#ff0000")
        )
        self.assertEqual(out["Frame"][0], "dataframe")
        self.assertEqual(
            out["Frame"][1]["value"],
            {"headers": ["n", "s"], "data": [[1, "x"], [2, "y"]], "metadata": None},
        )
        for label, kind in (
            ("Image", "image"),
            ("Video", "video"),
            ("Gallery", "gallery"),
        ):
            self.assertEqual(out[label][0], kind)

    def test_a_download_button_is_a_button_with_gradios_defaults(self):
        out = run_shim(
            """
            c = next(c for c in cfg["components"] if c["type"] == "downloadbutton")
            print(json.dumps(c["props"]))
            """,
            COMPONENTS_EXTENSION,
        )
        self.assertEqual(out["label"], "Get it")
        self.assertEqual((out["variant"], out["size"]), ("secondary", "lg"))

    def test_a_state_is_a_placeholder_in_the_call_and_a_null_in_the_answer(self):
        out = run_shim(
            """
            c = {x["id"]: x for x in cfg["components"]}
            d = dep("count")
            state_id = next(i for i in d["inputs"] if c[i]["type"] == "state")
            first = gr.run_dependency(blocks, d["id"], [None, "a"])
            second = gr.run_dependency(blocks, d["id"], [None, "b"])
            ids = []
            def walk(n):
                ids.append(n["id"])
                [walk(k) for k in n.get("children", [])]
            walk(cfg["layout"])
            in_layout = state_id in ids
            print(json.dumps({"first": first, "second": second, "inputs": len(d["inputs"]), "outputs": len(d["outputs"]),
                              "state_props": c[state_id]["props"], "in_layout": in_layout, "stored": blocks.state[state_id]}))
            """,
            COMPONENTS_EXTENSION,
        )
        self.assertEqual(
            (out["inputs"], out["outputs"]), (2, 2)
        )  # the state is one of each...
        # ...a placeholder in the data and a null in the answer, as Gradio's own call API has it
        self.assertEqual(out["first"], [None, "a:1"])
        self.assertEqual(out["second"], [None, "b:2"])  # and its value carried over
        self.assertEqual(out["stored"], 2)
        self.assertEqual(out["state_props"], {})
        self.assertTrue(
            out["in_layout"]
        )  # where it was made, as in Gradio's config; the renderer draws nothing for it

    def test_examples_are_a_dataset_and_a_load_example_event(self):
        out = run_shim(
            """
            c = {x["id"]: x for x in cfg["components"]}
            sets = [x for x in cfg["components"] if x["type"] == "dataset"]
            deps = [d for d in blocks.dependencies if d["api_name"].startswith("load_example")]
            gr.file_sink = lambda data, name, mime: {"url": "/f/" + name}
            two = gr.run_dependency(blocks, deps[0]["id"], [1])
            solo = gr.run_dependency(blocks, deps[1]["id"], [0])
            print(json.dumps({"samples": [s["props"]["samples"] for s in sets], "headers": [s["props"]["headers"] for s in sets],
                              "components": [s["props"]["components"] for s in sets], "names": [d["api_name"] for d in deps],
                              "targets": [d["targets"][0][1] for d in deps], "show_api": [d["show_api"] for d in deps],
                              "two": two, "solo": solo, "inputs": [len(d["inputs"]) for d in deps], "outputs": [len(d["outputs"]) for d in deps]}))
            """,
            COMPONENTS_EXTENSION,
        )
        self.assertEqual(
            out["samples"][0], [["hello", "main.py"], ["bye", "main.py"]]
        )  # a file is shown by its name
        self.assertEqual(
            out["samples"][1], [["solo one"], ["solo two"]]
        )  # one input: plain values are one-item samples
        self.assertEqual(out["components"], [["textbox", "audio"], ["textbox"]])
        self.assertEqual(out["names"], ["load_example", "load_example_1"])
        self.assertEqual(out["targets"], ["click", "click"])
        self.assertEqual(out["show_api"], [False, False])
        self.assertEqual((out["inputs"], out["outputs"]), ([1, 1], [2, 1]))
        self.assertEqual(out["solo"], ["solo one"])
        self.assertEqual(out["two"][0], "bye")

    def test_a_function_as_value_is_called_for_the_first_value_and_again_on_load_like_gradios(
        self,
    ):
        out = run_shim(
            """
            calls = []
            def host():
                calls.append("host")
                return "0.0.0.0"
            def logs():
                return "log text"
            with gr.Blocks() as b9:
                a = gr.Textbox(value=host, label="host")
                b = gr.Textbox(value=logs, every=2, label="logs")
                c = gr.Dataframe(col_count=5, label="df")
            cfg9 = b9.config()
            kinds = {x["id"]: x for x in cfg9["components"]}
            deps = [{"api": d["api_name"], "targets": d["targets"], "outputs": d["outputs"], "inputs": d["inputs"]} for d in b9.dependencies]
            again = gr.run_dependency(b9, 1, [])
            print(json.dumps({"values": [kinds[a._id]["props"]["value"], kinds[b._id]["props"]["value"]], "every": "every" in kinds[b._id]["props"],
                              "timer": [x["props"] for x in cfg9["components"] if x["type"] == "timer"], "deps": deps, "ids": [a._id, b._id],
                              "again": again, "col_count": kinds[c._id]["props"]["col_count"], "calls": calls}))
            """
        )
        self.assertEqual(
            out["values"], ["0.0.0.0", "log text"]
        )  # called once, for the first value
        self.assertFalse(out["every"])
        self.assertEqual(out["timer"], [{"value": 2, "active": True}])
        a, b = out["ids"]
        timer = next(d["targets"][0][0] for d in out["deps"] if len(d["targets"]) == 2)
        self.assertEqual(
            out["deps"],
            [
                {
                    "api": "host",
                    "targets": [[None, "load"]],
                    "outputs": [a],
                    "inputs": [],
                },
                {
                    "api": "logs",
                    "targets": [[timer, "tick"], [0, "load"]],
                    "outputs": [b],
                    "inputs": [],
                },
            ],
        )
        self.assertEqual(out["again"], ["log text"])
        self.assertEqual(out["col_count"], [5, "dynamic"])

    def test_load_events_come_after_the_other_events_and_a_state_can_be_a_function_too(
        self,
    ):
        out = run_shim(
            """
            with gr.Blocks() as b10:
                t = gr.Textbox(value=lambda: "a", label="first")
                s = gr.State(lambda: 41)
                go = gr.Button("go")
                go.click(lambda x: x, t, t)
            print(json.dumps({"names": [d["api_name"] for d in b10.dependencies], "targets": [d["targets"][0][1] for d in b10.dependencies],
                              "state": b10.state[s._id]}))
            """
        )
        self.assertEqual(
            out["names"], ["lambda", "lambda_1", "lambda_2"]
        )  # the click's, then the two load events
        self.assertEqual(out["targets"], ["click", "load", "load"])
        self.assertEqual(out["state"], 41)

    def test_components_with_several_positional_arguments_keep_all_of_them(self):
        out = run_shim(
            """
            with gr.Blocks() as b11:
                s = gr.Slider(2, 10, 5, label="S")
                c = gr.Code("x = 1", "python", label="C")
                d = gr.DownloadButton("Get", "/tmp/f.zip")
                t = gr.Tab("T", False, True)
            comps = {x["id"]: x["props"] for x in b11.config()["components"]}
            print(json.dumps([comps[s._id], comps[c._id], comps[d._id], comps[t._id]]))
            """
        )
        self.assertEqual(
            (out[0]["minimum"], out[0]["maximum"], out[0]["value"]), (2, 10, 5)
        )
        self.assertEqual((out[1]["value"], out[1]["language"]), ("x = 1", "python"))
        self.assertEqual((out[2]["label"], out[2]["value"]), ("Get", "/tmp/f.zip"))
        self.assertEqual(
            (out[3]["label"], out[3]["visible"], out[3]["interactive"]),
            ("T", False, True),
        )

    def test_a_generator_streams_every_yield_and_the_last_is_the_answer(self):
        out = run_shim(
            """
            events = []
            gr._events.set(events.append)
            with gr.Blocks() as b12:
                t = gr.Textbox()
                o = gr.Textbox()
                n = gr.Number()
                def gen(x):
                    yield "a", 1
                    yield "b", 2
                t2 = gr.Button("go")
                t2.click(gen, t, [o, n], api_name="gen")
                def nothing():
                    return
                    yield

                t2.click(nothing, None, [o, n], api_name="empty")
            d = next(d for d in b12.dependencies if d["api_name"] == "gen")
            result = gr.run_dependency(b12, d["id"], ["x"])
            e = next(d for d in b12.dependencies if d["api_name"] == "empty")
            empty = gr.run_dependency(b12, e["id"], [])
            print(json.dumps({"result": result, "events": [x for x in events if x["type"] == "generating"], "empty": empty}))
            """
        )
        self.assertEqual(out["result"], ["b", 2])
        self.assertEqual([e["data"] for e in out["events"]][:2], [["a", 1], ["b", 2]])
        self.assertEqual(
            out["empty"], [None, None]
        )  # a generator that yields nothing answers nothing

    def test_preprocess_false_hands_the_function_the_wire_value_but_files_must_be_uploaded_ones(
        self,
    ):
        out = run_shim(
            """
            import tempfile, os
            seen = {}
            with gr.Blocks() as b13:
                a = gr.Audio(type="numpy")
                o = gr.Textbox()
                def raw(x):
                    seen["x"] = x
                    return "ok"
                gr.Button("go").click(raw, a, o, api_name="raw", preprocess=False)
                gr.Examples([["s"]], inputs=gr.Textbox(), visible=False)
            d = next(d for d in b13.dependencies if d["api_name"] == "raw")
            with tempfile.TemporaryDirectory() as tmp:
                path = os.path.join(tmp, "a.wav")
                open(path, "wb").write(b"RIFF")
                gr.upload_check = lambda p: p == path
                good = gr.run_dependency(b13, d["id"], [{"path": path, "meta": {"_type": "gradio.FileData"}}])
                try:
                    gr.run_dependency(b13, d["id"], [{"path": "/etc/passwd"}])
                    bad = "accepted"
                except ValueError as e:
                    bad = str(e)
            ds = [c for c in b13.config()["components"] if c["type"] == "dataset"][0]
            print(json.dumps({"good": good, "seen": seen["x"], "bad": bad, "visible": ds["props"].get("visible"),
                              "flag": d["preprocess"]}))
            """
        )
        self.assertEqual(out["good"], ["ok"])
        self.assertEqual(
            out["seen"]["path"].endswith("a.wav"), True
        )  # the dict as the page sent it, not (rate, samples)
        self.assertIn("not uploaded", out["bad"])
        self.assertIs(out["visible"], False)
        self.assertIs(out["flag"], False)

    def test_file_types_and_number_ranges_are_refused_as_gradio_refuses_them(self):
        out = run_shim(
            """
            import tempfile, os
            gr.upload_check = lambda p: True
            with tempfile.TemporaryDirectory() as tmp:
                txt, npz = os.path.join(tmp, "a.txt"), os.path.join(tmp, "a.npz")
                open(txt, "w").write("x"); open(npz, "wb").write(b"x")
                f = gr.File(file_types=[".npz"])
                g = gr.File(file_types=["text"])
                n = gr.Number(minimum=5, maximum=10)
                def refused(fn):
                    try:
                        fn()
                        return None
                    except ValueError as e:
                        return str(e)
                print(json.dumps({
                    "txt_as_npz": refused(lambda: gr._from_wire(f, {"path": txt})),
                    "npz": gr._from_wire(f, {"path": npz}).endswith("a.npz"),
                    "kind_text": gr._from_wire(g, {"path": txt}).endswith("a.txt"),
                    "low": refused(lambda: gr._from_wire(n, 1)),
                    "high": refused(lambda: gr._from_wire(n, 11)),
                    "ok": gr._from_wire(n, 7),
                    "headers": gr._to_wire(gr.Dataframe(type="array", headers=["a", "b", "c"]), [[1, 2]])["headers"],
                }))
            """
        )
        self.assertIn("Invalid file type", out["txt_as_npz"])
        self.assertTrue(out["npz"] and out["kind_text"])
        self.assertIn("less than minimum", out["low"])
        self.assertIn("greater than maximum", out["high"])
        self.assertEqual(out["ok"], 7)
        self.assertEqual(
            out["headers"], ["a", "b"]
        )  # no more headers than the data has columns

    def test_themes_are_accepted_and_ignored(self):
        out = run_shim(
            """
            with gr.Blocks(theme=gr.themes.Soft(primary_hue="blue").set(body_background_fill="white"), css="a {}") as b7:
                gr.Markdown("x")
            print(json.dumps({"n": len(b7.config()["components"]), "sub": type(gr.themes.colors.blue).__name__,
                              "custom": type(gr.themes.Base(font=[gr.themes.GoogleFont("Inter")])).__name__}))
            """
        )
        self.assertEqual(out["n"], 1)

    def test_outputs_become_what_the_page_reads(self):
        out = run_shim(
            """
            import os, tempfile
            made = []
            gr.file_sink = lambda data, name, mime: made.append((name, mime, len(data))) or {"url": "/f/" + name, "mime_type": mime}
            c = {x["props"].get("label"): x["id"] for x in cfg["components"] if x["props"].get("label")}
            comp = lambda label: blocks.components[c[label]]
            with tempfile.TemporaryDirectory() as tmp:
                zip_path = os.path.join(tmp, "out.zip")
                open(zip_path, "wb").write(b"PK123")
                png = os.path.join(tmp, "a.png")
                open(png, "wb").write(b"PNGDATA")
                got = {
                    "label": gr._to_wire(comp("Label"), {"x": 0.1, "y": 0.9}),
                    "frame": gr._to_wire(comp("Frame"), [[1, 2]]),
                    "download": gr._to_wire(blocks.components[next(x["id"] for x in cfg["components"] if x["type"] == "downloadbutton")], zip_path),
                    "image": gr._to_wire(comp("Image"), png),
                    "gallery": gr._to_wire(comp("Gallery"), [png, (png, "cap")]),
                    "update": gr._to_wire(comp("Label"), {"__type__": "update", "visible": False}),
                }
            print(json.dumps({"got": got, "made": made}))
            """,
            COMPONENTS_EXTENSION,
        )
        got = out["got"]
        self.assertEqual(got["label"]["label"], "y")
        self.assertEqual(
            got["frame"], {"headers": ["n", "s"], "data": [[1, 2]], "metadata": None}
        )
        self.assertEqual(got["download"]["mime_type"], "application/zip")
        self.assertEqual(
            got["image"]["mime_type"], "image/png"
        )  # a path stays the file it is
        self.assertEqual([g["caption"] for g in got["gallery"]], [None, "cap"])
        self.assertEqual(got["gallery"][0]["image"]["mime_type"], "image/png")
        self.assertEqual(got["update"], {"__type__": "update", "visible": False})
        self.assertEqual(len(out["made"]), 4)

    def test_a_dataframe_input_is_rows_and_a_select_event_gets_empty_event_data(self):
        out = run_shim(
            """
            frame = gr.Dataframe(type="array", label="rows")
            seen = {}
            def handler(rows, evt: gr.SelectData):
                seen["rows"] = rows
                seen["evt"] = [evt.index, evt.value]
                return "ok"
            with gr.Blocks() as b8:
                f = gr.Dataframe(type="array")
                o = gr.Textbox()
                f.select(handler, f, o, api_name="pick")
            d = next(d for d in b8.dependencies if d["api_name"] == "pick")
            result = gr.run_dependency(b8, d["id"], [{"headers": ["a", "b"], "data": [[1, 2]]}])
            print(json.dumps({"result": result, "seen": seen}))
            """
        )
        self.assertEqual(out["result"], ["ok"])
        self.assertEqual(out["seen"], {"rows": [[1, 2]], "evt": [None, None]})


def has_http_stack() -> bool:
    try:
        import fastapi  # noqa: F401
        import httpx  # noqa: F401
        import multipart  # noqa: F401

        return True
    except ImportError:
        return False


class ShimFiles(unittest.TestCase):
    def test_a_file_component_is_in_config_like_gradios(self):
        out = run_shim(
            """
            comps = [c for c in cfg["components"] if c["type"] == "file"]
            print(json.dumps({"comps": comps}))
            """,
            FILE_EXTENSION,
        )["comps"]
        self.assertEqual(len(out), 2)
        self.assertEqual(out[0]["props"]["label"], "Tokenizer")
        self.assertEqual(out[0]["props"]["file_types"], [".json"])
        self.assertEqual(out[0]["props"]["file_count"], "single")
        self.assertEqual(out[1]["props"]["file_count"], "multiple")

    def test_a_call_gets_the_path_of_an_uploaded_file_and_refuses_any_other(self):
        out = run_shim(
            """
            import os, tempfile
            d = tempfile.mkdtemp()
            mine = os.path.join(d, "tok.json"); open(mine, "w").write("{}")
            other = os.path.join(d, "secret.txt"); open(other, "w").write("no")
            gr.upload_check = lambda p: p == mine
            fd = lambda p: {"path": p, "orig_name": os.path.basename(p), "meta": {"_type": "gradio.FileData"}}
            api = dep("read")["id"]
            ok = gr.run_dependency(blocks, api, [fd(mine), [fd(mine), fd(mine)]])
            none = gr.run_dependency(blocks, api, [None, None])
            errs = {}
            for name, args in {"foreign": [fd(other), None], "nopath": [{"meta": {}}, None], "list": [fd(mine), [fd(other)]]}.items():
                try:
                    gr.run_dependency(blocks, api, args)
                    errs[name] = ""
                except ValueError as e:
                    errs[name] = str(e)
            gr.upload_check = None
            try:
                gr.run_dependency(blocks, api, [fd(mine), None])
                errs["nocheck"] = ""
            except ValueError as e:
                errs["nocheck"] = str(e)
            print(json.dumps({"ok": ok, "none": none, "errs": errs}))
            """,
            FILE_EXTENSION,
        )
        self.assertEqual(out["ok"], ["{}|2"])
        self.assertEqual(out["none"], ["none"])
        self.assertIn("not uploaded", out["errs"]["foreign"])
        self.assertIn("FileData", out["errs"]["nopath"])
        self.assertIn("not uploaded", out["errs"]["list"])
        self.assertIn(
            "not uploaded", out["errs"]["nocheck"]
        )  # no upload store: nothing is let through


@unittest.skipUnless(has_numpy(), "numpy is needed to read audio")
class ShimAudioInputs(unittest.TestCase):
    def test_a_call_gets_samples_or_a_path_and_refuses_any_other_file(self):
        out = run_shim(
            """
            import os, tempfile, wave
            import numpy as np
            d = tempfile.mkdtemp()
            mine = os.path.join(d, "clip.wav")
            with wave.open(mine, "wb") as w:
                w.setnchannels(2); w.setsampwidth(2); w.setframerate(8000)
                w.writeframes(np.array([1, 2, 3, 4], dtype="<i2").tobytes())
            gr.upload_check = lambda p: p == mine
            fd = lambda p: {"path": p, "meta": {"_type": "gradio.FileData"}}
            numpy_in = gr.Audio()
            path_in = gr.Audio(type="filepath", value="voices/default.wav")
            rate, data = gr._from_wire(numpy_in, fd(mine))
            errs = {}
            for name, args in {"foreign": (path_in, fd("x.wav")), "string": (path_in, "x.wav"), "nopath": (numpy_in, {})}.items():
                try:
                    gr._from_wire(*args)
                    errs[name] = ""
                except ValueError as e:
                    errs[name] = str(e)
            gr.audio_sink = lambda data, name: {"url": "/f/" + name}
            update = gr._to_wire(numpy_in, gr.Audio(value=mine))
            print(json.dumps({
                "rate": rate, "data": data.tolist(), "path": gr._from_wire(path_in, fd(mine)) == mine,
                "default": gr._from_wire(path_in, "voices/default.wav"), "none": gr._from_wire(numpy_in, None),
                "errs": errs, "update": update["value"],
            }))
            """,
            FILE_EXTENSION,
        )
        self.assertEqual((out["rate"], out["data"]), (8000, [[1, 2], [3, 4]]))
        self.assertTrue(out["path"])
        self.assertEqual(out["default"], "voices/default.wav")
        self.assertIsNone(out["none"])
        self.assertIn("not uploaded", out["errs"]["foreign"])
        self.assertIn("FileData", out["errs"]["string"])
        self.assertIn("FileData", out["errs"]["nopath"])
        self.assertEqual(out["update"], {"url": "/f/clip.wav"})


@unittest.skipUnless(
    has_http_stack(),
    "fastapi, httpx and python-multipart are needed for the upload route",
)
class ShimUploadRoute(unittest.TestCase):
    def test_upload_then_call_through_the_harness(self):
        out = run_shim(
            """
            import os, tempfile
            from fastapi.testclient import TestClient
            from tts_webui.zero_gradio import shim_harness as h
            client = TestClient(h.make_app(blocks))
            up = client.post("/gradio_api/upload", files=[("files", ("../../evil name.json", b'{"a": 1}', "application/json"))])
            path = up.json()[0]
            def call(data):
                r = client.post("/gradio_api/call/read", json={"data": data})
                text = client.get("/gradio_api/call/read/" + r.json()["event_id"]).text
                rows = text.splitlines()
                kind = next(x for x in rows if x.startswith("event: "))[7:]
                return [kind, json.loads(next(x for x in rows if x.startswith("data: "))[6:])]
            foreign = os.path.join(tempfile.mkdtemp(), "secret.txt")
            open(foreign, "w").write("no")
            good = call([{"path": path, "orig_name": "evil name.json", "meta": {"_type": "gradio.FileData"}}, None])
            bad = call([{"path": foreign, "meta": {"_type": "gradio.FileData"}}, None])
            empty = client.post("/gradio_api/upload", files=[])
            print(json.dumps({"status": up.status_code, "name": os.path.basename(path), "inside": str(h.UPLOAD_DIR.resolve()) in path, "good": good, "bad": bad, "empty": empty.status_code}))
            """,
            FILE_EXTENSION,
        )
        self.assertEqual(out["status"], 200)
        self.assertEqual(
            out["name"], "evil name.json"
        )  # the folders of the name are dropped
        self.assertTrue(out["inside"])
        self.assertEqual(out["good"], ["complete", ['{"a": 1}|0']])
        self.assertEqual(out["bad"][0], "error")
        self.assertIn("not uploaded", out["bad"][1])
        self.assertEqual(out["empty"], 400)


if __name__ == "__main__":
    unittest.main()
