"""The readable text of an (X)HTML document, using only the standard library."""

from __future__ import annotations

import re
from html.parser import HTMLParser

from .structure import Block

_BLOCK_TAGS = frozenset(
    "address article aside blockquote body caption dd div dl dt figcaption figure "
    "footer h1 h2 h3 h4 h5 h6 header hr li main ol p pre section table tr ul".split()
)
_VOID_TAGS = frozenset(
    "area base br col embed hr img input link meta source track wbr".split()
)
_SKIP_TAGS = frozenset("head script style template nav svg noscript".split())
_SKIP_TYPES = frozenset(
    "pagebreak noteref footnote endnote rearnote footnotes endnotes rearnotes toc "
    "doc-pagebreak doc-noteref doc-footnote doc-endnotes doc-toc".split()
)
_NOTE_MARK = re.compile(r"^\s*[\[(]?(?:\d{1,3}|\*{1,3}|†|‡)[\])]?\s*$")


class _Extractor(HTMLParser):
    def __init__(self, wanted_ids: set[str]):
        super().__init__(convert_charrefs=True)
        self.wanted = wanted_ids
        self.blocks: list[Block] = []
        self.anchors: dict[str, int] = {}
        self.stack: list[tuple[str, bool]] = []
        self.parts: list[str] = []
        self.heading: int | None = None
        self.sup: list[str] | None = None

    @property
    def skipping(self) -> bool:
        return any(skip for _, skip in self.stack)

    def flush(self):
        text = "".join(self.parts)
        self.parts = []
        # <br/><br/> is a paragraph break, a single <br/> is not.
        for piece in re.split(r"\n\s*\n", text):
            piece = " ".join(piece.split())
            if piece:
                self.blocks.append(Block(piece, self.heading))

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag in _BLOCK_TAGS:
            self.flush()
        for name in (attrs.get("id"), attrs.get("name") if tag == "a" else None):
            if name and name in self.wanted:
                self.flush()
                self.anchors[name] = len(self.blocks)
        if tag == "br":
            self.parts.append("\n")
        if tag in _VOID_TAGS:
            return
        types = f"{attrs.get('epub:type') or ''} {attrs.get('role') or ''}".split()
        skip = tag in _SKIP_TAGS or "hidden" in attrs or bool(_SKIP_TYPES & set(types))
        self.stack.append((tag, skip))
        if len(tag) == 2 and tag[0] == "h" and tag[1] in "123456":
            self.heading = int(tag[1])
        if tag == "sup" and not self.skipping:
            self.sup = []

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in _VOID_TAGS:
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        if tag == "sup" and self.sup is not None:
            text = "".join(self.sup)
            self.sup = None
            if not _NOTE_MARK.match(text):
                self.parts.append(text)
        if tag in _BLOCK_TAGS:
            self.flush()
            if len(tag) == 2 and tag[0] == "h":
                self.heading = None
        # Close the nearest open element of that name; ignore stray end tags.
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i][0] == tag:
                del self.stack[i:]
                break

    def handle_data(self, data):
        if self.skipping:
            return
        data = data.replace("\n", " ").replace("\r", " ")
        if self.sup is not None:
            self.sup.append(data)
        else:
            self.parts.append(data)


def html_to_blocks(
    html: str, wanted_ids: set[str] | None = None
) -> tuple[list[Block], dict[str, int]]:
    """Text blocks, and for each wanted element id the index of the block it starts."""
    parser = _Extractor(wanted_ids or set())
    parser.feed(html.replace("\u00ad", ""))
    parser.close()
    parser.flush()
    return parser.blocks, parser.anchors
