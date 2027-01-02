"""What every book reader returns."""

from __future__ import annotations

from dataclasses import dataclass, field


class BookError(Exception):
    """A book that cannot be read; the message is shown to the user."""


@dataclass
class Chapter:
    title: str
    paragraphs: list[str]
    # Whether the chapter is ticked when the book is opened.
    selected: bool = True

    @property
    def chars(self) -> int:
        return sum(len(p) for p in self.paragraphs)

    @property
    def text(self) -> str:
        return "\n\n".join(self.paragraphs)


@dataclass
class Book:
    title: str
    chapters: list[Chapter]
    author: str = ""
    language: str = ""
    warnings: list[str] = field(default_factory=list)
