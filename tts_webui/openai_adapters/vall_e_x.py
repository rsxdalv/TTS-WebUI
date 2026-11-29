"""VALL-E X on the OpenAI API, served from the engine's own process.

Port of the legacy adapter of the OpenAI TTS API extension (services/adapters.py
``_vall_e_x_adapter``). Changes: the engine's keyword arguments are built once
(defaults first, the client's ``params`` over them), where the legacy call passed
``prompt``, ``language``, ``accent`` and ``mode`` twice and raised TypeError as soon
as a client sent one of them.

The engine's ``tts_webui_extension.vall_e_x.api.tts(text, prompt, language, accent,
mode)`` takes exactly those five arguments, so other keys in ``params`` are dropped
(an OpenAI client may send extras; they must not fail the request). The engine has no
speed control and the legacy voice list was empty: ``speed`` and ``voice`` are
ignored. A speaker prompt goes in ``params.prompt``.
"""

MODELS = ("vall-e-x",)

_DEFAULTS = {
    "prompt": "",
    "language": "English",
    "accent": "no-accent",
    "mode": "short",
}


def build_kwargs(params) -> dict:
    """The engine's keyword arguments: defaults, then the client's own values."""
    params = params or {}
    return {key: params.get(key, default) for key, default in _DEFAULTS.items()}


def tts_fn(model, text, voice, speed, params):
    from tts_webui_extension.vall_e_x.api import tts

    return tts(text=text, **build_kwargs(params))


def voices_fn(model):
    return []
