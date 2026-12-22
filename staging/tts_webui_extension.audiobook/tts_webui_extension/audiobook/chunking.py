"""Cutting paragraphs into pieces an engine can speak."""

from __future__ import annotations

import re

_ABBREVIATIONS = frozenset(
    "mr mrs ms mx dr prof sr jr st mt vs fig figs no vol pp ch col gen lt sgt capt "
    "cmdr rev hon gov sen rep approx e.g i.e cf al ca".split()
)
# A sentence ends at a terminator with any closing quotes, followed by space, or
# directly at a CJK terminator, which is not followed by one.
_BOUNDARY = re.compile(
    r"(?:[.!?…।؟]+[\"'”’)\]»]*(?=\s))|(?:[。！？]+[\"'”’)\]」』»]*)"
)


def _is_abbreviation(before: str) -> bool:
    words = before.rsplit(None, 1)
    if not words:
        return False
    word = words[-1].lstrip("\"'“‘([«")
    if word.casefold() in _ABBREVIATIONS:
        return True
    # Initials, as in "J. R. R. Tolkien"; "I" is usually the pronoun.
    return len(word) == 1 and word.isupper() and word != "I"


def split_sentences(text: str) -> list[str]:
    sentences = []
    start = 0
    for match in _BOUNDARY.finditer(text):
        end = match.end()
        following = text[end:].lstrip()
        if match.group(0) == "." and _is_abbreviation(text[start : match.start()]):
            continue
        # "'Stop!' she said." is one sentence.
        if following and following[0].islower():
            continue
        sentence = text[start:end].strip()
        if sentence:
            sentences.append(sentence)
        start = end
    rest = text[start:].strip()
    if rest:
        sentences.append(rest)
    return sentences


def _split_long(sentence: str, limit: int) -> list[str]:
    """Break one over-long sentence at the most natural place below the limit."""
    pieces = []
    while len(sentence) > limit:
        window = sentence[: limit + 1]
        cut = 0
        for pattern in (r"[;:—–]\s*|[；：]", r",\s+|[，、]", r"\s+"):
            found = [m.end() for m in re.finditer(pattern, window) if m.end() <= limit]
            # A cut near the start would leave a fragment too short to sound right.
            if found and found[-1] >= limit // 3:
                cut = found[-1]
                break
        cut = cut or limit
        piece = sentence[:cut].strip()
        if piece:
            pieces.append(piece)
        sentence = sentence[cut:].strip()
    if sentence:
        pieces.append(sentence)
    return pieces


def _join(first: str, second: str) -> str:
    cjk = first[-1] in "。！？」』，、；："
    return first + ("" if cjk else " ") + second


def chunk_paragraph(text: str, max_chars: int) -> list[str]:
    """Whole sentences, packed up to max_chars. Words are cut only as a last resort."""
    if max_chars < 1:
        raise ValueError("max_chars must be positive")
    chunks: list[str] = []
    for sentence in split_sentences(" ".join(text.split())):
        for piece in _split_long(sentence, max_chars):
            if chunks and len(_join(chunks[-1], piece)) <= max_chars:
                chunks[-1] = _join(chunks[-1], piece)
            else:
                chunks.append(piece)
    return chunks


def is_speakable(text: str) -> bool:
    return any(ch.isalnum() for ch in text)
