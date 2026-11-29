"""The adapter base: server, registration, loader. No engine is imported.

Run from the repo root with a Python that has fastapi, uvicorn, numpy and scipy (the
Gradio host's venv does):
    python -m unittest tts_webui.openai_adapters.test_base
"""

import json
import os
import socket
import sys
import tempfile
import threading
import time
import types
import unittest
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer
from unittest import mock

import numpy as np

from tts_webui.openai_adapters import loader, server


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class FakeCore:
    """The Go listener's register routes."""

    def __init__(self):
        self.calls = []
        core = self

        class H(BaseHTTPRequestHandler):
            def _do(self):
                n = int(self.headers.get("Content-Length", 0))
                body = json.loads(self.rfile.read(n)) if n else None
                core.calls.append((self.command, self.path, body))
                self.send_response(200)
                self.end_headers()
                self.wfile.write(b"{}")

            do_POST = do_DELETE = _do

            def log_message(self, *a):
                pass

        self.httpd = HTTPServer(("127.0.0.1", 0), H)
        self.url = f"http://127.0.0.1:{self.httpd.server_port}"
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()

    def close(self):
        self.httpd.shutdown()
        self.httpd.server_close()


def get(url, headers=None, data=None):
    req = urllib.request.Request(url, data=data, headers=headers or {})
    with urllib.request.urlopen(req, timeout=10) as r:
        return r.status, r.read(), r.headers


def wait_until_up(port):
    for _ in range(100):
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=0.2):
                return
        except OSError:
            time.sleep(0.1)
    raise AssertionError("server did not start")


def tts_fn(model, text, voice, speed, params):
    tts_fn.seen = (model, text, voice, speed, params)
    return {"audio_out": (24000, np.zeros(2400, dtype=np.float32))}


def voices_fn(model):
    return [{"value": "a", "label": "A"}]


class ServerTest(unittest.TestCase):
    def setUp(self):
        self.core = FakeCore()
        self.addCleanup(self.core.close)
        env = mock.patch.dict(os.environ, {}, clear=False)
        env.start()
        self.addCleanup(env.stop)
        os.environ.pop("OAI_TTS_API_KEY", None)

    def start(self, models=("m1", "m2")):
        port = free_port()
        server.serve_models(models, tts_fn, voices_fn, register_with=self.core.url, port=port)
        wait_until_up(port)
        return port

    def test_speech_and_voices_and_registration(self):
        port = self.start()
        body = json.dumps({"model": "m1", "input": "hi", "voice": "none", "speed": 1.5, "params": {"k": 1}}).encode()
        status, wav, headers = get(
            f"http://127.0.0.1:{port}/v1/audio/speech", {"Content-Type": "application/json"}, body
        )
        self.assertEqual(status, 200)
        self.assertEqual(wav[:4], b"RIFF")
        self.assertEqual(headers["content-type"], "audio/wav")
        self.assertEqual(tts_fn.seen, ("m1", "hi", None, 1.5, {"k": 1}))  # "none" is no voice
        _, v, _ = get(f"http://127.0.0.1:{port}/v1/audio/voices/m1")
        self.assertEqual(json.loads(v), {"voices": [{"value": "a", "label": "A"}]})
        # every name is registered by address, with no key when none is set
        posts = [c for c in self.core.calls if c[0] == "POST"]
        self.assertEqual(
            [(c[1], c[2]["model"], c[2]["url"], c[2]["api_key"]) for c in posts],
            [("/tts_webui/proxy/register", m, f"http://127.0.0.1:{port}", None) for m in ("m1", "m2")],
        )

    def test_listens_on_loopback_only(self):
        port = self.start()
        with socket.create_connection(("127.0.0.1", port), timeout=1):
            pass
        others = [a[4][0] for a in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET)]
        for ip in others:
            if ip.startswith("127."):
                continue
            with self.assertRaises(OSError):
                socket.create_connection((ip, port), timeout=1)

    def test_the_key_is_enforced_and_registered(self):
        os.environ["OAI_TTS_API_KEY"] = "k"
        port = self.start(("m1",))
        with self.assertRaises(urllib.error.HTTPError) as cm:
            get(f"http://127.0.0.1:{port}/v1/audio/voices/m1")
        self.assertEqual(cm.exception.code, 401)
        status, _, _ = get(f"http://127.0.0.1:{port}/v1/audio/voices/m1", {"Authorization": "Bearer k"})
        self.assertEqual(status, 200)
        self.assertEqual(self.core.calls[0][2]["api_key"], "k")

    def test_a_failing_tts_is_a_500_with_the_reason(self):
        def boom(*a):
            raise RuntimeError("no gpu")

        port = free_port()
        server.serve_models(("m",), boom, voices_fn, register_with=self.core.url, port=port)
        wait_until_up(port)
        body = json.dumps({"model": "m", "input": "x"}).encode()
        with self.assertRaises(urllib.error.HTTPError) as cm:
            get(f"http://127.0.0.1:{port}/v1/audio/speech", {"Content-Type": "application/json"}, body)
        self.assertEqual(cm.exception.code, 500)
        self.assertIn("no gpu", cm.exception.read().decode())

    def test_wav_conversion_handles_channels_first_and_int16(self):
        wav = server.result_to_wav({"audio_out": (16000, np.zeros((1, 1600), dtype=np.float32))})
        self.assertEqual(wav[:4], b"RIFF")
        wav = server.result_to_wav({"audio_out": (16000, np.ones(1600, dtype=np.int32))})
        self.assertEqual(wav[:4], b"RIFF")


