"""unittest for the bridge against a stub core API (canned answers).

Run from the repo root with the project python:
    python -m unittest tts_webui.core_bridge.test_core_bridge
"""

import json
import os
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from unittest import mock
from urllib.parse import parse_qs, urlparse

import gradio as gr

from tts_webui.core_bridge import CoreBridgeError, bridge


def M(kind, **props):
    return {"__gradio__": kind, "props": props}


ANSWERS = {
    ("GET", "collections"): ["outputs", "favorites", "collections/a"],
    ("GET", "items"): ["outputs/x/x.png"],
    ("GET", "rows"): [
        ["2023-06-02T10:54:24", "Bark history: none", "3 days ago", "outputs/x/x.wav"],
        ["1970-01-01T00:00:00", "No_date_here", "Unknown", "outputs/y/y.wav"],
    ],
    ("GET", "select"): {
        "bundle_name": M("Markdown", value="outputs/x"),
        "folder_root": "outputs/x",
        "audio": M("Audio", value="outputs/x/x.wav", label="outputs/x/x.wav"),
        "image": M("Image", value="outputs/x/x.png"),
        "json": M("JSON", value={"text": "hi"}),
        "npz": M("Textbox", value="outputs/x/x.npz"),
        "delete": M("Button", visible=True),
        "save_to_favorites": M("Button", visible=True, value="Save to favorites"),
        "save_to_voices": M("Button", visible=True, value="Save to voices"),
        "open_folder": M("Button", visible=True),
    },
    ("POST", "create-collection"): {
        "collections": ["outputs", "favorites", "collections/new"],
        "ui": M("Button", value="Created"),
    },
    ("POST", "delete"): {"ok": True},
    ("POST", "copy"): M("Button", value="Saved"),
    ("POST", "save-to-voices"): M("Button", value="Saved"),
    # extcatalog
    ("POST", "latest-version"): "1.2.3",
    ("GET", "options"): {
        "options": {
            "server_name": "127.0.0.1",
            "server_port": 27700,
            "auth": [["u", "p"]],
        },
        "lines": ["Starting Gradio server: http://127.0.0.1:27700"],
    },
    # config
    ("POST", "extension-enable"): {
        "changed": True,
        "disabled": False,
        "info": "Enabled extension. Restart.",
    },
    ("POST", "extension-disable"): {
        "changed": True,
        "disabled": True,
        "info": "Disabled extension. Restart.",
    },
    ("POST", "extension-toggle"): {
        "changed": True,
        "disabled": True,
        "info": "Disabled extension. Restart.",
    },
    ("POST", "extension-autostart"): {"changed": True, "enabled": True},
    ("POST", "set-value"): {"changed": True},
    ("POST", "replace-section"): {"changed": True},
}


def X(
    package_name,
    name,
    enabled=True,
    autostart=False,
    proxy="",
    installed=True,
    version="",
):
    return {
        "package_name": package_name,
        "name": name,
        "requirements": "git+https://example.com/" + package_name,
        "proxy": proxy,
        "enabled": enabled,
        "autostart": autostart,
        "installed": installed,
        "version": version,
    }


# extcatalog resolve: (kind, extension_class) -> what Go lists to load
RESOLVED = {
    ("interface", "text-to-speech"): {
        "extensions": [
            X("x.builtin.alpha", "Alpha"),
            X("x.builtin.beta", "Beta", enabled=False),
            X("x.builtin.gamma", "Gamma"),
        ]
    },
    ("decorator", "outer"): {
        "extensions": [X("deco.one", "One"), X("deco.off", "Off", enabled=False)],
        "disabled_names": ["deco.off", "decorator_skipped"],
    },
}

# POST ops that answer with NDJSON lines
STREAMS = {
    "install": [
        {"line": "Collecting x"},
        {"line": "Installed x"},
        {"done": True, "ok": True},
    ],
    "uninstall": [{"line": "Removed x"}, {"done": True, "ok": True}],
    "check-dependencies": [{"line": "Would install y"}, {"done": True, "ok": True}],
}


