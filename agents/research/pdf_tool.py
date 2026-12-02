import asyncio
import ipaddress
import socket
from io import BytesIO
from pathlib import PurePosixPath
from urllib.parse import unquote, urljoin, urlsplit

import httpx
from pypdf import PdfReader
from pypdf.errors import PyPdfError
from uuid import uuid4

if __package__:
    from .events import create_tool_event
else:
    from events import create_tool_event

MAX_PDF_BYTES = 20 * 1024 * 1024  # refuse anything bigger than 20 MB
MAX_PAGES = 60                    # read at most this many pages
MAX_REDIRECTS = 5


async def _addresses(host: str) -> list[str]:
    """Every IP address `host` resolves to (a separate function so tests can fake DNS)."""
    infos = await asyncio.get_running_loop().getaddrinfo(host, None)
    return [info[4][0] for info in infos]


async def check_public_url(url: str) -> None:
    """Refuse anything but http(s) to a public address.

    Gemini picks the URL, and page text can steer that choice, so this tool must
    never reach the backend, the sandbox, or a cloud provider's metadata address.
    Same rule as the developer agent's check_public_url.
    """
    try:
        parts = urlsplit(url)
        host = parts.hostname
    except ValueError:
        raise ValueError("That is not a valid web address.")
    if parts.scheme not in ("http", "https") or not host:
        raise ValueError("Enter an HTTP or HTTPS URL.")
    try:
        ipaddress.ip_address(host)
        addresses = [host]  # a literal address is checked as written, no DNS involved
    except ValueError:
        try:
            addresses = await _addresses(host)
        except socket.gaierror:
            raise ValueError(f"Could not find {host}.")
    for address in addresses:
        ip = ipaddress.ip_address(address)
        ip = getattr(ip, "ipv4_mapped", None) or ip
        if not ip.is_global or ip.is_multicast:
            raise ValueError("Local and private addresses cannot be opened.")


async def _download(url: str) -> tuple[bytes, str]:
    """GET the PDF, checking every redirect hop and stopping at MAX_PDF_BYTES.

    Returns (content, final_url).
    """
    async with httpx.AsyncClient(timeout=30.0, follow_redirects=False) as client:
        for _ in range(MAX_REDIRECTS + 1):
            await check_public_url(url)
            async with client.stream("GET", url) as response:
                if response.is_redirect:
                    location = response.headers.get("location")
                    if not location:
                        raise ValueError("The server sent a redirect without a target.")
                    url = urljoin(url, location)
                    continue
                response.raise_for_status()
                declared = response.headers.get("content-length", "")
                if declared.isdigit() and int(declared) > MAX_PDF_BYTES:
                    raise ValueError("The PDF is larger than 20 MB.")
                chunks, size = [], 0
                async for chunk in response.aiter_bytes():
                    size += len(chunk)
                    if size > MAX_PDF_BYTES:
                        raise ValueError("The PDF is larger than 20 MB.")
                    chunks.append(chunk)
                return b"".join(chunks), url
    raise ValueError("The PDF address redirected too many times.")


def _title_for(reader: PdfReader, url: str) -> str:
    """The PDF's own title if it has one, else its file name, else a generic label."""
    try:
        title = (reader.metadata.title or "").strip() if reader.metadata else ""
    except Exception:  # broken metadata must not stop the extraction
        title = ""
    if title:
        return title
    name = unquote(PurePosixPath(urlsplit(url).path).name)
    return name or "PDF document"


def _read_pages(pdf_bytes: bytes, url: str) -> tuple[str, int, list[str]]:
    """Parse the PDF (runs in a worker thread). Returns (title, page_count, passages)."""
    if b"%PDF-" not in pdf_bytes[:1024]:
        raise ValueError("The address did not return a PDF file.")
    try:
        reader = PdfReader(BytesIO(pdf_bytes))
        if reader.is_encrypted:
            try:
                decrypted = reader.decrypt("")  # many PDFs only restrict editing
            except Exception:
                decrypted = 0
            if not decrypted:
                raise ValueError("The PDF is password-protected, so its text cannot be read.")
        pages = reader.pages
        page_count = len(pages)
    except PyPdfError:
        raise ValueError("The file could not be read as a PDF. It may be damaged.")

    passages = []
    for page_number, page in enumerate(pages, start=1):
        if page_number > MAX_PAGES:
            break
        try:
            text = (page.extract_text() or "").strip()
        except Exception:  # one unreadable page should not lose the rest
            continue
        if text:
            passages.append(f"Page {page_number}\n{text}")
    return _title_for(reader, url), page_count, passages


async def extract_pdf(url: str) -> dict:
    """Download a PDF and extract text with page references."""
    url = url.strip()

    if not url:
        raise ValueError("The PDF URL cannot be empty.")

    if not url.startswith(("https://", "http://")):
        raise ValueError("Enter an HTTP or HTTPS URL.")

    pdf_bytes, final_url = await _download(url)
    title, page_count, passages = await asyncio.to_thread(_read_pages, pdf_bytes, final_url)

    if not passages:
        raise ValueError(
            "No readable text was found. This PDF may need OCR."
        )

    read_note = f" Only the first {MAX_PAGES} pages were read." if page_count > MAX_PAGES else ""
    return {
        "message": f"Extracted text from {len(passages)} pages.",
        "summary": (
            f"Read {min(page_count, MAX_PAGES)} of {page_count} pages of '{title}'; "
            f"found text on {len(passages)} pages.{read_note}"
        ),
        "sources": [
            {
                "title": title,
                "url": final_url,
            }
        ],
        "artifacts": [
            {
                "name": f"PDF text: {title}",
                "content": "\n\n".join(passages),
            }
        ],
    }

async def extract_pdf_with_events(
    url: str,
    run_id: str,
    task_id: str,
    events: list,
) -> dict:
    tool_call_id = str(uuid4())

    def emit(event_type: str, message: str):
        event = create_tool_event(
            run_id=run_id,
            task_id=task_id,
            tool_call_id=tool_call_id,
            event_type=event_type,
            message=message,
            tool="pdf_extraction",
        )
        events.append(event)
        print(f"[{event_type}] {message}", flush=True)

    emit("tool.started", "Downloading and reading PDF")

    try:
        result = await extract_pdf(url)
    except asyncio.CancelledError:
        emit("tool.failed", "PDF extraction was cancelled")
        raise
    except Exception:
        emit("tool.failed", "PDF extraction failed")
        raise
    else:
        emit("tool.completed", result["message"])
        return result

if __name__ == "__main__":
    url = input("Enter a PDF URL: ")
    events = []

    try:
        result = asyncio.run(
            extract_pdf_with_events(
                url=url,
                run_id="local-run",
                task_id="local-task",
                events=events,
            )
        )
    except httpx.TimeoutException:
        print("The download timed out. Please try again.")
    except httpx.HTTPError as error:
        print(f"Could not download the PDF: {error}")
    except ValueError as error:
        print(f"Could not extract text: {error}")
    except PyPdfError:
        print(
            "Could not read the PDF. It may be invalid, "
            "damaged, or require a password."
        )
    else:
        print()
        print(result["message"])
        print(result["summary"])

        for source in result["sources"]:
            print("Source:", source["url"])

        for artifact in result["artifacts"]:
            print()
            print(artifact["content"])
