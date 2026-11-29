"""A small OpenAI-compatible speech server for one engine process.

This is the harness of the OpenAI TTS API extension (tts_webui_extension.
openai_tts_api.harness), kept in this repository so an engine's venv does not
need that package: every engine process runs ``python -m tts_webui.
extensions_loader.proxy_harness`` from this repository's root, so the code here
is always on its path. Needs only fastapi, uvicorn, numpy and scipy (the venvs
have them: gradio brings fastapi and uvicorn).

Routes (what the Go listener forwards to):

    POST /v1/audio/speech            body {model, input, voice, speed, response_format, params, stream}
    GET  /v1/audio/voices/{model}    {"voices": [{"value": ..., "label": ...}]}

The server binds 127.0.0.1, enforces OAI_TTS_API_KEY when it is set and
registers itself with the Go listener (OPENAI_PROXY_HOST) when it is up.
"""

import asyncio
import io
import json
import logging
import os
import threading
import urllib.error
import urllib.request
from contextlib import asynccontextmanager
from typing import Callable, Iterable, Optional

logger = logging.getLogger(__name__)

DEFAULT_GRADIO_PORT = 27770
PORT_OFFSET = 2000


def result_to_wav(result) -> bytes:
    """The tts-webui result ``{"audio_out": (sample_rate, array)}`` as WAV bytes."""
    import numpy as np
    from scipy.io import wavfile

    sample_rate, audio_data = result["audio_out"]
    audio_data = np.asarray(audio_data)
    # (channels, samples) -> (samples, channels): scipy wants samples first.
    if audio_data.ndim == 2 and audio_data.shape[0] <= 32:
        audio_data = audio_data.T
    buf = io.BytesIO()
    if audio_data.dtype in (np.float32, np.float64):
        peak = abs(audio_data).max() if audio_data.size else 0
        if peak > 1.0:
            audio_data = audio_data / peak
        wavfile.write(buf, sample_rate, audio_data.astype(np.float32))
    else:
        if audio_data.dtype != np.int16:
            audio_data = audio_data.astype(np.int16)
        wavfile.write(buf, sample_rate, audio_data)
    return buf.getvalue()


def _post_json(url: str, payload: dict, method: str = "POST", timeout: float = 10):
    data = None if payload is None else json.dumps(payload).encode()
    req = urllib.request.Request(
        url, data=data, method=method, headers={"Content-Type": "application/json"}
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        body = resp.read()
    return json.loads(body) if body else {}


def register(model: str, url: str, api_key: Optional[str], host: str) -> dict:
    """POST /tts_webui/proxy/register of the Go listener (a local program needs no key)."""
    result = _post_json(
        f"{host.rstrip('/')}/tts_webui/proxy/register",
        {"model": model, "url": url, "api_key": api_key},
    )
    print(f"Registered '{model}' -> {url}")
    return result


def unregister(model: str, host: str) -> None:
    try:
        _post_json(f"{host.rstrip('/')}/tts_webui/proxy/register/{model}", None, method="DELETE")
    except (urllib.error.URLError, OSError, ValueError) as e:
        logger.info("could not unregister '%s': %s", model, e)


def create_app(
    tts_fn: Callable,
    get_voices_fn: Callable,
    api_key: Optional[str] = None,
    on_startup: Optional[Callable] = None,
    on_shutdown: Optional[Callable] = None,
):
    from fastapi import FastAPI, HTTPException, Request, Response
    from pydantic import BaseModel, Field

    class SpeechRequest(BaseModel):
        model: str = Field(default="tts-1")
        input: str
        voice: Optional[str] = None
        speed: float = Field(default=1.0, ge=0.25, le=4.0)
        response_format: str = "wav"
        params: Optional[dict] = None
        stream: bool = False

    key = api_key or os.environ.get("OAI_TTS_API_KEY") or None

    @asynccontextmanager
    async def lifespan(_app):
        if on_startup:
            await asyncio.to_thread(on_startup)
        yield
        if on_shutdown:
            await asyncio.to_thread(on_shutdown)

    app = FastAPI(title="Engine OpenAI-compatible TTS", lifespan=lifespan)

    @app.middleware("http")
    async def auth(request: Request, call_next):
        if not key or request.url.path in ("/", "/docs", "/openapi.json"):
            return await call_next(request)
        header = request.headers.get("authorization") or ""
        provided = header.split(" ", 1)[1].strip() if header.lower().startswith("bearer ") else None
        if provided == key:
            return await call_next(request)
        return Response(status_code=401, content=b"Unauthorized")

    @app.post("/v1/audio/speech")
    def speech(req: SpeechRequest):
        voice = req.voice
        if not voice or voice.strip().lower() == "none":
            voice = None
        try:
            # a plain def: FastAPI runs it in a worker thread, so a long synthesis
            # does not block the event loop (health checks, other models)
            result = tts_fn(req.model, req.input, voice, req.speed, dict(req.params or {}))
            if isinstance(result, dict):
                result = result_to_wav(result)
            elif isinstance(result, tuple) and len(result) == 2 and isinstance(result[0], int):
                result = result_to_wav({"audio_out": result})
            return Response(content=result, media_type="audio/wav")
        except Exception as exc:
            logger.exception("tts_fn raised an error")
            raise HTTPException(status_code=500, detail=str(exc))

    @app.get("/v1/audio/voices/{model:path}")
    def voices(model: str):
        try:
            return {"voices": get_voices_fn(model)}
        except Exception as exc:
            logger.exception("get_voices_fn raised an error")
            raise HTTPException(status_code=500, detail=str(exc))

    return app


def default_port() -> int:
    return int(os.environ.get("GRADIO_SERVER_PORT", DEFAULT_GRADIO_PORT)) + PORT_OFFSET


def serve_models(
    models: Iterable[str],
    tts_fn: Callable,
    get_voices_fn: Callable,
    register_with: str,
    port: Optional[int] = None,
    host: str = "127.0.0.1",
) -> threading.Thread:
    """Starts the server in a daemon thread and registers every name in ``models``
    with the Go listener once it accepts connections."""
    import uvicorn

    models = list(models)
    port = port if port is not None else default_port()
    key = os.environ.get("OAI_TTS_API_KEY") or None
    url = f"http://127.0.0.1:{port}"

    def on_startup():
        for name in models:
            register(name, url, key, register_with)

    def on_shutdown():
        for name in models:
            unregister(name, register_with)

    app = create_app(tts_fn, get_voices_fn, api_key=key, on_startup=on_startup, on_shutdown=on_shutdown)
    server = uvicorn.Server(uvicorn.Config(app, host=host, port=port, log_level="info"))
    thread = threading.Thread(target=server.run, daemon=True, name=f"openai-{models[0]}-{port}")
    thread.start()
    return thread
