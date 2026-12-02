"""run_tool: the one way a research tool runs. Tools are stubbed: no network."""
import httpx
import pytest

import registry
from registry import TOOL_DECLARATIONS, TOOLS, run_tool


def new_ctx():
    return {"run_id": "r1", "task_id": "t1", "events": [], "sources": [], "artifacts": []}


RESULT = {"message": "Found 1 page", "summary": "short",
          "sources": [{"title": "Page", "url": "https://page.example"}],
          "artifacts": [{"name": "Passages", "content": "text"}]}


def stub(monkeypatch, name, fn):
    monkeypatch.setitem(TOOLS, name, {**TOOLS[name], "fn": fn})


def test_every_tool_is_declared_to_gemini():
    assert {d.name for d in TOOL_DECLARATIONS} == set(TOOLS)


async def test_success_records_paired_events_and_keeps_findings(monkeypatch):
    async def fake(query, limit=3):
        return RESULT

    stub(monkeypatch, "wikipedia", fake)
    ctx = new_ctx()
    result = await run_tool("wikipedia", {"query": "x"}, ctx)

    assert result["message"] == "Found 1 page"
    started, done = ctx["events"]
    assert (started["type"], done["type"]) == ("tool.started", "tool.completed")
    assert started["tool_call_id"] == done["tool_call_id"]
    assert started["message"] == "Searching Wikipedia"
    assert done["result_count"] == 1 and done["duration_ms"] >= 0
    assert ctx["sources"] == RESULT["sources"]
    assert ctx["artifacts"] == RESULT["artifacts"]


async def test_unknown_tool_gets_started_and_failed_events():
    ctx = new_ctx()
    result = await run_tool("does_not_exist", {}, ctx)
    assert result == {"error": "Unknown tool 'does_not_exist'"}
    assert [e["type"] for e in ctx["events"]] == ["tool.started", "tool.failed"]


@pytest.mark.parametrize("error,expected", [
    (ValueError("The location cannot be empty."), "The location cannot be empty."),
    (httpx.ConnectError("dns"), "could not connect to the service"),
    (httpx.ReadTimeout("slow"), "the request timed out"),
    (KeyError("AIzaSECRET"), "KeyError"),
])
async def test_failures_become_safe_messages(monkeypatch, error, expected):
    async def fake(location):
        raise error

    stub(monkeypatch, "weather", fake)
    ctx = new_ctx()
    result = await run_tool("weather", {"location": "x"}, ctx)

    assert result == {"error": expected}
    failed = ctx["events"][-1]
    assert failed["type"] == "tool.failed"
    assert failed["message"] == f"Weather lookup failed: {expected}"
    assert "AIzaSECRET" not in failed["message"]
    assert ctx["sources"] == []


async def test_http_status_is_reported_without_the_body(monkeypatch):
    async def fake(query, limit=5):
        request = httpx.Request("GET", "https://export.arxiv.org/api/query")
        raise httpx.HTTPStatusError("busy", request=request, response=httpx.Response(503, request=request))

    stub(monkeypatch, "paper_search", fake)
    assert await run_tool("paper_search", {"query": "x"}, new_ctx()) == {
        "error": "the service answered HTTP 503"}


async def test_calls_beyond_the_per_task_limit_are_refused(monkeypatch):
    calls = []

    async def fake(url):
        calls.append(url)
        return RESULT

    stub(monkeypatch, "pdf_extraction", fake)
    ctx = new_ctx()
    for n in range(TOOLS["pdf_extraction"]["limit"]):
        assert "error" not in await run_tool("pdf_extraction", {"url": f"https://a/{n}.pdf"}, ctx)
    events_before = len(ctx["events"])
    refused = await run_tool("pdf_extraction", {"url": "https://a/extra.pdf"}, ctx)
    assert "Limit of 2 pdf_extraction calls" in refused["error"]
    assert len(calls) == 2
    # No tool ran, so the dashboard shows no row for the refused call.
    assert len(ctx["events"]) == events_before


async def test_arguments_are_checked_and_integers_coerced(monkeypatch):
    seen = {}

    async def fake(query, limit=3):
        seen["limit"] = limit
        return RESULT

    stub(monkeypatch, "wikipedia", fake)
    await run_tool("wikipedia", {"query": "x", "limit": 4.0}, new_ctx())
    assert seen["limit"] == 4 and isinstance(seen["limit"], int)

    assert await run_tool("wikipedia", {"query": "x", "lang": "de"}, new_ctx()) == {
        "error": "wikipedia does not take lang"}
    assert await run_tool("wikipedia", {}, new_ctx()) == {"error": "wikipedia needs query"}


