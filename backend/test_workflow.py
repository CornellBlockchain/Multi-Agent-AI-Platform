"""Orchestration checks (backend/PLAN.md "Review Focus"). Gemini and both agents
are stubbed, so these need no keys, no network and no running agents."""
import asyncio
import time

import httpx
import pytest
from fastapi.testclient import TestClient

from app import agents as agents_module
from app import workflow
from app.main import app
from app.models import AgentResult, AgentTask, Event, Plan, Source, utc_now
from app.store import store
from app.synthesis import _format_findings

PLAN = Plan(research="Find background on X.", developer="Find repositories for X.")


def ok_result(agent, task, **extra):
    return AgentResult(
        run_id=task.run_id, task_id=task.task_id, agent=agent, status="completed",
        summary=f"{agent} findings", sources=[Source(title=f"{agent} source", url=f"https://{agent}.example")],
        **extra,
    )


def failed_result(agent, task, error="boom"):
    return AgentResult(run_id=task.run_id, task_id=task.task_id, agent=agent, status="failed", error=error)


def event(run, agent, type_, tool_call_id="call-1", event_id=None):
    return Event(
        event_id=event_id or f"{agent}-{type_}-{tool_call_id}",
        run_id=run.run_id, task_id=run.agents[agent].task_id, agent=agent,
        tool_call_id=tool_call_id, tool="wikipedia", type=type_, timestamp=utc_now(), message="m",
    )


@pytest.fixture
def stubs(monkeypatch):
    """Planner and synthesis stubs; returns a dict recording synthesis calls."""
    calls = {"synthesize": []}

    async def fake_plan(query):
        return PLAN

    async def fake_synthesize(query, plan, results):
        calls["synthesize"].append(results)
        return "combined answer [S1]"

    monkeypatch.setattr(workflow, "make_plan", fake_plan)
    monkeypatch.setattr(workflow, "synthesize", fake_synthesize)
    return calls


def use_agents(monkeypatch, fake):
    monkeypatch.setattr(workflow, "call_agent", fake)


# --- workflow ----------------------------------------------------------------

async def test_both_agent_calls_are_in_flight_together(monkeypatch, stubs):
    started = set()
    both_started = asyncio.Event()

    async def fake(client, agent, task):
        started.add(agent)
        if len(started) == 2:
            both_started.set()
        # Times out (and fails the run) if the two calls ran one after the other.
        await asyncio.wait_for(both_started.wait(), timeout=2)
        return ok_result(agent, task)

    use_agents(monkeypatch, fake)
    run = store.create("q")
    await workflow.run_workflow(run.run_id)

    assert run.status == "completed", run.error
    assert run.phase == "done"
    assert run.final_answer == "combined answer [S1]"
    assert run.plan == PLAN
    assert {a: s.status for a, s in run.agents.items()} == {"research": "completed", "developer": "completed"}


async def test_tasks_carry_identifiers_and_callback_url(monkeypatch, stubs):
    seen: dict[str, AgentTask] = {}

    async def fake(client, agent, task):
        seen[agent] = task
        return ok_result(agent, task)

    use_agents(monkeypatch, fake)
    run = store.create("q")
    await workflow.run_workflow(run.run_id)

    assert seen["research"].instruction == PLAN.research
    assert seen["developer"].instruction == PLAN.developer
    for agent, task in seen.items():
        assert task.run_id == run.run_id
        assert task.task_id == run.agents[agent].task_id
        assert task.context["callback_url"].endswith(f"/internal/runs/{run.run_id}/events")


