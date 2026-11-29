"""Serves an engine on the OpenAI API from this repository's adapters.

An adapter is a module ``tts_webui/openai_adapters/<name>.py`` where ``<name>`` is the
last part of the engine's package (``tts_webui_extension.kokoro`` -> ``kokoro.py``). It
defines:

    MODELS = ("kokoro",)    # names the engine registers; the catalog's "openai_model"
                            # is the first one
    def tts_fn(model, text, voice, speed, params) -> bytes | dict | (rate, array)
    def voices_fn(model) -> [{"value": ..., "label": ...}]
    def stream_fn(model, text, voice, speed, params) -> iterable of bytes   # optional

``stream_fn`` is optional: it answers requests with ``stream: true`` with a streamed
WAV (see ``server.wav_stream``); an adapter without it answers them with the whole WAV.

``maybe_register`` is called by ``tts_webui.extensions_loader.proxy_harness`` after the
engine's UI is built, in the engine's own process, with the engine's venv. The adapter
imports the engine lazily inside ``tts_fn`` (the engine is importable there; it is not in
any other process). Nothing happens unless the core set OPENAI_PROXY_HOST, and an
engine that registers itself (``<package>/openai_api_adapter.py``, as MMS and a
recent Kokoro do) is left alone.
"""

import importlib
import importlib.util
import os
import traceback

PACKAGE_PREFIX = "tts_webui.openai_adapters"


def adapter_name(package_name: str) -> str:
    return package_name.rsplit(".", 1)[-1]


def has_own_adapter(package_name: str) -> bool:
    """True when the engine's package registers itself (openai_api_adapter.py)."""
    try:
        return importlib.util.find_spec(f"{package_name}.openai_api_adapter") is not None
    except (ImportError, ValueError):
        return False


def load_adapter(package_name: str):
    """The adapter module for the engine, or None when there is none."""
    name = f"{PACKAGE_PREFIX}.{adapter_name(package_name)}"
    try:
        spec = importlib.util.find_spec(name)
    except (ImportError, ValueError):
        return None
    if spec is None:
        return None
    return importlib.import_module(name)


def maybe_register(package_name: str):
    """Starts the OpenAI server of the engine and registers it. Returns the server
    thread, or None when there was nothing to do. Never raises: a broken adapter
    must not take the engine's own UI down."""
    host = os.environ.get("OPENAI_PROXY_HOST")
    if not host or not package_name:
        return None
    try:
        if has_own_adapter(package_name):
            return None
        adapter = load_adapter(package_name)
        if adapter is None:
            return None
        from .server import serve_models

        return serve_models(
            adapter.MODELS,
            adapter.tts_fn,
            adapter.voices_fn,
            register_with=host,
            stream_fn=getattr(adapter, "stream_fn", None),
        )
    except Exception as e:
        print(f"Could not serve {package_name} on the OpenAI API: {e}")
        traceback.print_exc()
        return None
