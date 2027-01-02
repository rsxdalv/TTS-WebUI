"""Word .docx, read straight from the zip."""

from __future__ import annotations

import re
from pathlib import Path

from .archive import Archive, local_name
from .model import Book, BookError
from .structure import Block, chapters_from_blocks

_W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def _heading_levels(archive: Archive) -> dict[str, int]:
    """Style id to heading level. Style ids are localised, style names are not."""
    levels: dict[str, int] = {}
    root = archive.xml("word/styles.xml")
    if root is None:
        return levels
    for style in root.iter(f"{_W}style"):
        style_id = style.get(f"{_W}styleId", "")
        name = style.find(f"{_W}name")
        name = (name.get(f"{_W}val", "") if name is not None else "").lower()
        match = re.fullmatch(r"heading\s*([1-6])", name)
        if match:
            levels[style_id] = int(match.group(1))
        elif name == "title":
            levels[style_id] = 1
        else:
            outline = style.find(f"{_W}pPr/{_W}outlineLvl")
            value = outline.get(f"{_W}val", "") if outline is not None else ""
            if value.isdigit() and int(value) < 6:
                levels[style_id] = int(value) + 1
    return levels


def _paragraph_text(paragraph) -> str:
    parts = []
    for element in paragraph.iter():
        tag = local_name(element.tag)
        if tag == "t" and element.tag.startswith(_W):
            parts.append(element.text or "")
        elif tag in ("tab", "br", "cr") and element.tag.startswith(_W):
            parts.append(" ")
        elif tag == "noBreakHyphen":
            parts.append("-")
    return " ".join("".join(parts).split())


def read_docx(path: Path) -> Book:
    with Archive(path, "Word") as archive:
        document = archive.xml("word/document.xml")
        if document is None:
            raise BookError("Not a Word .docx file: word/document.xml is missing.")
        levels = _heading_levels(archive)
        title = author = ""
        core = archive.xml("docProps/core.xml")
        if core is not None:
            for element in core:
                if local_name(element.tag) == "title":
                    title = (element.text or "").strip()
                elif local_name(element.tag) == "creator":
                    author = (element.text or "").strip()

        blocks = []
        for paragraph in document.iter(f"{_W}p"):
            text = _paragraph_text(paragraph)
            if not text:
                continue
            style = paragraph.find(f"{_W}pPr/{_W}pStyle")
            style_id = style.get(f"{_W}val", "") if style is not None else ""
            blocks.append(Block(text, levels.get(style_id)))

    if not blocks:
        raise BookError("The document has no text.")
    title = title or path.stem
    return Book(
        title=title, author=author, chapters=chapters_from_blocks(blocks, title)
    )
