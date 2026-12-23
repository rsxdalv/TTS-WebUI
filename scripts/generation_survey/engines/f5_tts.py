"""F5-TTS: the TTS tab, both OpenAI adapters, the Podcast and Multi-Style tabs.

Fakes replace f5_tts (checkpoint download, model, vocoder, inference), not the
engine's infer()/infer_decorated(). Temporary files get fixed names under tmp/
so that the spectrogram and podcast paths compare equal between variants.
"""

import importlib.util
import os
import pathlib
import sys
import types

PACKAGE = "tts_webui_extension.f5_tts"
MODULE = "tts_webui_extension.f5_tts.main"
# the older adapter that lives in the openai_tts_api extension and imports infer_decorated
LEGACY_ADAPTERS = pathlib.Path(
    os.environ.get("SURVEY_ENGINES_DIR", "/home/user/engines")
) / "openai_tts_api/tts_webui_extension/openai_tts_api/services/adapters.py"

CLIP = "voices/f5-tts/alice.wav"
TEXT = "Hello there."


def build(ctx):
    import gradio as gr

    ctx.blocks = gr.context.Context.root_block
    if ctx.real:
        _fixed_tempfiles(ctx.import_("tts_webui_extension.f5_tts.gradio_app"))
    ctx.module.extension__tts_generation_webui()


def _fixed_tempfiles(gradio_app):
    """The engine's temporary files get counted names, so returned paths compare equal."""
    counter = [0]

    class NamedTemporaryFile:
        def __init__(self, delete=True, suffix=""):
            counter[0] += 1
            os.makedirs("tmp", exist_ok=True)
            self.name = f"tmp/{counter[0]}{suffix}"
            pathlib.Path(self.name).touch()

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

    gradio_app.tempfile = types.SimpleNamespace(NamedTemporaryFile=NamedTemporaryFile)


def _handler(ctx, name):
    return next(f.fn for f in ctx.blocks.fns.values() if getattr(f.fn, "__name__", "") == name)


def _adapter(params, text=TEXT):
    def call(ctx):
        module = ctx.import_("tts_webui_extension.f5_tts.openai_api_adapter")
        return module._tts_fn("f5-tts", text, "alice", 1.0, params)

    return call


def _legacy_adapter(ctx):
    registry = types.ModuleType("registry")
    adapters = {}
    registry.register_tts_adapter = lambda name, fn: adapters.__setitem__(name, fn)
    registry.register_tts_streaming_adapter = lambda name, fn: None
    sys.modules["tts_webui_extension.openai_tts_api.services.tts_adapter_registry"] = registry
    spec = importlib.util.spec_from_file_location("legacy_adapters", LEGACY_ADAPTERS)
    spec.loader.exec_module(importlib.util.module_from_spec(spec))
    return adapters["f5-tts"]("f5-tts", "Legacy noseed.", CLIP, 1.0, {})


def _empty_text(ctx):
    """The UI handler with no text: what it raises and whether it leaves a folder behind."""
    fn = _handler(ctx, "wrapper")
    model = '{"type": "F5-TTS_v1"}'
    before = len(os.listdir("outputs")) if os.path.isdir("outputs") else 0
    try:
        fn(CLIP, "ref", "", model, False, 0.15, 32, 1.0, "1")
        raised = None
    except Exception as e:
        raised = f"{type(e).__name__}: {e}"
    after = len(os.listdir("outputs")) if os.path.isdir("outputs") else 0
    return {"raised": raised, "new_folders": after - before}


def _multistyle(ctx):
    names = ["Regular"] + [""] * 8
    audios = [CLIP] + [None] * 8
    refs = ["reference words"] + [""] * 8
    result = _handler(ctx, "generate_multistyle_speech")(
        "{Regular} Hello noseed.", *names, *audios, *refs, False
    )
    return [result, {"loaded": list(ctx.loaded)}]