# the extension processes Go runs: answers of GET /api/extensions, one per poll
STARTING = [{"package": "ext.one", "port": 41234, "pid": 99, "state": "starting"}]
READY = [{"package": "ext.one", "port": 41234, "pid": 99, "state": "ready"}]


class Stub:
    def __init__(self):
        self.requests = []  # (method, op, query, body, token)
        self.ext_polls = [
            READY
        ]  # successive GET /api/extensions answers (the last repeats)
        self.ext_stop = (200, {"stopped": True})
        self.ext_start = (200, {"port": 41234, "pid": 99})
        stub = self

        class H(BaseHTTPRequestHandler):
            def _handle(self):
                u = urlparse(self.path)
                n = int(self.headers.get("Content-Length", 0))
                body = json.loads(self.rfile.read(n)) if n else None
                op = u.path.rsplit("/", 1)[-1]
                token = self.headers.get("X-TTS-Core-Token")
                query = {k: v[0] for k, v in parse_qs(u.query).items()}
                stub.requests.append((self.command, op, query, body, token))
                if token != "tok":
                    code, out = 403, {"error": "forbidden"}
                elif op == "delete" and body["directory"] == "gone":
                    code, out = 404, {"error": "not found: gone"}
                elif u.path.startswith("/api/extensions"):
                    code, out = stub.extensions(self.command, u.path)
                elif op == "resolve":
                    code, out = (
                        200,
                        RESOLVED.get(
                            (query["kind"], query["extension_class"]),
                            {"extensions": []},
                        ),
                    )
                elif op == "install" and body["package_name"] == "missing":
                    code, out = (
                        404,
                        {"error": 'not found: no installable extension "missing"'},
                    )
                elif self.command == "POST" and op in STREAMS:
                    self.send_response(200)
                    self.send_header("Content-Type", "application/x-ndjson")
                    self.end_headers()
                    for rec in STREAMS[op]:
                        self.wfile.write((json.dumps(rec) + chr(10)).encode())
                        self.wfile.flush()
                    return
                elif (self.command, op) in ANSWERS:
                    code, out = 200, ANSWERS[(self.command, op)]
                else:
                    code, out = 404, {"error": "not found"}
                self.send_response(code)
                self.end_headers()
                self.wfile.write(json.dumps(out).encode())

            do_GET = do_POST = _handle

            def log_message(self, *a):
                pass

        self.server = HTTPServer(("127.0.0.1", 0), H)
        self.url = "http://127.0.0.1:%d" % self.server.server_port
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def extensions(self, method, path):
        """/api/extensions (list) and /api/extensions/<package>/<start|stop>."""
        action = path.rstrip("/").rsplit("/", 1)[-1]
        if method == "GET":
            return 200, self.ext_polls.pop(0) if len(
                self.ext_polls
            ) > 1 else self.ext_polls[0]
        return self.ext_start if action == "start" else self.ext_stop

    def close(self):
        self.server.shutdown()
        self.server.server_close()


class RoutingTest(unittest.TestCase):
    def test_known_and_unknown_names(self):
        self.assertIs(bridge.history, bridge.history)
        self.assertIn("history", dir(bridge))
        with self.assertRaises(AttributeError) as cm:
            bridge.nope
        self.assertIn("history", str(cm.exception))
        with self.assertRaises(AttributeError):
            bridge._private


class ResolveTest(unittest.TestCase):
    def test_markers(self):
        from tts_webui.core_bridge.gradio_resolve import (
            GradioMarkerError,
            marker,
            resolve,
        )

        b = resolve(marker("Button", value="Saved"))
        self.assertIsInstance(b, gr.Button)
        self.assertEqual(b.value, "Saved")
        got = resolve({"a": [marker("Dropdown", value="x", choices=["x"])], "n": 1})
        self.assertIsInstance(got["a"][0], gr.Dropdown)
        self.assertEqual(got["n"], 1)
        for bad in (
            marker("Blocks"),
            marker("Button", fn="x"),
            {"__gradio__": "Button", "props": {}, "extra": 1},
            {"__gradio__": "Button", "props": []},
        ):
            with self.assertRaises(GradioMarkerError):
                resolve(bad)


