"""What the Gradio host does at start, now that it builds no tabs.

The React UI lists and opens every extension (Go serves the catalog), and the Go
core starts the engines that are set to "Start with the app" (core/internal/
launcher/autostart.go). What is left here is the legacy OpenAI TTS API server
behind the Go listener.
"""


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
