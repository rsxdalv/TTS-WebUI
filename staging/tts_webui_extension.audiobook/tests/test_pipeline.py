import json
import shutil
import subprocess

import pytest
from fixtures import CHAPTERS, FakeSpeechApi, make_pdf, simple_epub
from tts_webui_extension.audiobook import pipeline, wavio
from tts_webui_extension.audiobook.books import Book, Chapter, load_book
from tts_webui_extension.audiobook.cli import main, parse_selection
from tts_webui_extension.audiobook.jobs import Group, JobFailed
from tts_webui_extension.audiobook.manager import Busy, JobManager
from tts_webui_extension.audiobook.speech import SpeechClient


def job(tmp_path, selected=(0, 1, 2), **options):
    book = load_book(simple_epub(tmp_path / "b.epub"))
    settings = pipeline.Settings(model="fake", **options)
    return book, pipeline.create_job(book, list(selected), settings, tmp_path / "out")


def test_chapter_files_and_a_whole_book(tmp_path):
    _, folder = job(tmp_path, selected=[2, 0])
    with FakeSpeechApi() as api:
        files = pipeline.run_job(folder, SpeechClient(api.url))

    assert [p.name for p in files] == [
        "The Island Year (chapters 1, 3).wav",
        "001 - The Lighthouse.wav",
        "003 - The Crossing.wav",
    ]
    whole, *chapters = [wavio.read_file(p) for p in files]
    assert whole.data == b"".join(c.data for c in chapters)
    assert not any("letter" in r["input"] for r in api.requests)
    # title, then text; 10 frames a character plus the pauses, at 8 kHz
    job_ = pipeline.load_job(folder)
    spoken = sum(
        len(s.text) * 10 + s.pause_ms * 8 for g in job_.groups for s in g.segments
    )
    assert whole.frames == spoken


def test_resume_needs_no_book_and_asks_only_for_what_is_missing(tmp_path):
    _, folder = job(tmp_path)
    total = sum(len(g.segments) for g in pipeline.load_job(folder).groups)
    with FakeSpeechApi() as api:
        real_answers = [(500, b'{"detail": "out of memory"}')]
        client = SpeechClient(api.url)
        original = client.speech

        def fail_on_the_third(*args):
            if len(api.requests) == 2:
                api.answers.extend(real_answers)
            return original(*args)

        client.speech = fail_on_the_third
        with pytest.raises(JobFailed, match="out of memory"):
            pipeline.run_job(folder, client, retry_delays=())
        (tmp_path / "b.epub").unlink()
        api.requests.clear()

        files = pipeline.run_job(folder, SpeechClient(api.url))

    assert len(api.requests) == total - 2
    assert all(p.is_file() for p in files)


def test_more_chapters_reuse_the_audio_and_delete_nothing(tmp_path):
    book, folder = job(tmp_path, selected=[1])
    with FakeSpeechApi() as api:
        old = pipeline.run_job(folder, SpeechClient(api.url))
        first = len(api.requests)
        again = pipeline.create_job(
            book, [0, 1, 2], pipeline.Settings(model="fake"), tmp_path / "out"
        )
        files = pipeline.run_job(again, SpeechClient(api.url))

    assert again == folder
    new_chapters = pipeline.load_job(folder).groups
    assert len(api.requests) - first == len(new_chapters[0].segments) + len(
        new_chapters[2].segments
    )
    assert [p.name for p in files] == [
        "The Island Year.wav",
        "001 - The Lighthouse.wav",
        "002 - The Letter.wav",
        "003 - The Crossing.wav",
    ]
    assert old[0].name == "The Island Year (chapters 2).wav"
    assert all(p.is_file() for p in old)


def test_a_long_selection_has_a_short_name():
    chapters = [Chapter(f"c{i}", ["words"]) for i in range(60)]
    groups = [Group(c.title, [], i) for i, c in enumerate(chapters, 1) if i % 2]

    label = pipeline.selection_label(Book("b", chapters), groups)

    assert label.startswith(" (chapters 30 chosen ") and len(label) < 40


