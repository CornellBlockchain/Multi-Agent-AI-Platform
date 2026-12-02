"""PDF extraction with downloads and DNS mocked: no network.

The PDFs are built in the test, so no fixture files are needed."""
from io import BytesIO

import httpx
import pytest
from pypdf import PdfReader, PdfWriter

import pdf_tool
from pdf_tool import extract_pdf

RealAsyncClient = httpx.AsyncClient
URL = "https://papers.example/files/attention.pdf"


def make_pdf(*pages: str, title: str | None = None) -> bytes:
    """A minimal valid PDF with one line of Helvetica text per page."""
    count = len(pages)
    kids = " ".join(f"{4 + 2 * i} 0 R" for i in range(count))
    objects = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        f"<< /Type /Pages /Kids [{kids}] /Count {count} >>",
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    for i, text in enumerate(pages):
        stream = f"BT /F1 12 Tf 72 720 Td ({text}) Tj ET"
        objects.append(f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
                       f"/Resources << /Font << /F1 3 0 R >> >> /Contents {5 + 2 * i} 0 R >>")
        objects.append(f"<< /Length {len(stream)} >>\nstream\n{stream}\nendstream")
    out, offsets = BytesIO(), []
    out.write(b"%PDF-1.4\n")
    for number, body in enumerate(objects, start=1):
        offsets.append(out.tell())
        out.write(f"{number} 0 obj\n{body}\nendobj\n".encode())
    xref = out.tell()
    out.write(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode())
    for offset in offsets:
        out.write(f"{offset:010d} 00000 n \n".encode())
    out.write(f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode())
    data = out.getvalue()
    if title:  # rewrite through pypdf to add document metadata
        writer = PdfWriter(clone_from=PdfReader(BytesIO(data)))
        writer.add_metadata({"/Title": title})
        buffer = BytesIO()
        writer.write(buffer)
        data = buffer.getvalue()
    return data


@pytest.fixture(autouse=True)
def public_dns(monkeypatch):
    """Every host resolves to a public address unless a test says otherwise."""
    hosts = {"internal.example": "10.0.0.5", "localhost": "127.0.0.1", "::1": "::1"}

    async def fake_addresses(host):
        return [hosts.get(host, "93.184.216.34")]

    monkeypatch.setattr(pdf_tool, "_addresses", fake_addresses)
    return hosts


def serve(monkeypatch, handler):
    monkeypatch.setattr(pdf_tool.httpx, "AsyncClient",
                        lambda *a, **k: RealAsyncClient(transport=httpx.MockTransport(handler), **k))


def serve_bytes(monkeypatch, body: bytes, status=200, headers=None):
    serve(monkeypatch, lambda r: httpx.Response(status, content=body, headers=headers or {}))


async def test_extracts_text_with_page_references_and_title(monkeypatch):
    serve_bytes(monkeypatch, make_pdf("Attention is all you need", "Results section", title="Attention Paper"))
    result = await extract_pdf(URL)

    assert result["message"] == "Extracted text from 2 pages."
    assert result["sources"] == [{"title": "Attention Paper", "url": URL}]
    text = result["artifacts"][0]["content"]
    assert "Page 1\nAttention is all you need" in text
    assert "Page 2\nResults section" in text
    assert "Read 2 of 2 pages of 'Attention Paper'" in result["summary"]


async def test_title_falls_back_to_the_file_name(monkeypatch):
    serve_bytes(monkeypatch, make_pdf("Hello"))
    result = await extract_pdf(URL)
    assert result["sources"][0]["title"] == "attention.pdf"


async def test_only_the_first_pages_are_read(monkeypatch):
    monkeypatch.setattr(pdf_tool, "MAX_PAGES", 2)
    serve_bytes(monkeypatch, make_pdf("one", "two", "three"))
    result = await extract_pdf(URL)
    assert "Page 3" not in result["artifacts"][0]["content"]
    assert "Only the first 2 pages were read." in result["summary"]


@pytest.mark.parametrize("url", ["http://localhost/a.pdf", "http://127.0.0.1/a.pdf",
                                 "http://internal.example/a.pdf", "http://[::1]/a.pdf"])
async def test_private_addresses_are_refused_before_downloading(monkeypatch, url):
    def handler(request):
        raise AssertionError("nothing may be downloaded")

    serve(monkeypatch, handler)
    with pytest.raises(ValueError, match="Local and private addresses"):
        await extract_pdf(url)


async def test_a_redirect_to_a_private_address_is_refused(monkeypatch):
    def handler(request):
        if request.url.host == "papers.example":
            return httpx.Response(302, headers={"location": "http://internal.example/secret.pdf"})
        raise AssertionError("the private address must not be requested")

    serve(monkeypatch, handler)
    with pytest.raises(ValueError, match="Local and private addresses"):
        await extract_pdf(URL)


async def test_a_public_redirect_is_followed(monkeypatch):
    pdf = make_pdf("Moved")

    def handler(request):
        if request.url.path == "/files/attention.pdf":
            return httpx.Response(301, headers={"location": "/v2/attention.pdf"})
        return httpx.Response(200, content=pdf)

    serve(monkeypatch, handler)
    result = await extract_pdf(URL)
    assert result["sources"][0]["url"] == "https://papers.example/v2/attention.pdf"


async def test_downloads_over_the_size_cap_are_refused(monkeypatch):
    monkeypatch.setattr(pdf_tool, "MAX_PDF_BYTES", 100)
    serve_bytes(monkeypatch, b"%PDF-1.4\n" + b"x" * 500)
    with pytest.raises(ValueError, match="larger than 20 MB"):
        await extract_pdf(URL)


async def test_a_web_page_is_not_a_pdf(monkeypatch):
    serve_bytes(monkeypatch, b"<!doctype html><title>Not a PDF</title>", headers={"content-type": "text/html"})
    with pytest.raises(ValueError, match="did not return a PDF"):
        await extract_pdf(URL)


async def test_a_damaged_pdf_is_a_clear_error(monkeypatch):
    serve_bytes(monkeypatch, b"%PDF-1.4\nthis is not really a pdf")
    with pytest.raises(ValueError, match="could not be read as a PDF"):
        await extract_pdf(URL)


async def test_a_password_protected_pdf_is_a_clear_error(monkeypatch):
    writer = PdfWriter(clone_from=PdfReader(BytesIO(make_pdf("Secret"))))
    writer.encrypt(user_password="secret", algorithm="RC4-128")
    buffer = BytesIO()
    writer.write(buffer)
    serve_bytes(monkeypatch, buffer.getvalue())
    with pytest.raises(ValueError, match="password-protected"):
        await extract_pdf(URL)


async def test_a_pdf_without_text_needs_ocr(monkeypatch):
    writer = PdfWriter()
    writer.add_blank_page(width=612, height=792)
    buffer = BytesIO()
    writer.write(buffer)
    serve_bytes(monkeypatch, buffer.getvalue())
    with pytest.raises(ValueError, match="may need OCR"):
        await extract_pdf(URL)


@pytest.mark.parametrize("url", ["", "   ", "ftp://papers.example/a.pdf", "file:///etc/passwd"])
async def test_bad_addresses_are_rejected(url):
    with pytest.raises(ValueError):
        await extract_pdf(url)


async def test_http_errors_raise(monkeypatch):
    serve_bytes(monkeypatch, b"", status=404)
    with pytest.raises(httpx.HTTPStatusError):
        await extract_pdf(URL)
