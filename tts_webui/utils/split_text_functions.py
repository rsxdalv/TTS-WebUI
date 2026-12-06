import re


def split_by_lines(prompt: str):
    prompts = prompt.split("\n")
    prompts = [p.strip() for p in prompts]
    prompts = [p for p in prompts if len(p) > 0]
    return prompts


def split_by_length_simple(prompt: str):
    return [prompt[i : i + 200] for i in range(0, len(prompt), 200)]


_SENTENCE_END = re.compile(r"(?<=[.!?…。！？])\s+|\n+")


def _wrap(sentence: str, max_length: int):
    """A sentence longer than max_length is cut at the last space before it, so no word is split."""
    while len(sentence) > max_length:
        cut = sentence.rfind(" ", 0, max_length + 1)
        if cut <= 0:
            cut = max_length
        yield sentence[:cut].strip()
        sentence = sentence[cut:].strip()
    if sentence:
        yield sentence


def split_by_sentences(text: str, desired_length: int = 200, max_length: int = 300):
    """Whole sentences packed into chunks of at most desired_length characters (a longer
    sentence is its own chunk, wrapped at spaces to max_length). Stands in for tortoise's
    splitter where tortoise is not installed (an own-venv engine), which used to be a cut
    every 200 characters, in the middle of words."""
    chunks, current = [], ""
    for sentence in (p.strip() for p in _SENTENCE_END.split(text)):
        for piece in _wrap(sentence, max_length):
            if not current:
                current = piece
            elif len(current) + 1 + len(piece) <= desired_length:
                current += " " + piece
            else:
                chunks.append(current)
                current = piece
    if current:
        chunks.append(current)
    return chunks


try:
    from tortoise.utils.text import split_and_recombine_text
except ImportError:
    split_and_recombine_text = split_by_sentences
