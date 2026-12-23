"""Small books written here, for the tests. All the prose is made up."""

from __future__ import annotations

import io
import json
import struct
import threading
import wave
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from xml.sax.saxutils import escape

CHAPTERS = [
    (
        "The Lighthouse",
        [
            "Mara climbed the stairs before dawn. The lamp was cold, and the sea "
            "below it was the colour of slate.",
            '"Is anyone there?" she asked. Nobody answered.',
        ],
    ),
    (
        "The Letter",
        [
            "A letter waited on the table. It had no stamp, no date and no name.",
            "She read it twice, then folded it into her coat.",
        ],
    ),
    (
        "The Crossing",
        [
            "The ferry left at noon. Mr. Ode steered it himself, as he had for "
            "thirty years.",
            "By evening the island was a line on the water.",
        ],
    ),
]


def xhtml(body: str) -> str:
    return (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<html xmlns="http://www.w3.org/1999/xhtml" '
        'xmlns:epub="http://www.idpf.org/2007/ops">'
        f"<head><title>x</title><style>p {{}}</style></head><body>{body}</body></html>"
    )


def make_zip(path, members: dict):
    with zipfile.ZipFile(path, "w") as archive:
        for name, data in members.items():
            archive.writestr(name, data)
    return path


def make_epub(path, documents, toc=(), style="nav", spine_extra="", extra=None):
    """documents: [(file name, body html)]; toc: [(title, href)]."""
    manifest = [
        f'<item id="d{i}" href="text/{name}" media-type="application/xhtml+xml"/>'
        for i, (name, _) in enumerate(documents)
    ]
    spine = [f'<itemref idref="d{i}"/>' for i in range(len(documents))]
    members = {
        "mimetype": "application/epub+zip",
        "META-INF/container.xml": (
            '<?xml version="1.0"?><container version="1.0" '
            'xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles>'
            '<rootfile full-path="OEBPS/book.opf" '
            'media-type="application/oebps-package+xml"/></rootfiles></container>'
        ),
    }
    for name, body in documents:
        members[f"OEBPS/text/{name}"] = xhtml(body)
    ncx_attribute = ""
    if toc and style == "nav":
        links = "".join(
            f'<li><a href="text/{href}">{escape(title)}</a></li>' for title, href in toc
        )
        manifest.append(
            '<item id="nav" href="nav.xhtml" properties="nav" '
            'media-type="application/xhtml+xml"/>'
        )
        members["OEBPS/nav.xhtml"] = xhtml(
            f'<nav epub:type="toc"><h1>Contents</h1><ol>{links}</ol></nav>'
        )
        spine.insert(0, '<itemref idref="nav"/>')
    elif toc:
        points = "".join(
            f'<navPoint id="n{i}"><navLabel><text>{escape(title)}</text></navLabel>'
            f'<content src="text/{href}"/></navPoint>'
            for i, (title, href) in enumerate(toc)
        )
        manifest.append(
            '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>'
        )
        members["OEBPS/toc.ncx"] = (
            '<?xml version="1.0"?><ncx xmlns="http://www.daisy.org/z3986/2005/ncx/">'
            f"<navMap>{points}</navMap></ncx>"
        )
        ncx_attribute = ' toc="ncx"'
    members["OEBPS/book.opf"] = (
        '<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" '
        'version="3.0" unique-identifier="id">'
        '<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">'
        '<dc:identifier id="id">test</dc:identifier>'
        "<dc:title>The Island Year</dc:title><dc:creator>A. Tester</dc:creator>"
        "<dc:language>en</dc:language></metadata>"
        f"<manifest>{''.join(manifest)}</manifest>"
        f"<spine{ncx_attribute}>{''.join(spine)}{spine_extra}</spine></package>"
    )
    members.update(extra or {})
    return make_zip(path, members)


def chapter_body(title, paragraphs, anchor=""):
    attribute = f' id="{anchor}"' if anchor else ""
    return f"<h2{attribute}>{escape(title)}</h2>" + "".join(
        f"<p>{escape(p)}</p>" for p in paragraphs
    )


def simple_epub(path, chapters=CHAPTERS, style="nav"):
    documents = [
        (f"c{i}.xhtml", chapter_body(title, paragraphs))
        for i, (title, paragraphs) in enumerate(chapters)
    ]
    toc = [(title, f"c{i}.xhtml") for i, (title, _) in enumerate(chapters)]
    return make_epub(path, documents, toc, style)


def make_docx(path, blocks):
    """blocks: [(style id or "", text)]. The style ids are deliberately German."""
    w = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
    body = "".join(
        "<w:p>"
        + (f'<w:pPr><w:pStyle w:val="{style}"/></w:pPr>' if style else "")
        + f'<w:r><w:t xml:space="preserve">{escape(text)}</w:t></w:r></w:p>'
        for style, text in blocks
    )
    styles = (
        f'<w:styles xmlns:w="{w}"><w:style w:type="paragraph" w:styleId="berschrift1">'
        '<w:name w:val="heading 1"/></w:style></w:styles>'
    )
    return make_zip(
        path,
        {
            "word/document.xml": f'<w:document xmlns:w="{w}"><w:body>{body}</w:body></w:document>',
            "word/styles.xml": styles,
        },
    )


