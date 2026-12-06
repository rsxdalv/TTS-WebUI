import gradio as gr
import torch
import os

from typing import TYPE_CHECKING

from tts_webui.utils.manage_model_state import manage_model_state
from tts_webui.utils.list_dir_models import unload_model_button

if TYPE_CHECKING:
    from transformers import Pipeline


def extension__tts_generation_webui():
    transcribe_ui()
    return {
        "package_name": "tts_webui_extension.whisper",
        "name": "Whisper",
        "requirements": "git+https://github.com/rsxdalv/tts_webui_extension.whisper@main",
        "description": "Whisper allows transcribing audio files.",
        "extension_type": "interface",
        "extension_class": "speech-to-text",
        "author": "rsxdalv",
        "extension_author": "rsxdalv",
        "license": "MIT",
        "website": "https://github.com/rsxdalv/tts_webui_extension.whisper",
        "extension_website": "https://github.com/rsxdalv/tts_webui_extension.whisper",
        "extension_platform_version": "0.0.2",
    }


@manage_model_state("whisper")
def get_model(
    model_name="openai/whisper-tiny.en",
    torch_dtype=torch.float16,
    device="cuda:0",
    compile=False,
):
    from transformers import AutoModelForSpeechSeq2Seq
    from transformers import AutoProcessor

    model = AutoModelForSpeechSeq2Seq.from_pretrained(
        model_name, torch_dtype=torch_dtype, low_cpu_mem_usage=True
    ).to(device)
    if compile:
        model.generation_config.cache_implementation = "static"
        model.generation_config.max_new_tokens = 256
        model.forward = torch.compile(
            model.forward, mode="reduce-overhead", fullgraph=True
        )

    processor = AutoProcessor.from_pretrained(model_name)

    return model, processor


local_dir = os.path.join("data", "models", "whisper")
local_cache_dir = os.path.join(local_dir, "cache")

# `transcribe` is exposed as an api_name, so model_name arrives straight from
# the client. from_pretrained() will happily download and load any repository,
# and legacy .bin checkpoints are unpickled, so an unconstrained value here is
# remote code execution. Keep this list in sync with the dropdown below.
ALLOWED_MODELS = [
    "openai/whisper-tiny.en",
    "openai/whisper-small.en",
    "openai/whisper-medium.en",
    "openai/whisper-large-v3",
]


@manage_model_state("whisper-pipe")
def get_pipe(model_name, device="cuda:0") -> "Pipeline":
    from transformers import pipeline

    torch_dtype = torch.float16

    model, processor = get_model(
        # model_name, torch_dtype=torch.float16, device=device, compile=False
        model_name,
        torch_dtype=torch_dtype,
        device=device,
        compile=False,
    )
    return pipeline(
        "automatic-speech-recognition",
        model=model,
        tokenizer=processor.tokenizer,
        feature_extractor=processor.feature_extractor,
        # chunk_length_s=30,
        # batch_size=16,  # batch size for inference - set based on your device
        torch_dtype=torch.float16,
        model_kwargs={"cache_dir": local_cache_dir},
        device=device,
    )


def transcribe(inputs, model_name="openai/whisper-tiny.en"):
    if inputs is None:
        raise gr.Error(
            "No audio file submitted! Please record an audio before submitting your request."
        )

    if model_name not in ALLOWED_MODELS:
        raise gr.Error(f"Unsupported model: {model_name}")

    pipe = get_pipe(model_name)

    result = pipe(
        inputs,
        generate_kwargs=(
            {"task": "transcribe"} if model_name == "openai/whisper-large-v3" else {}
        ),
        return_timestamps=True,
    )
    return result["text"]


MULTILINGUAL_MODELS = ["openai/whisper-large-v3"]


def transcribe_detailed(inputs, model_name="openai/whisper-tiny.en", language=""):
    """The API behind /v1/audio/transcriptions (the core calls it as
    `whisper_transcribe_detailed`): the text and the timed chunks, as one dict.
    `language` (a name or code such as "en" or "german") only works with a
    multilingual model; empty lets the model decide. A refusal is returned as
    {"error": message}: over the call API a raised gr.Error arrives without its text."""
    if inputs is None:
        return {"error": "No audio file submitted!"}

    if model_name not in ALLOWED_MODELS:
        return {"error": f"Unsupported model: {model_name}"}

    generate_kwargs = {"task": "transcribe"} if model_name in MULTILINGUAL_MODELS else {}
    language = (language or "").strip().lower()
    if language:
        if model_name not in MULTILINGUAL_MODELS:
            return {"error": f"{model_name} is English only: it takes no language"}
        if not language.isalpha() or len(language) > 20:
            return {"error": f"Unsupported language: {language!r}"}
        generate_kwargs["language"] = language

    result = get_pipe(model_name)(
        inputs, generate_kwargs=generate_kwargs, return_timestamps=True
    )
    chunks = []
    for c in result.get("chunks") or []:
        start, end = c["timestamp"]
        chunks.append({"start": start, "end": end, "text": c["text"]})
    return {"text": result["text"], "chunks": chunks, "model": model_name}


def transcribe_ui():
    gr.Markdown(
        "Transcribe long-form microphone or audio inputs with the click of a button! Demo uses the"
        " checkpoint [openai/whisper-tiny.en](https://huggingface.co/openai/whisper-tiny.en) by default and 🤗 Transformers to transcribe audio files"
        " of arbitrary length."
    )

    with gr.Row():
        with gr.Column():
            audio = gr.Audio(label="Audio", type="filepath", sources="upload")
            model_dropdown = gr.Dropdown(
                choices=ALLOWED_MODELS,
                label="Model",
                value="openai/whisper-tiny.en",
            )
        with gr.Column():
            text = gr.Textbox(label="Transcription", interactive=False)

    with gr.Row():
        unload_model_button("whisper-pipe")
        unload_model_button("whisper")

        transcribe_button = gr.Button("Transcribe", variant="primary")

    transcribe_button.click(
        fn=transcribe,
        inputs=[audio, model_dropdown],
        outputs=[text],
        api_name="whisper_transcribe",
    )

    # Hidden: the API of the core's /v1/audio/transcriptions (timed chunks, a language).
    # The model is a text field, not the dropdown: a value outside the dropdown is refused
    # by Gradio before the function runs, with no message; transcribe_detailed has its own check.
    api_model = gr.Textbox(visible=False, value="openai/whisper-tiny.en")
    api_language = gr.Textbox(visible=False, value="")
    api_result = gr.JSON(visible=False)
    gr.Button(visible=False).click(
        fn=transcribe_detailed,
        inputs=[audio, api_model, api_language],
        outputs=[api_result],
        api_name="whisper_transcribe_detailed",
    )


if __name__ == "__main__":
    if "demo" in locals():
        locals()["demo"].close()

    with gr.Blocks() as demo:
        with gr.Tab("Whisper"):
            transcribe_ui()

    demo.queue().launch()
