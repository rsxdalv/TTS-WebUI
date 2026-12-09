import os
import time

import gradio as gr
import numpy as np

from . import generate as mm

OUTPUT_DIR = os.path.join("outputs", "mmaudio")


def _generate(prompt, negative_prompt, variant, duration, seed, use_random_seed, num_steps, cfg_strength, precision):
    """The call behind /api/gradio/mmaudio_generate. Text to audio only; a video input is a later step."""
    import soundfile as sf

    if use_random_seed:
        seed = int(np.random.randint(0, 2**31 - 1))
    try:
        out = mm.generate(
            prompt=prompt,
            negative_prompt=negative_prompt,
            variant=variant,
            duration=float(duration),
            seed=int(seed),
            num_steps=int(num_steps),
            cfg_strength=float(cfg_strength),
            precision=None if precision == "auto" else precision,
        )
    except ValueError as e:
        raise gr.Error(str(e))
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    path = os.path.join(OUTPUT_DIR, f"mmaudio_{variant}_{int(time.time())}_{int(seed)}.wav")
    sf.write(path, out["audio"], out["sample_rate"])
    info = {
        "variant": out["variant"],
        "precision": out["precision"],
        "sample_rate": out["sample_rate"],
        "seconds": round(out["seconds"], 2),
        "generate_seconds": round(out["generate_seconds"], 2),
        "rtf": round(out["rtf"], 3),
        "seed": int(seed),
        "file": path,
    }
    return (out["sample_rate"], out["audio"]), info


def _unload():
    mm.unload()
    return "Unloaded"


def mmaudio_ui():
    gr.Markdown(
        "### MMAudio (text to sound effect)\n"
        f"**Non-commercial only.** {mm.LICENSE_NOTICE}\n\n"
        "The first run of a size downloads its checkpoint and helper models (about 2.7 GB for small_16k, plus an Apple CLIP model of about 4 GB); "
        "the CLIP model is fetched once for all sizes. A video input is not built yet."
    )
    with gr.Row():
        with gr.Column():
            prompt = gr.Textbox(label="Prompt", lines=3, value="rain falling on a tin roof, distant thunder")
            negative = gr.Textbox(label="Negative prompt", value="")
            variant = gr.Dropdown(mm.VARIANTS, value="small_16k", label="Size")
            duration = gr.Slider(1, 30, value=8, step=0.5, label="Duration (seconds; trained on 8)")
            with gr.Row():
                seed = gr.Number(value=42, precision=0, label="Seed")
                use_random_seed = gr.Checkbox(value=True, label="Random seed")
            num_steps = gr.Slider(1, 100, value=25, step=1, label="Steps")
            cfg = gr.Slider(0, 10, value=4.5, step=0.1, label="CFG strength")
            precision = gr.Dropdown(
                ["auto", *mm.PRECISIONS], value="auto", label="Precision (auto: bfloat16 on Ampere or newer, else float32)"
            )
            go = gr.Button("Generate", variant="primary")
            unload = gr.Button("Unload model")
        with gr.Column():
            audio = gr.Audio(label="Result", type="numpy")
            info = gr.JSON(label="Info")
    go.click(
        _generate,
        inputs=[prompt, negative, variant, duration, seed, use_random_seed, num_steps, cfg, precision],
        outputs=[audio, info],
        api_name="mmaudio_generate",
    )
    unload.click(_unload, outputs=[gr.Textbox(visible=False)], api_name="mmaudio_unload_model")


def extension__tts_generation_webui():
    mmaudio_ui()
    return {
        "package_name": "tts_webui_extension.mmaudio",
        "name": "MMAudio",
        "requirements": "git+https://github.com/rsxdalv/tts_webui_extension.mmaudio@main",
        "description": "MMAudio makes sound effects from a text description (video input is not built yet). Weights are CC BY-NC 4.0: non-commercial use only.",
        "extension_type": "interface",
        "extension_class": "audio-music-generation",
        "author": "Cheng, Ishii, Hayakawa et al.",
        "extension_author": "rsxdalv",
        "license": "MIT code, CC BY-NC 4.0 weights",
        "website": "https://github.com/hkchengrex/MMAudio",
        "extension_website": "https://github.com/rsxdalv/tts_webui_extension.mmaudio",
        "extension_platform_version": "0.0.2",
    }
