"""Magenta RealTime 3: the model loader is faked; main.generate and api.generate run as published."""

PACKAGE = "tts_webui_extension.magenta_rt3"
MODULE = "tts_webui_extension.magenta_rt3.main"
# the engine's own private metadata decorator (leading underscore: the automatic list misses it)
STRIP_EXTRA = ("_decorator_save_metadata",)

# The call has no seed (the package fixes its sampler key), so the fake audio is not random.
CALLS = [
    {"name": "generate", "api_name": "magenta_rt3_generate",
     "kwargs": {"text": "Hello there.", "duration": 1}},
    {"name": "generate_other_settings", "api_name": "magenta_rt3_generate",
     "kwargs": {"text": "Warm bass, brushed drums", "duration": 2, "temperature": 0, "top_k": 0,
                "guidance_scale": -1, "use_mapper": False}},
    {"name": "unload", "api_name": "magenta_rt3_unload"},
]


def fakes(ctx):
    import types

    import numpy as np

    api = ctx.module.api

    class System:
        def __init__(self, settings):
            self.settings = settings

        def embed_style(self, text, use_mapper=True):
            return f"{text}|{use_mapper}"

        def generate(self, conditioning=None, frames=0, style=None):
            if conditioning is not None:
                style = next(iter(conditioning.values()))
            mono = ctx.wave(f"{style}|{self.settings}|{frames}", n=frames * 1920, random=False)
            stereo = np.stack([mono, mono * np.float32(0.5)], axis=1)
            return types.SimpleNamespace(samples=stereo), None

    def load(temperature, top_k, guidance):
        api._system = System((temperature, top_k, guidance))
        return api._system

    api.assets_ready = lambda: True
    api._load = load
