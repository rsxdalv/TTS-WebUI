"""Kimi Audio: the fake replaces kimia_infer's KimiAudio, so the engine's own
get_kimi_audio_model (with manage_model_state) and its three functions run.

One decorated path (speech, the first tab) and two plain dictionarize'd ones
(transcribe, conversation) that return text only and must not start being saved.
"""

PACKAGE = "tts_webui_extension.kimi_audio"
MODULE = "tts_webui_extension.kimi_audio.main"


def _stt(index, name):
    return {
        "name": name,
        "match": lambda names, fn: "audio" in names and "text" not in names,
        "index": index,
        "kwargs": {"audio": "sample_input.wav", "seed": 1},
    }


def _detokenizer_after_transcribe(ctx):
    # What the speech tab gets when a transcription loaded the model first: the
    # cache is keyed by model_path only, so load_detokenizer=True is ignored.
    ctx.module.get_kimi_audio_model("probe")
    return {"load_detokenizer": ctx.module.get_kimi_audio_model("probe", load_detokenizer=True).load_detokenizer}


CALLS = [
    # text is an invisible textbox: the page sends "" for it (null would fail in
    # prompt_to_title, in A and B alike)
    {"name": "tts", "needs": ["text", "audio"], "kwargs": {"audio": "sample_input.wav", "text": "", "seed": 1}},
    {"name": "tts_with_text", "needs": ["text", "audio"],
     "kwargs": {"audio": "sample_input.wav", "text": "Hello there.", "seed": 1}},
    _stt(0, "transcribe"),
    _stt(1, "conversation"),
    {"name": "download", "match": lambda names, fn: fn.__name__ == "download_model"},
    {"name": "detokenizer_after_transcribe", "direct": _detokenizer_after_transcribe},
]


def fakes(ctx):
    import huggingface_hub
    import torch

    class KimiAudio:
        def __init__(self, model_path, load_detokenizer=True):
            self.load_detokenizer = load_detokenizer

        def generate(self, messages, output_type="both", **sampling_params):
            key = repr((messages, sorted(sampling_params.items())))
            text = "fake text for " + ", ".join(m["message_type"] for m in messages)
            if output_type == "text":
                return None, text
            ctx.chunk_delay()  # the folder name has one-second resolution
            return torch.from_numpy(ctx.wave(key)).unsqueeze(0), text

    ctx.import_("kimia_infer.api.kimia").KimiAudio = KimiAudio
    huggingface_hub.snapshot_download = lambda *args, **kwargs: None