class RemoteTest(unittest.TestCase):
    def setUp(self):
        self.stub = Stub()
        self.addCleanup(self.stub.close)
        env = mock.patch.dict(
            os.environ, {"TTS_CORE_URL": self.stub.url, "TTS_CORE_TOKEN": "tok"}
        )
        env.start()
        self.addCleanup(env.stop)

    def test_plain_values(self):
        self.assertEqual(bridge.history.collections(), ANSWERS[("GET", "collections")])
        self.assertEqual(bridge.history.items("collections\\a"), ["outputs/x/x.png"])
        self.assertEqual(self.stub.requests[1][2], {"collection": "collections\\a"})
        self.assertEqual(bridge.history.delete(directory="outputs\\x"), {"ok": True})
        self.assertEqual(self.stub.requests[2][3], {"directory": "outputs\\x"})

    def test_select_returns_components_and_plain_values(self):
        ui = bridge.history.select(path="outputs/x/x.png")
        self.assertEqual(self.stub.requests[0][2], {"path": "outputs/x/x.png"})
        self.assertEqual(ui["folder_root"], "outputs/x")
        self.assertIsInstance(ui["bundle_name"], gr.Markdown)
        self.assertIsInstance(ui["audio"], gr.Audio)
        self.assertEqual(ui["audio"].label, "outputs/x/x.wav")
        self.assertIsInstance(ui["image"], gr.Image)
        self.assertIsInstance(ui["json"], gr.JSON)
        self.assertEqual(ui["json"].value, {"text": "hi"})
        self.assertIsInstance(ui["npz"], gr.Textbox)
        for k in ("delete", "save_to_favorites", "save_to_voices", "open_folder"):
            self.assertIsInstance(ui[k], gr.Button)

    def test_create_collection_save_copy(self):
        res = bridge.history.create_collection(name="new")
        self.assertEqual(res["collections"][-1], "collections/new")
        self.assertEqual(res["ui"].value, "Created")
        self.assertEqual(self.stub.requests[0][3], {"name": "new"})
        self.assertEqual(bridge.history.copy("outputs\\x", "favorites").value, "Saved")
        self.assertEqual(
            self.stub.requests[1][3], {"directory": "outputs\\x", "to": "favorites"}
        )
        self.assertEqual(
            bridge.history.save_to_voices(npz="outputs/x/x.npz").value, "Saved"
        )
        self.assertEqual(self.stub.requests[2][3], {"npz": "outputs/x/x.npz"})
        self.assertTrue(all(r[4] == "tok" for r in self.stub.requests))

    def test_http_error_carries_go_message(self):
        with self.assertRaises(CoreBridgeError) as cm:
            bridge.history.delete(directory="gone")
        self.assertIn("not found: gone", str(cm.exception))
        self.assertIn("404", str(cm.exception))

    def test_wrong_token_and_unreachable_raise(self):
        with mock.patch.dict(os.environ, {"TTS_CORE_TOKEN": "bad"}):
            with self.assertRaises(CoreBridgeError) as cm:
                bridge.history.collections()
            self.assertIn("forbidden", str(cm.exception))
        self.stub.close()
        with self.assertRaises(CoreBridgeError) as cm:
            bridge.history.collections()
        self.assertIn("cannot reach the TTS core", str(cm.exception))


