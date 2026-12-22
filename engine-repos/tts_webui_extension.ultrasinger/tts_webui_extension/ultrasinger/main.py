"""UltraSinger in TTS WebUI: the Gradio page (the engine's route is ``/ultrasinger_generate``) and the call behind it.

The work is in ``infer.py`` and ``worker.py``; this file is the app's side: the page and the decorators that save the
result under outputs/ with its history entry. Layout as the Kyutai TTS extension.
"""

from __future__ import annotations

import os
import shutil
import tempfile

import gradio as gr

from tts_webui.decorators.decorator_add_base_filename import decorator_add_base_filename
from tts_webui.decorators.decorator_add_date import decorator_add_date
from tts_webui.decorators.decorator_add_model_type import decorator_add_model_type
from tts_webui.decorators.decorator_log_generation import decorator_log_generation
from tts_webui.decorators.decorator_save_metadata import decorator_save_metadata
from tts_webui.decorators.decorator_save_wav import decorator_save_wav
from tts_webui.decorators.gradio_dict_decorator import dictionarize
from tts_webui.decorators.log_function_time import log_function_time
from tts_webui.extensions_loader.decorator_extensions import (
    decorator_extension_inner,
    decorator_extension_outer,
)

from . import infer

NOTICE = (
    "**UltraSinger** turns a song into UltraStar karaoke files: lyrics with timing, notes, MIDI and, with separation "
    "on, vocal and instrumental tracks. The result is a first draft to correct in an UltraStar editor. The upstream "
    "project asks that you only use it on Creative Commons licensed songs. The first run downloads the models (several "
    "GB with the large Whisper model). The word alignment models for French, German, Spanish and Italian are "
    "non-commercial (CC BY-NC 4.0)."
)


def extension__tts_generation_webui():
    ui()

    return {
        "package_name": "tts_webui_extension.ultrasinger",
        "name": "UltraSinger",
        "requirements": "git+https://github.com/rsxdalv/tts_webui_extension.ultrasinger@main",
        "description": "UltraSinger turns a song into UltraStar karaoke files (lyrics, notes, MIDI, vocal and instrumental tracks).",
        "extension_type": "interface",
        "extension_class": "audio-conversion",
        "author": "rakuri255",
        "extension_author": "rsxdalv",
        "license": "MIT (code); some alignment models are CC BY-NC 4.0",
        "website": "https://github.com/rakuri255/UltraSinger",
        "extension_website": "https://github.com/rsxdalv/tts_webui_extension.ultrasinger",
        "extension_platform_version": "0.0.1",
    }


def decorator_place_song(fn):
    """The song is made in a temporary folder; this moves it and its zip into the generation's folder in outputs/."""

    def wrapper(*args, **kwargs):
        result_dict = fn(*args, **kwargs)
        result = infer.move_result(result_dict.pop("song"), result_dict["folder_root"])
        result_dict["zip_file"] = result.zip_path
        result_dict["summary"] = (
            f"UltraStar song folder: {result.song_dir} ({', '.join(result.files)})"
        )
        return result_dict

    return wrapper


