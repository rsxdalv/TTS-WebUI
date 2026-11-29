"""StyleTTS2 on the OpenAI API, served by the engine's own process (see loader.py).

Ported from the legacy in-process adapter of the OpenAI TTS API extension
(services/adapters.py ``_styletts2_adapter`` and services/voice_getters.py).

What the engine does with a request: ``tts_webui_extension.styletts2.main.tts`` takes
``(text, alpha, beta, diffusion_steps, embedding_scale, **kwargs)`` and swallows every other
keyword, so the request's ``voice`` and ``speed`` are accepted and ignored by the model (its
voice cloning tabs say "Not implemented yet"). They are still passed, as before, so an engine
version that learns them gets them. The knobs that count arrive in ``params`` (a preset's
``alpha``, ``beta``, ``diffusion_steps``, ``embedding_scale``).
"""

import logging
import os

logger = logging.getLogger(__name__)

MODELS = ("styletts2",)

VOICES_DIR = os.path.join("voices", "styletts2")


def tts_fn(model, text, voice, speed, params):
    from tts_webui_extension.styletts2.main import tts

    # Built once, params last: a preset that carries its own voice or speed reaches the
    # engine as it is (the legacy call passed them twice and raised TypeError).
    kwargs = {"voice": voice, "speed": speed}
    kwargs.update(params or {})
    return tts(text, **kwargs)


def voices_fn(model):
    """The reference clips in ``voices/styletts2`` (relative to the app folder, like the
    legacy getter), as ``[{"value": path, "label": name}]``; none when the folder is absent."""
    try:
        if not os.path.isdir(VOICES_DIR):
            return []
        return [
            {
                "label": name[: -len(".wav")],
                "value": f"{VOICES_DIR.replace(os.sep, '/')}/{name}",
            }
            for name in sorted(os.listdir(VOICES_DIR))
            if name.endswith(".wav")
        ]
    except Exception as e:
        logger.warning("Could not get StyleTTS2 voices: %s", e)
        return []
