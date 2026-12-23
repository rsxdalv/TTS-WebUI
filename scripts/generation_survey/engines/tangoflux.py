"""TangoFlux. The fake is the upstream model object, so infer.synthesize (seed hand-over,
chunked VAE decode, clipping) and the engine's own generate() run for real."""

PACKAGE = "tts_webui_extension.tangoflux"
MODULE = "tts_webui_extension.tangoflux.main"

# the engine's private metadata writer; its leading underscore is not matched by the harness
STRIP_EXTRA = ("_decorator_tangoflux_save_metadata",)

CALLS = [
    {"name": "generate", "api_name": "tangoflux_generate",
     "kwargs": {"text": "Hammer hitting a wooden table", "duration": 3, "steps": 5, "seed": "1"}},
    {"name": "generate_base", "api_name": "tangoflux_generate",
     "kwargs": {"text": "Rain on a tin roof", "model_name": "declare-lab/TangoFlux-base",
                "duration": 1, "steps": 5, "seed": "12345"}},
]


def _upstream_import(ctx):
    """--real only: the upstream package imports and takes the arguments infer.synthesize passes. No weights."""
    import inspect

    from tangoflux import TangoFluxInference
    from tangoflux.model import TangoFlux

    params = list(inspect.signature(TangoFlux.inference_flow).parameters)
    missing = {"prompt", "duration", "num_inference_steps", "guidance_scale", "seed"} - set(params)
    assert not missing, missing
    return [TangoFluxInference.__name__, params]


# Weights are 7.2 GB, over the survey's download limit: no generation with --real.
REAL_CALLS = [{"name": "upstream_import_only", "direct": _upstream_import}]


def fakes(ctx):
    import torch

    infer = ctx.import_("tts_webui_extension.tangoflux.infer")
    channels, frames_total = 4, 80

    class Flow:
        def inference_flow(self, prompt, duration, num_inference_steps, guidance_scale, seed):
            key = f"{prompt}|{duration}|{num_inference_steps}|{guidance_scale}|{seed}"
            wave = ctx.wave(key, frames_total * channels)  # random: proves the host seeding
            return torch.from_numpy(wave).reshape(1, frames_total, channels)

    class Vae:
        def decode(self, latents):
            audio = latents[:, :2].repeat_interleave(infer.HOP, dim=-1)

            class Out:
                sample = audio

            return Out()

    class Model:
        model = Flow()
        vae = Vae()

    infer.load = lambda model_name: Model()
