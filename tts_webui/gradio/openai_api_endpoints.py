"""The two Gradio endpoints the Go core uses for the OpenAI TTS API extension.

The extension's server runs as a thread of this process, and its presets live in
this process's memory, so Go (which serves the React page for it) can start the
server and refresh the presets only by calling into Gradio. They used to exist
as a side effect of the extension's Gradio tab; the tab is not built any more
(extensions.json "react_page"), so they are registered here, with no UI.
"""

import gradio as gr


def _extension_main():
    import importlib

    try:
        return importlib.import_module("tts_webui_extension.openai_tts_api.main")
    except Exception as e:
        raise gr.Error(f"The OpenAI TTS API extension is not installed: {e}")


def activate_api(host: str, port: int):
    """Starts the extension's server (a thread of this process) on host:port."""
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
