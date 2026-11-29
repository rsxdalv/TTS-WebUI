"""F5-TTS on the OpenAI API (served by the engine's own process, see loader.py).

OpenAI model name: ``f5-tts``. F5-TTS clones a reference clip, so:

* ``voice`` is the reference clip, a file under ``voices/`` (the values of
  ``GET /v1/audio/voices/f5-tts`` are ``voices/f5-tts/<name>.wav``; a bare name such
  as ``alice`` or ``alice.wav`` is looked up in ``voices/f5-tts``). There is no
  default voice: without one the request fails with a message saying so.
* ``params.ref_text`` is the transcript of the clip (empty: the engine transcribes it).
* ``speed`` is the request's speed.
* Other ``params`` go to ``infer_decorated``: ``remove_silence``, ``cross_fade_duration``,
  ``nfe_step``, ``seed``, and ``model`` for the F5 variant (``"F5-TTS_v1"`` by default,
  ``"E2-TTS"``, ``"OpenF5-TTS"``, or the engine's own JSON choice).

The legacy adapter called ``infer_decorated(text, voice=..., speed=..., **params)``, which
puts the text where the reference clip goes; this maps every argument by name.
"""

import json
import os

MODELS = ("f5-tts",)

VOICES_DIR = os.path.join("voices", "f5-tts")
_VOICES_ROOT = "voices"
_DEFAULT_VARIANT = "F5-TTS_v1"
_DEFAULT_MODEL_CONFIG = dict(dim=1024, depth=22, heads=16, ff_mult=2, text_dim=512, conv_layers=4)


def _model_choice(value) -> str:
    """The engine's ``model`` argument: a JSON string ``{"type": ..., "custom": {...}}``."""
    if isinstance(value, str) and value.lstrip().startswith("{"):
        return value
    if isinstance(value, dict):
        return json.dumps(value)
    variant = value if isinstance(value, str) and value.strip() else _DEFAULT_VARIANT
    return json.dumps(
        {
            "type": variant.strip(),
            "custom": {"model_path": "", "vocab_path": "", "model_config": json.dumps(_DEFAULT_MODEL_CONFIG)},
        }
    )


def _reference_clip(voice) -> str:
    """The path of the reference clip, which must be a file under ``voices/``."""
    if not voice:
        raise ValueError(
            "F5-TTS needs a reference voice: set 'voice' to a clip under voices/f5-tts "
            "(see GET /v1/audio/voices/f5-tts)"
        )
    candidates = [voice]
    if not os.path.dirname(voice):
        candidates = [os.path.join(VOICES_DIR, voice), os.path.join(VOICES_DIR, voice + ".wav")]
    root = os.path.realpath(_VOICES_ROOT)
    for path in candidates:
        real = os.path.realpath(path)
        if os.path.isfile(real) and (real == root or real.startswith(root + os.sep)):
            return path
    if any(os.path.isfile(p) for p in candidates):
        raise ValueError("the reference voice must be a file under the voices folder")
    raise ValueError(f"unknown reference voice: {voice}")


def tts_fn(model, text, voice, speed, params):
    from tts_webui_extension.f5_tts.gradio_app import infer_decorated

    params = dict(params or {})
    ref_text = params.pop("ref_text", "") or ""
    variant = params.pop("model", None)
    remove_silence = bool(params.pop("remove_silence", False))
    cross_fade_duration = params.pop("cross_fade_duration", 0.15)
    nfe_step = params.pop("nfe_step", 32)
    params.pop("speed", None)  # the request's speed is the speed
    params.pop("show_info", None)

    result = infer_decorated(
        ref_audio_orig=_reference_clip(voice),
        ref_text=ref_text,
        text=text,
        model=_model_choice(variant),
        remove_silence=remove_silence,
        cross_fade_duration=cross_fade_duration,
        nfe_step=nfe_step,
        speed=speed or 1.0,
        show_info=print,
        **params,
    )
    audio = result.get("audio_out") if isinstance(result, dict) else None
    if not (isinstance(audio, tuple) and len(audio) == 2):
        raise RuntimeError("F5-TTS returned no audio (is the reference clip readable?)")
    return result


def voices_fn(model):
    if not os.path.isdir(VOICES_DIR):
        return []
    return [
        {"label": name[: -len(".wav")], "value": f"{VOICES_DIR.replace(os.sep, '/')}/{name}"}
        for name in sorted(os.listdir(VOICES_DIR))
        if name.endswith(".wav")
    ]
