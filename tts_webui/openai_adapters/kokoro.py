"""Kokoro on the OpenAI API, served by the engine's own process (see loader.py).

Ported from the legacy in-host adapter (openai_tts_api/services/adapters.py
``_kokoro_adapter``, voice_getters.py ``_get_kokoro_voices``). The engine package may
carry its own registrar (``openai_api_adapter.py``, Kokoro 1ad5f35 and later); the loader
leaves such installs alone, so this module serves the installs that predate it.

The engine is imported inside the functions: it exists only in the engine's venv.
"""

MODELS = ("kokoro",)

# The name clients use is "kokoro"; the model itself is this repo id.
_REPO_ID = "hexgrad/Kokoro-82M"
_DEFAULT_VOICE = "af_heart"


def tts_fn(model, text, voice, speed, params):
    from tts_webui_extension.kokoro.main import tts

    params = dict(params or {})
    # These come from the request itself; one of them in params would be a second value
    # for the same keyword ("got multiple values for keyword argument").
    for name in ("model_name", "text", "voice", "speed"):
        params.pop(name, None)
    return tts(
        text=text,
        voice=voice or _DEFAULT_VOICE,
        speed=speed or 1.0,
        model_name=_REPO_ID,
        **params,
    )


def voices_fn(model):
    from tts_webui_extension.kokoro.CHOICES import CHOICES

    return [{"value": voice, "label": label} for label, voice in CHOICES.items()]
