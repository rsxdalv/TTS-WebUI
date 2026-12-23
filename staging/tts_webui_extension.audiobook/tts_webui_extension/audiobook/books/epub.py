"""EPUB 2 and 3, read straight from the zip. Nothing is extracted to disk."""

from __future__ import annotations

import codecs
import posixpath
import re
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote

from .archive import Archive, local_name
from .html_text import html_to_blocks
from .model import Book, BookError
from .structure import Block, chapters_from_blocks, chapters_from_sections

_HTML_TYPES = {"application/xhtml+xml", "text/html", "application/x-dtbook+xml"}


def _decode(data: bytes) -> str:
    if data.startswith((codecs.BOM_UTF16_LE, codecs.BOM_UTF16_BE)):
        return data.decode("utf-16", errors="replace")
    declared = re.match(rb"\s*<\?xml[^>]*encoding=[\"']([A-Za-z0-9._-]+)", data)
    if declared:
        try:
            return data.decode(declared.group(1).decode("ascii"), errors="replace")
        except LookupError:
            pass
    try:
        return data.decode("utf-8-sig")
    except UnicodeDecodeError:
        return data.decode("cp1252", errors="replace")


def _resolve(base: str, href: str) -> tuple[str, str]:
    """A link in the member `base` as (member name, fragment)."""
    path, _, fragment = href.partition("#")
    if not path:
        return base, unquote(fragment)
    joined = posixpath.join(posixpath.dirname(base), unquote(path))
    return posixpath.normpath(joined), unquote(fragment)


