"""Turning a flat run of text blocks into chapters, shared by the readers."""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass

from .model import Chapter


@dataclass
class Block:
    text: str
    # 1-6 for a heading the file format marks as one, otherwise None.
    level: int | None = None
    # Set by a reader that saw a heading in the layout (a wrapped one, say).
    heading: bool = False


_NUMBER_WORDS = (
    "one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|"
    "fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|"
    "fifty|sixty|seventy|eighty|ninety|hundred|first|second|third|fourth|fifth|"
    "sixth|seventh|eighth|ninth|tenth|last|final"
)
_DIVISIONS = (
    "chapter|part|book|section|act|letter|canto|stave|"
    "chapitre|cap[ií]tulo|capitolo|kapitel|глава"
)
_ROMAN = r"(?=[ivxlc])(?:c{0,3})(?:xc|xl|l?x{0,3})(?:ix|iv|v?i{0,3})"
_NUMBERED = re.compile(
    rf"^(?:{_DIVISIONS})"
    rf"\s+(?:\d{{1,4}}|{_ROMAN}\b|(?:{_NUMBER_WORDS})(?:[\s-](?:{_NUMBER_WORDS}))*\b)"
    r"(?P<rest>.*)$",
    re.IGNORECASE,
)
_NAMED = re.compile(
    r"^(?:prologue|epilogue|preface|introduction|foreword|afterword|appendix|"
    r"interlude|acknowledge?ments|conclusion)(?:\s*[:.—–-]\s*.{0,60})?$",
    re.IGNORECASE,
)
_ROMAN_ALONE = re.compile(rf"^{_ROMAN}\.?$", re.IGNORECASE)

# Titles of sections nobody usually wants read out; they start unticked.
_SKIP_TITLES = re.compile(
    r"^(?:table of )?contents$|^(?:copyright|cover|title page|index|colophon)\b|"
    r"^(?:also by|about the publisher|other books)\b|project gutenberg",
    re.IGNORECASE,
)


def is_heading(line: str) -> bool:
    """Whether one line of plain text looks like a chapter heading."""
    line = line.strip()
    if not line or len(line) > 80:
        return False
    if _NAMED.match(line):
        return True
    match = _NUMBERED.match(line)
    if not match:
        return False
    rest = match.group("rest").strip()
    # "Chapter 2", "Chapter 2: The Road" and "Chapter 2 The Road" are headings,
    # "Chapter 2 of the report says" is prose.
    return not rest or rest[0] in ":.—–-|" or rest[0].isupper()


def is_roman_numeral_line(line: str) -> bool:
    line = line.strip()
    return bool(_ROMAN_ALONE.match(line)) and line == line.upper()


def comparable(text: str) -> str:
    """Letters and digits only, for matching a title against a line."""
    folded = unicodedata.normalize("NFKC", text).casefold()
    return "".join(ch for ch in folded if ch.isalnum())


def default_selected(title: str, paragraphs: list[str]) -> bool:
    if _SKIP_TITLES.search(title.strip()):
        return False
    return sum(len(p) for p in paragraphs) >= 20


def make_chapter(title: str, paragraphs: list[str]) -> Chapter:
    title = " ".join(title.split()) or "Untitled"
    return Chapter(title, paragraphs, default_selected(title, paragraphs))


def chapters_from_sections(sections: list[tuple[str, list[str]]]) -> list[Chapter]:
    """Build chapters from (title, paragraphs) pairs.

    A section that is only a heading (a "Part One" page) is read at the start of
    the next chapter. Three or more bare headings in a row are a printed table of
    contents and are dropped.
    """
    chapters: list[Chapter] = []
    bare: list[str] = []

    for number, (title, paragraphs) in enumerate(sections):
        body = [p for p in paragraphs if comparable(p) != comparable(title)]
        if title and not body:
            bare.append(title)
            continue
        lead = bare if len(bare) < 3 else []
        # What follows the last line of a table of contents is not that chapter
        # if the same heading comes again later.
        if len(bare) >= 3 and any(
            comparable(t) == comparable(title) for t, _ in sections[number + 1 :]
        ):
            title, paragraphs = "Front matter", body
        bare = []
        if chapters and title == chapters[-1].title == "Front matter":
            merged = chapters[-1].paragraphs + lead + paragraphs
            chapters[-1] = make_chapter(title, merged)
        else:
            chapters.append(make_chapter(title, lead + paragraphs))
    if bare and len(bare) < 3:
        if chapters:
            chapters[-1].paragraphs.extend(bare)
        else:
            chapters.append(make_chapter(bare[0], bare))
    return chapters


def split_by_size(
    paragraphs: list[str], title: str = "Part", size: int = 15000
) -> list[Chapter]:
    """For text with no headings: parts of about `size` characters."""
    parts: list[list[str]] = [[]]
    used = 0
    for paragraph in paragraphs:
        if parts[-1] and used + len(paragraph) > size:
            parts.append([])
            used = 0
        parts[-1].append(paragraph)
        used += len(paragraph)
    if len(parts) == 1:
        return [make_chapter(title, parts[0])]
    return [make_chapter(f"Part {i}", p) for i, p in enumerate(parts, 1)]


def chapters_from_blocks(blocks: list[Block], book_title: str) -> list[Chapter]:
    """Split at marked headings, or at lines that look like headings."""
    levels = sorted({b.level for b in blocks if b.level})
    split_level = None
    for level in levels:
        if sum(1 for b in blocks if b.level and b.level <= level) >= 2:
            split_level = level
            break
    if split_level is None and levels:
        split_level = levels[0]

    if split_level is not None:

        def starts(block: Block) -> bool:
            return bool(block.level and block.level <= split_level)

    else:
        romans = sum(1 for b in blocks if is_roman_numeral_line(b.text))

        def starts(block: Block) -> bool:
            return (
                block.heading
                or is_heading(block.text)
                or (romans >= 2 and is_roman_numeral_line(block.text))
            )

    sections: list[tuple[str, list[str]]] = []
    for block in blocks:
        if starts(block):
            sections.append((block.text, [block.text]))
        else:
            if not sections:
                sections.append(("", []))
            sections[-1][1].append(block.text)

    if not any(title for title, _ in sections):
        return split_by_size([b.text for b in blocks], book_title)

    sections = [(title or "Front matter", paras) for title, paras in sections]
    return chapters_from_sections(sections)
