"""From a book and the chosen chapters to chapter files and a whole-book file.

The job folder holds everything needed to resume (job.json and the segments), so
resuming does not need the book file again.
"""

from __future__ import annotations

import hashlib
import json
import threading
from collections.abc import Callable
from dataclasses import asdict, dataclass, field
from pathlib import Path

from . import encode, wavio
from .books import Book
from .books.structure import comparable
from .chunking import chunk_paragraph, is_speakable, pause_tags
from .files import read_json, safe_name, write_json
from .jobs import Group, JobRunner, Progress, Segment, clean_segments
from .speech import SpeechClient

FORMATS = ("wav", "mp3", "m4b")
DEFAULT_OUTPUT = Path("outputs") / "audiobooks"


@dataclass
class Settings:
    model: str = "kokoro"
    voice: str = ""
    speed: float = 1.0
    params: dict = field(default_factory=dict)  # passed to the engine as "params"
    max_chars: int = 300
    read_titles: bool = True
    sentence_pause_ms: int = 150  # between two chunks of one paragraph
    paragraph_pause_ms: int = 600
    title_pause_ms: int = 1000
    chapter_pause_ms: int = 1500
    format: str = "wav"

    @property
    def voice_key(self) -> dict:
        return {
            "model": self.model,
            "voice": self.voice,
            "speed": float(self.speed),
            "params": self.params,
        }

    def check(self) -> None:
        if not self.model.strip():
            raise ValueError("Choose a model.")
        if not 20 <= int(self.max_chars) <= 4000:
            raise ValueError("The chunk size must be between 20 and 4000 characters.")
        if not 0.25 <= float(self.speed) <= 4.0:
            raise ValueError("The speed must be between 0.25 and 4.")
        if self.format not in FORMATS:
            raise ValueError(f"The format must be one of {', '.join(FORMATS)}.")
        if self.format != "wav" and not encode.find_ffmpeg():
            raise ValueError(f"{self.format} needs ffmpeg, which was not found.")


def chapter_segments(title: str, paragraphs: list[str], settings: Settings) -> list:
    """The segments of one chapter, with the silence that follows each."""
    segments: list[Segment] = []
    waiting_tags: list[str] = []  # [pause:...] lines before the first words

    def pause_at_least(milliseconds: int) -> None:
        if segments and segments[-1].pause_ms < milliseconds:
            segments[-1] = Segment(segments[-1].text, milliseconds)

    # The text often starts with the heading, sometimes as two or three lines.
    heading_lines, opening = 0, ""
    for number, paragraph in enumerate(paragraphs[:3], 1):
        opening += comparable(paragraph)
        if opening and opening == comparable(title):
            heading_lines = number
            break
    if settings.read_titles and not heading_lines and comparable(title):
        for chunk in chunk_paragraph(title, settings.max_chars):
            segments.append(Segment(chunk, settings.title_pause_ms))
    for number, paragraph in enumerate(paragraphs):
        is_title = number < heading_lines
        if is_title and not settings.read_titles:
            continue
        chunks = chunk_paragraph(paragraph, settings.max_chars)
        if not any(is_speakable(c) for c in chunks):
            tags = pause_tags(paragraph)
            if not tags:
                pause_at_least(settings.paragraph_pause_ms * 2)  # "* * *"
            elif segments:  # a tag on its own line goes with the words before it
                last = segments[-1]
                segments[-1] = Segment(f"{last.text} {tags}", last.pause_ms)
            else:
                waiting_tags.append(tags)
            continue
        for chunk in chunks:
            if is_speakable(chunk):
                text = " ".join([*waiting_tags, chunk])
                waiting_tags.clear()
                segments.append(Segment(text, settings.sentence_pause_ms))
        pause_at_least(
            settings.title_pause_ms if is_title else settings.paragraph_pause_ms
        )
    pause_at_least(settings.chapter_pause_ms)
    return segments


def build_groups(book: Book, selected: list[int], settings: Settings) -> list[Group]:
    groups = []
    for index in sorted(set(selected)):
        chapter = book.chapters[index]
        segments = chapter_segments(chapter.title, chapter.paragraphs, settings)
        if segments:
            groups.append(Group(chapter.title, segments, index + 1))
    if not groups:
        raise ValueError("The chosen chapters have no text to read.")
    return groups


def selection_label(book: Book, groups: list[Group]) -> str:
    """What a whole-book file of only some chapters is called, to keep it apart."""
    numbers = [g.number for g in groups]
    usual = [i for i, c in enumerate(book.chapters, 1) if c.selected and c.paragraphs]
    if numbers == usual:
        return ""
    runs: list[list[int]] = []
    for number in numbers:
        if runs and number == runs[-1][1] + 1:
            runs[-1][1] = number
        else:
            runs.append([number, number])
    text = ", ".join(str(a) if a == b else f"{a}-{b}" for a, b in runs)
    if len(text) > 30:  # keep Windows paths short
        digest = hashlib.sha256(text.encode("ascii")).hexdigest()[:6]
        text = f"{len(numbers)} chosen {digest}"
    return f" (chapters {text})"


def job_folder(output: Path, book: Book, settings: Settings) -> Path:
    """One folder per book and voice; another choice of chapters reuses it."""
    text = json.dumps(
        [[c.title, c.paragraphs] for c in book.chapters] + [settings.voice_key],
        sort_keys=True,
        ensure_ascii=False,
    )
    digest = hashlib.sha256(text.encode("utf-8")).hexdigest()[:10]
    return Path(output) / f"{safe_name(book.title, 40)}-{digest}"


