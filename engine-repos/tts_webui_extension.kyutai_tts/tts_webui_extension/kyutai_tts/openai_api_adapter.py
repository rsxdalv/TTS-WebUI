"""Kyutai TTS on the tts-webui OpenAI-compatible API, served by this engine's own process.

tts-webui starts the engine with OPENAI_PROXY_HOST set to the API it should register with. ``register()`` (called from
``extension__tts_generation_webui``) then starts a small OpenAI-compatible server in this process through the harness of
the OpenAI TTS API extension and registers the model ``kyutai-tts`` with that API, which forwards the requests here.
Without OPENAI_PROXY_HOST nothing happens. Same shape as the Kokoro extension's adapter.

``voice`` is a name in kyutai/tts-voices (default unmute-prod-website/default_voice.wav). ``speed`` is not supported
by the model and is ignored. Extra fields in the request go to the page's parameters (model_name, cfg_coef, temperature,
n_q, max_seconds, device, precision).
"""

import os

MODEL = "kyutai-tts"


def _tts_fn(model: str, text: str, voice, speed, params: dict) -> bytes:
    from tts_webui_extension.openai_tts_api.harness import result_to_wav

    from . import infer
    from .main import tts

    params = dict(params or {})
    for key in ("dialogue", "voice2", "progress"):  # a request is one voice; a dialogue is the page's
        params.pop(key, None)
    result = tts(text=text, voice=voice or infer.DEFAULT_VOICE, **params)
    return result_to_wav(result)


def _voices_fn(model: str) -> list:
    from . import infer

    return [{"value": value, "label": label} for label, value in infer.VOICES]


def register():
    if not os.environ.get("OPENAI_PROXY_HOST"):
        return
    try:
        from tts_webui_extension.openai_tts_api.harness import setup_oai_server

        # host is passed on purpose: older harness releases default to 0.0.0.0, which would
        # serve this model, without a key, to every device on the network.
        setup_oai_server(tts_fn=_tts_fn, get_voices_fn=_voices_fn, model=MODEL, host="127.0.0.1")
    except Exception as e:
        print(f"Error registering the Kyutai TTS API adapter: {e}")
        print("Kyutai TTS will not be available on the OpenAI API.")
