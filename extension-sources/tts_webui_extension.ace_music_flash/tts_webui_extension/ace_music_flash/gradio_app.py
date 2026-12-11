import gradio as gr

from .examples import EXAMPLES
from .generation import generate_json
from .installer import InstallError, download_models, install_all, install_program, is_installed, models_present, run_setup
from .platform_plan import detect_plan
from .service import ServiceError, ServiceManager
from .settings import (BACKEND_CHOICES, LM_BACKEND_CHOICES, PRECISIONS, SOURCE_CHOICES, STAGED_CHOICES, load_settings,
                       save_settings)

LICENSE_NOTE = (
    "Code: Apache-2.0. **Weights: ACE Music v1 Flash Community License** (TimeDomain, Inc.) - commercial use is "
    "permitted, but you must notify the licensor within 30 days once annual revenue exceeds USD 500,000, and "
    "music-generation *services* need separate terms (section 4.3). Read the license on the model page before use."
)


def _status_text() -> str:
    s = load_settings()
    plan = detect_plan()
    manager = ServiceManager(s, plan)  # adds the "Python environment" note to the plan
    lines = [
        f"Machine: {plan.system}/{plan.arch}, runtime plan: {plan.runtime}"
        + (f", GPU: {plan.gpu.name} ({plan.vram_gib:.1f} GiB)" if plan.gpu and plan.gpu.vram_bytes else ""),
        f"Program: {'installed' if is_installed(s) else 'NOT installed'} ({s.binary()})",
        f"Models ({s.precision}): {'present' if models_present(s) else 'missing'} in {s.models_path()}",
        f"Service: {manager.status()}",
    ] + [f"Note: {n}" for n in plan.notes]
    return "\n".join(lines)


def _log_run(fn):
    """Run fn(log) and yield the accumulated log after every line (a Gradio generator)."""
    import queue
    import threading

    q: "queue.Queue" = queue.Queue()
    done = object()

    def work():
        try:
            fn(q.put)
            q.put("Done.")
        except (InstallError, ServiceError, ValueError) as e:
            q.put(f"ERROR: {e}")
        finally:
            q.put(done)

    threading.Thread(target=work, daemon=True).start()
    text = ""
    while True:
        item = q.get()
        if item is done:
            return
        text += item + "\n"
        yield text[-20000:]


def apply_settings(precision, staged, backend, lm_backend, models_dir, out_dir, python, source, auto_start):
    s = load_settings()
    s.precision, s.staged, s.backend, s.lm_backend = precision, staged, backend, lm_backend
    s.models_dir, s.out_dir, s.python, s.source, s.auto_start = models_dir.strip(), out_dir.strip(), python.strip(), source, bool(auto_start)
    try:
        save_settings(s)
    except ValueError as e:
        return f"Not saved: {e}"
    return "Saved. Restart the service for backend, precision or staged changes to apply."


def install_all_ui():
    s = load_settings()
    yield from _log_run(lambda log: install_all(s, log))


def install_program_ui():
    s = load_settings()
    yield from _log_run(lambda log: install_program(s, None, log))


def setup_env_ui():
    s = load_settings()
    yield from _log_run(lambda log: run_setup(s, None, log))


def download_models_ui():
    s = load_settings()
    yield from _log_run(lambda log: download_models(s, None, log))


def start_service_ui():
    s = load_settings()
    manager = ServiceManager(s)
    yield from _log_run(lambda log: log("Ready at " + manager.start(log)))


def stop_service_ui():
    stopped = ServiceManager(load_settings()).stop()
    return "Stopped." if stopped else "The service was not running."


def generate_ui(caption, lyrics, audio_duration, seed, use_random_seed, abc, bpm, keyscale, timesignature, audio_format,
                progress=gr.Progress()):
    try:
        return generate_json(caption, lyrics, audio_duration, seed, use_random_seed, abc, bpm, keyscale, timesignature,
                             audio_format, progress=lambda f, m: progress(f, desc=m))
    except Exception as e:  # shown in the page instead of a stack trace
        raise gr.Error(str(e))


