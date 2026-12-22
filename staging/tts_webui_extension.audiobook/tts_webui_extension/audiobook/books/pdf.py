"""PDF through pypdf (BSD-3-Clause). Scanned pages hold no text and need OCR."""

from __future__ import annotations

import re
import unicodedata
from collections import Counter
from pathlib import Path

from .model import Book, BookError
from .structure import (
    chapters_from_sections,
    comparable,
    is_heading,
    make_chapter,
)

PAGES_PER_PART = 10
_PAGE_NUMBER = re.compile(
    r"^(?:page\s+)?[-–—\s]*(?:\d{1,4}|[ivxlc]{1,7})(?:\s*(?:/|of)\s*\d{1,4})?[-–—\s]*$",
    re.IGNORECASE,
)
_SENTENCE_END = re.compile(r"[.!?…:。！？][\"'”’)\]»]*$")


def _clean(text: str) -> str:
    # NFKC splits ligatures. Browsers and TeX-like producers write the hyphen as
    # U+2010, and unmapped glyphs arrive as private-use characters.
    text = unicodedata.normalize("NFKC", text.replace("\u00ad", ""))
    text = text.replace("\u2010", "-").replace("\u2011", "-")
    return re.sub(r"[\x00-\x08\x0b-\x1f\ue000-\uf8ff]", " ", text)


def _page_lines(reader, warnings: list[str]) -> list[list[str]]:
    pages = []
    failed = []
    for number, page in enumerate(reader.pages, 1):
        try:
            text = page.extract_text() or ""
        except Exception:  # noqa: BLE001 - one bad page must not lose the book
            failed.append(number)
            text = ""
        pages.append([line.strip() for line in _clean(text).split("\n")])
    if failed:
        shown = ", ".join(map(str, failed[:20]))
        warnings.append(f"Could not read the text of page(s) {shown}.")
    return pages


def _edges(lines: list[str]) -> list[int]:
    """Indexes of the two first and two last non-empty lines of a page."""
    filled = [i for i, line in enumerate(lines) if line]
    return sorted(set(filled[:2] + filled[-2:]))


def strip_page_furniture(pages: list[list[str]]) -> list[list[str]]:
    """Remove running heads, running feet and page numbers."""

    def shape(line: str) -> str:
        return re.sub(r"\d+", "#", line).casefold()

    counts: Counter[str] = Counter()
    for lines in pages:
        counts.update({shape(lines[i]) for i in _edges(lines)})
    # Facing pages alternate, so a head may be on only half of them; in a document
    # of two or three pages it has to be on all of them.
    threshold = max(2, min(len(pages), max(3, int(len(pages) * 0.4))))
    repeated = {
        s for s, n in counts.items() if n >= threshold and not _SENTENCE_END.search(s)
    }

    result = []
    seen: set[str] = set()
    for lines in pages:
        edges = _edges(lines)
        numbers = {i for i in edges if _PAGE_NUMBER.match(lines[i])}
        heads = {i for i in edges if i not in numbers and shape(lines[i]) in repeated}
        # A long line that is all a page holds is text, however alike the pages are.
        if not any(line for i, line in enumerate(lines) if i not in numbers | heads):
            heads = {i for i in heads if len(lines[i]) <= 40}
        for i in sorted(heads):
            # The first time, a repeated line may be the chapter's own heading.
            line = lines[i]
            if is_heading(line) and line.casefold() not in seen:
                seen.add(line.casefold())
                heads.discard(i)
        drop = numbers | heads
        result.append([line for i, line in enumerate(lines) if i not in drop])
    return result


def lines_to_paragraphs(lines: list[str]) -> list[str]:
    """Join printed lines back into paragraphs and undo end-of-line hyphens."""
    widths = sorted(len(line) for line in lines if line)
    if not widths:
        return []
    full = widths[int(len(widths) * 0.9)]
    paragraphs: list[str] = []
    current = ""
    for line in lines:
        if not line:
            # pypdf emits blank lines at page joins too, so only a finished
            # sentence ends the paragraph.
            if current and _SENTENCE_END.search(current):
                paragraphs.append(current)
                current = ""
            continue
        if is_heading(line):
            if current:
                paragraphs.append(current)
            paragraphs.append(line)
            current = ""
            continue
        if not current:
            current = line
        elif current[-1] == "-" and len(current) > 1 and current[-2].isalpha():
            current = (current[:-1] if line[0].islower() else current) + line
        else:
            current += " " + line
        if len(line) < full * 0.75 and _SENTENCE_END.search(line):
            paragraphs.append(current)
            current = ""
    if current:
        paragraphs.append(current)
    return paragraphs


