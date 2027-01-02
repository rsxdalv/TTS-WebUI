"""A resumable "speak these pieces of text" job.

This module knows nothing about books or HTTP: it takes groups of text segments
and a function that turns text into WAV bytes, so that other batch work (subtitle
files, for one) can use it.

Every finished segment is a file named after what produced it. Running the job
again, after a crash, a stop or an engine failure, skips the files that exist.
"""

from __future__ import annotations

import hashlib
import json
import threading
import time
from collections.abc import Callable
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

from . import wavio
from .files import write_json
from .locking import FileLock

RETRY_DELAYS = (2, 10, 30)


@dataclass(frozen=True)
class Segment:
    text: str
    pause_ms: int = 0  # silence after the segment


@dataclass
class Group:
    """Segments that are joined into one output file."""

    title: str
    segments: list[Segment]
    number: int = 0  # position in the source, for naming the file

    def to_dict(self) -> dict:
        return asdict(self)

    @staticmethod
    def from_dict(value: dict) -> "Group":
        segments = [Segment(**s) for s in value["segments"]]
        return Group(value["title"], segments, value.get("number", 0))


@dataclass
class Progress:
    done: int
    total: int
    chars_done: int
    chars_total: int
    group: str = ""
    message: str = ""


class Cancelled(Exception):
    pass


class JobFailed(Exception):
    pass


class JobRunner:
    """Speaks the segments of a job into job_dir/segments.

    synthesize(text) returns WAV bytes. An exception with a true `retryable`
    attribute is tried again after a pause; any other stops the job.

    voice is whatever decides how the speech sounds (engine, voice, speed); it is
    part of each file name, so changing it never reuses old audio.
    """

    def __init__(
        self,
        job_dir: Path,
        groups: list[Group],
        synthesize: Callable[[str], bytes],
        voice: dict,
        retry_delays: tuple = RETRY_DELAYS,
    ):
        self.job_dir = Path(job_dir)
        self.groups = groups
        self.synthesize = synthesize
        self.voice = voice
        self.retry_delays = retry_delays

    def segment_path(self, segment: Segment) -> Path:
        key = json.dumps([self.voice, segment.text], sort_keys=True, ensure_ascii=False)
        digest = hashlib.sha256(key.encode("utf-8")).hexdigest()[:32]
        return self.job_dir / "segments" / f"{digest}.wav"

    def _finished(self, path: Path) -> bool:
        try:
            with path.open("rb") as handle:
                head = handle.read(12)
            return head[:4] == b"RIFF" and path.stat().st_size > 44
        except OSError:
            return False

    def _tally(self) -> tuple[Progress, dict]:
        """The progress so far, and what is left as path -> [count, characters].

        The same sentence can occur many times and is spoken once.
        """
        done = total = chars_done = chars_total = 0
        missing: dict[Path, list[int]] = {}
        for group in self.groups:
            for segment in group.segments:
                total += 1
                chars_total += len(segment.text)
                path = self.segment_path(segment)
                if path in missing or not self._finished(path):
                    entry = missing.setdefault(path, [0, 0])
                    entry[0] += 1
                    entry[1] += len(segment.text)
                else:
                    done += 1
                    chars_done += len(segment.text)
        return Progress(done, total, chars_done, chars_total), missing

    def progress(self) -> Progress:
        return self._tally()[0]

    def _speak(self, segment: Segment, cancel: threading.Event, report) -> None:
        for attempt in range(len(self.retry_delays) + 1):
            if cancel.is_set():
                raise Cancelled()
            try:
                audio = wavio.parse_wav(self.synthesize(segment.text))
                break
            except Exception as exc:
                # A damaged answer is worth another try, like a busy engine.
                retryable = getattr(exc, "retryable", isinstance(exc, wavio.WavError))
                if not retryable or attempt == len(self.retry_delays):
                    raise JobFailed(str(exc)) from exc
                delay = self.retry_delays[attempt]
                report(f"{exc} - trying again in {delay} s")
                if cancel.wait(delay):
                    raise Cancelled() from exc
        wavio.write_file(self.segment_path(segment), audio)

    def _status(self, state: str, progress: Progress, error: str = "") -> None:
        write_json(
            self.job_dir / "status.json",
            {
                "state": state,
                "done": progress.done,
                "total": progress.total,
                "error": error,
                "updated": time.strftime("%Y-%m-%d %H:%M:%S"),
            },
        )

    def run(
        self,
        cancel: threading.Event | None = None,
        on_progress: Callable[[Progress], None] | None = None,
        finalize: Callable[[Callable[[str], None]], Any] | None = None,
    ) -> Any:
        """Speak what is missing, then call finalize(report) and return its result.

        Both happen under the job's lock. Raises Cancelled, JobFailed or
        locking.Locked, or what finalize raises.
        """
        cancel = cancel or threading.Event()
        on_progress = on_progress or (lambda _: None)
        with FileLock(self.job_dir / "job.lock"):
            progress, missing = self._tally()

            def report(message):
                progress.message = message
                on_progress(progress)

            self._status("running", progress)
            report("")
            try:
                for group in self.groups:
                    for segment in group.segments:
                        if cancel.is_set():
                            raise Cancelled()
                        path = self.segment_path(segment)
                        if path not in missing:
                            continue
                        progress.group = group.title
                        report("")
                        self._speak(segment, cancel, report)
                        count, chars = missing.pop(path)
                        progress.done += count
                        progress.chars_done += chars
                        self._status("running", progress)
                        report("")
                result = finalize(report) if finalize else None
            except Cancelled:
                self._status("stopped", progress)
                raise
            except BaseException as exc:
                self._status("failed", progress, str(exc) or type(exc).__name__)
                raise
            self._status("done", progress)
            return result


def clean_segments(job_dir: Path) -> None:
    """Delete the cached segment audio once the joined files exist."""
    directory = Path(job_dir) / "segments"
    if directory.is_dir():
        for path in directory.glob("*.wav"):
            path.unlink(missing_ok=True)


__all__ = [
    "Cancelled",
    "Group",
    "JobFailed",
    "JobRunner",
    "Progress",
    "Segment",
    "clean_segments",
]
