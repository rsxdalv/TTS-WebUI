import pytest
from fixtures import make_pdf
from tts_webui_extension.audiobook.books import BookError, load_book
from tts_webui_extension.audiobook.books.pdf import lines_to_paragraphs

HEAD = "THE ISLAND YEAR"


def pages():
    return [
        [
            HEAD,
            "Chapter 1",
            "Mara climbed the stairs before dawn and found the lamp al-",
            "ready cold, with the sea below it the colour of wet slate.",
            "She waited.",
            "1",
        ],
        [HEAD, "The waiting took all morning and part of the afternoon.", "2"],
        [
            HEAD,
            "Chapter 2",
            "A letter waited on the table. It had no stamp and no name.",
            "3",
        ],
        [HEAD, "She read it twice and then folded it into her coat.", "4"],
    ]


def test_bookmarks_give_the_chapters_and_page_furniture_goes(tmp_path):
    path = make_pdf(
        tmp_path / "b.pdf",
        pages(),
        [("Chapter 1", 0), ("Chapter 2", 2)],
        title="The Island Year",
    )

    book = load_book(path)

    assert book.title == "The Island Year"
    assert [c.title for c in book.chapters] == ["Chapter 1", "Chapter 2"]
    text = book.chapters[0].text
    assert "found the lamp already cold" in text  # the hyphen is undone
    assert HEAD not in text and "\n1" not in text
    assert text.endswith("part of the afternoon.")
    assert book.chapters[1].paragraphs[0] == "Chapter 2"


def test_headings_are_used_when_there_are_no_bookmarks(tmp_path):
    book = load_book(make_pdf(tmp_path / "b.pdf", pages()))

    assert [c.title for c in book.chapters] == ["Chapter 1", "Chapter 2"]


def test_plain_pages_are_split_into_ranges(tmp_path):
    text = [
        [f"This is the only sentence on page number {i}, more or less."]
        for i in range(1, 13)
    ]

    book = load_book(make_pdf(tmp_path / "b.pdf", text))

    assert [c.title for c in book.chapters] == ["Pages 1-10", "Pages 11-12"]
    assert book.warnings


def test_a_pdf_without_text_needs_ocr(tmp_path):
    with pytest.raises(BookError, match="OCR"):
        load_book(make_pdf(tmp_path / "b.pdf", [[], []]))


def test_something_else_with_a_pdf_name(tmp_path):
    path = tmp_path / "b.pdf"
    path.write_bytes(b"hello")

    with pytest.raises(BookError):
        load_book(path)


def test_lines_become_paragraphs():
    lines = [
        "The first paragraph runs on for a good long line of text",
        "and ends here.",
        "The second one is just as long as the first paragraph was,",
        "well-",
        "Known as it is, it ends.",
    ]

    assert lines_to_paragraphs(lines) == [
        "The first paragraph runs on for a good long line of text and ends here.",
        "The second one is just as long as the first paragraph was, well-Known as it is, it ends.",
    ]


def test_a_short_pdf_loses_its_running_head(tmp_path):
    two = [
        [HEAD, "Chapter 1", "The first page has a sentence of its own.", "1"],
        [HEAD, "Chapter 2", "The second page has another one.", "2"],
    ]

    book = load_book(make_pdf(tmp_path / "b.pdf", two))

    assert HEAD not in "".join(c.text for c in book.chapters)
    assert [c.title for c in book.chapters] == ["Chapter 1", "Chapter 2"]


def test_the_typographic_hyphen_is_joined():
    from tts_webui_extension.audiobook.books.pdf import _clean

    lines = _clean("They filled the basket with ap\u2010\nples.").split("\n")

    assert lines_to_paragraphs(lines) == ["They filled the basket with apples."]