class ExtCatalogTest(unittest.TestCase):
    def setUp(self):
        self.stub = Stub()
        self.addCleanup(self.stub.close)
        env = mock.patch.dict(
            os.environ, {"TTS_CORE_URL": self.stub.url, "TTS_CORE_TOKEN": "tok"}
        )
        env.start()
        self.addCleanup(env.stop)

    def test_install_streams_the_console_html(self):
        import inspect

        install = bridge.extcatalog.install
        self.assertTrue(
            inspect.isgeneratorfunction(install)
        )  # Gradio streams generators
        self.assertEqual(
            list(install("a.one")),
            ["Collecting x", "Collecting x<br />Installed x"],
        )
        self.assertEqual(
            list(bridge.extcatalog.uninstall(package_name="a.one")), ["Removed x"]
        )
        self.assertEqual(self.stub.requests[0][3], {"package_name": "a.one"})

    def test_install_lines_are_escaped_before_they_become_html(self):
        # An extension's own JSON names what pip prints, and the console is a
        # gr.HTML, which does not escape.
        hostile = [
            {"line": "Collecting <img src=x onerror=alert(1)>"},
            {"line": "pkg<2.0 & >=1.0"},
            {"done": True, "ok": True},
        ]
        with mock.patch.dict(STREAMS, {"install": hostile}):
            out = list(bridge.extcatalog.install("a.one"))
        self.assertEqual(
            out[-1],
            "Collecting &lt;img src=x onerror=alert(1)&gt;<br />"
            "pkg&lt;2.0 &amp; &gt;=1.0",
        )
        self.assertNotIn("<img", out[-1])
        # Only the join is markup.
        self.assertEqual(out[-1].count("<br />"), 1)

    def test_errors_before_the_stream_raise(self):
        with self.assertRaises(CoreBridgeError) as cm:
            list(bridge.extcatalog.install("missing"))
        self.assertIn("no installable extension", str(cm.exception))
        with self.assertRaises(TypeError):
            list(bridge.extcatalog.install())


class OpsTest(unittest.TestCase):
    def setUp(self):
        self.stub = Stub()
        self.addCleanup(self.stub.close)
        env = mock.patch.dict(
            os.environ, {"TTS_CORE_URL": self.stub.url, "TTS_CORE_TOKEN": "tok"}
        )
        env.start()
        self.addCleanup(env.stop)

    def test_positional_keyword_and_argument_errors(self):
        h = bridge.history
        self.assertEqual(h.copy("outputs/x", "favorites").value, "Saved")
        self.assertEqual(h.copy(directory="outputs/x", to="favorites").value, "Saved")
        self.assertEqual(h.copy("outputs/x", to="favorites").value, "Saved")
        self.assertEqual(
            {tuple(r[3].items()) for r in self.stub.requests},
            {(("directory", "outputs/x"), ("to", "favorites"))},
        )
        for bad in (
            lambda: h.copy("a"),
            lambda: h.copy("a", "b", "c"),
            lambda: h.copy("a", directory="b", to="c"),
            lambda: h.copy(directory="a", nope="b"),
            lambda: h.collections("x"),
        ):
            with self.assertRaises(TypeError):
                bad()
        with self.assertRaises(AttributeError) as cm:
            h.nope
        self.assertIn("copy", str(cm.exception))
        self.assertEqual(len(self.stub.requests), 3)  # bad calls never reached Go

    def test_bound_operation_is_a_gradio_handler(self):
        handler = bridge.history.save_to_voices
        self.assertEqual(handler.__name__, "save_to_voices")
        with gr.Blocks():
            txt = gr.Textbox(visible=False)
            btn = gr.Button()
            btn.click(fn=handler, inputs=txt, outputs=btn)


class CoreOffTest(unittest.TestCase):
    def test_every_call_raises_a_clear_error_without_core(self):
        env = {k: v for k, v in os.environ.items() if k != "TTS_CORE_URL"}
        with mock.patch.dict(os.environ, env, clear=True):
            for call in (
                lambda: bridge.history.collections(),
                lambda: bridge.history.items("outputs"),
                lambda: bridge.history.rows("outputs"),
                lambda: bridge.history.select(path="outputs/x/x.png"),
                lambda: bridge.history.delete(directory="outputs/x"),
                lambda: bridge.history.copy("outputs/x", "favorites"),
                lambda: bridge.history.save_to_voices(npz="outputs/x/x.npz"),
                lambda: list(bridge.extcatalog.install("a.one")),
                lambda: list(bridge.extcatalog.uninstall("a.one")),
                lambda: bridge.extcatalog.resolve("interface", "tools"),
                lambda: bridge.extcatalog.latest_version("a.one"),
            ):
                with self.assertRaises(CoreBridgeError) as cm:
                    call()
                self.assertIn("not running", str(cm.exception))


