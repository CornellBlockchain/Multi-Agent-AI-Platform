"""Contract checks for the Research Agent API.

Gemini is stubbed with a script of replies and Brave responses are mocked, so
these need no network and no keys. They cover what Team C depends on: echoed
identifiers, the started-before-terminal event rule, structured failures, and
live events sent to the backend's callback URL.
"""
import asyncio
import json
from types import SimpleNamespace

import httpx
import pytest
from fastapi.testclient import TestClient
from google.genai import errors as genai_errors
from google.genai import types

import app as service
import callbacks
from tools import brave

RealAsyncClient = httpx.AsyncClient
REAL_CALL_GEMINI = service.call_gemini
client = TestClient(service.app)

SAMPLE = {"web": {"results": [
    {"title": "One", "url": "https://one.example", "description": "first snippet"},
    {"title": "Two", "url": "https://two.example", "description": "second snippet"},
]}}
TASK = {"run_id": "run-42", "task_id": "task-7", "instruction": "What is blockchain?"}
FIELDS = {"run_id", "task_id", "agent", "status", "summary", "sources", "artifacts", "events", "error"}
CALLBACK = "http://backend:8000/internal/runs/run-42/events"


def text_reply(text):
    return SimpleNamespace(function_calls=None, text=text, candidates=[])


def tool_reply(name, args):
    call = types.FunctionCall(name=name, args=args)
    content = types.Content(role="model", parts=[types.Part(function_call=call)])
    return SimpleNamespace(function_calls=[call], text=None, candidates=[SimpleNamespace(content=content)])


def stub_gemini(monkeypatch, replies):
    """Replace call_gemini with a script of replies; record what it was sent."""
    script = iter(replies)
    seen = []

    async def fake_call_gemini(contents, config=None):
        seen.append(list(contents))
        reply = next(script)
        if isinstance(reply, BaseException):
            raise reply
        return reply

    monkeypatch.setattr(service, "call_gemini", fake_call_gemini)
    return seen


@pytest.fixture(autouse=True)
def default_gemini(monkeypatch):
    """By default Gemini searches Brave once, then summarises."""
    return stub_gemini(monkeypatch, [
        tool_reply("brave_search", {"query": "blockchain basics"}),
        text_reply("Blockchain is a shared, append-only ledger [One]."),
    ])


@pytest.fixture(autouse=True)
def fake_key(monkeypatch):
    monkeypatch.setenv("BRAVE_API_KEY", "test-key")


def mock_brave(monkeypatch, handler):
    def factory(*args, **kwargs):
        return RealAsyncClient(transport=httpx.MockTransport(handler), **kwargs)
    monkeypatch.setattr(brave.httpx, "AsyncClient", factory)


def respond(monkeypatch, status=200, json=None):
    mock_brave(monkeypatch, lambda r: httpx.Response(status, json=json if json is not None else {}))


def test_health(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "x")
    monkeypatch.setenv("BRAVE_API_KEY", "x")
    monkeypatch.setenv("COURSE_NOTES_DIR", "x")
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "agent": "research", "missing": []}


def test_health_names_missing_settings_without_values(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "x")
    monkeypatch.setenv("BRAVE_API_KEY", "x")
    monkeypatch.setenv("COURSE_NOTES_DIR", "x")
    monkeypatch.delenv("GEMINI_API_KEY")
    body = client.get("/health").json()
    assert body["missing"] == ["GEMINI_API_KEY"]
    assert "x" not in str(body)


def test_execute_returns_findings_and_echoes_identifiers(monkeypatch):
    respond(monkeypatch, json=SAMPLE)
    response = client.post("/execute", json=TASK)
    assert response.status_code == 200
    body = response.json()
    assert set(body) == FIELDS
    assert (body["run_id"], body["task_id"], body["agent"]) == ("run-42", "task-7", "research")
    assert body["status"] == "completed"
    assert body["error"] is None
    assert body["summary"] == "Blockchain is a shared, append-only ledger [One]."
    assert body["sources"] == [
        {"title": "One", "url": "https://one.example"},
        {"title": "Two", "url": "https://two.example"},
    ]
    assert "first snippet" in body["artifacts"][0]["content"]


