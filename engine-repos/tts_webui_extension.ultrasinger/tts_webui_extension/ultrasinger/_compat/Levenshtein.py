"""The two functions UltraSinger uses from python-Levenshtein (GPL), over rapidfuzz (MIT)."""

from rapidfuzz.distance import Indel
from rapidfuzz.distance import Levenshtein as _Levenshtein


def distance(a, b):
    return _Levenshtein.distance(a, b)


def ratio(a, b):
    """Similarity from 0 to 1, as python-Levenshtein computes it (insertions and deletions only)."""
    return Indel.normalized_similarity(a, b)