class _NavLinks(HTMLParser):
    """The links of the table of contents of an EPUB 3 navigation document."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.navs: list[tuple[bool, list[list[str]]]] = []
        self.inside = False
        self.link: list[str] | None = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "nav":
            kind = f"{attrs.get('epub:type') or ''} {attrs.get('role') or ''}"
            self.navs.append(("toc" in kind, []))
            self.inside = True
        elif tag == "a" and self.inside and attrs.get("href"):
            self.link = [attrs["href"], ""]

    def handle_endtag(self, tag):
        if tag == "a" and self.link:
            self.navs[-1][1].append(self.link)
            self.link = None
        elif tag == "nav":
            self.inside = False

    def handle_data(self, data):
        if self.link:
            self.link[1] += data

    def toc(self) -> list[list[str]]:
        for is_toc, links in self.navs:
            if is_toc:
                return links
        return self.navs[0][1] if self.navs else []


def _nav_toc(archive: Archive, name: str) -> list[tuple[str, str, str]]:
    data = archive.read(name)
    if data is None:
        return []
    parser = _NavLinks()
    parser.feed(_decode(data))
    parser.close()
    return [(" ".join(t.split()), *_resolve(name, h)) for h, t in parser.toc()]


def _ncx_toc(archive: Archive, name: str) -> list[tuple[str, str, str]]:
    try:
        root = archive.xml(name)
    except BookError:
        return []
    if root is None:
        return []
    entries = []
    for point in root.iter():
        if local_name(point.tag) != "navPoint":
            continue
        title = href = ""
        for child in point:
            if local_name(child.tag) == "navLabel":
                title = " ".join("".join(child.itertext()).split())
            elif local_name(child.tag) == "content":
                href = child.get("src", "")
        if href:
            entries.append((title, *_resolve(name, href)))
    return entries


def _check_drm(archive: Archive, documents: list[str]) -> None:
    """Fonts are often obfuscated, which does not matter; encrypted text does."""
    if archive.read("META-INF/encryption.xml") is None:
        return
    root = archive.xml("META-INF/encryption.xml")
    for element in root.iter():
        if local_name(element.tag) == "CipherReference":
            if unquote(element.get("URI", "")).lstrip("/") in documents:
                raise BookError(
                    "This EPUB is encrypted (DRM). Only DRM-free books can be read."
                )


def _package(archive: Archive):
    container = archive.xml("META-INF/container.xml")
    if container is None:
        raise BookError("Not an EPUB: META-INF/container.xml is missing.")
    for element in container.iter():
        if local_name(element.tag) == "rootfile" and element.get("full-path"):
            path = element.get("full-path")
            package = archive.xml(path)
            if package is not None:
                return path, package
    raise BookError("Not an EPUB: the package document is missing.")


def read_epub(path: Path) -> Book:
    with Archive(path, "EPUB") as archive:
        opf_path, package = _package(archive)
        meta = {"title": "", "creator": "", "language": ""}
        manifest: dict[str, tuple[str, str, str]] = {}
        spine: list[tuple[str, bool]] = []
        ncx_id = ""
        for element in package.iter():
            tag = local_name(element.tag)
            if tag in meta and not meta[tag] and element.text:
                meta[tag] = " ".join(element.text.split())
            elif tag == "item" and element.get("href"):
                manifest[element.get("id", "")] = (
                    _resolve(opf_path, element.get("href"))[0],
                    element.get("media-type", ""),
                    element.get("properties", ""),
                )
            elif tag == "spine":
                ncx_id = element.get("toc", "")
            elif tag == "itemref":
                spine.append((element.get("idref", ""), element.get("linear") != "no"))

        nav = next((m[0] for m in manifest.values() if "nav" in m[2].split()), None)
        documents = []
        for idref, linear in spine:
            item = manifest.get(idref)
            if item and item[1] in _HTML_TYPES and item[0] != nav:
                documents.append((item[0], linear))
        if not documents:
            raise BookError("The EPUB has no readable documents.")
        _check_drm(archive, [name for name, _ in documents])

        toc = _nav_toc(archive, nav) if nav else []
        if not toc:
            ncx = manifest.get(ncx_id) or next(
                (m for m in manifest.values() if m[1] == "application/x-dtbncx+xml"),
                None,
            )
            toc = _ncx_toc(archive, ncx[0]) if ncx else []

        wanted: dict[str, set[str]] = {}
        for _, document, fragment in toc:
            if fragment:
                wanted.setdefault(document, set()).add(fragment)

        # One run of text for the whole book: a chapter may span documents, and
        # one document may hold several chapters.
        blocks: list[Block] = []
        starts: dict[tuple[str, str], int] = {}
        document_starts: list[tuple[int, str, bool]] = []
        missing = []
        for name, linear in documents:
            data = archive.read(name)
            if data is None:
                missing.append(name)
                continue
            found, anchors = html_to_blocks(_decode(data), wanted.get(name))
            offset = len(blocks)
            starts[(name, "")] = offset
            for fragment, index in anchors.items():
                starts[(name, fragment)] = offset + index
            document_starts.append((offset, name, linear))
            blocks.extend(found)

    warnings = [f"Missing from the EPUB: {name}" for name in missing]
    title = meta["title"] or path.stem

    marks: dict[int, str] = {}
    for label, document, fragment in toc:
        index = starts.get((document, fragment), starts.get((document, "")))
        if index is not None and index < len(blocks):
            marks.setdefault(index, label or "Untitled")

    if len(marks) >= 2:
        positions = sorted(marks)
        sections = []
        if positions[0] > 0:
            sections.append(("Front matter", [b.text for b in blocks[: positions[0]]]))
        for start, end in zip(positions, positions[1:] + [len(blocks)]):
            sections.append((marks[start], [b.text for b in blocks[start:end]]))
        chapters = chapters_from_sections(sections)
    elif len(document_starts) > 1:
        sections = []
        ends = [s[0] for s in document_starts[1:]] + [len(blocks)]
        for (start, name, linear), end in zip(document_starts, ends):
            part = blocks[start:end]
            if not part:
                continue
            label = next((b.text for b in part if b.level), "")
            label = label or posixpath.splitext(posixpath.basename(name))[0]
            sections.append((label, [b.text for b in part]))
        chapters = chapters_from_sections(sections)
    else:
        chapters = chapters_from_blocks(blocks, title)

    # Documents marked as outside the reading order start unticked.
    auxiliary = {
        blocks[start].text
        for start, _, linear in document_starts
        if not linear and start < len(blocks)
    }
    for chapter in chapters:
        if chapter.paragraphs and chapter.paragraphs[0] in auxiliary:
            chapter.selected = False

    return Book(
        title=title,
        author=meta["creator"],
        language=meta["language"],
        chapters=chapters,
        warnings=warnings,
    )
