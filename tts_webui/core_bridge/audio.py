from . import transport
from .base import SubBridge


class AudioBridge(SubBridge):
    """Audio encoding: ``/api/audio/*`` in core/internal/audioenc.

    ``encode(wav, format)`` sends a WAV file (bytes) to Go and returns
    ``(encoded_bytes, content_type)`` for ``format`` in wav, pcm, flac or opus
    (pcm is OpenAI's: raw 16-bit samples at 24 kHz). mp3 and aac have no built-in
    encoder: Go answers 422, which raises CoreBridgeError with ``status == 422``.
    """

    name = "audio"

    def encode(self, wav, format):
        return transport.call_bytes(
            "POST",
            "/api/audio/encode",
            wav,
            query={"format": format},
            content_type="audio/wav",
        )