class ConfigTest(unittest.TestCase):
    def setUp(self):
        self.stub = Stub()
        self.addCleanup(self.stub.close)
        env = mock.patch.dict(
            os.environ, {"TTS_CORE_URL": self.stub.url, "TTS_CORE_TOKEN": "tok"}
        )
        env.start()
        self.addCleanup(env.stop)

    def test_ops_send_named_fields(self):
        c = bridge.config
        self.assertTrue(c.extension_disable("ext.a")["disabled"])
        self.assertEqual(c.extension_autostart("ext.a", True)["enabled"], True)
        c.set_value("ns", "key", {"a": [1, None]})
        c.replace_section("gradio_interface_options", {"server_port": 7771})
        self.assertEqual(
            [(r[1], r[3]) for r in self.stub.requests],
            [
                ("extension-disable", {"package_name": "ext.a"}),
                ("extension-autostart", {"package_name": "ext.a", "enabled": True}),
                (
                    "set-value",
                    {"namespace": "ns", "key": "key", "value": {"a": [1, None]}},
                ),
                (
                    "replace-section",
                    {
                        "namespace": "gradio_interface_options",
                        "values": {"server_port": 7771},
                    },
                ),
            ],
        )
        with self.assertRaises(TypeError):
            c.set_value("ns", "key")
        with self.assertRaises(AttributeError):
            c.save_everything

    def test_set_config_value_and_gradio_settings(self):
        from tts_webui.config.config import config
        from tts_webui.config.config_utils import get_config_value, set_config_value
        from tts_webui.config.save_config_gradio import save_config_gradio

        with mock.patch.dict(config, {}, clear=False):
            set_config_value("ns_test", "k", 5)
            self.assertEqual(get_config_value("ns_test", "k"), 5)
            msg = save_config_gradio(["server_port", "auth"], ["7771", ["u", "p"]])
            self.assertIn("7771", msg)
            config.pop("ns_test", None)
        self.assertEqual(
            self.stub.requests[0][3], {"namespace": "ns_test", "key": "k", "value": 5}
        )
        self.assertEqual(
            self.stub.requests[1][3],
            {
                "namespace": "gradio_interface_options",
                "values": {"server_port": 7771, "auth": "u:p"},
            },
        )

    def test_core_off_raises(self):
        with mock.patch.dict(os.environ, clear=False):
            os.environ.pop("TTS_CORE_URL")
            with self.assertRaises(CoreBridgeError) as cm:
                bridge.config.extension_enable("ext.a")
            self.assertIn("TTS_CORE_URL", str(cm.exception))
            from tts_webui.config.config_utils import set_config_value

            with self.assertRaises(CoreBridgeError):
                set_config_value("ns", "k", 1)

    def test_go_error_is_raised(self):
        with mock.patch.dict(os.environ, {"TTS_CORE_TOKEN": "bad"}):
            with self.assertRaises(CoreBridgeError):
                bridge.config.extension_enable("ext.a")


