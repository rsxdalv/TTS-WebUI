"""WAV reading and writing as 16-bit PCM.

The standard `wave` module cannot read the 32-bit float WAV that some engines
answer with, so the header is parsed here.
"""

from __future__ import annotations

import array
import struct
import sys
import wave
from dataclasses import dataclass
from pathlib import Path

from .files import replace, temporary_path

_PCM, _FLOAT, _EXTENSIBLE = 1, 3, 0xFFFE
# A WAV file's sizes are 32-bit numbers.
MAX_DATA_BYTES = 0xFFFFFFFF - 1024


class WavError(ValueError):
    pass


@dataclass
class Audio:
    rate: int
    channels: int
    data: bytes  # signed 16-bit little-endian, interleaved

    @property
    def frames(self) -> int:
        return len(self.data) // (2 * self.channels)


def _little_endian(typecode: str, raw: bytes) -> array.array:
    values = array.array(typecode, raw)
    if sys.byteorder == "big":
        values.byteswap()
    return values


def _to_int16(raw: bytes, kind: int, bits: int) -> bytes:
    if kind == _PCM and bits == 16:
        return raw
    if kind == _FLOAT and bits in (32, 64):
        source = _little_endian("f" if bits == 32 else "d", raw)
        out = array.array(
            "h",
            # NaN fails both comparisons and becomes silence.
            (
                int(x * 32767)
                if -1.0 <= x <= 1.0
                else 32767
                if x > 1.0
                else -32767
                if x < -1.0
                else 0
                for x in source
            ),
        )
    elif kind == _PCM and bits == 8:
        out = array.array("h", ((byte - 128) << 8 for byte in raw))
    elif kind == _PCM and bits in (24, 32):
        width = bits // 8
        # Keep the two most significant bytes of each sample.
        narrowed = bytearray(len(raw) // width * 2)
        narrowed[0::2] = raw[width - 2 :: width]
        narrowed[1::2] = raw[width - 1 :: width]
        return bytes(narrowed)
    else:
        raise WavError(f"unsupported WAV encoding (format {kind}, {bits} bits)")
    if sys.byteorder == "big":
        out.byteswap()
    return out.tobytes()


def parse_wav(blob: bytes) -> Audio:
    if len(blob) < 12 or blob[:4] != b"RIFF" or blob[8:12] != b"WAVE":
        raise WavError("the answer is not a WAV file")
    position = 12
    fmt = None
    while position + 8 <= len(blob):
        chunk, size = struct.unpack_from("<4sI", blob, position)
        start = position + 8
        if chunk == b"fmt ":
            if size < 16 or start + 16 > len(blob):
                raise WavError("broken WAV format block")
            kind, channels, rate, _, _, bits = struct.unpack_from(
                "<HHIIHH", blob, start
            )
            if kind == _EXTENSIBLE and size >= 40:
                (kind,) = struct.unpack_from("<H", blob, start + 24)
            fmt = (kind, channels, rate, bits)
        elif chunk == b"data":
            if fmt is None:
                raise WavError("WAV data before its format")
            kind, channels, rate, bits = fmt
            if not channels or not rate or bits % 8 or not bits:
                raise WavError("broken WAV format block")
            # A streamed WAV cannot know its length and says 0 or the maximum.
            if size in (0, 0xFFFFFFFF):
                raw = blob[start:]
            elif start + size > len(blob):
                raise WavError("the WAV is cut short")
            else:
                raw = blob[start : start + size]
            raw = raw[: len(raw) - len(raw) % (channels * bits // 8)]
            if not raw:
                raise WavError("the WAV holds no audio")
            return Audio(rate, channels, _to_int16(raw, kind, bits))
        position = start + size + (size & 1)
    raise WavError("the WAV holds no audio")


def silence(rate: int, channels: int, milliseconds: int) -> bytes:
    return bytes(rate * max(0, milliseconds) // 1000 * channels * 2)


class Writer:
    """Writes one WAV, piece by piece, and moves it into place when finished."""

    def __init__(self, path: Path, rate: int, channels: int):
        self.path = Path(path)
        self.rate, self.channels = rate, channels
        self.data_bytes = 0

    def __enter__(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.part = temporary_path(self.path)
        self.file = self.part.open("wb")
        self.wave = wave.open(self.file, "wb")
        self.wave.setnchannels(self.channels)
        self.wave.setsampwidth(2)
        self.wave.setframerate(self.rate)
        return self

    def write(self, data: bytes) -> None:
        if self.data_bytes + len(data) > MAX_DATA_BYTES:
            raise WavError("a WAV file cannot be larger than 4 GB; choose mp3 or m4b")
        self.data_bytes += len(data)
        self.wave.writeframesraw(data)

    def __exit__(self, exc_type, *exc):
        try:
            self.wave.close()
            self.file.close()
            if exc_type is None:
                replace(self.part, self.path)
        finally:
            self.part.unlink(missing_ok=True)


def read_file(path: Path) -> Audio:
    return parse_wav(Path(path).read_bytes())


def write_file(path: Path, audio: Audio) -> None:
    with Writer(path, audio.rate, audio.channels) as out:
        out.write(audio.data)
