import gradio as gr

from tts_webui.extensions_loader.interface_extensions import (
    handle_extension_class,
    has_gradio_tab,
    resolve_extension_class,
)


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


def all_tabs(config):
    prestart_openai_api_server()
    # The "extensions" (Extension Catalog) and "settings" (Gradio Settings, GPU
    # Info, Installed Packages, Model Location, Log Viewer) groups are not built
    # here any more: the React UI has them (Tools > Extension Catalog, Extension
    # Lists, Server Settings, GPU Info, Installed Packages, Model Location, Log
    # Viewer). Keep the group list in step with GROUPS in
    # frontend/src/functions/gradioTabs.ts.
    for name, extension_class in [
        ("💬 Text-to-Speech", "text-to-speech"),
        ("🎤 Speech-to-Text", "speech-to-text"),
        ("🎼 Audio & Music", "audio-music-generation"),
        ("🎙️ Transform", "audio-conversion"),
        ("🤖 Conversational AI", "conversational-ai"),
        ("📁 Outputs", "outputs"),
        ("🔧 Tools", "tools"),
        ("📚 Tutorials", "tutorials"),
    ]:
        extensions = resolve_extension_class(extension_class)
        if not extensions:
            # No tab to show (e.g. "tutorials" now that its only extension is
            # retired): skip the group instead of a page that says "select a tab".
            continue
        if not any(has_gradio_tab(e) for e in extensions):
            # Every entry is shown by the React UI: no group, but the entries are
            # still handled (a skipped extension on autostart is started here).
            handle_extension_class(extension_class, extensions)
            continue
        with gr.Tab(name), gr.Tabs():
            with gr.Tab("Main"):
                gr.Markdown(f"## {name}")
                gr.Markdown("Select a tab to start.")
            handle_extension_class(extension_class, extensions)
