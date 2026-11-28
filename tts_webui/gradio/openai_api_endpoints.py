"""The two Gradio endpoints the Go core uses for the OpenAI TTS API extension.

The extension's server runs as a thread of this process, and its presets live in
this process's memory, so Go (which serves the React page for it) can start the
server and refresh the presets only by calling into Gradio. They used to exist
as a side effect of the extension's Gradio tab; the tab is not built any more
(extensions.json "react_page"), so they are registered here, with no UI.
"""

import os

import gradio as gr

# The Go core serves the public port of the OpenAI TTS API and hands this process
# the loopback port its Python server must use behind it (core/internal/launcher/
# openai_api.go). Unset when Gradio runs without the Go core.
LEGACY_PORT_ENV = "TTS_OPENAI_API_LEGACY_PORT"

_legacy_started = False


def legacy_port():
    try:
        return int(os.environ[LEGACY_PORT_ENV])
    except (KeyError, ValueError):
        return None


def start_legacy_server():
    """Starts the extension's server on the internal port, once. False when the
    Go core handed no port (the caller then starts it the old way)."""
    global _legacy_started
    port = legacy_port()
    if port is None:
        return False
    if not _legacy_started:
        _extension_main().activate_api("127.0.0.1", port)
        _legacy_started = True
    return True


def _extension_main():
    import importlib

    try:
        return importlib.import_module("tts_webui_extension.openai_tts_api.main")
    except Exception as e:
        raise gr.Error(f"The OpenAI TTS API extension is not installed: {e}")


def activate_api(host: str, port: int):
    """Starts the extension's server (a thread of this process). Behind the Go core
    it listens on the internal port whatever is asked; otherwise on host:port."""
    if start_legacy_server():
        return {"status": "success"}
    return _extension_main().activate_api(host, int(port))


def reload_presets():
    """Reads the presets file again: Go wrote it, the server reads the in-memory copy."""
    _extension_main()
    from tts_webui_extension.openai_tts_api.utils.presets import preset_manager

    preset_manager.presets = preset_manager.load_presets()
    return {"status": "success"}


def register_openai_api_endpoints():
    """Call inside the gr.Blocks context."""
    gr.api(activate_api, api_name="activate_api")
    gr.api(reload_presets, api_name="open_ai_api_reload_presets")
