"""Readers for the supported book formats. No speech code belongs in here."""

from __future__ import annotations

from pathlib import Path

from .model import Book, BookError, Chapter

SUPPORTED_EXTENSIONS = (".epub", ".pdf", ".docx", ".txt", ".md")

__all__ = ["Book", "BookError", "Chapter", "SUPPORTED_EXTENSIONS", "load_book"]


def load_book(path: str | Path) -> Book:
    path = Path(path)
    ext = path.suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        raise BookError(
            f"Unsupported file type {ext or '(none)'}. "
            f"Supported: {', '.join(SUPPORTED_EXTENSIONS)}."
        )
    if not path.is_file():
        raise BookError(f"No such file: {path}")
    if ext == ".epub":
        from .epub import read_epub as reader
    elif ext == ".pdf":
        from .pdf import read_pdf as reader
    elif ext == ".docx":
        from .docx import read_docx as reader
    else:
        from .txt import read_txt as reader
    book = reader(path)
    if not any(chapter.paragraphs for chapter in book.chapters):
        raise BookError("No readable text was found in this file.")
    return book
