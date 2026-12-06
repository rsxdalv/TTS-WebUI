import gradio as gr
from .tangoflux_tab import tangoflux_tab


def ui():
    tangoflux_tab()


def extension__tts_generation_webui():
    ui()

    return {
        "package_name": "tts_webui_extension.tangoflux",
        "name": "TangoFlux",
        "requirements": "git+https://github.com/rsxdalv/tts_webui_extension.tangoflux@main",
        "description": "TangoFlux makes 44.1 kHz stereo sound effects and soundscapes (1 to 30 s) from text. Weights are for non-commercial research use only.",
        "extension_type": "interface",
        "extension_class": "audio-music-generation",
        "author": "declare-lab",
        "extension_author": "rsxdalv",
        "license": "Non-commercial research only (weights: Stability AI Community License and academic-only data)",
        "website": "https://github.com/declare-lab/TangoFlux",
        "extension_website": "https://github.com/rsxdalv/tts_webui_extension.tangoflux",
        "extension_platform_version": "0.0.1",
    }


if __name__ == "__main__":
    with gr.Blocks() as demo:
        ui()

    demo.launch(server_port=7772)