CALLS = [
    {"name": "tts_ui", "needs": ["ref_audio_orig"],
     "kwargs": {"ref_audio_orig": CLIP, "ref_text": "reference words", "text": TEXT, "nfe_steps": 8, "seed": "1"}},
    {"name": "tts_ui_remove_silence", "needs": ["ref_audio_orig"],
     "kwargs": {"ref_audio_orig": CLIP, "text": "Second sentence.", "remove_silence": True, "seed": "1"}},
    {"name": "adapter_seed", "direct": _adapter({"seed": 1, "ref_text": "reference words"}, "Api seeded.")},
    {"name": "adapter_noseed", "direct": _adapter({}, "Api noseed.")},
    {"name": "legacy_openai_tts_api_adapter", "direct": _legacy_adapter},
    {"name": "podcast", "match": lambda names, fn: fn.__name__ == "podcast_generation",
     "kwargs": {"script": "Ann: Hi noseed.\nBob: Bye noseed.", "speaker1": "Ann", "speaker2": "Bob",
                "ref_audio1": CLIP, "ref_audio2": CLIP, "ref_text1": "a", "ref_text2": "b", "remove_silence": False}},
    {"name": "multistyle", "direct": _multistyle},
    {"name": "ui_empty_text", "direct": _empty_text},
]

REAL_CALLS = [
    {"name": "tts_ui", "needs": ["ref_audio_orig"],
     "kwargs": {"ref_audio_orig": os.environ.get("F5_REF_AUDIO", ""),
                "ref_text": os.environ.get("F5_REF_TEXT", ""), "text": TEXT, "seed": "1"}},
    {"name": "adapter_seed", "direct": lambda ctx: _real_adapter(ctx)},
]


def _real_adapter(ctx):
    import shutil

    os.makedirs("voices/f5-tts", exist_ok=True)
    shutil.copy(os.environ["F5_REF_AUDIO"], CLIP)
    params = {"seed": 1, "ref_text": os.environ.get("F5_REF_TEXT", "")}
    return _adapter(params, "Api call.")(ctx)


def fakes(ctx):
    import numpy as np
    from scipy.io import wavfile

    module = ctx.module
    gradio_app = ctx.import_("tts_webui_extension.f5_tts.gradio_app")
    utils = ctx.import_("f5_tts.infer.utils_infer")

    os.makedirs(os.path.dirname(CLIP), exist_ok=True)
    wavfile.write(CLIP, 24000, ctx.wave("reference", random=False))

    ctx.loaded = []

    def load_model(cls, cfg, ckpt_path, vocab_file=""):
        ctx.loaded.append(str(ckpt_path))
        return str(ckpt_path)

    def infer_process(ref_audio, ref_text, gen_text, model, vocoder, *, cross_fade_duration,
                      nfe_step, speed, show_info, progress):
        key = f"{ref_text}|{gen_text}|{model}|{cross_fade_duration}|{nfe_step}|{speed}"
        # calls without a seed say "noseed" so their fake audio stays deterministic
        return ctx.wave(key, random="noseed" not in gen_text), 24000, None

    gradio_app.cached_path = lambda path: path
    gradio_app.load_model = load_model
    gradio_app.infer_process = infer_process
    gradio_app.preprocess_ref_audio_text = lambda audio, text, show_info=None: (audio, text or "transcribed.")
    gradio_app.save_spectrogram = lambda spectrogram, path: pathlib.Path(path).write_bytes(b"png")
    utils.load_vocoder = lambda: "vocoder"

    def remove_silence(path):
        sr, data = wavfile.read(path)
        wavfile.write(path, sr, data[:-100])

    gradio_app.remove_silence_for_generated_wav = remove_silence

    def load_audio(path):
        import torch

        sr, data = wavfile.read(path)
        return torch.from_numpy(data.copy()).unsqueeze(0), sr

    gradio_app.torchaudio = types.SimpleNamespace(load=load_audio)
    gradio_app.sf = types.SimpleNamespace(write=lambda path, data, sr: wavfile.write(path, sr, np.asarray(data)))

    _fixed_tempfiles(gradio_app)
