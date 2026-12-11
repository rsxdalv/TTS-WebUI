import hashlib
import io
import json
import stat
import tarfile
import threading
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest


@pytest.fixture(autouse=True)
def home(tmp_path, monkeypatch):
    monkeypatch.setenv("ACE_MUSIC_FLASH_HOME", str(tmp_path / "home"))
    return tmp_path / "home"


class FakeAce(ThreadingHTTPServer):
    """A stand-in for the acemusic service: identity, info, one song that finishes after two polls."""

    def __init__(self):
        super().__init__(("127.0.0.1", 0), _Handler)
        self.requests = []
        self.polls = 0
        self.fail = False
        self.readiness = "ready"
        self.shutdown_called = False
        threading.Thread(target=self.serve_forever, daemon=True).start()

    @property
    def port(self):
        return self.server_address[1]

    @property
    def base(self):
        return f"http://127.0.0.1:{self.port}"


class _Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _send(self, body, code=200, ctype="application/json"):
        data = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        srv = self.server
        srv.requests.append(("GET", self.path, None))
        if self.path == "/api/identity":
            return self._send({"service": "acemusic", "version": "0.1.0"})
        if self.path == "/api/info":
            return self._send({"readiness": srv.readiness, "busy": False})
        if self.path == "/api/sessions/abc123":
            return self._send({"id": "abc123", "status": "complete", "options": {"seed": 7, "caption": "x"}})
        if self.path.startswith("/api/sessions/abc123/events"):
            srv.polls += 1
            if srv.fail:
                return self._send({"events": [{"seq": 1, "event": "error", "message": "boom"}], "status": "failed"})
            if srv.polls < 2:
                return self._send({"events": [{"seq": 1, "event": "status", "status": "running", "seed": 7}], "status": "running"})
            return self._send({"events": [
                {"seq": 2, "event": "metadata", "metadata": {"bpm": 118, "keyscale": "A major", "duration": 30}},
                {"seq": 3, "event": "audio", "start": 0, "end": 48000 * 30, "sample_rate": 48000},
                {"seq": 4, "event": "status", "status": "complete"},
            ], "status": "complete"})
        if self.path == "/api/sessions/abc123/flac":
            return self._send(b"fLaC-fake", ctype="audio/flac")
        self._send({"error": "not found"}, 404)

    def do_POST(self):
        srv = self.server
        n = int(self.headers.get("Content-Length") or 0)
        body = json.loads(self.rfile.read(n) or b"{}")
        srv.requests.append(("POST", self.path, body))
        if self.path == "/api/sessions":
            if srv.readiness != "ready":
                return self._send({"error": "models are loading"}, 503)
            return self._send({"id": "abc123", "status": "running", "options": dict(body, seed=body.get("seed", 7))})
        if self.path == "/api/shutdown":
            srv.shutdown_called = True
            threading.Thread(target=srv.shutdown, daemon=True).start()
            return self._send({"shutting_down": True}, 202)
        if self.path.endswith("/stop"):
            return self._send({"id": "abc123", "status": "stopped"})
        self._send({"error": "not found"}, 404)


@pytest.fixture
def fake_ace():
    srv = FakeAce()
    yield srv
    srv.shutdown()
    srv.server_close()


FAKE_PROGRAM = b"#!/bin/sh\necho 'acemusic 0.1.0'\n"


def make_tar(member="acemusic", data=FAKE_PROGRAM, extra=()):
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as t:
        for name, payload in [(member, data), *extra]:
            info = tarfile.TarInfo(name)
            info.size = len(payload)
            info.mode = 0o755
            t.addfile(info, io.BytesIO(payload))
    return buf.getvalue()


def make_zip(member="acemusic.exe", data=FAKE_PROGRAM):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr(member, data)
    return buf.getvalue()


class ReleaseServer(ThreadingHTTPServer):
    def __init__(self, files):
        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_GET(h):
                name = h.path.rsplit("/", 1)[-1]
                if name not in files:
                    h.send_response(404)
                    h.end_headers()
                    return
                h.send_response(200)
                h.send_header("Content-Length", str(len(files[name])))
                h.end_headers()
                h.wfile.write(files[name])

        super().__init__(("127.0.0.1", 0), H)
        threading.Thread(target=self.serve_forever, daemon=True).start()

    @property
    def base(self):
        return f"http://127.0.0.1:{self.server_address[1]}"


@pytest.fixture
def release():
    servers = []

    def make(asset, archive, checksum=None):
        digest = checksum or hashlib.sha256(archive).hexdigest()
        srv = ReleaseServer({asset: archive, asset + ".sha256": f"{digest}  {asset}\n".encode()})
        servers.append(srv)
        return srv

    yield make
    for s in servers:
        s.shutdown()
        s.server_close()