class LoaderTest(unittest.TestCase):
    def setUp(self):
        env = mock.patch.dict(os.environ, {}, clear=False)
        env.start()
        self.addCleanup(env.stop)
        os.environ.pop("OPENAI_PROXY_HOST", None)

    def test_nothing_without_the_proxy_host(self):
        with mock.patch.object(server, "serve_models") as serve:
            self.assertIsNone(loader.maybe_register("tts_webui_extension.kokoro"))
        serve.assert_not_called()

    def test_no_adapter_no_server(self):
        os.environ["OPENAI_PROXY_HOST"] = "http://127.0.0.1:1"
        with mock.patch.object(server, "serve_models") as serve:
            self.assertIsNone(loader.maybe_register("tts_webui_extension.not_an_engine"))
        serve.assert_not_called()

    def test_an_adapter_is_served_with_its_models(self):
        os.environ["OPENAI_PROXY_HOST"] = "http://127.0.0.1:1"
        fake = types.SimpleNamespace(MODELS=("fake",), tts_fn=tts_fn, voices_fn=voices_fn)
        with (
            mock.patch.object(loader, "load_adapter", return_value=fake),
            mock.patch.object(loader, "has_own_adapter", return_value=False),
            mock.patch.object(server, "serve_models", return_value="thread") as serve,
        ):
            self.assertEqual(loader.maybe_register("tts_webui_extension.fake"), "thread")
        serve.assert_called_once_with(
            ("fake",), tts_fn, voices_fn, register_with="http://127.0.0.1:1", stream_fn=None
        )

    def test_a_stream_fn_of_the_adapter_is_passed_on(self):
        os.environ["OPENAI_PROXY_HOST"] = "http://127.0.0.1:1"
        fake = types.SimpleNamespace(MODELS=("fake",), tts_fn=tts_fn, voices_fn=voices_fn, stream_fn=len)
        with (
            mock.patch.object(loader, "load_adapter", return_value=fake),
            mock.patch.object(loader, "has_own_adapter", return_value=False),
            mock.patch.object(server, "serve_models") as serve,
        ):
            loader.maybe_register("tts_webui_extension.fake")
        self.assertIs(serve.call_args.kwargs["stream_fn"], len)

    def test_an_engine_that_registers_itself_is_left_alone(self):
        os.environ["OPENAI_PROXY_HOST"] = "http://127.0.0.1:1"
        with tempfile.TemporaryDirectory() as d:
            pkg = os.path.join(d, "ownpkg_for_test")
            os.makedirs(pkg)
            for name in ("__init__.py", "openai_api_adapter.py"):
                open(os.path.join(pkg, name), "w").close()
            sys.path.insert(0, d)
            try:
                self.assertTrue(loader.has_own_adapter("ownpkg_for_test"))
                with mock.patch.object(server, "serve_models") as serve:
                    self.assertIsNone(loader.maybe_register("ownpkg_for_test"))
                serve.assert_not_called()
            finally:
                sys.path.remove(d)
        self.assertFalse(loader.has_own_adapter("not.a.package"))

    def test_a_broken_adapter_does_not_raise(self):
        os.environ["OPENAI_PROXY_HOST"] = "http://127.0.0.1:1"
        with (
            mock.patch.object(loader, "has_own_adapter", return_value=False),
            mock.patch.object(loader, "load_adapter", side_effect=RuntimeError("bad")),
        ):
            self.assertIsNone(loader.maybe_register("tts_webui_extension.x"))

    def test_the_adapter_is_named_after_the_package(self):
        self.assertEqual(loader.adapter_name("tts_webui_extension.kokoro"), "kokoro")
        self.assertEqual(loader.adapter_name("kokoro"), "kokoro")


if __name__ == "__main__":
    unittest.main()
