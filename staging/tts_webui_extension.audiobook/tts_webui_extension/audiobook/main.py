"""The Audiobook page. Everything it does is in the other modules."""

from __future__ import annotations

import json
import time
from pathlib import Path

import gradio as gr

from . import pipeline
from .books import SUPPORTED_EXTENSIONS, BookError, load_book
from .encode import find_ffmpeg
from .manager import Busy, JobManager
from .speech import SpeechClient, SpeechError, app_url

manager = JobManager()

_PREVIEW_CHARS = 4000


def _chapter_choices(book):
    return [
        (f"{i + 1}. {c.title} ({c.chars:,} characters)", i)
        for i, c in enumerate(book.chapters)
    ]


def read_book(path):
    empty = (
        None,
        gr.update(choices=[], value=[]),
        gr.update(choices=[], value=None),
        "",
    )
    if not path:
        return (*empty, "")
    try:
        book = load_book(path)
    except BookError as exc:
        return (*empty, f"**{exc}**")
    info = f"**{book.title}**" + (f" by {book.author}" if book.author else "")
    info += f" - {len(book.chapters)} chapters"
    for warning in book.warnings:
        info += f"\n\n{warning}"
    choices = _chapter_choices(book)
    ticked = [i for i, c in enumerate(book.chapters) if c.selected]
    return (
        book,
        gr.update(choices=choices, value=ticked),
        gr.update(choices=choices, value=0),
        book.chapters[0].text[:_PREVIEW_CHARS],
        info,
    )


def preview(book, index):
    if book is None or index is None or not 0 <= index < len(book.chapters):
        return ""
    return book.chapters[index].text[:_PREVIEW_CHARS]


def select_all(book):
    return list(range(len(book.chapters))) if book else []


def refresh_models(url, key, current):
    try:
        models = SpeechClient(url, key).models()
    except SpeechError as exc:
        gr.Warning(str(exc))
        return gr.update()
    if not models:
        gr.Warning("The speech API lists no models. Install and start an engine.")
    value = current if current in models or not models else models[0]
    return gr.update(choices=models, value=value)


def refresh_voices(url, key, model):
    try:
        voices = SpeechClient(url, key).voices(model)
    except SpeechError as exc:
        gr.Warning(str(exc))
        return gr.update()
    value = voices[0][1] if voices else ""
    return gr.update(choices=voices, value=value)


def _jobs():
    return [(p.name, str(p)) for p in pipeline.list_jobs()]


def _status():
    files = [str(p) for p in manager.files] if manager.state == "done" else None
    return manager.describe(), files


def follow():
    """Show the running job's progress until it ends."""
    last = None
    while manager.running:
        status = manager.describe()
        if status != last:
            yield status, None
            last = status
        time.sleep(1)
    yield _status()


def start(
    book,
    chapters,
    url,
    key,
    model,
    voice,
    speed,
    params,
    max_chars,
    read_titles,
    paragraph_pause,
    output_format,
    keep_chunks,
):
    try:
        if book is None:
            raise ValueError("Open a book first.")
        if not chapters:
            raise ValueError("Tick at least one chapter.")
        engine_params = json.loads(params) if (params or "").strip() else {}
        if not isinstance(engine_params, dict):
            raise ValueError("The engine parameters must be a JSON object.")
        settings = pipeline.Settings(
            model=(model or "").strip(),
            voice=(voice or "").strip(),
            speed=float(speed),
            params=engine_params,
            max_chars=int(max_chars),
            read_titles=bool(read_titles),
            paragraph_pause_ms=int(paragraph_pause),
            format=output_format,
        )
        client = SpeechClient(url, key)
        if manager.running:
            raise Busy("A book is already being read. Stop it first.")
        folder = pipeline.create_job(book, chapters, settings)
        manager.start(folder, client, keep_segments=keep_chunks)
    except (ValueError, Busy, SpeechError, OSError) as exc:
        yield f"**{exc}**", None
        return
    yield from follow()


def resume(folder, url, key, keep_chunks):
    try:
        if not folder:
            raise ValueError("Choose a job to resume.")
        # Only folders this page lists, whatever the browser sends.
        if folder not in [value for _, value in _jobs()]:
            raise ValueError("That job no longer exists.")
        pipeline.load_job(Path(folder))
        manager.start(Path(folder), SpeechClient(url, key), keep_segments=keep_chunks)
    except (ValueError, Busy, SpeechError, OSError) as exc:
        yield f"**{exc}**", None
        return
    yield from follow()


def stop():
    if manager.running:
        manager.stop()
        gr.Info("Stopping after the current chunk.")


