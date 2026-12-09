import gradio as gr

from tts_webui.decorators.gradio_dict_decorator import dictionarize
from tts_webui.utils.randomize_seed import randomize_seed_ui
from tts_webui.utils.manage_model_state import manage_model_state
from tts_webui.decorators.decorator_apply_torch_seed import decorator_apply_torch_seed
from tts_webui.decorators.decorator_log_generation import decorator_log_generation
from tts_webui.decorators.decorator_save_wav import decorator_save_wav
from tts_webui.decorators.decorator_add_base_filename import decorator_add_base_filename
from tts_webui.decorators.decorator_add_date import decorator_add_date
from tts_webui.decorators.decorator_add_model_type import decorator_add_model_type
from tts_webui.decorators.log_function_time import log_function_time
from tts_webui.extensions_loader.decorator_extensions import (
    decorator_extension_outer,
    decorator_extension_inner,
)

from tts_webui.utils.audio_array_to_sha256 import audio_array_to_sha256
from tts_webui.utils.save_json_result import save_json_result

from . import infer

NOTICE = (
    "**Non-commercial research use only.** The TangoFlux weights are subject to the Stability AI Community "
    "License and academic-only data terms. Powered by Stability AI. Do not use the output in a product or a paid service."
)


def _decorator_tangoflux_save_metadata(fn):
    def wrapper(*args, **kwargs):
        result_dict = fn(*args, **kwargs)
        result_dict["metadata"] = {
            "_version": "0.0.1",
            "_hash_version": "0.0.3",
            "_type": "tangoflux",
            **kwargs,
            "outputs": None,
            "models": {},
            "license": "non-commercial research only",
            "hash": audio_array_to_sha256(result_dict["audio_out"][1]),
            "date": str(result_dict["date"]),
        }
        save_json_result(result_dict, result_dict["metadata"])
        return result_dict

    return wrapper


@manage_model_state("tangoflux")
def get_model(model_name):
    return infer.load(model_name)


@decorator_extension_outer
@decorator_apply_torch_seed
@_decorator_tangoflux_save_metadata
@decorator_save_wav
@decorator_add_model_type("tangoflux")
@decorator_add_base_filename
@decorator_add_date
@decorator_log_generation
@decorator_extension_inner
@log_function_time
def generate(text, model_name, steps, duration, guidance_scale, **kwargs):
    infer.check_model_name(model_name)
    model = get_model(model_name)
    sr, audio = infer.synthesize(
        model, text, steps=steps, duration=duration, guidance_scale=guidance_scale, seed=kwargs.get("seed", 0)
    )
    return {"audio_out": (sr, audio)}


def tangoflux_tab():
    with gr.Tab("TangoFlux"):
        tangoflux_ui()


def tangoflux_ui():
    gr.Markdown(NOTICE)
    with gr.Row(equal_height=False):
        with gr.Column():
            text = gr.Textbox(label="Prompt", lines=3, placeholder="Hammer slowly hitting the wooden table")
            model_name = gr.Radio(
                choices=infer.ALLOWED_MODELS,
                value=infer.ALLOWED_MODELS[0],
                label="Model (one size, 515M; the base one is not preference-aligned)",
            )
            submit = gr.Button("Generate", variant="primary")
        with gr.Column():
            duration = gr.Slider(minimum=1, maximum=infer.MAX_DURATION, value=10, step=1, label="Duration (s)")
            steps = gr.Slider(minimum=1, maximum=100, value=25, step=1, label="Steps (50 recommended)")
            guidance_scale = gr.Slider(minimum=1, maximum=10, value=4.5, step=0.1, label="Guidance scale")
            seed, randomize_seed_callback = randomize_seed_ui()
    audio_out = gr.Audio(label="Generated audio", type="numpy")

    input_dict = {
        text: "text",
        model_name: "model_name",
        duration: "duration",
        steps: "steps",
        guidance_scale: "guidance_scale",
        seed: "seed",
    }
    output_dict = {"audio_out": audio_out, "metadata": gr.JSON(visible=False)}

    submit.click(**randomize_seed_callback).then(
        **dictionarize(fn=generate, inputs=input_dict, outputs=output_dict),
        api_name="tangoflux_generate",
    )