def test_gemini_chooses_the_search_query(monkeypatch):
    seen = {}

    def handler(request):
        seen["q"] = request.url.params["q"]
        return httpx.Response(200, json=SAMPLE)

    mock_brave(monkeypatch, handler)
    client.post("/execute", json=TASK)
    assert seen["q"] == "blockchain basics"


def test_every_started_call_gets_one_terminal_event(monkeypatch):
    respond(monkeypatch, json=SAMPLE)
    events = client.post("/execute", json=TASK).json()["events"]
    assert [e["type"] for e in events] == ["tool.started", "tool.completed"]
    assert events[0]["tool_call_id"] == events[1]["tool_call_id"]
    assert events[1]["result_count"] == 2
    assert all(e["run_id"] == "run-42" and e["task_id"] == "task-7" for e in events)
    assert all(e["agent"] == "research" and e["tool"] == "brave_search" for e in events)


def test_tool_result_is_sent_back_to_gemini(monkeypatch, default_gemini):
    respond(monkeypatch, json=SAMPLE)
    client.post("/execute", json=TASK)
    response_part = default_gemini[1][-1].parts[0].function_response
    assert response_part.name == "brave_search"
    assert response_part.response["message"] == "Found 2 web results"


def test_empty_search_is_completed(monkeypatch):
    respond(monkeypatch, json={})
    body = client.post("/execute", json=TASK).json()
    assert body["status"] == "completed"
    assert body["sources"] == [] and body["artifacts"] == []


@pytest.mark.parametrize("status,text", [(401, "invalid"), (429, "rate limit"), (500, "server error")])
def test_provider_failure_is_a_failed_result(monkeypatch, status, text):
    respond(monkeypatch, status=status)
    response = client.post("/execute", json=TASK)
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "failed"
    assert text in body["error"]
    assert body["sources"] == [] and body["artifacts"] == []
    assert [e["type"] for e in body["events"]] == ["tool.started", "tool.failed"]
    assert "test-key" not in response.text


def test_missing_brave_key_is_a_failed_result(monkeypatch):
    monkeypatch.delenv("BRAVE_API_KEY")
    body = client.post("/execute", json=TASK).json()
    assert body["status"] == "failed"
    assert "BRAVE_API_KEY" in body["error"]
    assert [e["type"] for e in body["events"]] == ["tool.started", "tool.failed"]


def test_missing_gemini_key_is_reported(monkeypatch):
    monkeypatch.setattr(service, "call_gemini", REAL_CALL_GEMINI)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    body = client.post("/execute", json=TASK).json()
    assert body["status"] == "failed"
    assert body["error"] == "GEMINI_API_KEY is not set in agents/research/.env"


def test_gemini_api_error_shows_only_the_status(monkeypatch, capsys):
    error = genai_errors.ClientError(400, {"error": {"message": "API key AIzaSECRET not valid"}})
    stub_gemini(monkeypatch, [error])
    body = client.post("/execute", json=TASK).json()
    assert body["status"] == "failed"
    assert body["error"] == "Gemini request failed (HTTP 400: check the API key and model name)"
    assert "AIzaSECRET" not in json.dumps(body)
    assert "AIzaSECRET" in capsys.readouterr().out  # kept in the log for debugging


def test_unexpected_failure_hides_detail(monkeypatch, capsys):
    stub_gemini(monkeypatch, [RuntimeError("boom with secret")])
    body = client.post("/execute", json=TASK).json()
    assert body["status"] == "failed"
    assert body["error"] == "RuntimeError"
    assert "secret" not in body["summary"]


def test_unknown_tool_from_gemini_does_not_crash(monkeypatch):
    stub_gemini(monkeypatch, [tool_reply("does_not_exist", {}), text_reply("I could not use that tool.")])
    body = client.post("/execute", json=TASK).json()
    assert [e["type"] for e in body["events"]] == ["tool.started", "tool.failed"]
    assert body["status"] == "failed"
    assert "Unknown tool" in body["error"]


