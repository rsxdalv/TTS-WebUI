"""The one function UltraSinger uses from Unidecode (GPL): ASCII transliteration, over anyascii (ISC)."""

from anyascii import anyascii


def unidecode(text):
    return anyascii(text)
