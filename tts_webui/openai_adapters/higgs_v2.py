"""Higgs V2 on the OpenAI API, served by the engine's own process.

New behaviour, not a port: the legacy OpenAI server (tts_webui_extension.openai_tts_api)
only listed ``higgs_v2`` in its request enum and registered an empty voice list; it had
no adapter, so a request for it always answered "Model higgs_v2 not found in TTS adapter
registry". This adapter calls the engine's own function,
``tts_webui_extension.higgs_v2.api.tts(text, temperature, audio_prompt_path, seed,
scene_description)``, which returns ``{"audio_out": (sample_rate, float32 array)}``.

Request mapping (model ``higgs_v2``):

- ``voice``: a reference clip to clone, taken only from ``voices/higgs_v2/*.wav`` (the
  folder the engine's own voice list reads). A bare file name, ``higgs_v2/<file>`` or
  ``voices/higgs_v2/<file>`` all name the same file; anything that resolves outside that
  folder is refused (the voice comes from the client). ``None`` or ``"random"`` means no
  cloning. ``params.audio_prompt_path`` (a preset's explicit choice) wins over ``voice``
  and gets the same check.
- ``speed``: the engine has no speed control; the value is ignored.
- ``params``: ``temperature`` (float, default 0.8), ``seed`` (int, -1 = random) and
  ``scene_description`` (text) are passed on; every other key is dropped (the engine's
  function takes ``**kwargs`` and would also accept ``interrupt_flag``, which the engine
  sets itself).
"""

import os

MODELS = ("higgs_v2",)

_VOICES = ("voices", "higgs_v2")
_ALLOWED_PARAMS = ("temperature", "seed", "scene_description")


def _voices_dir() -> str:
    from tts_webui.utils.get_path_from_root import get_path_from_root

    return os.path.realpath(get_path_from_root(*_VOICES))


def _list_voices() -> list:
    folder = _voices_dir()
    if not os.path.isdir(folder):
        return []
    return sorted(
        f for f in os.listdir(folder) if f.lower().endswith(".wav") and os.path.isfile(os.path.join(folder, f))
    )


def voices_fn(model: str) -> list:
    """The reference clips in ``voices/higgs_v2``, as the engine's own voice list has them."""
    return [{"value": f"voices/higgs_v2/{name}", "label": name} for name in _list_voices()]


def _resolve_voice(voice) -> str:
    """The absolute path of a reference clip inside ``voices/higgs_v2``, or None."""
    if voice is None:
        return None
    voice = str(voice).strip()
    if not voice or voice.lower() in ("random", "none"):
        return None
    folder = _voices_dir()
    name = voice.replace("\\", "/")
    for prefix in ("voices/higgs_v2/", "higgs_v2/"):
        if name.startswith(prefix):
            name = name[len(prefix) :]
            break
    path = os.path.realpath(os.path.join(folder, name))
    if os.path.commonpath([folder, path]) != folder or not path.lower().endswith(".wav"):
        raise ValueError(f"voice {voice!r} is not a .wav file in voices/higgs_v2")
    if not os.path.isfile(path):
        raise ValueError(f"voice {voice!r} not found in voices/higgs_v2")
    return path


def _engine_params(params: dict) -> dict:
    out = {}
    if "temperature" in params:
        try:
            out["temperature"] = float(params["temperature"])
        except (TypeError, ValueError):
            raise ValueError("temperature must be a number")
    if "seed" in params:
        try:
            out["seed"] = int(params["seed"])
        except (TypeError, ValueError):
            raise ValueError("seed must be an integer")
    if params.get("scene_description") is not None:
        out["scene_description"] = str(params["scene_description"])
    return out


def tts_fn(model: str, text: str, voice, speed, params: dict):
    params = dict(params or {})
    explicit = params.get("audio_prompt_path")
    audio_prompt_path = _resolve_voice(explicit if explicit else voice)
    kwargs = _engine_params(params)

    from tts_webui_extension.higgs_v2.api import tts

    return tts(text, audio_prompt_path=audio_prompt_path, **kwargs)