class ExtensionLoadingTest(unittest.TestCase):
    """Go lists what to load (bridge.extcatalog.resolve); Python imports and
    registers exactly that."""

    def setUp(self):
        self.stub = Stub()
        self.addCleanup(self.stub.close)
        env = mock.patch.dict(
            os.environ, {"TTS_CORE_URL": self.stub.url, "TTS_CORE_TOKEN": "tok"}
        )
        env.start()
        self.addCleanup(env.stop)

    def test_autostart_starts_only_enabled_installed_own_venv_engines(self):
        from tts_webui.extensions_loader import interface_extensions as ie

        exts = [
            X("ext.on", "On", proxy="native", autostart=True),
            X("ext.off", "Off", proxy="native", autostart=True, enabled=False),
            X("ext.missing", "Missing", proxy="native", autostart=True, installed=False),
            X("ext.manual", "Manual", proxy="native"),
            X("ext.inhost", "In host", autostart=True),
        ]
        with mock.patch.object(ie, "bridge") as b:
            ie.autostart_extension_class("tools", exts)
        self.assertEqual(
            [c.args[0] for c in b.extensions.start.call_args_list], ["ext.on"]
        )
        self.assertTrue(b.extensions.start.call_args.args[1].startswith("http://"))

    def test_autostart_asks_go_for_the_class_and_survives_a_failed_start(self):
        from tts_webui.extensions_loader import interface_extensions as ie

        resolved = {"extensions": [X("ext.a", "A", proxy="native", autostart=True)]}
        with mock.patch.object(ie, "bridge") as b:
            b.extcatalog.resolve.return_value = resolved
            b.extensions.start.side_effect = CoreBridgeError("no venv")
            ie.autostart_extension_class("tools")  # prints, does not raise
        b.extcatalog.resolve.assert_called_once_with("interface", "tools")

    def test_the_host_builds_no_tabs(self):
        import inspect

        from tts_webui.extensions_loader import interface_extensions as ie
        from tts_webui.gradio import startup

        for mod in (ie, startup):
            src = inspect.getsource(mod)
            for gone in ("gr.Tab", "gr.Tabs", "importlib.import_module(f"):
                self.assertNotIn(gone, src, mod.__name__)
        for name in ("handle_extension_class", "has_gradio_tab", "_handle_package"):
            self.assertFalse(hasattr(ie, name), name)

    def test_startup_runs_the_legacy_server_and_autostart_for_every_class(self):
        from tts_webui.gradio import startup

        with (
            mock.patch.object(startup, "prestart_openai_api_server") as pre,
            mock.patch.object(startup, "autostart_extension_class") as auto,
        ):
            startup.start({})
        pre.assert_called_once_with()
        self.assertEqual(
            [c.args[0] for c in auto.call_args_list], startup.EXTENSION_CLASSES
        )
        self.assertIn("tools", startup.EXTENSION_CLASSES)

    def _decorators(self):
        import importlib

        return importlib.import_module(
            "tts_webui.extensions_loader.decorator_extensions"
        )

    def test_decorators_load_what_go_lists(self):
        de = self._decorators()
        module = mock.Mock(spec=[])
        module.decorator_plain = lambda fn: fn
        module.decorator_gen_generator = lambda fn: fn
        module.decorator_skipped = lambda fn: fn  # named in disabled_decorators
        module.helper = lambda: None
        with mock.patch.object(
            de.importlib, "import_module", return_value=module
        ) as imp:
            wrappers, gen_wrappers = de._load_decorators("outer")
        self.assertEqual([c.args[0] for c in imp.call_args_list], ["deco.one.main"])
        self.assertEqual(wrappers, [module.decorator_plain])
        self.assertEqual(gen_wrappers, [module.decorator_gen_generator])

    def test_decorator_output_and_failed_import(self):
        import contextlib
        import io

        de = self._decorators()
        out = io.StringIO()
        with (
            contextlib.redirect_stdout(out),
            mock.patch.object(
                de.importlib, "import_module", side_effect=ImportError("nope")
            ),
        ):
            self.assertEqual(de._load_decorators("outer"), ([], []))
        text = out.getvalue()
        self.assertIn("Skipping disabled decorator extension Off", text)
        self.assertIn("Failed to load: nope", text)
        self.assertNotIn(
            "Failed to load: cannot unpack", text
        )  # the old loader's message for a disabled one

    def test_extension_processes_get_the_list_from_go_through_the_environment(self):
        de = self._decorators()
        handed = {
            "outer": {"extensions": [X("deco.env", "Env")]},
            "inner": {"extensions": []},
        }
        env = {
            k: v for k, v in os.environ.items() if k != "TTS_CORE_URL"
        }  # no control API there
        env[de.DECORATORS_ENV] = json.dumps(handed)
        module = mock.Mock(spec=[])
        module.decorator_env = lambda fn: fn
        asked = len(self.stub.requests)
        with (
            mock.patch.dict(os.environ, env, clear=True),
            mock.patch.object(
                de.importlib, "import_module", return_value=module
            ) as imp,
        ):
            wrappers, _ = de._load_decorators("outer")
        self.assertEqual(wrappers, [module.decorator_env])
        self.assertEqual(imp.call_args.args[0], "deco.env.main")
        self.assertEqual(len(self.stub.requests), asked)  # no call to Go

    def test_core_off_raises(self):
        env = {k: v for k, v in os.environ.items() if k != "TTS_CORE_URL"}
        with mock.patch.dict(os.environ, env, clear=True):
            with self.assertRaises(CoreBridgeError):
                bridge.extcatalog.resolve("interface", "tools")
            from tts_webui.extensions_loader import interface_extensions as ie

            with self.assertRaises(CoreBridgeError):
                ie.autostart_extension_class("tools")


