"""Serve an extension's tab without Gradio: `python -m tts_webui.zero_gradio.shim_harness`.

The counterpart of tts_webui.extensions_loader.proxy_harness for the "shim" variant of an engine. The Go core
starts it with the same environment (TTS_WEBUI_EXTENSION_PACKAGE, GRADIO_SERVER_PORT) and with
tts_webui/zero_gradio/shim first on PYTHONPATH, so `import gradio` below, and in the extension, is the shim.

    GET  /config                              the UI description (Gradio /config shape)
    POST /gradio_api/call/{api_name}          {"data": [...]} -> {"event_id": ...}
    GET  /gradio_api/call/{api_name}/{id}     SSE: progress / info / complete / error
    GET  /gradio_api/file/{id}/{name}         generated audio, only files this process made

It listens on 127.0.0.1 only; the router (same origin as the frontend) is what the browser talks to. Cross-origin
access is off unless TTS_SHIM_CORS_ORIGINS lists origins (development only).
"""

import atexit
import contextvars
import importlib
import json
import os
import queue
import shutil
import tempfile
import threading
import time
import uuid
from pathlib import Path

import gradio as gr
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, StreamingResponse

PKG = os.environ.get("TTS_WEBUI_EXTENSION_PACKAGE", "")
PORT = int(os.environ.get("GRADIO_SERVER_PORT", "0") or 0)
CORS_ORIGINS = [
    o.strip()
    for o in os.environ.get("TTS_SHIM_CORS_ORIGINS", "").split(",")
    if o.strip()
]

# Generated audio lives in a folder of this process only, removed when it exits.
AUDIO_DIR = Path(tempfile.mkdtemp(prefix="tts-webui-shim-"))
atexit.register(shutil.rmtree, AUDIO_DIR, ignore_errors=True)
_files: dict[str, Path] = {}


def build_blocks(package: str):
    """Run the extension's own tab function under the shim and return what it recorded."""
    module = importlib.import_module(f"{package}.main")
    main_tab = getattr(module, "extension__tts_generation_webui")
    with gr.Blocks(title=package) as blocks:
        main_tab()
    return blocks


def _audio_sink(data: bytes, name: str) -> dict:
    fid = uuid.uuid4().hex
    path = AUDIO_DIR / f"{fid}.wav"
    path.write_bytes(data)
    _files[fid] = path
    return {
        "url": f"/gradio_api/file/{fid}/{name}",
        "orig_name": name,
        "mime_type": "audio/wav",
    }


def make_app(blocks) -> FastAPI:
    app = FastAPI()
    if CORS_ORIGINS:
        from fastapi.middleware.cors import CORSMiddleware

        app.add_middleware(
            CORSMiddleware,
            allow_origins=CORS_ORIGINS,
            allow_methods=["GET", "POST"],
            allow_headers=["content-type"],
        )
    runs: dict[str, "queue.Queue"] = {}

    @app.get("/config")
    def config():
        return blocks.config()

    @app.post("/gradio_api/call/{api_name}")
    def call(api_name: str, body: dict):
        dep = next((d for d in blocks.dependencies if d["api_name"] == api_name), None)
        if dep is None:
            raise HTTPException(404, f"no api_name {api_name!r}")
        event_id = uuid.uuid4().hex
        q: "queue.Queue" = queue.Queue()
        runs[event_id] = q
        data = body.get("data", [])

        def work():
            gr._events.set(q.put)
            t0 = time.time()
            try:
                out = gr.run_dependency(blocks, dep["id"], data)
                q.put(
                    {
                        "type": "complete",
                        "data": out,
                        "seconds": round(time.time() - t0, 2),
                    }
                )
            except Exception as e:  # noqa: BLE001
                import traceback

                traceback.print_exc()
                q.put({"type": "error", "data": f"{type(e).__name__}: {e}"})

        ctx = contextvars.copy_context()
        threading.Thread(target=lambda: ctx.run(work), daemon=True).start()
        return {"event_id": event_id}

    @app.get("/gradio_api/call/{api_name}/{event_id}")
    def stream(api_name: str, event_id: str):
        q = runs.get(event_id)
        if q is None:
            raise HTTPException(404, "unknown event")

        def gen():
            while True:
                try:
                    ev = q.get(timeout=15)
                except queue.Empty:
                    yield "event: heartbeat\ndata: null\n\n"
                    continue
                kind = ev.pop("type")
                payload = ev["data"] if kind in ("complete", "error") else ev
                yield f"event: {kind}\ndata: {json.dumps(payload)}\n\n"
                if kind in ("complete", "error"):
                    runs.pop(event_id, None)
                    return

        return StreamingResponse(gen(), media_type="text/event-stream")

    @app.get("/gradio_api/file/{fid}/{name}")
    def file(fid: str, name: str):
        path = _files.get(fid)
        if path is None:
            raise HTTPException(404)
        return FileResponse(path, media_type="audio/wav")

    return app


def main() -> None:
    import uvicorn

    if not PKG:
        raise SystemExit("TTS_WEBUI_EXTENSION_PACKAGE is not set")
    if not PORT:
        raise SystemExit("GRADIO_SERVER_PORT is not set")
    gr.audio_sink = _audio_sink
    app = make_app(build_blocks(PKG))
    uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="warning")


if __name__ == "__main__":
    main()
