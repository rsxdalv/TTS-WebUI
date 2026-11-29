"""What is left of the interface-extension loader: autostart.

The Gradio host builds no tabs any more. The React UI lists every interface
extension (from the catalog the Go core serves) and opens it through its own
page, so nothing here imports an extension or draws a tab. The one thing the
tabs did on the side stays: an extension that runs in its own venv and is set
to "Start with the app" is started when the host starts. Go lists the
extensions of a class, in order, with their state (bridge.extcatalog.resolve).
"""

from tts_webui.config.config_utils import get_config_value
from tts_webui.core_bridge import bridge


def get_openai_api_host():
    port = get_config_value("extension_openai_tts_api", "port", 7778)
    return f"http://localhost:{port}"


def resolve_extension_class(extension_class):
    """Go lists the extensions of the class in tab order, with their state."""
    return bridge.extcatalog.resolve("interface", extension_class)["extensions"]


def _wants_autostart(ext):
    return (
        ext.get("proxy") == "native"
        and ext["enabled"]
        and ext["installed"]
        and ext["autostart"]
    )


def autostart_extension_class(extension_class, extensions=None):
    """Starts the own-venv extensions of the class that are enabled, installed
    and set to autostart. A failed start is printed, not raised."""
    if extensions is None:
        extensions = resolve_extension_class(extension_class)
    for ext in extensions:
        if not _wants_autostart(ext):
            continue
        package_name, title_name = ext["package_name"], ext["name"]
        try:
            started = bridge.extensions.start(package_name, get_openai_api_host())
            print(f"Autostart: {title_name} runs on port {started['port']}/{package_name}")
        except Exception as e:
            print(f"Autostart: could not start {title_name}: {e}")