def test_answer_without_tools_is_completed(monkeypatch):
    stub_gemini(monkeypatch, [text_reply("Nothing to search for.")])
    body = client.post("/execute", json=TASK).json()
    assert body["status"] == "completed"
    assert body["events"] == []


def test_last_turn_forces_an_answer(monkeypatch):
    respond(monkeypatch, json=SAMPLE)
    configs = []
    replies = iter([tool_reply("wikipedia", {"query": "x"})] * (service.MAX_TURNS - 1)
                   + [text_reply("Summary from what I found.")])

    async def fake_call_gemini(contents, config=None):
        configs.append(config)
        return next(replies)

    async def fake_wikipedia(query, limit=3):
        return {"message": "Found 1", "summary": "s", "sources": [{"title": "W", "url": "https://w"}],
                "artifacts": []}

    monkeypatch.setattr(service, "call_gemini", fake_call_gemini)
    import registry
    monkeypatch.setitem(registry.TOOLS, "wikipedia", {**registry.TOOLS["wikipedia"], "fn": fake_wikipedia})
    body = client.post("/execute", json=TASK).json()

    assert body["status"] == "completed"  # the per-task limit stopped some calls, others worked
    assert body["summary"] == "Summary from what I found."
    assert configs[-1].tool_config.function_calling_config.mode == "NONE"
    assert len(body["sources"]) == 1  # the same page from repeated searches is listed once


def test_gemini_timeout_is_a_failed_result(monkeypatch):
    stub_gemini(monkeypatch, [asyncio.TimeoutError()])
    body = client.post("/execute", json=TASK).json()
    assert body["status"] == "failed"


@pytest.mark.parametrize("payload", [
    {"task_id": "t", "instruction": "q"},
    {"run_id": "r", "instruction": "q"},
    {"run_id": "r", "task_id": "t"},
    {**TASK, "instruction": ""},
    {**TASK, "instruction": "   "},
    {**TASK, "run_id": ""},
    {**TASK, "task_id": 123},
])
def test_invalid_requests(payload):
    assert client.post("/execute", json=payload).status_code == 422


# --- live events (callbacks.py) ------------------------------------------------

def one_network(monkeypatch, brave_json=SAMPLE):
    """Brave and the callbacks share httpx.AsyncClient, so mock both in one place:
    Brave answers with brave_json, and every callback POST is recorded."""
    posted = []

    def handler(request):
        if request.url.host == "api.search.brave.com":
            return httpx.Response(200, json=brave_json)
        posted.append((str(request.url), json.loads(request.content)))
        return httpx.Response(200, json={"accepted": True})

    monkeypatch.setattr(callbacks.httpx, "AsyncClient",
                        lambda *a, **k: RealAsyncClient(transport=httpx.MockTransport(handler), **k))
    return posted


def test_events_are_posted_to_the_callback_url(monkeypatch):
    posted = one_network(monkeypatch)
    body = client.post("/execute", json={**TASK, "context": {"callback_url": CALLBACK}}).json()

    assert body["status"] == "completed"
    assert {url for url, _ in posted} == {CALLBACK}
    # Every event in the final result was also delivered live, unchanged.
    assert sorted(e["event_id"] for _, e in posted) == sorted(e["event_id"] for e in body["events"])
    assert {e["type"] for _, e in posted} == {"tool.started", "tool.completed"}


def test_no_callback_url_posts_nothing(monkeypatch):
    posted = one_network(monkeypatch)
    assert client.post("/execute", json=TASK).json()["status"] == "completed"
    assert posted == []


def test_gemini_never_sees_the_callback_url(monkeypatch, default_gemini):
    one_network(monkeypatch)
    client.post("/execute", json={**TASK, "context": {"callback_url": CALLBACK, "note": "from the coordinator"}})
    first_prompt = default_gemini[0][0].parts[0].text
    assert "callback" not in first_prompt
    assert "from the coordinator" in first_prompt
