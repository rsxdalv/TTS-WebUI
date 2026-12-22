"""Tests of the parts that need no model: the options, the command line, the files and the stand-ins.

With ULTRASINGER_REAL_TEST=1 and ULTRASINGER_SONG=<audio file> one test runs UltraSinger itself (downloads models,
needs ffmpeg).
"""

import os
import zipfile

import pytest
from tts_webui_extension.ultrasinger import infer


def args(**options):
    gpu = options.pop("gpu", (False, False, 0))
    return infer.build_args("in/a.wav", "out", infer.Options(**options), gpu=gpu)


def value(command, flag):
    return command[command.index(flag) + 1]


def test_default_command_line_stays_on_this_machine():
    command = args()
    assert value(command, "-i") == "in/a.wav"
    assert value(command, "--whisper") == "large-v2"
    assert value(command, "--metadata_source") == "tags"
    for flag in (
        "--language",
        "--force_cpu",
        "--disable_separation",
        "--disable_hyphenation",
        "--whisper_compute_type",
    ):
        assert flag not in command


def test_options_become_flags():
    command = args(
        language="de",
        separate=False,
        hyphenation=False,
        online_metadata=True,
        device="cpu",
    )
    assert value(command, "--language") == "de"
    assert value(command, "--metadata_source") == "auto"
    assert {"--disable_separation", "--disable_hyphenation", "--force_cpu"} <= set(
        command
    )


def test_rocm_runs_whisper_on_the_cpu_and_an_old_nvidia_card_uses_int8():
    assert "--force_whisper_cpu" in args(gpu=(True, True, 0))
    assert value(args(gpu=(True, False, 6)), "--whisper_compute_type") == "int8"
    assert "--whisper_compute_type" not in args(gpu=(True, False, 8))
    assert "--whisper_compute_type" not in args(gpu=(True, False, 6), device="cpu")


@pytest.mark.parametrize(
    "bad",
    [
        {"whisper_model": "--interactive"},
        {"demucs_model": "SIG"},
        {"format_version": "2.0.0"},
        {"language": "--plot"},
        {"device": "cuda:9"},
        {"compute_type": "x"},
        {"batch_size": 0},
    ],
)
def test_values_from_a_request_are_checked(bad):
    with pytest.raises(ValueError):
        infer.check_options(infer.Options(**bad))


def test_input_is_named_after_the_artist_and_title(tmp_path, monkeypatch):
    song = tmp_path / "old name.wav"
    song.write_bytes(b"x")

    class Failed:
        returncode = 1

    # Without a working ffmpeg the copy is made as it is.
    monkeypatch.setattr(infer.subprocess, "run", lambda *a, **k: Failed())
    named = infer.prepare_input(
        str(song), str(tmp_path / "w"), infer.Options(artist="AC/DC", title="../T.N.T.")
    )
    assert os.path.basename(named) == "ACDC - T.N.T.wav"
    assert os.path.dirname(named) == str(tmp_path / "w" / "in")
    plain = infer.prepare_input(str(song), str(tmp_path / "w2"), infer.Options())
    assert os.path.basename(plain) == "old name.wav"


def test_create_keeps_the_song_folder_and_zips_it(tmp_path, monkeypatch):
    song = tmp_path / "Artist - Song #1.wav"
    song.write_bytes(b"audio")

    def upstream(command, work_dir, on_progress=None):
        folder = os.path.join(value(command, "-o"), "Artist - Song #1")
        os.makedirs(os.path.join(folder, "cache"))
        for name in (
            "Artist - Song #1.txt",
            "Artist - Song #1 [Instrumental].wav",
            os.path.join("cache", "log.txt"),
        ):
            with open(os.path.join(folder, name), "w") as f:
                f.write("#TITLE:Song")
        return ""

    monkeypatch.setattr(infer, "run_worker", upstream)
    monkeypatch.setattr(infer, "gpu_info", lambda: (False, False, 0))
    result = infer.create(str(song), str(tmp_path / "dest"), infer.Options())
    assert os.path.basename(result.zip_path) == "Artist - Song 1.zip"
    assert result.preview_audio.endswith("[Instrumental].wav")
    with zipfile.ZipFile(result.zip_path) as z:
        assert "Artist - Song #1/Artist - Song #1.txt" in z.namelist()

    moved = infer.move_result(result, str(tmp_path / "outputs" / "g"))
    for path in (
        moved.song_dir,
        moved.ultrastar_txt,
        moved.preview_audio,
        moved.zip_path,
    ):
        assert os.path.exists(path) and path.startswith(str(tmp_path / "outputs" / "g"))


def test_no_ultrastar_file_is_an_error_with_what_upstream_said(tmp_path, monkeypatch):
    song = tmp_path / "a.wav"
    song.write_bytes(b"audio")
    monkeypatch.setattr(
        infer, "run_worker", lambda *a, **k: "Error: something upstream said"
    )
    with pytest.raises(RuntimeError, match="something upstream said"):
        infer.create(str(song), str(tmp_path / "dest"), infer.Options())


def test_stand_ins_for_the_gpl_libraries():
    pytest.importorskip("rapidfuzz")
    pytest.importorskip("anyascii")
    from tts_webui_extension.ultrasinger._compat import Levenshtein, unidecode

    assert Levenshtein.distance("kitten", "sitting") == 3
    assert Levenshtein.ratio("abc", "abc") == 1
    assert (
        round(Levenshtein.ratio("kitten", "sitting"), 3) == 0.615
    )  # python-Levenshtein's documented definition
    assert unidecode.unidecode("Beyoncé – déjà vu") == "Beyonce - deja vu"


@pytest.mark.skipif(
    not os.environ.get("ULTRASINGER_REAL_TEST"),
    reason="set ULTRASINGER_REAL_TEST=1 and ULTRASINGER_SONG",
)
def test_upstream_makes_a_song_folder(tmp_path):
    result = infer.create(
        os.environ["ULTRASINGER_SONG"],
        str(tmp_path),
        infer.Options(whisper_model="tiny", device="cpu"),
    )
    with open(result.ultrastar_txt, encoding="utf-8") as f:
        assert "#TITLE:" in f.read()


def test_a_failure_is_told_by_its_error_line():
    lines = [
        "Traceback (most recent call last):",
        'File "separation.py", line 60, in separate_vocal_from_audio',
        "demucs.audio.AudioDecodeError: could not decode broken.wav",
        "[UltraSinger] 0:00:01.000 - End Program",
    ]
    assert (
        infer.what_went_wrong(lines)
        == "demucs.audio.AudioDecodeError: could not decode broken.wav"
    )
    assert infer.what_went_wrong(["one", "two"]) == "one | two"