async def test_one_agent_failing_gives_partial_and_closes_its_open_calls(monkeypatch, stubs):
    async def fake(client, agent, task):
        if agent == "developer":
            # A start event arrived by callback, then the agent died mid-tool.
            store.add_events(task.run_id, [event(store.get(task.run_id), "developer", "tool.started", "dev-call")])
            return failed_result(agent, task, "developer crashed")
        return ok_result(agent, task, events=[
            event(store.get(task.run_id), "research", "tool.started"),
            event(store.get(task.run_id), "research", "tool.completed"),
        ])

    use_agents(monkeypatch, fake)
    run = store.create("q")
    await workflow.run_workflow(run.run_id)

    assert run.status == "partial"
    assert "developer" in run.error
    assert run.final_answer == "combined answer [S1]"
    assert run.agents["research"].result.summary == "research findings"
    assert run.agents["developer"].result.error == "developer crashed"
    closed = [e for e in run.events if e.tool_call_id == "dev-call" and e.type == "tool.failed"]
    assert len(closed) == 1 and "stopped before this tool finished" in closed[0].message
    # Events returned with the result were merged into the run's log.
    assert {e.type for e in run.events if e.agent == "research"} == {"tool.started", "tool.completed"}


async def test_both_agents_failing_fails_without_synthesis(monkeypatch, stubs):
    async def fake(client, agent, task):
        return failed_result(agent, task)

    use_agents(monkeypatch, fake)
    run = store.create("q")
    await workflow.run_workflow(run.run_id)

    assert run.status == "failed"
    assert run.error == "Both agents failed; no findings to combine."
    assert run.final_answer is None
    assert stubs["synthesize"] == []


async def test_planning_failure_ends_the_run(monkeypatch):
    async def broken_plan(query):
        raise ValueError("bad JSON")

    monkeypatch.setattr(workflow, "make_plan", broken_plan)
    run = store.create("q")
    await workflow.run_workflow(run.run_id)

    assert (run.status, run.phase) == ("failed", "done")
    assert run.error == "Planning failed: bad JSON"
    assert all(s.status == "queued" for s in run.agents.values())


async def test_synthesis_failure_keeps_agent_findings(monkeypatch, stubs):
    async def broken_synthesis(query, plan, results):
        raise TimeoutError()

    async def fake(client, agent, task):
        return ok_result(agent, task)

    use_agents(monkeypatch, fake)
    monkeypatch.setattr(workflow, "synthesize", broken_synthesis)
    run = store.create("q")
    await workflow.run_workflow(run.run_id)

    assert run.status == "failed"
    assert run.error.startswith("Agent findings are available")
    assert run.error.endswith(": TimeoutError")  # never a blank reason
    assert run.agents["research"].result.summary == "research findings"


# --- agent client ------------------------------------------------------------

def client_for(handler):
    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


TASK = AgentTask(run_id="r1", task_id="t1", instruction="x")


async def test_unreachable_agent_is_a_failed_result():
    def refuse(request):
        raise httpx.ConnectError("connection refused")

    async with client_for(refuse) as client:
        result = await agents_module.call_agent(client, "research", TASK)
    assert result.status == "failed"
    assert result.error.startswith("Could not reach research agent")


async def test_agent_http_error_and_bad_identifiers_are_failed_results():
    async with client_for(lambda r: httpx.Response(500)) as client:
        assert (await agents_module.call_agent(client, "developer", TASK)).error == "developer agent returned HTTP 500"

    wrong = {"run_id": "r1", "task_id": "other", "agent": "developer", "status": "completed"}
    async with client_for(lambda r: httpx.Response(200, json=wrong)) as client:
        assert "mismatched" in (await agents_module.call_agent(client, "developer", TASK)).error

    swapped = {"run_id": "r1", "task_id": "t1", "agent": "research", "status": "completed"}
    async with client_for(lambda r: httpx.Response(200, json=swapped)) as client:
        assert "reported itself" in (await agents_module.call_agent(client, "developer", TASK)).error


def test_findings_number_sources_like_the_dashboard():
    task = TASK
    research = ok_result("research", task)
    research.sources = [Source(title="A", url="https://a"), Source(title="A again", url="https://a"),
                        Source(title="notes.md", url=None)]
    developer = ok_result("developer", task)
    text = _format_findings({"research": research, "developer": developer})
    assert "[S1] A - https://a" in text
    assert "[S2] notes.md - local document" in text
    assert "[S3] developer source - https://developer.example" in text
    assert "A again" not in text


# --- routes ------------------------------------------------------------------

client = TestClient(app)


