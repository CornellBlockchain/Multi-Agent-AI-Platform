"""arXiv paper search with the API mocked: no network."""
import httpx
import pytest

import paper_search_tool
from paper_search_tool import run_papers_with_events, search_papers

RealAsyncClient = httpx.AsyncClient


def feed(*entries):
    return ('<?xml version="1.0" encoding="UTF-8"?>'
            '<feed xmlns="http://www.w3.org/2005/Atom">' + "".join(entries) + "</feed>")


def entry(title, abstract, authors, paper_id="2101.00001v1"):
    names = "".join(f"<author><name>{a}</name></author>" for a in authors)
    return (f"<entry><id>http://arxiv.org/abs/{paper_id}</id><title>{title}</title>"
            f"<summary>{abstract}</summary>{names}"
            f'<link title="pdf" href="http://arxiv.org/pdf/{paper_id}" rel="related"/></entry>')


ERROR_FEED = feed(
    "<entry><id>http://arxiv.org/api/errors#incorrect_id_format_for_1234</id>"
    "<title>Error</title><summary>incorrect id format for 1234</summary></entry>"
)


def mock_arxiv(monkeypatch, body, status=200):
    seen = {}

    def handler(request):
        seen["search_query"] = request.url.params.get("search_query")
        return httpx.Response(status, text=body)

    monkeypatch.setattr(paper_search_tool.httpx, "AsyncClient",
                        lambda *a, **k: RealAsyncClient(transport=httpx.MockTransport(handler), **k))
    return seen


async def test_returns_titles_authors_abstracts_and_pdf_links(monkeypatch):
    mock_arxiv(monkeypatch, feed(
        entry("Zero\n  Knowledge Proofs", "A survey " * 60, ["Ann", "Bo", "Cy", "Di"]),
        entry("SNARKs", "Short abstract.", ["Ed"], paper_id="2202.00002v2"),
    ))
    result = await search_papers("zero knowledge proofs", 2)

    assert result["message"] == "Found 2 papers."
    assert result["sources"] == [
        {"title": "Zero Knowledge Proofs", "url": "http://arxiv.org/abs/2101.00001v1"},
        {"title": "SNARKs", "url": "http://arxiv.org/abs/2202.00002v2"},
    ]
    assert "Ann, Bo, Cy et al." in result["summary"]
    assert "PDF: http://arxiv.org/pdf/2101.00001v1" in result["artifacts"][0]["content"]
    assert "Authors: Ann, Bo, Cy, Di" in result["artifacts"][0]["content"]


async def test_punctuation_is_stripped_from_query_words(monkeypatch):
    seen = mock_arxiv(monkeypatch, feed())
    await search_papers('graph "neural" networks: (GNN)? zero-knowledge')
    assert seen["search_query"] == "all:graph AND all:neural AND all:networks AND all:GNN AND all:zero-knowledge"


async def test_no_matches_is_a_normal_result(monkeypatch):
    mock_arxiv(monkeypatch, feed())
    result = await search_papers("xqzvbnmkqq")
    assert result["sources"] == []
    assert result["summary"] == "No matching arXiv papers found."


async def test_arxiv_error_feed_is_a_failure_not_a_paper(monkeypatch):
    mock_arxiv(monkeypatch, ERROR_FEED)
    with pytest.raises(RuntimeError, match="arXiv rejected the query: incorrect id format"):
        await search_papers("1234")


async def test_unreadable_response_and_http_errors_raise(monkeypatch):
    mock_arxiv(monkeypatch, "<not xml")
    with pytest.raises(RuntimeError, match="could not be read"):
        await search_papers("x")

    mock_arxiv(monkeypatch, "", status=503)
    with pytest.raises(httpx.HTTPStatusError):
        await search_papers("x")


@pytest.mark.parametrize("query,limit", [("", 5), ("  ", 5), ('"" ()', 5), ("x", 0), ("x", 11)])
async def test_bad_input_is_rejected(query, limit):
    with pytest.raises(ValueError):
        await search_papers(query, limit)


async def test_wrapper_emits_started_then_completed(monkeypatch):
    mock_arxiv(monkeypatch, feed(entry("SNARKs", "Short.", ["Ed"])))
    events = []
    await run_papers_with_events("snarks", 1, "r", "t", events)
    assert [e["type"] for e in events] == ["tool.started", "tool.completed"]
    assert {e["tool"] for e in events} == {"paper_search"}
