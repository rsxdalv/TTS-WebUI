import pytest
from fixtures import CHAPTERS, chapter_body, make_epub, simple_epub
from tts_webui_extension.audiobook.books import BookError, load_book


@pytest.mark.parametrize("style", ["nav", "ncx"])
def test_chapters_follow_the_table_of_contents(tmp_path, style):
    book = load_book(simple_epub(tmp_path / "b.epub", style=style))

    assert (book.title, book.author, book.language) == (
        "The Island Year",
        "A. Tester",
        "en",
    )
    assert [c.title for c in book.chapters] == [t for t, _ in CHAPTERS]
    assert book.chapters[1].paragraphs == [CHAPTERS[1][0], *CHAPTERS[1][1]]
    assert all(c.selected for c in book.chapters)


def test_several_chapters_in_one_document_and_one_chapter_over_two(tmp_path):
    first = chapter_body("One", ["The first chapter starts and ends here."], "a")
    first += chapter_body("Two", ["The second one starts here."], "b")
    second = "<p>And it goes on in another file.</p>"
    path = make_epub(
        tmp_path / "b.epub",
        [("x.xhtml", first), ("y.xhtml", second)],
        [("One", "x.xhtml#a"), ("Two", "x.xhtml#b")],
    )

    book = load_book(path)

    assert [c.title for c in book.chapters] == ["One", "Two"]
    assert book.chapters[0].paragraphs == [
        "One",
        "The first chapter starts and ends here.",
    ]
    assert book.chapters[1].paragraphs == [
        "Two",
        "The second one starts here.",
        "And it goes on in another file.",
    ]


def test_without_a_table_of_contents_each_document_is_a_chapter(tmp_path):
    documents = [
        ("a.xhtml", chapter_body(title, paragraphs))
        if i == 0
        else (f"{i}.xhtml", chapter_body(title, paragraphs))
        for i, (title, paragraphs) in enumerate(CHAPTERS)
    ]
    book = load_book(make_epub(tmp_path / "b.epub", documents))

    assert [c.title for c in book.chapters] == [t for t, _ in CHAPTERS]


def test_notes_page_numbers_and_scripts_are_not_read(tmp_path):
    body = (
        "<h1>One</h1><p>Rain fell<a href='#f1' epub:type='noteref'>1</a> all week"
        "<sup><a href='#f2'>2</a></sup>, and the 2<sup>nd</sup> day was the worst."
        "<span epub:type='pagebreak' id='p3'>3</span></p>"
        "<script>var hidden = 1;</script>"
        "<aside epub:type='footnote' id='f1'><p>A footnote.</p></aside>"
        "<p>Line one,<br/>line two.<br/><br/>A new paragraph &amp; an end.</p>"
    )
    book = load_book(make_epub(tmp_path / "b.epub", [("a.xhtml", body)]))

    assert book.chapters[0].paragraphs == [
        "One",
        "Rain fell all week, and the 2nd day was the worst.",
        "Line one, line two.",
        "A new paragraph & an end.",
    ]


def test_a_part_page_is_read_with_the_next_chapter(tmp_path):
    documents = [
        ("p.xhtml", "<h1>Part One</h1>"),
        ("c.xhtml", chapter_body("Arrival", ["They came ashore at low tide."])),
    ]
    toc = [("Part One", "p.xhtml"), ("Arrival", "c.xhtml")]
    book = load_book(make_epub(tmp_path / "b.epub", documents, toc))

    assert [c.title for c in book.chapters] == ["Arrival"]
    assert book.chapters[0].paragraphs[:2] == ["Part One", "Arrival"]


def test_encrypted_text_is_refused_and_obfuscated_fonts_are_not(tmp_path):
    def encryption(uri):
        return {
            "META-INF/encryption.xml": (
                '<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container" '
                'xmlns:e="http://www.w3.org/2001/04/xmlenc#"><e:EncryptedData>'
                f'<e:CipherData><e:CipherReference URI="{uri}"/></e:CipherData>'
                "</e:EncryptedData></encryption>"
            )
        }

    documents = [("a.xhtml", "<p>Some words to read out loud, more than a few.</p>")]
    drm = make_epub(
        tmp_path / "a.epub", documents, extra=encryption("OEBPS/text/a.xhtml")
    )
    fonts = make_epub(
        tmp_path / "b.epub", documents, extra=encryption("OEBPS/font.otf")
    )

    with pytest.raises(BookError, match="DRM"):
        load_book(drm)
    assert load_book(fonts).chapters


def test_a_broken_file_says_so(tmp_path):
    path = tmp_path / "b.epub"
    path.write_bytes(b"not a zip")

    with pytest.raises(BookError, match="Not a readable EPUB"):
        load_book(path)