def test_whitespace_query_is_rejected():
    assert client.post("/api/runs", json={"query": "   "}).status_code == 422


def test_unknown_run_is_404():
    assert client.get("/api/runs/nope").status_code == 404
    assert client.post("/internal/runs/nope/events", json={}).status_code in (404, 422)


def test_event_posted_twice_is_stored_once():
    run = store.create("q")
    body = event(run, "research", "tool.started", event_id="e1").model_dump()

    assert client.post(f"/internal/runs/{run.run_id}/events", json=body).json() == {"accepted": True}
    assert client.post(f"/internal/runs/{run.run_id}/events", json=body).json() == {"accepted": False}
    assert len(client.get(f"/api/runs/{run.run_id}").json()["events"]) == 1


def test_event_for_another_task_is_rejected():
    run = store.create("q")
    body = {**event(run, "research", "tool.started").model_dump(), "task_id": "wrong"}
    assert client.post(f"/internal/runs/{run.run_id}/events", json=body).status_code == 422
    assert store.get(run.run_id).events == []


def test_post_returns_202_and_the_workflow_runs_in_the_background(monkeypatch):
    async def broken_plan(query):
        raise ValueError("stub planner")

    monkeypatch.setattr(workflow, "make_plan", broken_plan)
    with TestClient(app) as live:  # one event loop for the block, so the task can run
        response = live.post("/api/runs", json={"query": "How do vector databases work?"})
        assert response.status_code == 202
        run_id = response.json()["run_id"]
        deadline = time.monotonic() + 3
        while live.get(f"/api/runs/{run_id}").json()["phase"] != "done" and time.monotonic() < deadline:
            time.sleep(0.02)
        final = live.get(f"/api/runs/{run_id}").json()
    assert (final["status"], final["error"]) == ("failed", "Planning failed: stub planner")


# --- health: what each service still needs -----------------------------------

def test_health_reports_missing_settings_and_unreachable_agents(monkeypatch):
    from app import main
    from app.config import settings

    def handler(request):
        if request.url.host == "research.test":
            return httpx.Response(200, json={"status": "ok", "missing": ["GEMINI_API_KEY", "BRAVE_API_KEY"]})
        raise httpx.ConnectError("refused")

    real_client = httpx.AsyncClient
    monkeypatch.setattr(main.httpx, "AsyncClient", lambda **kw: real_client(transport=httpx.MockTransport(handler)))
    monkeypatch.setattr(settings, "research_agent_url", "http://research.test")
    monkeypatch.setattr(settings, "developer_agent_url", "http://developer.test")
    monkeypatch.setattr(settings, "gemini_api_key", "")

    body = client.get("/api/health").json()
    assert body["status"] == "ok"
    assert body["setup"] == {
        "backend": {"reachable": True, "missing": ["GEMINI_API_KEY"]},
        "research": {"reachable": True, "missing": ["GEMINI_API_KEY", "BRAVE_API_KEY"]},
        "developer": {"reachable": False, "missing": []},
    }



# --- answer tidying ------------------------------------------------------------

def test_tidy_answer_drops_cell_citations_and_made_up_tags_but_keeps_code():
    from app.synthesis import tidy_answer

    answer = "\n".join([
        "From the snapshot [S7]:",
        "| Name | Stars |",
        "| --- | --- |",
        "| `milvus` [S7] | 46,654 [S7, S8] |",
        "Raw vectors need 2.86 GB [sandbox], timed at 4.2 ms [computed in sandbox].",
        "```sql",
        "SELECT * FROM items ORDER BY embedding <-> '[3,1,2]' LIMIT 5; -- [S7]",
        "```",
    ])
    assert tidy_answer(answer).split("\n") == [
        "From the snapshot [S7]:",
        "| Name | Stars |",
        "| --- | --- |",
        "| `milvus` | 46,654 |",
        "Raw vectors need 2.86 GB, timed at 4.2 ms.",
        "```sql",
        "SELECT * FROM items ORDER BY embedding <-> '[3,1,2]' LIMIT 5; -- [S7]",
        "```",
    ]
