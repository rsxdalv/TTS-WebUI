"""The fallback splitter used where tortoise is not installed (own-venv engines).

python -m unittest tts_webui.utils.test_split_text
"""

import unittest

from tts_webui.utils.split_text_functions import (
    split_by_length_simple,
    split_by_sentences,
)

TEXT = (
    "The quick brown fox jumps over the lazy dog near the quiet river bank. "
    "Every morning the village wakes to the sound of church bells and the smell of fresh bread from the bakery. "
    "Children run along the cobbled streets on their way to school, waving to the old fisherman who mends his nets. "
    "In the afternoon the market fills with traders selling apples, cheese and wool."
)


class SplitBySentencesTest(unittest.TestCase):
    def test_chunks_are_whole_sentences_within_the_desired_length(self):
        chunks = split_by_sentences(TEXT, 200, 300)
        self.assertGreater(len(chunks), 1)
        for c in chunks:
            self.assertTrue(c.endswith("."), c)
            self.assertLessEqual(len(c), 200)
        self.assertEqual(" ".join(chunks), TEXT)  # nothing lost, nothing cut

    def test_the_old_cut_split_words_and_this_does_not(self):
        self.assertTrue(any(not c.endswith(".") for c in split_by_length_simple(TEXT)))
        words = set(TEXT.split())
        for chunk in split_by_sentences(TEXT, 200, 300):
            self.assertTrue(set(chunk.split()) <= words)

    def test_short_text_is_one_chunk(self):
        self.assertEqual(
            split_by_sentences("Hello there. How are you?"),
            ["Hello there. How are you?"],
        )

    def test_empty_text_is_no_chunks(self):
        self.assertEqual(split_by_sentences(""), [])
        self.assertEqual(split_by_sentences("  \n \n"), [])

    def test_a_long_sentence_is_wrapped_at_spaces(self):
        text = " ".join(["word"] * 200)  # one sentence, 999 characters
        chunks = split_by_sentences(text, 200, 300)
        self.assertTrue(all(len(c) <= 300 for c in chunks))
        self.assertEqual(" ".join(chunks).split(), text.split())
        self.assertTrue(all(c.split() == ["word"] * len(c.split()) for c in chunks))

    def test_a_word_longer_than_the_limit_is_cut_not_dropped(self):
        chunks = split_by_sentences("x" * 700, 200, 300)
        self.assertEqual("".join(chunks), "x" * 700)
        self.assertTrue(all(len(c) <= 300 for c in chunks))

    def test_newlines_end_a_sentence(self):
        self.assertEqual(
            split_by_sentences("one line\nsecond line", 10, 20),
            ["one line", "second line"],
        )

    def test_other_sentence_marks(self):
        chunks = split_by_sentences("Wait! Really? Yes… Fine.", 8, 20)
        self.assertEqual(chunks, ["Wait!", "Really?", "Yes…", "Fine."])


if __name__ == "__main__":
    unittest.main()