def ui():
    s = load_settings()
    gr.Markdown(
        "### ACE Music v1 Flash\nFull songs on your own computer, through the upstream `acemusic` service. "
        "8 GB of VRAM is enough (int4 LM, staged)."
    )
    gr.Markdown(LICENSE_NOTE)

    with gr.Tab("Generate"):
        with gr.Row():
            with gr.Column():
                caption = gr.Textbox(label="Caption (style, instruments, mood, voice, tempo)", lines=3,
                                     value=EXAMPLES[1][0])
                lyrics = gr.Textbox(label="Lyrics ([Verse], [Chorus]... leave empty for an instrumental)", lines=14,
                                    value=EXAMPLES[1][1])
                duration = gr.Slider(label="Duration in seconds (0 = the model decides)", minimum=0, maximum=600,
                                     step=1, value=EXAMPLES[1][2])
                with gr.Row():
                    seed = gr.Number(label="Seed", value=-1, precision=0)
                    use_random_seed = gr.Checkbox(label="Random seed", value=True)
                with gr.Accordion("Advanced", open=False):
                    abc = gr.Checkbox(label="Write a musical score (ABC) first", value=False)
                    bpm = gr.Number(label="BPM (0 = from the plan)", value=0)
                    keyscale = gr.Textbox(label="Key (e.g. B♭ major, empty = from the plan)", value="")
                    timesignature = gr.Number(label="Beats per bar (0 = from the plan)", value=0, precision=0)
                    audio_format = gr.Radio(label="Format", choices=["flac", "mp3", "wav"], value="flac")
                generate_btn = gr.Button("Generate", variant="primary")
                gr.Examples(examples=EXAMPLES, inputs=[caption, lyrics, duration], label="Examples")
            with gr.Column():
                audio_out = gr.Audio(label="ACE Music Flash output", type="filepath")
                metadata = gr.Textbox(label="Metadata", lines=12, interactive=False)

        generate_btn.click(
            fn=generate_ui,
            inputs=[caption, lyrics, duration, seed, use_random_seed, abc, bpm, keyscale, timesignature, audio_format],
            outputs=[audio_out, metadata],
            api_name="ace_music_flash_generate",
        )

    with gr.Tab("Install & service"):
        status = gr.Textbox(label="Status", lines=6, interactive=False, value=_status_text())
        log = gr.Textbox(label="Log", lines=12, interactive=False)
        with gr.Row():
            refresh_btn = gr.Button("Refresh status")
            install_btn = gr.Button("Install everything (program, environment, models)", variant="primary")
        with gr.Row():
            program_btn = gr.Button("1. Program only")
            setup_btn = gr.Button("2. Python environment (uv)")
            models_btn = gr.Button("3. Download models")
        with gr.Row():
            start_btn = gr.Button("Start service")
            stop_btn = gr.Button("Stop service")

        refresh_btn.click(_status_text, outputs=[status], api_name="ace_music_flash_status")
        install_btn.click(install_all_ui, outputs=[log], api_name="ace_music_flash_install").then(_status_text, outputs=[status])
        program_btn.click(install_program_ui, outputs=[log], api_name="ace_music_flash_install_program").then(_status_text, outputs=[status])
        setup_btn.click(setup_env_ui, outputs=[log], api_name="ace_music_flash_setup").then(_status_text, outputs=[status])
        models_btn.click(download_models_ui, outputs=[log], api_name="ace_music_flash_download").then(_status_text, outputs=[status])
        start_btn.click(start_service_ui, outputs=[log], api_name="ace_music_flash_start").then(_status_text, outputs=[status])
        stop_btn.click(stop_service_ui, outputs=[log], api_name="ace_music_flash_stop").then(_status_text, outputs=[status])

    with gr.Tab("Settings"):
        precision = gr.Dropdown(label="Language-model precision (int4 fits 8 GB)", choices=["auto", *PRECISIONS], value=s.precision)
        staged = gr.Radio(label="Staged mode (one model at a time; the 8 GB mode)", choices=list(STAGED_CHOICES), value=s.staged)
        backend = gr.Dropdown(label="Audio backend", choices=list(BACKEND_CHOICES), value=s.backend)
        lm_backend = gr.Dropdown(label="Language-model runtime (vllm / transformers / nanovllm / mlx / cpp)",
                                 choices=list(LM_BACKEND_CHOICES), value=s.lm_backend)
        models_dir = gr.Textbox(label="Models folder (empty = inside the install folder)", value=s.models_dir)
        out_dir = gr.Textbox(label="Songs folder (empty = inside the install folder)", value=s.out_dir)
        python = gr.Textbox(label="Python interpreter (ACEMUSIC_PYTHON, empty = managed by acemusic setup)", value=s.python)
        source = gr.Dropdown(label="Download source", choices=list(SOURCE_CHOICES), value=s.source)
        auto_start = gr.Checkbox(label="Start the service automatically on Generate", value=s.auto_start)
        save_btn = gr.Button("Save settings")
        save_msg = gr.Textbox(label="", interactive=False)
        save_btn.click(
            apply_settings,
            inputs=[precision, staged, backend, lm_backend, models_dir, out_dir, python, source, auto_start],
            outputs=[save_msg], api_name="ace_music_flash_save_settings",
        )