def _outline_entries(reader) -> list[tuple[str, int]]:
    """(title, page index) of every bookmark, nested ones included."""
    entries: list[tuple[str, int]] = []

    def walk(items, depth):
        if depth > 8:
            return
        for item in items:
            if isinstance(item, list):
                walk(item, depth + 1)
                continue
            try:
                page = reader.get_destination_page_number(item)
                title = _clean(str(item.title)).strip()
            except Exception:  # noqa: BLE001 - a bad bookmark is not a chapter
                continue
            if page is not None and page >= 0 and title:
                entries.append((title, page))

    try:
        walk(reader.outline, 0)
    except Exception:  # noqa: BLE001 - a broken outline means no bookmarks
        return []
    return entries


def _starts_from_outline(
    entries: list[tuple[str, int]], pages: list[list[str]], offsets: list[int]
) -> dict[int, str]:
    """Line index where each bookmarked chapter starts."""
    starts: dict[int, str] = {}
    for title, page in entries:
        if page >= len(pages):
            continue
        wanted = comparable(title)
        index = offsets[page]
        for i, line in enumerate(pages[page]):
            found = comparable(line)
            # The printed heading may be only the start of the bookmark's title.
            if found and (
                found == wanted or (len(found) > 5 and wanted.startswith(found))
            ):
                index = offsets[page] + i
                break
        starts.setdefault(index, title)
    return starts


def read_pdf(path: Path) -> Book:
    from pypdf import PdfReader
    from pypdf.errors import DependencyError, PyPdfError

    warnings: list[str] = []
    try:
        reader = PdfReader(str(path))
        if reader.is_encrypted and not reader.decrypt(""):
            raise BookError("This PDF is password protected.")
        pages = _page_lines(reader, warnings)
        entries = _outline_entries(reader)
        info = reader.metadata
        title = _clean(str(info.title)).strip() if info and info.title else ""
        author = _clean(str(info.author)).strip() if info and info.author else ""
    except BookError:
        raise
    except DependencyError as exc:
        raise BookError(
            "This PDF uses AES encryption, which needs the optional 'cryptography' "
            f"package (Apache-2.0 or BSD) in this extension's environment: {exc}"
        ) from exc
    except (PyPdfError, OSError, ValueError, KeyError) as exc:
        raise BookError(f"Not a readable PDF: {exc}") from exc

    pages = strip_page_furniture(pages)
    if not any(line for lines in pages for line in lines):
        raise BookError("This PDF has no text layer (a scan?). It needs OCR first.")

    title = title or path.stem
    offsets = []
    flat: list[str] = []
    for lines in pages:
        offsets.append(len(flat))
        flat.extend(lines)

    starts = _starts_from_outline(entries, pages, offsets)
    if len(starts) < 2:
        starts = {}
        for i, line in enumerate(flat):
            if is_heading(line):
                starts[i] = line

    if len(starts) >= 2:
        positions = sorted(starts)
        sections = []
        if positions[0] > 0:
            front = lines_to_paragraphs(flat[: positions[0]])
            if front:
                sections.append(("Front matter", front))
        for start, end in zip(positions, positions[1:] + [len(flat)]):
            sections.append((starts[start], lines_to_paragraphs(flat[start:end])))
        chapters = chapters_from_sections(sections)
    else:
        warnings.append("No bookmarks or chapter headings; split into page ranges.")
        chapters = []
        for first in range(0, len(pages), PAGES_PER_PART):
            group = pages[first : first + PAGES_PER_PART]
            paragraphs = lines_to_paragraphs([x for lines in group for x in lines])
            if paragraphs:
                last = first + len(group)
                chapters.append(make_chapter(f"Pages {first + 1}-{last}", paragraphs))

    return Book(title=title, author=author, chapters=chapters, warnings=warnings)
