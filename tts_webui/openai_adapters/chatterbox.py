"""Chatterbox on the OpenAI API, served from the engine's own process.

Loaded by ``loader.maybe_register`` in the Chatterbox engine process (see loader.py);
the engine package ``tts_webui_extension.chatterbox`` exists only there, so it is
imported inside ``tts_fn``.

Behaviour kept from the in-process adapter of the OpenAI TTS API extension
(services/adapters.py ``_chatterbox_adapter``) and its fixes:

- the voice is the reference clip (``audio_prompt_path``); "random" or no voice means
  no reference clip;
- a preset (resolved before the request gets here) names its reference clip and
  language in ``params`` (``audio_prompt_path``, ``language_id``): those win over the
  ``voice`` argument, which must never override a preset's explicit clip;
- ``chunked`` defaults to True; every other ``params`` key goes to the engine as is;
- ``speed`` is not used: the engine's ``tts`` has no such parameter.

``stream_fn`` serves requests with ``stream: true`` (the in-process adapter's
``_chatterbox_streaming_adapter``): a streamed WAV, the header with the first chunk's
sample rate and then 16-bit PCM for every chunk the engine's ``tts_stream`` yields. As
there, ``chunked`` is not defaulted on: the engine yields as it generates.
"""

import os

MODELS = ("chatterbox",)

_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
VOICES_RELATIVE = "voices/chatterbox"  # what clients and presets use as the voice value
VOICES_DIR = os.path.join(_ROOT, "voices", "chatterbox")


def _resolve(path):
    """A relative reference clip is found from the repository root when the engine
    process does not run there."""
    if not path or os.path.isabs(path) or os.path.exists(path):
        return path
    rooted = os.path.join(_ROOT, path)
    return rooted if os.path.exists(rooted) else path


def _audio_prompt_path(voice, params):
    """The reference clip: a preset's own ``audio_prompt_path`` first (removed from
    ``params``), else the voice, with "random" and no voice meaning none."""
    if "audio_prompt_path" in params:
        path = params.pop("audio_prompt_path")
    else:
        path = voice
    if path is None or path == "random":
        return None
    return _resolve(path)


def tts_fn(model, text, voice, speed, params):
    from tts_webui_extension.chatterbox.api import tts

    params = dict(params or {})
    audio_prompt_path = _audio_prompt_path(voice, params)
    params.setdefault("chunked", True)
    return tts(text, audio_prompt_path=audio_prompt_path, **params)


def stream_fn(model, text, voice, speed, params):
    from tts_webui_extension.chatterbox.api import tts_stream

    from .server import wav_stream

    params = dict(params or {})
    audio_prompt_path = _audio_prompt_path(voice, params)
    return wav_stream(tts_stream(text, audio_prompt_path=audio_prompt_path, **params))


def voices_fn(model):
    voices = [{"label": "Random", "value": "random"}]
    try:
        names = sorted(f for f in os.listdir(VOICES_DIR) if f.endswith(".wav"))
    except OSError:
        return voices
    voices.extend(
        {"label": name.replace(".wav", ""), "value": f"{VOICES_RELATIVE}/{name}"}
        for name in names
    )
    return voices
