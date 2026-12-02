"""Wikipedia search with the API mocked: no network."""
import httpx
import pytest

import wikipedia_tool
from wikipedia_tool import run_wikipedia_with_events, search_wikipedia

RealAsyncClient = httpx.AsyncClient
PAGES = {"query": {"search": [
    {"title": "Blockchain", "pageid": 44065971,
     "snippet": 'A <span class="searchmatch">blockchain</span> is a &quot;distributed&quot; ledger'},
    {"title": "Bitcoin", "pageid": 28249265, "snippet": "Bitcoin uses a blockchain"},
]}}


def mock_api(monkeypatch, handler):
    monkeypatch.setattr(wikipedia_tool.httpx, "AsyncClient",
                        lambda *a, **k: RealAsyncClient(transport=httpx.MockTransport(handler), **k))


def respond(monkeypatch, status=200, json=None):
    mock_api(monkeypatch, lambda r: httpx.Response(status, json=json if json is not None else {}))


async def test_returns_pages_with_clean_snippets_and_links(monkeypatch):
    respond(monkeypatch, json=PAGES)
    result = await search_wikipedia("blockchain", 2)

    assert result["message"] == "Found 2 Wikipedia pages."
    assert result["sources"] == [
        {"title": "Blockchain", "url": "https://en.wikipedia.org/?curid=44065971"},
        {"title": "Bitcoin", "url": "https://en.wikipedia.org/?curid=28249265"},
    ]
    assert 'A blockchain is a "distributed" ledger' in result["summary"]  # tags gone, entities decoded
    assert "<span" not in result["summary"]


async def test_query_and_limit_reach_the_api(monkeypatch):
    seen = {}

    def handler(request):
        seen.update(request.url.params)
        return httpx.Response(200, json=PAGES)

    mock_api(monkeypatch, handler)
    await search_wikipedia("  zero knowledge proof  ", 4)
    assert seen["srsearch"] == "zero knowledge proof"
    assert seen["srlimit"] == "4"


async def test_no_matches_is_a_normal_result(monkeypatch):
    respond(monkeypatch, json={"query": {"search": []}})
    result = await search_wikipedia("xqzvbnmkqq")
    assert result["sources"] == []
    assert result["summary"] == "No matching Wikipedia pages found."


async def test_api_error_and_http_error_raise(monkeypatch):
    respond(monkeypatch, json={"error": {"info": "Search request is longer than allowed"}})
    with pytest.raises(RuntimeError, match="longer than allowed"):
        await search_wikipedia("x")

    respond(monkeypatch, status=503)
    with pytest.raises(httpx.HTTPStatusError):
        await search_wikipedia("x")


@pytest.mark.parametrize("query,limit", [("", 3), ("   ", 3), ("x", 0), ("x", 11)])
async def test_bad_input_is_rejected(query, limit):
    with pytest.raises(ValueError):
        await search_wikipedia(query, limit)


async def test_wrapper_emits_started_then_completed(monkeypatch):
    respond(monkeypatch, json=PAGES)
    events = []
    await run_wikipedia_with_events("blockchain", 2, run_id="r", task_id="t", events=events)
    assert [e["type"] for e in events] == ["tool.started", "tool.completed"]
    assert {e["tool"] for e in events} == {"wikipedia"}
    assert events[0]["tool_call_id"] == events[1]["tool_call_id"]