class ExtensionsBridgeTest(unittest.TestCase):
    """bridge.extensions: Go starts, stops and watches the extension processes."""

    def setUp(self):
        self.stub = Stub()
        self.addCleanup(self.stub.close)
        env = mock.patch.dict(
            os.environ, {"TTS_CORE_URL": self.stub.url, "TTS_CORE_TOKEN": "tok"}
        )
        env.start()
        self.addCleanup(env.stop)
        poll = mock.patch("tts_webui.core_bridge.extensions.POLL_SECONDS", 0)
        poll.start()
        self.addCleanup(poll.stop)

    def test_start_sends_the_proxy_host_and_nothing_else(self):
        self.assertEqual(
            bridge.extensions.start("ext.one", "http://localhost:7778"),
            {"port": 41234, "pid": 99},
        )
        method, op, _, body, token = self.stub.requests[0]
        self.assertEqual((method, op, token), ("POST", "start", "tok"))
        self.assertEqual(body, {"openai_proxy_host": "http://localhost:7778"})
        bridge.extensions.start("ext.one")
        self.assertEqual(self.stub.requests[1][3], {})

    def test_stop_treats_an_unknown_extension_as_stopped(self):
        bridge.extensions.stop("ext.one")
        self.stub.ext_stop = (404, {"error": "not found"})
        bridge.extensions.stop("ext.one")
        self.stub.ext_stop = (500, {"error": "did not exit"})
        with self.assertRaises(CoreBridgeError) as cm:
            bridge.extensions.stop("ext.one")
        self.assertEqual(cm.exception.status, 500)
        self.assertIn("did not exit", str(cm.exception))

    def test_wait_ready_polls_until_ready(self):
        self.stub.ext_polls = [STARTING, STARTING, READY]
        self.assertEqual(bridge.extensions.wait_ready("ext.one")["state"], "ready")
        self.assertEqual([r[1] for r in self.stub.requests], ["extensions"] * 3)

    def test_wait_ready_raises_with_gos_reason(self):
        failed = [
            {
                "package": "ext.one",
                "port": 1,
                "pid": 9,
                "state": "failed",
                "error": "exited before ready (code 1)",
            }
        ]
        self.stub.ext_polls = [STARTING, failed]
        with self.assertRaises(CoreBridgeError) as cm:
            bridge.extensions.wait_ready("ext.one")
        self.assertIn("exited before ready (code 1)", str(cm.exception))
        self.stub.ext_polls = [[]]
        with self.assertRaises(CoreBridgeError) as cm:
            bridge.extensions.wait_ready("ext.one")
        self.assertIn("not running", str(cm.exception))
        self.stub.ext_polls = [STARTING]
        with self.assertRaises(CoreBridgeError) as cm:
            bridge.extensions.wait_ready("ext.one", timeout=0)
        self.assertIn("did not start", str(cm.exception))

    def test_core_off_raises(self):
        with mock.patch.dict(os.environ, clear=False):
            os.environ.pop("TTS_CORE_URL")
            with self.assertRaises(CoreBridgeError) as cm:
                bridge.extensions.start("ext.one")
            self.assertIn("TTS_CORE_URL", str(cm.exception))


