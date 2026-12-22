"""Serve an extension's tab without Gradio: `python -m tts_webui.zero_gradio.shim_harness`.

The counterpart of tts_webui.extensions_loader.proxy_harness for the "shim" variant of an engine. The Go core
starts it with the same environment (TTS_WEBUI_EXTENSION_PACKAGE, GRADIO_SERVER_PORT) and with
tts_webui/zero_gradio/shim first on PYTHONPATH, so `import gradio` below, and in the extension, is the shim.

    GET  /config                              the UI description (Gradio /config shape)
    POST /gradio_api/call/{api_name}          {"data": [...]} -> {"event_id": ...}
    GET  /gradio_api/call/{api_name}/{id}     SSE: progress / info / complete / error
    GET  /gradio_api/file/{id}/{name}         generated audio, only files this process made
    POST /gradio_api/upload                   multipart `files` -> ["<path>", ...]; a `file` input names one of these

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
from fastapi import FastAPI, HTTPException, Request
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
_files: dict[str, tuple[Path, str]] = {}  # id -> (file, media type)

# Files the page uploads (a tokenizer, a reference clip) live in a folder of this process too. A call may name only a path
# this route returned: the shim turns the page's FileData into that path for the extension's function (gr._from_wire).
UPLOAD_DIR = AUDIO_DIR / "uploads"
UPLOAD_MAX_BYTES = 200 * 1024 * 1024
_uploads: set[str] = set()


def _is_upload(path: str) -> bool:
    try:
        return str(Path(path).resolve()) in _uploads
    except (OSError, ValueError):
        return False


def _store_upload(name: str, chunks) -> str:
    """Write one uploaded file under a folder of its own and return its path; over the size limit it is removed and refused."""
    base = os.path.basename((name or "").replace("\\", "/")) or "file"
    base = (
        "".join(ch if ch.isalnum() or ch in "._- " else "_" for ch in base).strip(" .")
        or "file"
    )
    folder = UPLOAD_DIR / uuid.uuid4().hex
    folder.mkdir(parents=True)
    path = folder / base[:120]
    size = 0
    with open(path, "wb") as out:
        for chunk in chunks:
            size += len(chunk)
            if size > UPLOAD_MAX_BYTES:
                out.close()
                shutil.rmtree(folder, ignore_errors=True)
                raise HTTPException(
                    413, f"a file over {UPLOAD_MAX_BYTES // (1024 * 1024)} MB"
                )
            out.write(chunk)
    resolved = str(path.resolve())
    _uploads.add(resolved)
    return resolved


def build_blocks(package: str):
    """Run the extension's own tab function under the shim and return what it recorded."""
    module = importlib.import_module(f"{package}.main")
    main_tab = getattr(module, "extension__tts_generation_webui")
    with gr.Blocks(title=package) as blocks:
        main_tab()
    return blocks


# Types the page may show inline. Anything else (html, svg, scripts, ...) is stored as a plain download: a file an extension made
# is served from the app's own origin and must never run there.
_INLINE = (
    "audio/",
    "video/",
    "image/png",
    "image/jpeg",
    "image/gif",
    "image/webp",
    "image/bmp",
)


def _safe_mime(mime: str) -> str:
    return mime if mime.startswith(_INLINE) else "application/octet-stream"


def _file_sink(data: bytes, name: str, mime: str = "audio/wav") -> dict:
    """Keep a file the extension made (a clip, an image, a download) under an id and say where the page can fetch it."""
    fid = uuid.uuid4().hex
    suffix = "".join(ch for ch in Path(name or "").suffix if ch.isalnum() or ch == ".")[
        :12
    ]
    path = AUDIO_DIR / f"{fid}{suffix}"
    path.write_bytes(data)
    mime = _safe_mime(mime)
    _files[fid] = (path, mime)
    resolved = str(path.resolve())
    _uploads.add(resolved)  # an output may be the input of the next call
    return {
        "path": resolved,
        "url": f"/gradio_api/file/{fid}/{name}",
        "orig_name": name,
        "mime_type": mime,
    }


def _audio_sink(data: bytes, name: str) -> dict:
    return _file_sink(data, name, "audio/wav")


def _chunks(item, size: int = 1 << 20):
    """The bytes of an uploaded part, a piece at a time (the part is a file on disk or in memory: read it synchronously)."""
    f = item.file
    while True:
        chunk = f.read(size)
        if not chunk:
            return
        yield chunk


def make_app(blocks) -> FastAPI:
    gr.upload_check = (
        _is_upload  # calls may name only what this app's upload route stored
    )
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

    from tts_webui.generation import models

    models.register(app)  # GET /models, POST /models/unload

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
                payload = (
                    ev["data"] if kind in ("complete", "error", "generating") else ev
                )
                yield f"event: {kind}\ndata: {json.dumps(payload)}\n\n"
                if kind in ("complete", "error"):
                    runs.pop(event_id, None)
                    return

        return StreamingResponse(gen(), media_type="text/event-stream")

    @app.post("/gradio_api/upload")
    async def upload(request: Request):
        try:
            form = (
                await request.form()
            )  # needs python-multipart, which Gradio's own install brings
        except AssertionError as e:
            raise HTTPException(501, f"uploads need python-multipart: {e}")
        paths = []
        for item in form.getlist("files"):
            if not hasattr(item, "read"):
                continue
            paths.append(_store_upload(item.filename or "", _chunks(item)))
        if not paths:
            raise HTTPException(400, "no files")
        return paths

    @app.get("/gradio_api/file/{fid}/{name}")
    def file(fid: str, name: str):
        entry = _files.get(fid)
        if entry is None:
            raise HTTPException(404)
        path, mime = entry
        inline = mime != "application/octet-stream"
        return FileResponse(
            path,
            media_type=mime,
            headers={
                "X-Content-Type-Options": "nosniff",
                **({} if inline else {"Content-Disposition": "attachment"}),
            },
        )

    return app


def main() -> None:
    import uvicorn

    if not PKG:
        raise SystemExit("TTS_WEBUI_EXTENSION_PACKAGE is not set")
    if not PORT:
        raise SystemExit("GRADIO_SERVER_PORT is not set")
    gr.audio_sink = _audio_sink
    gr.file_sink = _file_sink
    app = make_app(build_blocks(PKG))
    uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="warning")


if __name__ == "__main__":
    main()
