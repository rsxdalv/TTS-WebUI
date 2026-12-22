"""mp3 and m4b through ffmpeg, run as a separate program. Nothing is linked."""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

from .files import replace, temporary_path

_CODECS = {
    "mp3": ["-c:a", "libmp3lame", "-q:a", "4", "-f", "mp3"],
    "m4a": ["-c:a", "aac", "-b:a", "96k", "-f", "ipod"],
    "m4b": ["-c:a", "aac", "-b:a", "96k", "-f", "ipod"],
}


class EncodeError(Exception):
    pass


def find_ffmpeg() -> str:
    return shutil.which("ffmpeg") or ""


def _escape_metadata(value: str) -> str:
    for ch in "\\=;#":
        value = value.replace(ch, "\\" + ch)
    return value.replace("\r", " ").replace("\n", " ")


def metadata_text(
    title: str, author: str, chapters: list[tuple[str, float]] | None = None
) -> str:
    """An ffmpeg metadata file; chapters are (title, seconds)."""
    lines = [";FFMETADATA1", f"title={_escape_metadata(title)}"]
    if author:
        lines.append(f"artist={_escape_metadata(author)}")
    start = 0.0
    for name, seconds in chapters or []:
        end = start + seconds
        lines += [
            "[CHAPTER]",
            "TIMEBASE=1/1000",
            f"START={round(start * 1000)}",
            f"END={round(end * 1000)}",
            f"title={_escape_metadata(name)}",
        ]
        start = end
    return "\n".join(lines) + "\n"


def encode(sources: list[Path], target: Path, kind: str, metadata: str) -> None:
    """Join the WAV files in order and encode them into target."""
    ffmpeg = find_ffmpeg()
    if not ffmpeg:
        raise EncodeError("ffmpeg was not found; choose wav, or install ffmpeg")
    target.parent.mkdir(parents=True, exist_ok=True)
    part = temporary_path(target)
    listing = temporary_path(target)
    meta = temporary_path(target)
    try:
        lines = []
        for source in sources:
            path = str(Path(source).resolve()).replace("\\", "/")
            quoted = path.replace("'", "'\\''")
            lines.append(f"file '{quoted}'\n")
        listing.write_text("".join(lines), encoding="utf-8")
        meta.write_text(metadata, encoding="utf-8")
        command = [ffmpeg, "-hide_banner", "-loglevel", "error", "-nostdin", "-y"]
        command += ["-f", "concat", "-safe", "0", "-i", str(listing.resolve())]
        command += ["-f", "ffmetadata", "-i", str(meta.resolve())]
        command += ["-map", "0:a", "-map_metadata", "1", "-map_chapters", "1"]
        command += _CODECS[kind] + [str(part.resolve())]
        result = subprocess.run(
            command,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        if result.returncode != 0:
            raise EncodeError(f"ffmpeg failed: {result.stderr.strip()[-800:]}")
        replace(part, target)
    finally:
        for path in (part, listing, meta):
            path.unlink(missing_ok=True)