class InstallCallersTest(unittest.TestCase):
    """Install, update, uninstall and check go through Go, by package name."""

    def setUp(self):
        self.stub = Stub()
        self.addCleanup(self.stub.close)
        env = mock.patch.dict(
            os.environ, {"TTS_CORE_URL": self.stub.url, "TTS_CORE_TOKEN": "tok"}
        )
        env.start()
        self.addCleanup(env.stop)

    def test_install_handlers_send_only_the_package_name(self):
        self.assertEqual(
            list(bridge.extcatalog.install("a.one")),
            ["Collecting x", "Collecting x<br />Installed x"],
        )
        self.assertEqual(list(bridge.extcatalog.uninstall("a.one")), ["Removed x"])
        self.assertEqual(
            list(bridge.extcatalog.check_dependencies("a.one")), ["Would install y"]
        )
        self.assertEqual(
            [(r[1], r[3]) for r in self.stub.requests],
            [
                ("install", {"package_name": "a.one"}),
                ("uninstall", {"package_name": "a.one"}),
                ("check-dependencies", {"package_name": "a.one"}),
            ],
        )

    def test_update_check(self):
        self.assertEqual(bridge.extcatalog.latest_version("a.one"), "1.2.3")
        self.assertEqual(
            self.stub.requests[0][1:4],
            ("latest-version", {}, {"package_name": "a.one"}),
        )

    def test_no_install_logic_is_left_in_the_loader(self):
        import tts_webui.extensions_loader.interface_extensions as ie

        with open(ie.__file__, encoding="utf-8") as f:
            src = f.read()
        for gone in (
            "pip_install",
            "venv_setup",
            "get_torch_command",
            "subprocess",
            "find_spec",
            "importlib.metadata",
            "os.path.exists",
            ".venvs",
        ):
            self.assertNotIn(gone, src)
        self.assertFalse(
            os.path.exists(os.path.join("tts_webui", "utils", "get_torch_command.py"))
        )

    def test_core_off_raises(self):
        env = {k: v for k, v in os.environ.items() if k != "TTS_CORE_URL"}
        with mock.patch.dict(os.environ, env, clear=True):
            with self.assertRaises(CoreBridgeError):
                list(bridge.extcatalog.check_dependencies("a.one"))
            with self.assertRaises(CoreBridgeError):
                bridge.extcatalog.latest_version("a.one")


class LaunchTest(unittest.TestCase):
    def setUp(self):
        self.stub = Stub()
        self.addCleanup(self.stub.close)
        env = mock.patch.dict(
            os.environ, {"TTS_CORE_URL": self.stub.url, "TTS_CORE_TOKEN": "tok"}
        )
        env.start()
        self.addCleanup(env.stop)

    def test_options_come_from_go(self):
        got = bridge.launch.options()
        self.assertEqual(got["options"]["server_port"], 27700)
        self.assertEqual(
            got["lines"], ["Starting Gradio server: http://127.0.0.1:27700"]
        )
        self.assertEqual(self.stub.requests[0][:4], ("GET", "options", {}, None))
        with self.assertRaises(TypeError):
            bridge.launch.options("x")

    def test_core_off_raises(self):
        env = {k: v for k, v in os.environ.items() if k != "TTS_CORE_URL"}
        with mock.patch.dict(os.environ, env, clear=True):
            with self.assertRaises(CoreBridgeError):
                bridge.launch.options()


if __name__ == "__main__":
    unittest.main()
