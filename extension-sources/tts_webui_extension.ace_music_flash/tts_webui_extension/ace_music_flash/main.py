import gradio as gr

PACKAGE = "tts_webui_extension.ace_music_flash"


def extension__tts_generation_webui():
    ui_wrapper()
    return {
        "package_name": PACKAGE,
        "name": "ACE Music v1 Flash",
        "requirements": "git+https://github.com/rsxdalv/tts_webui_extension.ace_music_flash@main",
        "description": "ACE Music v1 Flash: open-source full-song generation with vocals; 8 GB of VRAM, runs through the upstream acemusic service (CUDA/vLLM, MLX on Apple silicon, ROCm)",
        "extension_type": "interface",
        "extension_class": "audio-music-generation",
        "author": "ACE Music",
        "extension_author": "rsxdalv",
        "license": "MIT (extension); Apache-2.0 (upstream code); ACE Music v1 Flash Community License (weights)",
        "website": "https://github.com/ACE-Music/ACE-Music-V1-Flash",
        "extension_website": "https://github.com/rsxdalv/tts_webui_extension.ace_music_flash",
        "extension_platform_version": "0.0.1",
    }


def ui_wrapper():
    from .gradio_app import ui

    ui()


if __name__ == "__main__":
    if "demo" in locals():
        locals()["demo"].close()
    with gr.Blocks() as demo:
        extension__tts_generation_webui()
    demo.launch()