async def test_long_text_is_cut_for_gemini_and_the_result(monkeypatch):
    long_result = {**RESULT, "summary": "s" * 50_000,
                   "artifacts": [{"name": "PDF text", "content": "p" * 50_000}]}

    async def fake(url):
        return long_result

    stub(monkeypatch, "pdf_extraction", fake)
    ctx = new_ctx()
    for_gemini = await run_tool("pdf_extraction", {"url": "https://a/b.pdf"}, ctx)

    assert len(for_gemini["summary"]) < registry.MAX_TEXT_FOR_GEMINI + 100
    assert len(for_gemini["artifacts"][0]["content"]) < registry.MAX_TEXT_FOR_GEMINI + 100
    assert len(ctx["artifacts"][0]["content"]) < registry.MAX_ARTIFACT_CHARS + 100
    assert ctx["artifacts"][0]["content"].endswith("characters)")


# --- which tools Gemini is offered -------------------------------------------

def offered(monkeypatch, **env):
    from registry import available_declarations
    for key in ("BRAVE_API_KEY", "COURSE_NOTES_DIR"):
        monkeypatch.delenv(key, raising=False)
    for key, value in env.items():
        monkeypatch.setenv(key, value)
    return {d.name: d for d in available_declarations()}


def test_tools_needing_a_missing_setting_are_not_offered(monkeypatch):
    names = set(offered(monkeypatch))
    assert names == {"wikipedia", "paper_search", "pdf_extraction", "weather"}


def test_brave_is_offered_once_its_key_is_set(monkeypatch):
    assert "brave_search" in offered(monkeypatch, BRAVE_API_KEY="k")


def test_course_notes_description_lists_the_sections(monkeypatch, tmp_path):
    (tmp_path / "db.md").write_text("# Databases\n\n## Indexes and B-Trees\nAn index avoids a full scan.\n")
    tool = offered(monkeypatch, COURSE_NOTES_DIR=str(tmp_path))["course_notes_search"]
    assert "db.md > Indexes and B-Trees" in tool.description


def test_course_notes_without_readable_notes_are_not_offered(monkeypatch, tmp_path):
    assert "course_notes_search" not in offered(monkeypatch, COURSE_NOTES_DIR=str(tmp_path))


async def test_an_arxiv_pdf_is_named_after_the_paper_found_earlier(monkeypatch):
    async def papers(query, limit=5):
        return {"message": "Found 1 papers.", "summary": "s",
                "sources": [{"title": "Efficient and robust ANN search using HNSW graphs",
                             "url": "http://arxiv.org/abs/1603.09320v4"}],
                "artifacts": []}

    async def pdf(url):
        return {"message": "Extracted text from 13 pages.", "summary": "Read 13 pages.",
                "sources": [{"title": "Transaction / Regular Paper Title", "url": url}],
                "artifacts": [{"name": "PDF text: Transaction / Regular Paper Title", "content": "Page 1"}]}

    stub(monkeypatch, "paper_search", papers)
    stub(monkeypatch, "pdf_extraction", pdf)
    ctx = new_ctx()
    await run_tool("paper_search", {"query": "hnsw"}, ctx)
    await run_tool("pdf_extraction", {"url": "https://arxiv.org/pdf/1603.09320v4"}, ctx)

    assert ctx["sources"][-1]["title"] == "PDF: Efficient and robust ANN search using HNSW graphs"
    assert ctx["artifacts"][-1]["name"] == "PDF text: Efficient and robust ANN search using HNSW graphs"


async def test_other_pdfs_keep_their_own_title(monkeypatch):
    async def pdf(url):
        return {"message": "m", "summary": "s", "sources": [{"title": "Lecture 3", "url": url}],
                "artifacts": [{"name": "PDF text: Lecture 3", "content": "Page 1"}]}

    stub(monkeypatch, "pdf_extraction", pdf)
    ctx = new_ctx()
    await run_tool("pdf_extraction", {"url": "https://example.edu/lecture3.pdf"}, ctx)
    assert ctx["sources"][-1]["title"] == "Lecture 3"


async def test_searches_default_to_fewer_results(monkeypatch):
    seen = {}

    async def papers(query, limit=5):
        seen["papers"] = limit
        return RESULT

    async def wiki(query, limit=3):
        seen["wikipedia"] = limit
        return RESULT

    stub(monkeypatch, "paper_search", papers)
    stub(monkeypatch, "wikipedia", wiki)
    ctx = new_ctx()
    await run_tool("paper_search", {"query": "hnsw"}, ctx)
    await run_tool("wikipedia", {"query": "hnsw"}, ctx)
    await run_tool("wikipedia", {"query": "b-tree", "limit": 5}, ctx)  # an explicit limit wins
    assert seen == {"papers": 2, "wikipedia": 5}
