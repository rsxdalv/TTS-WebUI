"""Orpheus TTS in TTS WebUI: the Gradio page (the engine's route is ``/orpheus_tts_generate``) and the call behind it.

The model code is in ``infer.py``; this file is the app's side: decorators (seed, wav, metadata, history), the model
state the Unload button uses, and the OpenAI API adapter's registration. Layout as the Kokoro extension.
"""

from __future__ import annotations

import gradio as gr

from tts_webui.decorators.decorator_add_base_filename import decorator_add_base_filename
from tts_webui.decorators.decorator_add_date import decorator_add_date
from tts_webui.decorators.decorator_add_model_type import decorator_add_model_type
from tts_webui.decorators.decorator_apply_torch_seed import decorator_apply_torch_seed
from tts_webui.decorators.decorator_log_generation import decorator_log_generation
from tts_webui.decorators.decorator_save_metadata import decorator_save_metadata
from tts_webui.decorators.decorator_save_wav import decorator_save_wav
from tts_webui.decorators.gradio_dict_decorator import dictionarize
from tts_webui.decorators.log_function_time import log_function_time
from tts_webui.extensions_loader.decorator_extensions import (
    decorator_extension_inner,
    decorator_extension_outer,
)
from tts_webui.utils.list_dir_models import unload_model_button
from tts_webui.utils.manage_model_state import manage_model_state
from tts_webui.utils.randomize_seed import randomize_seed_ui

from . import infer

NAMESPACE = "orpheus_tts"

NOTICE = (
    "**Orpheus TTS** (Canopy Labs): English speech in eight voices, with emotion tags in the text: "
    + " ".join(f"`{tag}`" for tag in infer.EMOTIONS)
    + ". Built with Llama. The first run downloads the model (2.1 GB, or 3.5 GB for Q8_0) and the SNAC decoder."
)


def extension__tts_generation_webui():
    ui()

    from .openai_api_adapter import register

    register()

    return {
        "package_name": "tts_webui_extension.orpheus",
        "name": "Orpheus TTS",
        "requirements": "git+https://github.com/rsxdalv/tts_webui_extension.orpheus@main",
        "description": "Orpheus TTS 3B (English, eight voices, emotion tags) through llama.cpp, without vLLM.",
        "extension_type": "interface",
        "extension_class": "text-to-speech",
        "author": "Canopy Labs",
        "extension_author": "rsxdalv",
        "license": "Apache-2.0 (model, built with Llama 3.2); MIT (this extension)",
        "website": "https://github.com/canopyai/Orpheus-TTS",
        "extension_website": "https://github.com/rsxdalv/tts_webui_extension.orpheus",
        "extension_platform_version": "0.0.1",
    }


@manage_model_state(NAMESPACE)
def get_model(model_name):
    """model_name is "quant|device": the model is reloaded when either changes."""
    quant, device = model_name.split("|")
    return infer.load(quant, device)


def tts(
    text,
    voice=infer.DEFAULT_VOICE,
    model_name=infer.DEFAULT_QUANT,
    temperature=0.6,
    top_p=0.8,
    repetition_penalty=1.1,
    device="auto",
    seed=-1,
    progress=None,
    **kwargs,
):
    """Text to speech. Returns {"audio_out": (sample_rate, float32 mono array), ...}."""
    progress = progress or (lambda *a, **k: None)
    try:
        infer.check_quant(model_name)
        progress(0, desc="Loading the model (the first time this downloads it)...")
        model = get_model(f"{model_name}|{device or 'auto'}")
        estimate = max(1.0, len((text or "").split()) * 0.4)  # seconds of speech: about 0.4 s a word

        def on_progress(seconds):
            progress(min(0.95, seconds / estimate), desc=f"Generating: {seconds:.0f} s of speech so far")

        result = infer.synthesize(
            model,
            text,
            voice,
            temperature=float(temperature),
            top_p=float(top_p),
            repetition_penalty=float(repetition_penalty),
            seed=int(seed),
            on_progress=on_progress,
        )
    except ValueError as e:  # what the user can fix: said as it is
        raise gr.Error(str(e)) from e
    if result.truncated_parts:
        gr.Warning(f"{result.truncated_parts} part(s) of the text were cut off at the length limit.")
    return {
        "audio_out": (result.sample_rate, result.audio),
        "seconds": round(result.seconds, 2),
        "generate_seconds": round(result.generate_seconds, 2),
        "parts": result.parts,
        "truncated_parts": result.truncated_parts,
        "device": result.device,
    }


@decorator_extension_outer
@decorator_apply_torch_seed
@decorator_save_metadata
@decorator_save_wav
@decorator_add_model_type("orpheus_tts")
@decorator_add_base_filename
@decorator_add_date
@decorator_log_generation
@decorator_extension_inner
@log_function_time
def tts_decorated(*args, **kwargs):
    return tts(*args, progress=gr.Progress(), **kwargs)


def ui():
    gr.Markdown("# Orpheus TTS")
    gr.Markdown(NOTICE)
    with gr.Row():
        with gr.Column():
            text = gr.Textbox(
                lines=5,
                label="Text",
                value="I finally got it working <laugh> and it only took the whole afternoon.",
            )
            voice = gr.Dropdown(infer.VOICES, value=infer.DEFAULT_VOICE, label="Voice")
            model_name = gr.Dropdown(
                [(v["label"], k) for k, v in infer.QUANTS.items()], value=infer.DEFAULT_QUANT, label="Model file"
            )
            generate_btn = gr.Button("Generate", variant="primary")
        with gr.Column():
            temperature = gr.Slider(0.1, 1.5, value=0.6, step=0.05, label="Temperature")
            top_p = gr.Slider(0.1, 1.0, value=0.8, step=0.05, label="Top P")
            repetition_penalty = gr.Slider(1.0, 1.5, value=1.1, step=0.05, label="Repetition penalty")
            device = gr.Dropdown(
                infer.DEVICES, value="auto", label="Device", info="auto: the GPU if llama.cpp can use it"
            )
            seed, randomize_seed_callback = randomize_seed_ui()
            unload_model_button(NAMESPACE)
    audio_out = gr.Audio(label="Generated audio", type="numpy")

    generate_btn.click(**randomize_seed_callback).then(
        **dictionarize(
            fn=tts_decorated,
            inputs={
                text: "text",
                voice: "voice",
                model_name: "model_name",
                temperature: "temperature",
                top_p: "top_p",
                repetition_penalty: "repetition_penalty",
                device: "device",
                seed: "seed",
            },
            outputs={
                "audio_out": audio_out,
                "metadata": gr.JSON(visible=False),
                "folder_root": gr.Textbox(visible=False),
            },
        ),
        api_name="orpheus_tts_generate",
    )


if __name__ == "__main__":
    with gr.Blocks() as demo:
        ui()
    demo.launch()
