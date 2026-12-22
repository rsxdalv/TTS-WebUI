"""The same jobs from a command line, without the web page.

tts-webui-audiobook chapters book.epub
tts-webui-audiobook make book.epub --model kokoro --voice af_heart
tts-webui-audiobook resume "outputs/audiobooks/Book-0123456789"
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from . import pipeline
from .books import BookError, load_book
from .encode import EncodeError
from .jobs import JobFailed, Progress
from .locking import Locked
from .speech import SpeechClient, SpeechError
from .wavio import WavError


def parse_selection(text: str, count: int) -> list[int]:
    """ "1,3-5" (counted from 1) as indexes."""
    indexes: set[int] = set()
    for part in text.split(","):
        part = part.strip()
        if not part:
            continue
        first, _, last = part.partition("-")
        start, end = int(first), int(last or first)
        if not 1 <= start <= end <= count:
            raise ValueError(f"chapters are numbered 1 to {count}: {part!r}")
        indexes.update(range(start - 1, end))
    return sorted(indexes)


def _print_progress(progress: Progress) -> None:
    note = progress.message or progress.group
    print(f"[{progress.done}/{progress.total}] {note}", file=sys.stderr, flush=True)


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="tts-webui-audiobook",
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    commands = parser.add_subparsers(dest="command", required=True)

    listing = commands.add_parser("chapters", help="show what a book contains")
    listing.add_argument("book")

    make = commands.add_parser("make", help="read a book aloud")
    make.add_argument("book")
    make.add_argument("--chapters", help='such as "1,3-5"; default: the ticked ones')
    make.add_argument("--model", default="kokoro")
    make.add_argument("--voice", default="")
    make.add_argument("--speed", type=float, default=1.0)
    make.add_argument("--params", default="{}", help="engine parameters as JSON")
    make.add_argument("--max-chars", type=int, default=300)
    make.add_argument("--no-titles", action="store_true", help="do not read headings")
    make.add_argument("--format", choices=pipeline.FORMATS, default="wav")
    make.add_argument("--out", type=Path, default=pipeline.DEFAULT_OUTPUT)

    resume = commands.add_parser("resume", help="continue a job folder")
    resume.add_argument("folder", type=Path)

    for command in (make, resume):
        command.add_argument("--url", default="", help="speech API address")
        command.add_argument("--api-key", default="")
        command.add_argument(
            "--delete-chunks",
            action="store_true",
            help="delete the chunk audio when finished",
        )
    return parser


def main(argv: list[str] | None = None) -> int:
    # A Windows console may not be able to print a book's characters.
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(errors="replace")
    args = _parser().parse_args(argv)
    folder = None
    try:
        if args.command == "chapters":
            book = load_book(args.book)
            print(f"{book.title}" + (f" - {book.author}" if book.author else ""))
            for number, chapter in enumerate(book.chapters, 1):
                tick = "x" if chapter.selected else " "
                print(
                    f"[{tick}] {number:3d}. {chapter.title} ({chapter.chars:,} characters)"
                )
            for warning in book.warnings:
                print(f"warning: {warning}", file=sys.stderr)
            return 0

        client = SpeechClient(args.url, args.api_key)
        if args.command == "make":
            book = load_book(args.book)
            if args.chapters:
                selected = parse_selection(args.chapters, len(book.chapters))
            else:
                selected = [i for i, c in enumerate(book.chapters) if c.selected]
            params = json.loads(args.params)
            if not isinstance(params, dict):
                raise ValueError("--params must be a JSON object")
            settings = pipeline.Settings(
                model=args.model,
                voice=args.voice,
                speed=args.speed,
                params=params,
                max_chars=args.max_chars,
                read_titles=not args.no_titles,
                format=args.format,
            )
            folder = pipeline.create_job(book, selected, settings, args.out)
        else:
            folder = args.folder

        files = pipeline.run_job(
            folder,
            client,
            on_progress=_print_progress,
            keep_segments=not args.delete_chunks,
        )
        for path in files:
            print(path)
        return 0
    except KeyboardInterrupt:
        print("Stopped.", file=sys.stderr)
        code = 130
    except (
        BookError,
        JobFailed,
        SpeechError,
        EncodeError,
        WavError,
        Locked,
        ValueError,
        OSError,
    ) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        code = 1
    if folder:
        print(f'Continue with: tts-webui-audiobook resume "{folder}"', file=sys.stderr)
    return code


if __name__ == "__main__":
    sys.exit(main())
