import pytest
from fixtures import CHAPTERS, make_docx
from tts_webui_extension.audiobook.books import BookError, load_book
from tts_webui_extension.audiobook.books.structure import is_heading


@pytest.mark.parametrize(
    "line",
    [
        "Chapter 1",
        "CHAPTER IV.",
        "Chapter Twenty-One: The End",
        "Part two",
        "Prologue",
        "Epilogue - After",
        "Chapter 3 The Road",
    ],
)
def test_headings(line):
    assert is_heading(line)


@pytest.mark.parametrize(
    "line",
    [
        "Chapter 2 of the report says so.",
        "Part of the problem",
        "Introductions were made.",
        "Book a table",
        "I",
        "He left.",
    ],
)
def test_prose_is_not_a_heading(line):
    assert not is_heading(line)


def novel():
    out = [
        "The Island Year",
        "",
        "Contents",
        "",
        "Chapter 1",
        "Chapter 2",
        "Chapter 3",
        "",
    ]
    for number, (_, paragraphs) in enumerate(CHAPTERS, 1):
        out += [f"Chapter {number}", ""]
        for paragraph in paragraphs:
            # hard-wrapped, as old plain text files are
            words, line = paragraph.split(), ""
            for word in words:
                if len(line) + len(word) > 40:
                    out.append(line.strip())
                    line = ""
                line += word + " "
            out += [line.strip(), ""]
    return "\r\n".join(out)


def test_text_chapters_and_wrapped_lines(tmp_path):
    path = tmp_path / "island.txt"
    path.write_bytes(novel().encode("utf-8-sig"))

    book = load_book(path)

    assert [c.title for c in book.chapters] == [
        "Front matter",
        "Chapter 1",
        "Chapter 2",
        "Chapter 3",
    ]
    assert book.chapters[1].paragraphs == ["Chapter 1", *CHAPTERS[0][1]]
    assert [c.selected for c in book.chapters] == [True, True, True, True]


def test_a_windows_1252_file(tmp_path):
    path = tmp_path / "a.txt"
    path.write_bytes("The café was “closed” for the winter – again.".encode("cp1252"))

    book = load_book(path)

    assert book.chapters[0].paragraphs == [
        "The café was “closed” for the winter – again."
    ]


def test_text_without_headings_is_split_into_parts(tmp_path):
    path = tmp_path / "long.txt"
    path.write_text("\n\n".join(["A sentence of some length goes here. " * 20] * 50))

    book = load_book(path)

    assert len(book.chapters) > 1 and book.chapters[0].title == "Part 1"
    assert book.warnings


def test_markdown(tmp_path):
    path = tmp_path / "a.md"
    path.write_text(
        "# First\n\nSome words in the first.\n\n# Second\nSome more words here.\n"
    )

    assert [c.title for c in load_book(path).chapters] == ["First", "Second"]


def test_word_headings_by_style_name(tmp_path):
    blocks = [
        ("berschrift1", "The Lighthouse"),
        ("", CHAPTERS[0][1][0]),
        ("berschrift1", "The Letter"),
        ("", CHAPTERS[1][1][0]),
    ]

    book = load_book(make_docx(tmp_path / "b.docx", blocks))

    assert [c.title for c in book.chapters] == ["The Lighthouse", "The Letter"]
    assert book.chapters[1].paragraphs == ["The Letter", CHAPTERS[1][1][0]]


def test_empty_and_unknown_files(tmp_path):
    empty = tmp_path / "a.txt"
    empty.write_text("\n\n")
    with pytest.raises(BookError, match="empty"):
        load_book(empty)
    with pytest.raises(BookError, match="Unsupported"):
        load_book(tmp_path / "a.mobi")


def test_wrapped_contents_lines_and_license_boilerplate(tmp_path):
    long_one = "CHAPTER 1. Of the Less Erroneous Pictures of Whales, and the True"
    out = ["The Whale", ""]
    for _ in range(2):  # the contents list, then the book
        for number in (1, 2, 3):
            title = long_one.replace("1", str(number))
            out += [title, "Pictures of Whaling Scenes.", ""]
            if _:
                out += ["A whole paragraph of the chapter itself goes here.", ""]
    out += [
        "*** END OF THE PROJECT GUTENBERG EBOOK THE WHALE ***",
        "",
        "Section 1. General Terms of Use",
        "",
        "Legal words that nobody wants to listen to.",
    ]
    path = tmp_path / "w.txt"
    path.write_text("\n".join(out))

    book = load_book(path)

    ticked = [c.title for c in book.chapters if c.selected]
    assert len(ticked) == 3  # the bare book title is not ticked
    assert all(t.endswith("Pictures of Whaling Scenes.") for t in ticked)
    assert book.chapters[-1].title == "Project Gutenberg license"
    assert not book.chapters[-1].selected
