import pytest
from tts_webui_extension.audiobook.chunking import (
    chunk_paragraph,
    is_speakable,
    split_sentences,
)
from tts_webui_extension.audiobook.pipeline import Settings, chapter_segments


def test_sentences_keep_abbreviations_initials_and_quotes():
    text = (
        'Mr. Ode met J. R. Hale at 3.5 miles. "Stop!" she cried. '
        "'Go.' Then I ran... and so did I. Fin"
    )

    assert split_sentences(text) == [
        "Mr. Ode met J. R. Hale at 3.5 miles.",
        '"Stop!" she cried.',
        "'Go.'",
        "Then I ran... and so did I.",
        "Fin",
    ]


def test_cjk_sentences_have_no_space_between_them():
    assert split_sentences("雨が降る。風が吹く！終わり") == [
        "雨が降る。",
        "風が吹く！",
        "終わり",
    ]
    assert chunk_paragraph("雨が降る。風が吹く。", 20) == ["雨が降る。風が吹く。"]


def test_chunks_hold_whole_sentences_up_to_the_limit():
    text = "One two three. " * 10

    chunks = chunk_paragraph(text, 40)

    assert all(len(c) <= 40 and c.endswith(".") for c in chunks)
    assert " ".join(chunks) == text.strip()


@pytest.mark.parametrize("limit", [20, 37, 80])
def test_a_long_sentence_loses_no_words(limit):
    text = "alpha beta, gamma delta; epsilon zeta eta theta iota kappa lambda mu " * 4

    chunks = chunk_paragraph(text, limit)

    assert all(len(c) <= limit for c in chunks)
    assert " ".join(chunks).split() == text.split()


def test_an_endless_word_is_cut():
    assert chunk_paragraph("x" * 50, 20) == ["x" * 20, "x" * 20, "x" * 10]


def test_segments_read_the_title_once_and_pause():
    settings = Settings()

    segments = chapter_segments(
        "Arrival", ["Arrival", "They came.", "* * *", "They stayed."], settings
    )

    assert [(s.text, s.pause_ms) for s in segments] == [
        ("Arrival", 1000),
        ("They came.", 1200),
        ("They stayed.", 1500),
    ]


def test_titles_can_be_left_out():
    settings = Settings(read_titles=False)

    segments = chapter_segments("Arrival", ["Arrival", "They came."], settings)

    assert [s.text for s in segments] == ["They came."]


def test_a_title_the_text_spells_over_two_lines_is_not_repeated():
    paragraphs = ["A note for Ann.", "CHAPTER VII.", "The morning was fine."]

    segments = chapter_segments("A note for Ann. CHAPTER VII.", paragraphs, Settings())

    assert [s.text for s in segments] == paragraphs


@pytest.mark.parametrize("limit", [12, 20, 300])
def test_no_chunk_is_only_a_pause_tag(limit):
    text = "[pause:1s] One two three. [PAUSE: 1.5 s] Four five six. [pause:500]"

    chunks = chunk_paragraph(text, limit)

    assert all(is_speakable(c) for c in chunks)
    joined = " ".join(chunks)
    for tag in ("[pause:1s]", "[pause:1.5s]", "[pause:500]"):
        assert joined.count(tag) == 1


def test_a_tag_on_its_own_line_travels_with_the_words_beside_it():
    paragraphs = ["[pause:250]", "They came.", "[pause:2s]", "They stayed."]

    segments = chapter_segments("", paragraphs, Settings())

    assert [s.text for s in segments] == [
        "[pause:250] They came. [pause:2s]",
        "They stayed.",
    ]


@pytest.mark.parametrize("limit", range(20, 60))
def test_a_long_sentence_never_cuts_a_tag(limit):
    text = "alpha beta gamma delta [pause:1.5s] epsilon zeta eta theta " * 3

    chunks = chunk_paragraph(text, limit)

    assert " ".join(chunks).count("[pause:1.5s]") == 3
    assert " ".join(chunks).split() == text.split()
