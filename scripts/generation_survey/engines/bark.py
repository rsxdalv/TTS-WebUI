"""Bark: a generator with its own metadata format and an .npz (the voice) next to every clip.

Fakes replace the `bark` library (the model), not the engine's bark_generate_long or
custom_generate_audio. build() also runs for --real: it pins the clock, because the
date is inside the .npz and the harness compares those bytes.
"""

import datetime as _datetime
import glob
import itertools
import os
import types

PACKAGE = "tts_webui_extension.bark"
MODULE = "tts_webui_extension.bark.main"
STRIP_EXTRA = ("_decorator_bark_save_metadata_generator",)

_FIXTURE = "voices/fixture.npz"
_BASE = _datetime.datetime(2026, 1, 1)


def _generation(index, title):
    """The folder of the index-th saved clip under the pinned clock."""
    name = f"{(_BASE + _datetime.timedelta(seconds=index)):%Y-%m-%d_%H-%M-%S}__bark__{title}"
    return f"outputs/{name}/{name}.npz"


def _call(name, text, **kwargs):
    return {"name": name, "api_name": "bark", "kwargs": {"text": text, "seed": 1, **kwargs}}


def _read_back(ctx):
    """What the other tabs do with the .npz files: list, load, hash, decode."""
    npz_tools = ctx.import_("tts_webui_extension.bark.npz_tools")
    history_to_hash = ctx.import_("tts_webui_extension.bark.history_to_hash").history_to_hash
    out = []
    for path in sorted(glob.glob("outputs/*/*.npz")):
        loaded = npz_tools.load_npz(path)
        metadata = dict(loaded["metadata"])
        date = metadata.pop("date")
        out.append(
            {
                "path": path,
                "keys": sorted(loaded),
                "hash": history_to_hash(path),
                "date_format_ok": bool(_datetime.datetime.strptime(date, "%Y-%m-%d_%H-%M-%S")),
                "metadata": [[k, v] for k, v in metadata.items()],
            }
        )
    return out


CALLS = [
    _call("short", "Hello there."),
    _call("preset_voice", "Preset voice.", history_prompt="v2/en_speaker_0"),
    _call("npz_voice", "Npz voice.", history_prompt=_FIXTURE),
    # "Use as history" on the first clip: the npz_path output goes back in as history_prompt
    _call("continuation", "Continued.", history_prompt=_generation(1, "Hello_there_")),
    _call(
        "long_lines",
        "Line one.\nLine two.",
        long_prompt_radio="Split prompt by lines",
        burn_in_prompt="Burn in.",
    ),
    {"name": "read_back", "direct": _read_back},
]

REAL_CALLS = [
    _call("short", "Hello there.", max_length=4),
    _call("continuation", "Continued.", max_length=4, history_prompt=_generation(1, "Hello_there_")),
    {"name": "read_back", "direct": _read_back},
]


def build(ctx):
    ticks = itertools.count(1)

    class Clock:
        @staticmethod
        def now():
            return _BASE + _datetime.timedelta(seconds=next(ticks))

    for name in ("tts_webui.decorators.decorator_add_date", "tts_webui.generation.effects"):
        try:
            ctx.import_(name).datetime = Clock
        except ImportError:  # host A has no tts_webui.generation
            pass
    os.makedirs("voices", exist_ok=True)  # the app ships it; the Voices tab lists it at build
    ctx.module.extension__tts_generation_webui()


def _prompts(seed_text, n=20):
    """Deterministic token arrays; torch/numpy noise makes them depend on the seed."""
    import numpy as np

    h = sum(seed_text.encode()) % 500
    base = (np.random.randint(0, 100, size=n) + h).astype(np.int64)
    return {
        "semantic_prompt": base,
        "coarse_prompt": np.stack([base, base + 1]),
        "fine_prompt": np.stack([base + i for i in range(8)]),
    }


def fakes(ctx):
    import numpy as np

    generation = ctx.import_("bark.generation")
    big = types.SimpleNamespace(config=types.SimpleNamespace(n_embd=1024))
    small = types.SimpleNamespace(config=types.SimpleNamespace(n_embd=768))
    generation.models = {"text": {"model": small}, "coarse": small, "fine": big, "codec": object()}
    generation.SEMANTIC_RATE_HZ = 49.9
    generation.codec_decode = lambda fine: ctx.wave(str(int(fine.sum())), random=False)

    def describe(history_prompt):
        if isinstance(history_prompt, dict):
            return f"dict:{int(np.sum(history_prompt['semantic_prompt']))}"
        return str(history_prompt)

    def text_to_semantic(text, history_prompt=None, temp=0.7, silent=False):
        return _prompts(f"{text}|{describe(history_prompt)}")["semantic_prompt"]

    def semantic_to_waveform(tokens, history_prompt=None, temp=0.7, silent=False,
                             output_full=False, max_gen_duration_s=None):
        key = f"{int(tokens.sum())}|{describe(history_prompt)}|{temp}"
        full = _prompts(key)
        audio = ctx.wave(key)
        ctx.chunk_delay()
        return (full, audio) if output_full else audio

    extended = ctx.import_("tts_webui_extension.bark.extended_generate")
    extended.text_to_semantic = text_to_semantic
    extended.semantic_to_waveform = semantic_to_waveform
    extended.SEMANTIC_RATE_HZ = generation.SEMANTIC_RATE_HZ

    manager = ctx.import_("tts_webui_extension.bark.BarkModelManager").bark_model_manager

    def reload_models(model_name=None):
        manager.models_loaded = True
        manager.current_model_name = model_name

    manager.reload_models = reload_models

    os.makedirs("voices", exist_ok=True)
    np.savez(_FIXTURE, **{k: v.astype(np.int16) for k, v in {
        "semantic_prompt": np.arange(20),
        "coarse_prompt": np.stack([np.arange(20)] * 2),
        "fine_prompt": np.stack([np.arange(20)] * 8),
    }.items()})
