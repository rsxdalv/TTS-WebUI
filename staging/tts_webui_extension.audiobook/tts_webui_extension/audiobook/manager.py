"""Runs one job at a time in a background thread, so closing the page stops nothing."""

from __future__ import annotations

import logging
import threading
import time
from pathlib import Path

from .jobs import Cancelled, Progress
from .pipeline import run_job
from .speech import SpeechClient

logger = logging.getLogger(__name__)


class Busy(Exception):
    pass


class JobManager:
    def __init__(self):
        self._lock = threading.Lock()
        self._thread: threading.Thread | None = None
        self._cancel = threading.Event()
        self.folder: Path | None = None
        self.state = "idle"  # idle, running, done, stopped, failed
        self.progress: Progress | None = None
        self.error = ""
        self.files: list[Path] = []
        self._started = 0.0
        self._done_at_start = 0

    @property
    def running(self) -> bool:
        return self._thread is not None and self._thread.is_alive()

    def start(self, folder: Path, client: SpeechClient, keep_segments: bool = True):
        with self._lock:
            if self.running:
                raise Busy("A book is already being read. Stop it first.")
            self._cancel = threading.Event()
            self.folder = Path(folder)
            self.state, self.error, self.files = "running", "", []
            self.progress = None
            self._started = 0.0
            self._thread = threading.Thread(
                target=self._run,
                args=(self.folder, client, keep_segments),
                daemon=True,
                name="audiobook",
            )
            self._thread.start()

    def stop(self) -> None:
        self._cancel.set()

    def wait(self, timeout: float | None = None) -> None:
        if self._thread:
            self._thread.join(timeout)

    def _note(self, progress: Progress) -> None:
        if not self._started:
            self._started = time.monotonic()
            self._done_at_start = progress.chars_done
        self.progress = progress

    def _run(self, folder, client, keep_segments):
        try:
            self.files = run_job(
                folder,
                client,
                cancel=self._cancel,
                on_progress=self._note,
                keep_segments=keep_segments,
            )
            self.state = "done"
        except Cancelled:
            self.state = "stopped"
        except Exception as exc:  # noqa: BLE001 - shown on the page
            logger.exception("audiobook job failed")
            self.state, self.error = "failed", str(exc) or type(exc).__name__

    def seconds_left(self) -> int | None:
        """A guess from the speed of this run so far."""
        progress = self.progress
        if not progress or not self._started:
            return None
        spoken = progress.chars_done - self._done_at_start
        if spoken <= 0:
            return None
        rate = spoken / (time.monotonic() - self._started)
        return int((progress.chars_total - progress.chars_done) / rate)

    def describe(self) -> str:
        if self.state == "idle":
            return "Nothing is running."
        lines = []
        progress = self.progress
        head = {
            "running": "Reading",
            "done": "Finished",
            "stopped": "Stopped. Resume continues where it left off",
            "failed": "Failed. Resume continues where it left off",
        }[self.state]
        lines.append(f"**{head}**")
        if progress and progress.total:
            percent = 100 * progress.chars_done // max(1, progress.chars_total)
            lines.append(
                f"{progress.done} of {progress.total} chunks spoken ({percent}%)"
            )
        if self.state == "running" and progress:
            if progress.group:
                lines.append(f"Chapter: {progress.group}")
            left = self.seconds_left()
            if left is not None:
                hours, rest = divmod(left, 3600)
                lines.append(f"About {hours}h {rest // 60:02d}m {rest % 60:02d}s left")
            if progress.message:
                lines.append(progress.message)
        if self.error:
            lines.append(f"Error: {self.error}")
        if self.folder:
            lines.append(f"Folder: `{self.folder}`")
        return "\n\n".join(lines)
