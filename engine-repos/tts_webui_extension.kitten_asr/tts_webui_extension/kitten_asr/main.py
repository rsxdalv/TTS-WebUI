import json

import gradio as gr

from . import api

NOTICE = (
    "Kitten-ASR by [KittenML](https://github.com/KittenML/KittenTTS). The code is Apache-2.0. "
    "Small Enhanced is tagged Apache-2.0 on Hugging Face; Tiny and Medium Enhanced state no licence. "
    "The enhanced models add `[Emotion]`, `[delivery]`, `(emphasis)`, `[pause_...]`, non-verbal events and "
    "`[Accent='...']` to the text. On the enhanced models the context box is the reference transcript."
)


def transcribe(audio, model_name, language, context, quantization, device):
    """The tab: (text, text with tags, details as JSON)."""
    r = api.transcribe_detailed(audio, model_name, language, context, quantization, device)
    if "error" in r:
        raise gr.Error(r["error"])
    details = {k: v for k, v in r.items() if k not in ("text", "enriched_text", "chunks")}
    return r["text"], r.get("enriched_text", ""), json.dumps(details, ensure_ascii=False, indent=2)


def transcribe_detailed(audio, model_name=api.DEFAULT_MODEL, language="", context="", quantization="", device="auto"):
    """The call API: the whole result as one dict, a refusal as {"error": message}."""
    return api.transcribe_detailed(audio, model_name, language, context, quantization, device)


def unload():
    api.unload()
    return "Unloaded"


def kitten_asr_ui():
    gr.Markdown(NOTICE)
    with gr.Row():
        with gr.Column():
            audio = gr.Audio(label="Audio", type="filepath", sources=["upload", "microphone"])
            model = gr.Dropdown(
                choices=[(m["label"], name) for name, m in api.MODELS.items()],
                value=api.DEFAULT_MODEL,
                label="Model",
            )
            language = gr.Dropdown(
                choices=[("Detect", "")] + [(x, x) for x in api.LANGUAGES], value="", label="Language"
            )
            context = gr.Textbox(
                label="Context",
                info="Enhanced models: the reference transcript. Tiny: names or jargon to bias towards.",
                lines=2,
            )
            with gr.Accordion("Advanced", open=False):
                quantization = gr.Dropdown(
                    choices=[("Full precision", ""), ("int8 (smaller download)", "int8"), ("int4 (smallest download)", "int4")],
                    value="",
                    label="Quantized build (enhanced models only; expands to full precision in memory)",
                )
                device = gr.Dropdown(choices=list(api.DEVICES), value="auto", label="Device")
        with gr.Column():
            text = gr.Textbox(label="Transcription", interactive=False)
            enriched = gr.Textbox(label="With tags", interactive=False)
            details = gr.Code(label="Details", language="json", interactive=False)
    with gr.Row():
        unload_button = gr.Button("Unload model")
        button = gr.Button("Transcribe", variant="primary")

    inputs = [audio, model, language, context, quantization, device]
    button.click(fn=transcribe, inputs=inputs, outputs=[text, enriched, details], api_name="kitten_asr_transcribe")
    unload_button.click(fn=unload, inputs=[], outputs=[text], api_name="kitten_asr_unload")

    # Hidden: the whole result as JSON (the same shape as the Whisper engine's call API).
    # The model is a text field, not the dropdown: a value outside a dropdown is refused by
    # Gradio before the function runs, with no message; api.py has its own allow-list.
    api_model = gr.Textbox(visible=False, value=api.DEFAULT_MODEL)
    api_language = gr.Textbox(visible=False, value="")
    api_context = gr.Textbox(visible=False, value="")
    api_quantization = gr.Textbox(visible=False, value="")
    api_device = gr.Textbox(visible=False, value="auto")
    api_result = gr.JSON(visible=False)
    gr.Button(visible=False).click(
        fn=transcribe_detailed,
        inputs=[audio, api_model, api_language, api_context, api_quantization, api_device],
        outputs=[api_result],
        api_name="kitten_asr_transcribe_detailed",
    )


def extension__tts_generation_webui():
    kitten_asr_ui()
    return {
        "package_name": "tts_webui_extension.kitten_asr",
        "name": "Kitten-ASR",
        "requirements": "git+https://github.com/rsxdalv/tts_webui_extension.kitten_asr@main",
        "description": "Kitten-ASR speech-to-text with emotion, delivery, emphasis and accent tags (PyTorch, CPU or CUDA).",
        "extension_type": "interface",
        "extension_class": "speech-to-text",
        "author": "KittenML",
        "extension_author": "rsxdalv",
        "license": "Apache-2.0 (code); models: see README",
        "website": "https://github.com/KittenML/KittenTTS",
        "extension_website": "https://github.com/rsxdalv/tts_webui_extension.kitten_asr",
        "extension_platform_version": "0.0.2",
    }


if __name__ == "__main__":
    with gr.Blocks() as demo:
        with gr.Tab("Kitten-ASR"):
            kitten_asr_ui()

    demo.queue().launch(server_port=7772)