def audiobook_ui():
    gr.Markdown(
        "Turn a book into audio. Speech comes from the **OpenAI TTS API** "
        "(Tools menu), which has to be running, with any engine it serves."
    )
    book_state = gr.State(None)
    with gr.Row():
        with gr.Column():
            upload = gr.File(
                label="Book (EPUB, PDF, Word or text)",
                file_types=list(SUPPORTED_EXTENSIONS),
                type="filepath",
            )
            book_info = gr.Markdown()
            with gr.Row():
                all_button = gr.Button("Tick all", size="sm")
                none_button = gr.Button("Untick all", size="sm")
            chapters = gr.CheckboxGroup(label="Chapters", choices=[])
            preview_choice = gr.Dropdown(label="Preview a chapter", choices=[])
            preview_text = gr.Textbox(label="Text", lines=10, interactive=False)
        with gr.Column():
            url = gr.Textbox(label="Speech API address", value=app_url)
            key = gr.Textbox(
                label="API key (blank: this app's own key)", type="password"
            )
            with gr.Row():
                model = gr.Dropdown(
                    label="Model",
                    choices=["kokoro"],
                    value="kokoro",
                    allow_custom_value=True,
                )
                voice = gr.Dropdown(
                    label="Voice (blank: the engine's default)",
                    choices=[],
                    value="",
                    allow_custom_value=True,
                )
            with gr.Row():
                models_button = gr.Button("List models", size="sm")
                voices_button = gr.Button("List voices", size="sm")
            speed = gr.Slider(0.5, 2.0, value=1.0, step=0.05, label="Speed")
            max_chars = gr.Slider(
                50,
                2000,
                value=300,
                step=10,
                label="Characters per chunk (lower it if the engine cuts text off)",
            )
            paragraph_pause = gr.Slider(
                0, 3000, value=600, step=50, label="Pause between paragraphs (ms)"
            )
            read_titles = gr.Checkbox(label="Read chapter titles", value=True)
            params = gr.Textbox(
                label="Engine parameters (JSON, optional)", placeholder="{}"
            )
            output_format = gr.Radio(
                choices=list(pipeline.FORMATS) if find_ffmpeg() else ["wav"],
                value="wav",
                label="Output format"
                + ("" if find_ffmpeg() else " (mp3 and m4b need ffmpeg)"),
            )
            keep_chunks = gr.Checkbox(
                label="Keep chunk audio (re-making files needs no new speech)",
                value=True,
            )
            with gr.Row():
                start_button = gr.Button("Make audiobook", variant="primary")
                stop_button = gr.Button("Stop", variant="stop")
            status = gr.Markdown()
            refresh_button = gr.Button("Show progress", size="sm")
            files = gr.File(
                label="Audio files", file_count="multiple", interactive=False
            )
            with gr.Accordion("Resume an earlier job", open=False):
                job = gr.Dropdown(label="Job", choices=[])
                with gr.Row():
                    jobs_button = gr.Button("List jobs", size="sm")
                    resume_button = gr.Button("Resume", size="sm")

    upload.change(
        read_book,
        [upload],
        [book_state, chapters, preview_choice, preview_text, book_info],
    )
    all_button.click(select_all, [book_state], [chapters])
    none_button.click(lambda: [], None, [chapters])
    preview_choice.change(preview, [book_state, preview_choice], [preview_text])
    models_button.click(refresh_models, [url, key, model], [model])
    voices_button.click(refresh_voices, [url, key, model], [voice])
    start_button.click(
        start,
        [
            book_state,
            chapters,
            url,
            key,
            model,
            voice,
            speed,
            params,
            max_chars,
            read_titles,
            paragraph_pause,
            output_format,
            keep_chunks,
        ],
        [status, files],
        api_name="make_audiobook",
    )
    stop_button.click(stop, None, None)
    refresh_button.click(follow, None, [status, files])
    jobs_button.click(lambda: gr.update(choices=_jobs()), None, [job])
    resume_button.click(resume, [job, url, key, keep_chunks], [status, files])


def extension__tts_generation_webui():
    audiobook_ui()
    return {
        "package_name": "tts_webui_extension.audiobook",
        "name": "Audiobook",
        "requirements": "git+https://github.com/rsxdalv/tts_webui_extension.audiobook@main",
        "description": "Turn EPUB, PDF, Word and text books into audiobooks",
        "extension_type": "interface",
        "extension_class": "tools",
        "author": "rsxdalv",
        "extension_author": "rsxdalv",
        "license": "MIT",
        "website": "https://github.com/rsxdalv/tts_webui_extension.audiobook",
        "extension_website": "https://github.com/rsxdalv/tts_webui_extension.audiobook",
        "extension_platform_version": "0.0.1",
    }


if __name__ == "__main__":
    with gr.Blocks() as demo:
        audiobook_ui()
    demo.launch()
