import array
import struct

import pytest
from fixtures import tone
from tts_webui_extension.audiobook import wavio
from tts_webui_extension.audiobook.files import safe_name


def wav(kind, bits, data, rate=8000, channels=1, extensible=False, size=None):
    block = channels * bits // 8
    fmt = struct.pack(
        "<HHIIHH",
        0xFFFE if extensible else kind,
        channels,
        rate,
        rate * block,
        block,
        bits,
    )
    if extensible:
        fmt += struct.pack("<HHIH", 22, bits, 0, kind) + b"\x00" * 14
    body = b"WAVE" + b"fmt " + struct.pack("<I", len(fmt)) + fmt
    body += b"data" + struct.pack("<I", len(data) if size is None else size) + data
    return b"RIFF" + struct.pack("<I", len(body)) + body


def samples(audio):
    return list(array.array("h", audio.data))


def test_float_audio_is_converted_and_clipped():
    data = struct.pack("<5f", 0.0, 0.5, 2.0, -2.0, float("nan"))

    for extensible in (False, True):
        audio = wavio.parse_wav(wav(3, 32, data, extensible=extensible))
        assert samples(audio) == [0, 16383, 32767, -32767, 0]


def test_other_sample_sizes():
    assert samples(wavio.parse_wav(wav(1, 8, bytes([128, 255])))) == [0, 127 << 8]
    assert samples(wavio.parse_wav(wav(1, 24, b"\xff\x34\x12"))) == [0x1234]
    assert samples(wavio.parse_wav(wav(1, 32, struct.pack("<i", -65536)))) == [-1]


def test_streamed_and_cut_wavs():
    data = struct.pack("<2h", 1, 2)

    assert samples(wavio.parse_wav(wav(1, 16, data, size=0xFFFFFFFF))) == [1, 2]
    with pytest.raises(wavio.WavError, match="cut short"):
        wavio.parse_wav(wav(1, 16, data, size=400))
    with pytest.raises(wavio.WavError):
        wavio.parse_wav(b'{"error": "x"}')


def test_write_and_read_back(tmp_path):
    audio = wavio.parse_wav(tone(50, channels=2))

    wavio.write_file(tmp_path / "a.wav", audio)

    assert wavio.read_file(tmp_path / "a.wav") == audio
    assert audio.frames == 50
    assert list(tmp_path.iterdir()) == [tmp_path / "a.wav"]  # no .part left


@pytest.mark.parametrize(
    "name,expected",
    [
        ('A: "Tale" <of> two/three?*|', "A Tale of two three"),
        ("CON", "_CON"),
        ("com1.txt", "_com1.txt"),
        ("trailing dots...", "trailing dots"),
        ("\x00\n", "untitled"),
        ("x" * 100, "x" * 60),
    ],
)
def test_windows_safe_names(name, expected):
    assert safe_name(name) == expected
