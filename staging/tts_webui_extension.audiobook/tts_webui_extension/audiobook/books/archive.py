"""Reading members of the zip files that EPUB and DOCX are, with size limits."""

from __future__ import annotations

import zipfile
from xml.etree import ElementTree

from .model import BookError

MAX_MEMBER_BYTES = 40 * 1024 * 1024
MAX_TOTAL_BYTES = 300 * 1024 * 1024


class Archive:
    def __init__(self, path, kind: str):
        self.kind = kind
        try:
            self.zip = zipfile.ZipFile(path)
        except (zipfile.BadZipFile, OSError) as exc:
            raise BookError(f"Not a readable {kind} file: {exc}") from exc
        self.total = 0

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.zip.close()

    def read(self, name: str) -> bytes | None:
        """The member's bytes, or None when there is no such member."""
        try:
            info = self.zip.getinfo(name)
        except KeyError:
            return None
        try:
            with self.zip.open(info) as member:
                data = member.read(MAX_MEMBER_BYTES + 1)
        except (RuntimeError, NotImplementedError, zipfile.BadZipFile, OSError) as exc:
            raise BookError(
                f"Cannot read {name} in the {self.kind} file: {exc}"
            ) from exc
        self.total += len(data)
        if len(data) > MAX_MEMBER_BYTES or self.total > MAX_TOTAL_BYTES:
            raise BookError(f"The {self.kind} file unpacks to an unreasonable size.")
        return data

    def xml(self, name: str) -> ElementTree.Element | None:
        data = self.read(name)
        if data is None:
            return None
        try:
            return ElementTree.fromstring(data)
        except ElementTree.ParseError as exc:
            raise BookError(f"Broken XML in {name}: {exc}") from exc


def local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]
