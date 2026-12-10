"""Kyutai TTS in TTS WebUI: the Gradio page (the engine's route is ``/kyutai_tts_generate``) and the call behind it.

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

NAMESPACE = "kyutai_tts"

NOTICE = (
    "**Kyutai TTS** (delayed streams modeling). The first run downloads the model: about 4.1 GB for the 1.6B model, 1.9 GB "
    "for the 0.75B one. The model is CC BY 4.0: credit Kyutai. A voice is one of Kyutai's pre-computed voices "
    "([kyutai/tts-voices](https://huggingface.co/kyutai/tts-voices)); **you cannot clone your own voice with it** "
    "(Kyutai did not release that). Voices from Expresso and EARS are non-commercial only; the label says which."
)


def extension__tts_generation_webui():
    ui()

    from .openai_api_adapter import register

    register()

    return {
        "package_name": "tts_webui_extension.kyutai_tts",
        "name": "Kyutai TTS",
        "requirements": "git+https://github.com/rsxdalv/tts_webui_extension.kyutai_tts@main",
        "description": "Kyutai TTS 1.6B (English and French, dialogue with two voices) and 0.75B (English) with Kyutai's pre-computed voices. No cloning from your own audio.",
        "extension_type": "interface",
        "extension_class": "text-to-speech",
        "author": "Kyutai",
        "extension_author": "rsxdalv",
        "license": "CC BY 4.0 (models); MIT (this extension); voices carry their own licences",
        "website": "https://github.com/kyutai-labs/delayed-streams-modeling",
        "extension_website": "https://github.com/rsxdalv/tts_webui_extension.kyutai_tts",
        "extension_platform_version": "0.0.1",
    }


@manage_model_state(NAMESPACE)
def get_model(model_name):
    """model_name is "repo|device|precision": the state is reloaded when any of the three changes."""
    repo, device, precision = model_name.split("|")
    return infer.load(repo, device, precision)


def tts(
    text,
    model_name=infer.DEFAULT_MODEL,
    voice=infer.DEFAULT_VOICE,
    voice2="",
    dialogue=False,
    cfg_coef=2.0,
    temperature=0.6,
    n_q=32,
    max_seconds=120,
    device="auto",
    precision="auto",
    progress=None,
    **kwargs,
):
    """Text to speech. Returns {"audio_out": (sample_rate, float32 mono array), ...}."""
    progress = progress or (lambda *a, **k: None)
    voices = [voice] + ([voice2] if dialogue and voice2 else [])
    try:
        infer.check_model(model_name)
        progress(0, desc="Loading the model (the first time this downloads it)...")
        model = get_model(f"{model_name}|{device or 'auto'}|{precision or 'auto'}")
        est = max(1.0, len((text or "").split()) * 0.4 + 1.0)  # seconds of speech: about 0.4 s a word

        def on_progress(seconds):
            progress(min(0.95, seconds / est), desc=f"Generating: {seconds:.0f} s of speech so far")

        result = infer.synthesize(
            model,
            text,
            voices,
            dialogue=bool(dialogue),
            cfg_coef=float(cfg_coef),
            temperature=float(temperature),
            n_q=int(n_q),
            max_seconds=float(max_seconds),
            on_progress=on_progress,
        )
    except ValueError as e:  # what the user can fix: said as it is
        raise gr.Error(str(e)) from e
    return {
        "audio_out": (result.sample_rate, result.audio),
        "seconds": round(result.seconds, 2),
        "generate_seconds": round(result.generate_seconds, 2),
        "n_q": result.n_q,
        "cfg_coef": result.cfg_coef,
        "device": result.device,
    }


@decorator_extension_outer
@decorator_apply_torch_seed
@decorator_save_metadata
@decorator_save_wav
@decorator_add_model_type("kyutai_tts")
@decorator_add_base_filename
@decorator_add_date
@decorator_log_generation
@decorator_extension_inner
@log_function_time
def tts_decorated(*args, **kwargs):
    return tts(*args, progress=gr.Progress(), **kwargs)


def ui():
    cuda = False
    try:
        import torch

        cuda = torch.cuda.is_available()
    except Exception:
        pass

    gr.Markdown("# Kyutai TTS")
    gr.Markdown(NOTICE)
    with gr.Row():
        with gr.Column():
            text = gr.Textbox(
                lines=5,
                label="Text",
                value="Kyutai's text to speech model starts speaking while the text is still arriving. This is a short test.",
                info="With Dialogue on, each line is one turn: the first line is the first voice, the next line the second voice, and so on.",
            )
            model_name = gr.Dropdown(
                [(v["label"], k) for k, v in infer.MODELS.items()],
                value=infer.DEFAULT_MODEL,
                label="Model",
                info="Only the 1.6B model speaks French and does dialogue.",
            )
            voice = gr.Dropdown(
                infer.VOICES,
                value=infer.DEFAULT_VOICE,
                label="Voice",
                allow_custom_value=True,
                info="Or type any name from kyutai/tts-voices, such as vctk/p227_023.wav",
            )
            dialogue = gr.Checkbox(value=False, label="Dialogue (1.6B only): each line is a turn, two voices")
            voice2 = gr.Dropdown(
                infer.VOICES,
                value="alba-mackenna/casual.wav",
                label="Second voice (dialogue)",
                allow_custom_value=True,
            )
            generate_btn = gr.Button("Generate", variant="primary")
        with gr.Column():
            cfg_coef = gr.Slider(1, 4, value=2, step=0.5, label="Voice guidance (CFG)", info="Higher follows the voice more closely")
            temperature = gr.Slider(0.1, 1.5, value=0.6, step=0.05, label="Temperature")
            n_q = gr.Slider(8, 32, value=32, step=1, label="Audio codebooks (1.6B; fewer is faster, lower quality)")
            max_seconds = gr.Slider(5, 300, value=120, step=5, label="Longest audio per pass (s)")
            with gr.Row():
                device = gr.Dropdown(infer.DEVICES, value="auto" if cuda else "cpu", label="Device")
                precision = gr.Dropdown(
                    infer.PRECISIONS,
                    value="auto",
                    label="Precision",
                    info="auto: bfloat16 on a GPU that has it, float16 on an older one, float32 on the CPU",
                )
            seed, randomize_seed_callback = randomize_seed_ui()
            unload_model_button(NAMESPACE)
    audio_out = gr.Audio(label="Generated audio", type="numpy")

    generate_btn.click(**randomize_seed_callback).then(
        **dictionarize(
            fn=tts_decorated,
            inputs={
                text: "text",
                model_name: "model_name",
                voice: "voice",
                voice2: "voice2",
                dialogue: "dialogue",
                cfg_coef: "cfg_coef",
                temperature: "temperature",
                n_q: "n_q",
                max_seconds: "max_seconds",
                device: "device",
                precision: "precision",
                seed: "seed",
            },
            outputs={
                "audio_out": audio_out,
                "metadata": gr.JSON(visible=False),
                "folder_root": gr.Textbox(visible=False),
            },
        ),
        api_name="kyutai_tts_generate",
    )


if __name__ == "__main__":
    with gr.Blocks() as demo:
        ui()
    demo.launch()
