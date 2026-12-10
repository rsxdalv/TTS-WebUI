import gradio as gr

from tts_webui.decorators.gradio_dict_decorator import dictionarize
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

from . import api

NOTICE = (
    "**Magenta RealTime 3** by Google DeepMind: text-prompt music, 48 kHz stereo, mostly instrumental. Weights CC-BY-4.0 "
    "(attribution to Google and the Magenta RealTime 3 authors), code Apache-2.0. **This tab makes music from a text style only; "
    "it cannot play along with a track** (the official code takes a track only on Apple Silicon). The first run downloads "
    f"about {api.DOWNLOAD_GB:.0f} GB. On a CPU it needs about {api.CPU_NEEDS_GIB:.0f} GiB of free RAM and runs about 30 to 40 times slower than "
    "real time. There is no seed: the same prompt and settings give the same music."
)


def _decorator_save_metadata(fn):
    def wrapper(*args, **kwargs):
        result_dict = fn(*args, **kwargs)
        result_dict["metadata"] = {
            "_version": "0.0.1",
            "_hash_version": "0.0.3",
            "_type": "magenta_rt3",
            **kwargs,
            "outputs": None,
            "models": {},
            "license": "CC-BY-4.0 (weights), Apache-2.0 (code)",
            "hash": audio_array_to_sha256(result_dict["audio_out"][1]),
            "date": str(result_dict["date"]),
        }
        save_json_result(result_dict, result_dict["metadata"])
        return result_dict

    return wrapper


@decorator_extension_outer
@_decorator_save_metadata
@decorator_save_wav
@decorator_add_model_type("magenta_rt3")
@decorator_add_base_filename
@decorator_add_date
@decorator_log_generation
@decorator_extension_inner
@log_function_time
def generate(text, duration, temperature, top_k, guidance_scale, use_mapper, **kwargs):
    try:
        sr, audio, timing = api.generate(
            text, float(duration), float(temperature), int(top_k), float(guidance_scale), bool(use_mapper)
        )
    except api.MagentaError as e:
        raise gr.Error(str(e))
    return {"audio_out": (sr, audio), "timing": timing}


def unload():
    api.unload()
    return "Unloaded"


def magenta_rt3_ui():
    gr.Markdown(NOTICE)
    with gr.Row(equal_height=False):
        with gr.Column():
            text = gr.Textbox(
                label="Style (words)",
                lines=3,
                placeholder="Warm acoustic guitar, mellow electric piano, melodic bass and a relaxed drum groove.",
            )
            duration = gr.Slider(minimum=1, maximum=api.MAX_DURATION, value=10, step=1, label="Duration (s)")
            submit = gr.Button("Generate", variant="primary")
            unload_button = gr.Button("Unload model")
        with gr.Column():
            temperature = gr.Slider(minimum=0, maximum=2, value=1.0, step=0.05, label="Temperature (0 = always the likeliest)")
            top_k = gr.Slider(minimum=0, maximum=1024, value=30, step=1, label="Top-k (0 keeps all)")
            guidance = gr.Slider(minimum=-1, maximum=4, value=1.4, step=0.2, label="Style guidance")
            use_mapper = gr.Checkbox(value=True, label="Map words into the audio style space")
    audio_out = gr.Audio(label="Generated music", type="numpy")
    status = gr.Textbox(label="Status", interactive=False, visible=False)

    input_dict = {
        text: "text",
        duration: "duration",
        temperature: "temperature",
        top_k: "top_k",
        guidance: "guidance_scale",
        use_mapper: "use_mapper",
    }
    output_dict = {"audio_out": audio_out, "metadata": gr.JSON(visible=False)}
    submit.click(
        **dictionarize(fn=generate, inputs=input_dict, outputs=output_dict),
        api_name="magenta_rt3_generate",
    )
    unload_button.click(fn=unload, inputs=[], outputs=[status], api_name="magenta_rt3_unload")


def extension__tts_generation_webui():
    with gr.Tab("Magenta RealTime 3"):
        magenta_rt3_ui()
    return {
        "package_name": "tts_webui_extension.magenta_rt3",
        "name": "Magenta RealTime 3",
        "requirements": "git+https://github.com/rsxdalv/TTS-WebUI@main#subdirectory=engine-repos/tts_webui_extension.magenta_rt3",
        "description": "Google's Magenta RealTime 3: text-prompt music (48 kHz stereo) on JAX, Linux or WSL (Apple Silicon through MLX, untested). About 11 GB of weights, 11 GiB of RAM on a CPU, and slow there. No track input.",
        "extension_type": "interface",
        "extension_class": "audio-music-generation",
        "author": "Google DeepMind",
        "extension_author": "rsxdalv",
        "license": "Apache-2.0 (code); weights CC-BY-4.0",
        "website": "https://huggingface.co/google/magenta-realtime-3",
        "extension_website": "https://github.com/rsxdalv/TTS-WebUI/tree/main/engine-repos/tts_webui_extension.magenta_rt3",
        "extension_platform_version": "0.0.1",
    }


if __name__ == "__main__":
    with gr.Blocks() as demo:
        with gr.Tab("Magenta RealTime 3"):
            magenta_rt3_ui()

    demo.launch(server_port=7772)