def make_pdf(path, pages, bookmarks=(), title=""):
    """pages: list of lists of text lines; bookmarks: [(title, page index)].

    A minimal PDF written by hand: Helvetica, one content stream per page.
    """

    def string(text):
        text = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        return f"({text})".encode("latin-1")

    count = len(pages)
    # Objects: 1 catalog, 2 page tree, 3 font, then (page, content) pairs.
    page_ids = [4 + 2 * i for i in range(count)]
    outline_id = 4 + 2 * count
    item_ids = [outline_id + 1 + i for i in range(len(bookmarks))]
    objects = {}
    catalog = b"<< /Type /Catalog /Pages 2 0 R"
    if bookmarks:
        catalog += f" /Outlines {outline_id} 0 R".encode()
    objects[1] = catalog + b" >>"
    kids = " ".join(f"{i} 0 R" for i in page_ids)
    objects[2] = f"<< /Type /Pages /Kids [{kids}] /Count {count} >>".encode()
    objects[3] = (
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica "
        b"/Encoding /WinAnsiEncoding >>"
    )
    for page_id, lines in zip(page_ids, pages):
        stream = b"BT /F1 11 Tf 14 TL 60 780 Td\n"
        for line in lines:
            stream += string(line) + b" Tj T*\n"
        stream += b"ET"
        objects[page_id] = (
            f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] "
            f"/Resources << /Font << /F1 3 0 R >> >> /Contents {page_id + 1} 0 R >>"
        ).encode()
        objects[page_id + 1] = (
            f"<< /Length {len(stream)} >>\nstream\n".encode() + stream + b"\nendstream"
        )
    if bookmarks:
        objects[outline_id] = (
            f"<< /Type /Outlines /First {item_ids[0]} 0 R /Last {item_ids[-1]} 0 R "
            f"/Count {len(bookmarks)} >>"
        ).encode()
        for i, (name, page) in enumerate(bookmarks):
            item = b"<< /Title " + string(name)
            item += (
                f" /Parent {outline_id} 0 R /Dest [{page_ids[page]} 0 R /Fit]".encode()
            )
            if i:
                item += f" /Prev {item_ids[i - 1]} 0 R".encode()
            if i + 1 < len(bookmarks):
                item += f" /Next {item_ids[i + 1]} 0 R".encode()
            objects[item_ids[i]] = item + b" >>"
    info_id = max(objects) + 1
    objects[info_id] = b"<< /Title " + string(title) + b" >>"

    out = io.BytesIO()
    out.write(b"%PDF-1.4\n")
    offsets = {}
    for number in sorted(objects):
        offsets[number] = out.tell()
        out.write(f"{number} 0 obj\n".encode() + objects[number] + b"\nendobj\n")
    xref = out.tell()
    out.write(f"xref\n0 {info_id + 1}\n0000000000 65535 f \n".encode())
    for number in range(1, info_id + 1):
        out.write(f"{offsets[number]:010d} 00000 n \n".encode())
    out.write(
        f"trailer\n<< /Size {info_id + 1} /Root 1 0 R /Info {info_id} 0 R >>\n"
        f"startxref\n{xref}\n%%EOF\n".encode()
    )
    path.write_bytes(out.getvalue())
    return path


def tone(frames=800, rate=8000, channels=1) -> bytes:
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as out:
        out.setnchannels(channels)
        out.setsampwidth(2)
        out.setframerate(rate)
        out.writeframes(struct.pack("<h", 1000) * frames * channels)
    return buffer.getvalue()


class FakeSpeechApi:
    """The speech API's routes on a loopback port.

    `answers` is a list of (status, body) used before the normal answer.
    """

    def __init__(self, key=""):
        self.key = key
        self.requests: list[dict] = []
        self.authorizations: list[str | None] = []
        self.answers: list[tuple[int, bytes]] = []
        api = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def send(self, status, body, kind="application/json", headers=()):
                self.send_response(status)
                self.send_header("Content-Type", kind)
                self.send_header("Content-Length", str(len(body)))
                for name, value in headers:
                    self.send_header(name, value)
                self.end_headers()
                self.wfile.write(body)

            def allowed(self):
                api.authorizations.append(self.headers.get("Authorization"))
                if api.key and self.headers.get("Authorization") != f"Bearer {api.key}":
                    self.send(401, b'{"error": {"message": "no"}}')
                    return False
                return True

            def do_GET(self):
                if not self.allowed():
                    return
                if self.path == "/v1/audio/models":
                    self.send(200, b'{"models": [{"id": "fake"}]}')
                elif self.path == "/v1/audio/voices/fake":
                    self.send(200, b'{"voices": [{"value": "a", "label": "Ann"}]}')
                elif self.path == "/redirect":
                    self.send(302, b"", headers=[("Location", "http://127.0.0.1:1/")])
                else:
                    self.send(404, b'{"error": {"message": "unknown route"}}')

            def do_POST(self):
                if not self.allowed():
                    return
                length = int(self.headers["Content-Length"])
                body = json.loads(self.rfile.read(length))
                api.requests.append(body)
                if api.answers:
                    status, answer = api.answers.pop(0)
                    self.send(status, answer)
                    return
                self.send(200, tone(len(body["input"]) * 10), "audio/wav")

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self.server.server_address[1]}"

    def __enter__(self):
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        return self

    def __exit__(self, *exc):
        self.server.shutdown()
        self.server.server_close()