def test_chunks_can_be_deleted_afterwards(tmp_path):
    _, folder = job(tmp_path)
    with FakeSpeechApi() as api:
        pipeline.run_job(folder, SpeechClient(api.url), keep_segments=False)

    assert not list((folder / "segments").glob("*.wav"))


@pytest.mark.skipif(not shutil.which("ffmpeg"), reason="ffmpeg is not installed")
@pytest.mark.parametrize("kind", ["mp3", "m4b"])
def test_encoded_books(tmp_path, kind):
    _, folder = job(tmp_path, format=kind)
    with FakeSpeechApi() as api:
        files = pipeline.run_job(folder, SpeechClient(api.url))

    assert files[0].name == f"The Island Year.{kind}"
    assert len(files) == 4 and all(p.stat().st_size > 500 for p in files)
    assert not list((folder / "chapters").glob("*.wav"))
    if kind == "m4b" and shutil.which("ffprobe"):
        out = subprocess.run(
            ["ffprobe", "-v", "error", "-show_chapters", "-of", "json", str(files[0])],
            capture_output=True,
            encoding="utf-8",
            check=True,
        ).stdout
        chapters = json.loads(out)["chapters"]
        assert [c["tags"]["title"] for c in chapters] == [t for t, _ in CHAPTERS]
        assert all(float(c["end_time"]) > float(c["start_time"]) for c in chapters)


@pytest.mark.skipif(not shutil.which("ffmpeg"), reason="ffmpeg is not installed")
def test_awkward_titles_survive_ffmpeg(tmp_path):
    chapters = [("It's = #1; a \\ test", ["Some words to say, long enough to count."])]
    book = load_book(simple_epub(tmp_path / "it's.epub", chapters))
    book.title = "O'Brien's 'Book'"
    settings = pipeline.Settings(model="fake", format="m4b")
    folder = pipeline.create_job(book, [0], settings, tmp_path / "Bücher o'clock")
    with FakeSpeechApi() as api:
        files = pipeline.run_job(folder, SpeechClient(api.url))

    assert all(p.is_file() for p in files)


def test_the_format_needs_ffmpeg(tmp_path, monkeypatch):
    monkeypatch.setattr("tts_webui_extension.audiobook.encode.find_ffmpeg", lambda: "")
    with pytest.raises(ValueError, match="ffmpeg"):
        job(tmp_path, format="mp3")


def test_manager_runs_stops_and_resumes(tmp_path):
    _, folder = job(tmp_path)
    manager = JobManager()
    with FakeSpeechApi() as api:
        client = SpeechClient(api.url)
        original = client.speech

        def stop_after_one(*args):
            manager.stop()
            with pytest.raises(Busy):
                manager.start(folder, client)
            return original(*args)

        client.speech = stop_after_one
        manager.start(folder, client)
        manager.wait(30)
        assert manager.state == "stopped" and "Resume" in manager.describe()

        manager.start(folder, SpeechClient(api.url))
        manager.wait(30)

    assert manager.state == "done", manager.error
    assert manager.files and "Finished" in manager.describe()


def test_command_line(tmp_path, capsys):
    path = make_pdf(
        tmp_path / "b.pdf",
        [
            ["Chapter 1", "The first page has a sentence."],
            ["Chapter 2", "So has the second."],
        ],
    )
    assert main(["chapters", str(path)]) == 0
    assert "2. Chapter 2" in capsys.readouterr().out

    with FakeSpeechApi() as api:
        code = main(
            [
                "make",
                str(path),
                "--model",
                "fake",
                "--chapters",
                "2",
                "--url",
                api.url,
                "--out",
                str(tmp_path / "out"),
            ]
        )
    assert code == 0
    assert "Chapter 2" in capsys.readouterr().out
    assert main(["resume", str(tmp_path / "nothing")]) == 1


def test_selection():
    assert parse_selection("3, 1-2", 4) == [0, 1, 2]
    with pytest.raises(ValueError):
        parse_selection("5", 4)
