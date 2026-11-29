"""What the Gradio host does at start, now that it builds no tabs.

The React UI lists and opens every extension (Go serves the catalog), so the host
keeps two jobs: the legacy OpenAI TTS API server behind the Go listener, and the
autostart of the extensions that run in their own venv.
"""

from tts_webui.extensions_loader.interface_extensions import (
    autostart_extension_class,
)

# The extension classes of the catalog that hold engines (extensions.json).
EXTENSION_CLASSES = [
    "text-to-speech",
    "speech-to-text",
    "audio-music-generation",
    "audio-conversion",
    "conversational-ai",
    "outputs",
    "tools",
    "tutorials",
]


def prestart_openai_api_server():
    try:
        from tts_webui.gradio.openai_api_endpoints import start_legacy_server

        if start_legacy_server():
            print("[prestart] OpenAI TTS API server started behind the Go core")
            return
        import importlib

        module = importlib.import_module("tts_webui_extension.openai_tts_api.main")
        fn = getattr(module, "start_server__tts_generation_webui", None)
        if fn is not None:
            print("[prestart] Starting OpenAI TTS API server")
            fn()
    except Exception as e:
        print(f"[prestart] Failed to start OpenAI TTS API server: {e}")


def start(config):
    prestart_openai_api_server()
    for extension_class in EXTENSION_CLASSES:
        autostart_extension_class(extension_class)
