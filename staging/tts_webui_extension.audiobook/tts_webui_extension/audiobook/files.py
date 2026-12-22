"""File names and atomic writes that also work on Windows."""

from __future__ import annotations

import json
import os
import re
import time
import unicodedata
import uuid
from pathlib import Path

_RESERVED = {"CON", "PRN", "AUX", "NUL"} | {
    f"{name}{n}" for name in ("COM", "LPT") for n in range(1, 10)
}


def safe_name(name: str, max_length: int = 60) -> str:
    """A file name Windows, macOS and Linux all accept."""
    name = unicodedata.normalize("NFC", name)
    name = re.sub(r'[<>:"/\\|?*\x00-\x1f\x7f]', " ", name)
    name = " ".join(name.split()).strip(" .")
    name = name[:max_length].strip(" .")
    if not name:
        return "untitled"
    if name.split(".")[0].strip().upper() in _RESERVED:
        name = "_" + name
    return name


def replace(source: Path, target: Path) -> None:
    """os.replace, retried: on Windows a virus scanner may hold the target open."""
    for attempt in range(10):
        try:
            os.replace(source, target)
            return
        except PermissionError:
            if attempt == 9:
                raise
            time.sleep(0.2)


def temporary_path(target: Path) -> Path:
    return target.with_name(f".{uuid.uuid4().hex}.part")


def write_bytes(target: Path, data: bytes) -> None:
    """The file appears whole or not at all."""
    target.parent.mkdir(parents=True, exist_ok=True)
    part = temporary_path(target)
    try:
        part.write_bytes(data)
        replace(part, target)
    finally:
        part.unlink(missing_ok=True)


def write_json(target: Path, value) -> None:
    text = json.dumps(value, ensure_ascii=False, indent=2)
    write_bytes(target, text.encode("utf-8"))


def read_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))
