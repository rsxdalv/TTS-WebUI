"""Plain text and Markdown."""

from __future__ import annotations

import re
from pathlib import Path

from .model import Book, BookError
from .structure import (
    Block,
    chapters_from_blocks,
    is_heading,
    is_roman_numeral_line,
    make_chapter,
)

MAX_TEXT_BYTES = 50 * 1024 * 1024
_MARKDOWN_HEADING = re.compile(r"^(#{1,6})\s+(.*?)\s*#*$")
# Project Gutenberg files end in several pages of license.
_GUTENBERG_END = re.compile(
    r"^\*{3}\s*END OF (?:THE|THIS) PROJECT GUTENBERG.*$", re.MULTILINE | re.IGNORECASE
)
_WRAPPED_HEADING = 55  # a shorter heading line has not been wrapped


def decode_text(data: bytes) -> str:
    """UTF-8 or UTF-16 with a byte order mark, UTF-8, else Windows-1252."""
    if data.startswith((b"\xff\xfe", b"\xfe\xff")):
        return data.decode("utf-16", errors="replace")
    try:
        return data.decode("utf-8-sig")
    except UnicodeDecodeError:
        return data.decode("cp1252", errors="replace")


def _join_wrapped(lines: list[str]) -> str:
    text = lines[0]
    for line in lines[1:]:
        # "well-" at a line end continues without a space.
        glued = len(text) > 1 and text[-1] == "-" and text[-2].isalpha()
        text += line if glued else " " + line
    return text


def _wrapped_heading(lines: list[str], start: int) -> int:
    """How many more lines belong to the long heading at `start`."""
    line = lines[start]
    if len(line) < _WRAPPED_HEADING or line[-1] in ".!?":
        return 0
    for extra in (1, 2):
        end = start + extra + 1
        if end > len(lines) or not lines[end - 1] or is_heading(lines[end - 1]):
            return 0
        if end == len(lines) or not lines[end] or is_heading(lines[end]):
            return extra
    return 0


def text_to_blocks(text: str, markdown: bool = False) -> list[Block]:
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", " ", text)
    lines = [line.strip() for line in text.split("\n")]
    filled = sorted(len(line) for line in lines if line)
    # Long lines mean one line per paragraph; short ones are hard-wrapped.
    one_per_line = bool(filled) and filled[len(filled) // 2] > 120

    blocks: list[Block] = []
    pending: list[str] = []

    def flush():
        if pending:
            blocks.append(Block(_join_wrapped(pending)))
            pending.clear()

    skip = 0
    for i, line in enumerate(lines):
        if skip:
            skip -= 1
            continue
        if not line:
            flush()
            continue
        if markdown:
            heading = _MARKDOWN_HEADING.match(line)
            if heading:
                flush()
                blocks.append(Block(heading.group(2), len(heading.group(1))))
                continue
        # A heading starts its own block. In a printed table of contents this
        # makes a run of empty chapters, which are dropped later.
        if not pending and (is_heading(line) or is_roman_numeral_line(line)):
            skip = _wrapped_heading(lines, i)
            blocks.append(Block(_join_wrapped(lines[i : i + 1 + skip]), heading=True))
            continue
        pending.append(line)
        if one_per_line:
            flush()
    flush()
    return blocks


def read_txt(path: Path) -> Book:
    if path.stat().st_size > MAX_TEXT_BYTES:
        raise BookError("The text file is larger than 50 MB.")
    markdown = path.suffix.lower() == ".md"
    text = decode_text(path.read_bytes())
    license_text = ""
    marker = _GUTENBERG_END.search(text)
    if marker:
        text, license_text = text[: marker.start()], text[marker.end() :]
    blocks = text_to_blocks(text, markdown=markdown)
    if not blocks:
        raise BookError("The file is empty.")
    title = path.stem
    chapters = chapters_from_blocks(blocks, title)
    warnings = []
    if license_text.strip():
        paragraphs = [b.text for b in text_to_blocks(license_text)]
        chapters.append(make_chapter("Project Gutenberg license", paragraphs))
    if len(chapters) > 1 and all(
        c.title.startswith("Part ") for c in chapters if c.selected
    ):
        warnings.append(
            "No chapter headings were found; the text was split into parts."
        )
    return Book(title=title, chapters=chapters, warnings=warnings)
