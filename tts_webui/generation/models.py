"""Model lifecycle, seen from the host.

An engine keeps its model with `@manage_model_state("<name>")` on its loader, as
before. The host (the Go core, through the engine's own HTTP port) can now ask
what is loaded and free it, with no button and no Gradio endpoint per engine:

    GET  /models                       [{"namespace": "kokoro", "model_name": "hexgrad/Kokoro-82M"}]
    POST /models/unload                {"namespace": "kokoro"}, or {} for every model of the process

and a process can free its model by itself after a quiet time:

    TTS_WEBUI_MODEL_IDLE_SECONDS=300   unload what is loaded after 300 s without a generation
"""

import os
import threading
import time

from tts_webui.utils.manage_model_state import model_states, unload_model

IDLE_ENV = "TTS_WEBUI_MODEL_IDLE_SECONDS"

_last_use = time.monotonic()
_idle_thread = None


def loaded():
    return [
        {"namespace": ns, "model_name": state.get_model_name()}
        for ns, state in model_states.items()
        if state.get_model() is not None
    ]


def unload(namespace=None):
    """Free one namespace, or all of them. Returns what was loaded before."""
    before = loaded()
    for item in before:
        if namespace in (None, item["namespace"]):
            unload_model(item["namespace"], silent=True)
    return before


def touch():
    """A generation ran now: restarts the idle clock."""
    global _last_use
    _last_use = time.monotonic()


def start_idle_unloader(seconds=None, poll=5.0):
    """Unload after `seconds` of quiet (default from the environment; 0 or unset: never)."""
    global _idle_thread
    if seconds is None:
        try:
            seconds = float(os.environ.get(IDLE_ENV, "0") or 0)
        except ValueError:
            seconds = 0
    if seconds <= 0 or _idle_thread is not None:
        return None

    def loop():
        while True:
            time.sleep(min(poll, seconds))
            if loaded() and time.monotonic() - _last_use >= seconds:
                print(f"Idle for {seconds:g}s: unloading models")
                unload()

    _idle_thread = threading.Thread(target=loop, daemon=True, name="model-idle-unloader")
    _idle_thread.start()
    return _idle_thread


def register(app):
    """Add GET /models and POST /models/unload to a FastAPI/Starlette app."""
    from fastapi import Request

    @app.get("/models")
    def list_models():
        return loaded()

    @app.post("/models/unload")
    async def unload_models(request: Request):
        try:
            body = await request.json()
        except Exception:
            body = {}
        namespace = (body or {}).get("namespace")
        return {"unloaded": unload(namespace), "loaded": loaded()}

    start_idle_unloader()