def create_job(
    book: Book,
    selected: list[int],
    settings: Settings,
    output: Path = DEFAULT_OUTPUT,
) -> Path:
    settings.check()
    groups = build_groups(book, selected, settings)
    folder = job_folder(output, book, settings)
    write_json(
        folder / "job.json",
        {
            "version": 1,
            "title": book.title,
            "author": book.author,
            "label": selection_label(book, groups),
            "settings": asdict(settings),
            "groups": [g.to_dict() for g in groups],
        },
    )
    return folder


@dataclass
class Job:
    folder: Path
    title: str
    author: str
    settings: Settings
    groups: list[Group]
    label: str = ""


def load_job(folder: Path) -> Job:
    folder = Path(folder)
    try:
        value = read_json(folder / "job.json")
        return Job(
            folder,
            value["title"],
            value.get("author", ""),
            Settings(**value["settings"]),
            [Group.from_dict(g) for g in value["groups"]],
            value.get("label", ""),
        )
    except (OSError, ValueError, KeyError, TypeError) as exc:
        raise ValueError(f"No readable job in {folder}: {exc}") from exc


def list_jobs(output: Path = DEFAULT_OUTPUT) -> list[Path]:
    """Job folders, newest first."""
    jobs = [p.parent for p in Path(output).glob("*/job.json")]
    return sorted(jobs, key=lambda p: (p / "job.json").stat().st_mtime, reverse=True)


def runner_for(job: Job, client: SpeechClient) -> JobRunner:
    s = job.settings

    def synthesize(text: str) -> bytes:
        return client.speech(s.model, text, s.voice, s.speed, s.params)

    return JobRunner(job.folder, job.groups, synthesize, s.voice_key)


def _join_chapter(job: Job, runner: JobRunner, group: Group, target: Path) -> float:
    """Write one chapter's WAV; returns its length in seconds."""
    first = wavio.read_file(runner.segment_path(group.segments[0]))
    frames = 0
    with wavio.Writer(target, first.rate, first.channels) as out:
        for segment in group.segments:
            audio = wavio.read_file(runner.segment_path(segment))
            if (audio.rate, audio.channels) != (first.rate, first.channels):
                raise wavio.WavError(
                    "The engine changed its sample rate during the job. Delete the "
                    "segments folder of the job and run it again."
                )
            quiet = wavio.silence(audio.rate, audio.channels, segment.pause_ms)
            out.write(audio.data)
            out.write(quiet)
            frames += audio.frames + len(quiet) // (2 * audio.channels)
    return frames / first.rate


def _wav_parts(chapters: list[Path]) -> list[list[Path]]:
    """Chapters grouped so that each whole-book WAV stays below 4 GB."""
    parts: list[list[Path]] = [[]]
    size = 0
    for path in chapters:
        if parts[-1] and size + path.stat().st_size > wavio.MAX_DATA_BYTES:
            parts.append([])
            size = 0
        parts[-1].append(path)
        size += path.stat().st_size
    return parts


def _join_wavs(sources: list[Path], target: Path) -> None:
    first = wavio.read_file(sources[0])
    with wavio.Writer(target, first.rate, first.channels) as out:
        for source in sources:
            audio = wavio.read_file(source)
            if (audio.rate, audio.channels) != (first.rate, first.channels):
                raise wavio.WavError("The chapters have different sample rates.")
            out.write(audio.data)


def assemble(job: Job, runner: JobRunner, on_message=lambda _: None) -> list[Path]:
    """Join the spoken segments. Returns the files, the whole book first.

    Only files of the same name are replaced: what an earlier choice of chapters
    made is left alone.
    """
    folder = job.folder
    kind = job.settings.format
    wavs, seconds = [], []
    for number, group in enumerate(job.groups, 1):
        on_message(f"Joining chapter {number} of {len(job.groups)}")
        name = f"{group.number or number:03d} - {safe_name(group.title)}.wav"
        path = folder / "chapters" / name
        seconds.append(_join_chapter(job, runner, group, path))
        wavs.append(path)

    book_name = safe_name(job.title) + job.label
    on_message("Writing the whole book")
    if kind == "wav":
        chapter_files = wavs
        parts = _wav_parts(wavs)
        books = []
        for i, part in enumerate(parts, 1):
            suffix = f" - part {i}" if len(parts) > 1 else ""
            books.append(folder / f"{book_name}{suffix}.wav")
            _join_wavs(part, books[-1])
    else:
        suffix = "mp3" if kind == "mp3" else "m4a"
        chapter_files = []
        for wav, group in zip(wavs, job.groups):
            target = wav.with_suffix(f".{suffix}")
            tags = encode.metadata_text(group.title, job.author)
            encode.encode([wav], target, suffix, tags)
            chapter_files.append(target)
        books = [folder / f"{book_name}.{kind}"]
        tags = encode.metadata_text(
            job.title,
            job.author,
            [(g.title, s) for g, s in zip(job.groups, seconds)],
        )
        encode.encode(wavs, books[0], kind, tags)
        for wav in wavs:
            wav.unlink(missing_ok=True)

    return books + chapter_files


def run_job(
    folder: Path,
    client: SpeechClient,
    cancel: threading.Event | None = None,
    on_progress: Callable[[Progress], None] | None = None,
    keep_segments: bool = True,
    retry_delays: tuple | None = None,
) -> list[Path]:
    """Speak what is missing and join everything. Also how a job is resumed."""
    job = load_job(folder)
    runner = runner_for(job, client)
    if retry_delays is not None:
        runner.retry_delays = retry_delays

    def join(report):
        files = assemble(job, runner, report)
        if not keep_segments:
            clean_segments(job.folder)
        return files

    return runner.run(cancel=cancel, on_progress=on_progress, finalize=join)