def generate(
    audio=None,
    artist="",
    title="",
    whisper_model=infer.DEFAULT_WHISPER_MODEL,
    language="auto",
    separate=True,
    demucs_model="htdemucs",
    hyphenation=True,
    format_version="1.2.0",
    online_metadata=False,
    device="auto",
    compute_type="auto",
    batch_size=16,
    progress=None,
    **kwargs,
):
    """One song to karaoke files. Returns the history entry's fields, the zip of the song folder and a summary."""
    if not audio:
        raise gr.Error("Give a song: upload an audio file first")
    progress = progress or (lambda *a, **k: None)
    staging = tempfile.mkdtemp(prefix="ultrasinger-out-")
    name = (
        " - ".join(p for p in (artist, title) if p)
        or os.path.splitext(os.path.basename(audio))[0]
    )

    # The path of the uploaded file is not a setting: it is left out of the decorated call, so out of the metadata.
    def ultrasinger_generate(**settings):
        options = infer.Options(
            artist=artist or "",
            title=title or "",
            whisper_model=whisper_model,
            language=language or "auto",
            separate=bool(separate),
            demucs_model=demucs_model,
            hyphenation=bool(hyphenation),
            format_version=format_version,
            online_metadata=bool(online_metadata),
            device=device,
            compute_type=compute_type,
            batch_size=int(batch_size),
        )
        result = infer.create(
            audio, staging, options, on_progress=lambda f, m: progress(f, desc=m)
        )
        return {"audio_out": infer.read_audio(result.preview_audio), "song": result}

    decorated = ultrasinger_generate
    # Applied from the bottom up, as a stack of @ lines read from the top down would be.
    for decorator in reversed(
        [
            decorator_extension_outer,
            decorator_save_metadata,
            decorator_save_wav,
            decorator_place_song,
            decorator_add_model_type("ultrasinger"),
            decorator_add_base_filename,
            decorator_add_date,
            decorator_log_generation,
            decorator_extension_inner,
            log_function_time,
        ]
    ):
        decorated = decorator(decorated)

    try:
        progress(0, desc="Starting UltraSinger...")
        return decorated(
            text=name,
            artist=artist,
            title=title,
            whisper_model=whisper_model,
            language=language,
            separate=separate,
            demucs_model=demucs_model,
            hyphenation=hyphenation,
            format_version=format_version,
            online_metadata=online_metadata,
            device=device,
            compute_type=compute_type,
            batch_size=batch_size,
        )
    except (
        ValueError,
        RuntimeError,
    ) as e:  # what UltraSinger or the options said, as it is
        raise gr.Error(str(e)) from e
    finally:
        shutil.rmtree(staging, ignore_errors=True)


def generate_with_progress(*args, **kwargs):
    return generate(*args, progress=gr.Progress(), **kwargs)


def ui():
    gr.Markdown("# UltraSinger")
    gr.Markdown(NOTICE)
    with gr.Row():
        with gr.Column():
            audio = gr.Audio(label="Song", type="filepath")
            artist = gr.Textbox(
                label="Artist (optional)",
                info="Else read from the file's tags or its name, 'Artist - Title'",
            )
            title = gr.Textbox(label="Title (optional)")
            generate_btn = gr.Button("Create karaoke files", variant="primary")
        with gr.Column():
            whisper_model = gr.Dropdown(
                infer.WHISPER_MODELS,
                value=infer.DEFAULT_WHISPER_MODEL,
                label="Whisper model",
                info="Large models want more than 8 GB of VRAM",
            )
            language = gr.Dropdown(
                infer.LANGUAGES, value="auto", label="Language", allow_custom_value=True
            )
            separate = gr.Checkbox(
                value=True,
                label="Separate the vocals first (turn off for a vocals-only recording)",
            )
            demucs_model = gr.Dropdown(
                infer.DEMUCS_MODELS, value="htdemucs", label="Demucs model"
            )
            hyphenation = gr.Checkbox(value=True, label="Split words into syllables")
            format_version = gr.Dropdown(
                infer.FORMAT_VERSIONS, value="1.2.0", label="UltraStar format version"
            )
            online_metadata = gr.Checkbox(
                value=False,
                label="Look the song up on musicbrainz.org (sends artist and title there)",
            )
            with gr.Row():
                device = gr.Dropdown(infer.DEVICES, value="auto", label="Device")
                compute_type = gr.Dropdown(
                    infer.COMPUTE_TYPES, value="auto", label="Whisper precision"
                )
                batch_size = gr.Slider(
                    1,
                    64,
                    value=16,
                    step=1,
                    label="Whisper batch size (lower if the GPU runs out of memory)",
                )
    audio_out = gr.Audio(label="Karaoke track", type="numpy")
    zip_file = gr.File(label="Song folder (zip)")
    summary = gr.Textbox(label="Result")

    generate_btn.click(
        **dictionarize(
            fn=generate_with_progress,
            inputs={
                audio: "audio",
                artist: "artist",
                title: "title",
                whisper_model: "whisper_model",
                language: "language",
                separate: "separate",
                demucs_model: "demucs_model",
                hyphenation: "hyphenation",
                format_version: "format_version",
                online_metadata: "online_metadata",
                device: "device",
                compute_type: "compute_type",
                batch_size: "batch_size",
            },
            outputs={
                "audio_out": audio_out,
                "metadata": gr.JSON(visible=False),
                "folder_root": gr.Textbox(visible=False),
                "zip_file": zip_file,
                "summary": summary,
            },
        ),
        api_name="ultrasinger_generate",
    )


if __name__ == "__main__":
    with gr.Blocks() as demo:
        ui()
    demo.launch()
