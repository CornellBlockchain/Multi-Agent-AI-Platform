import asyncio

import httpx

from .agents import call_agent
from .config import settings
from .models import AgentName, AgentResult, AgentTask, RunState, RunStatus
from .planner import make_plan
from .store import store
from .synthesis import synthesize


def _describe(exc: Exception) -> str:
    # Some exceptions (a bare TimeoutError) have no message; never show a blank reason.
    return str(exc) or type(exc).__name__


def _finish(run: RunState, status: RunStatus, error: str | None = None) -> None:
    run.status = status
    run.phase = "done"
    run.error = error
    store.notify(run.run_id)


async def _run_agent(
    client: httpx.AsyncClient, run: RunState, agent: AgentName, instruction: str
) -> AgentResult:
    state = run.agents[agent]
    task = AgentTask(
        run_id=run.run_id,
        task_id=state.task_id,
        instruction=instruction,
        context={"callback_url": f"{settings.callback_base_url}/internal/runs/{run.run_id}/events"},
    )
    result = await call_agent(client, agent, task)
    # No await from here on, so a dashboard poll never sees the merged events
    # without the agent's final status.
    store.add_events(run.run_id, result.events)  # fills gaps from missed callbacks
    store.close_open_tool_calls(
        run.run_id, agent, f"{agent} agent stopped before this tool finished"
    )
    state.status = result.status
    state.result = result
    store.notify(run.run_id)
    return result


async def _workflow(run: RunState) -> None:
    # 1. Planning
    run.status = "running"
    run.phase = "planning"
    store.notify(run.run_id)
    try:
        plan = await make_plan(run.query)
    except Exception as exc:
        _finish(run, "failed", f"Planning failed: {_describe(exc)}")
        return
    run.plan = plan

    # 2. Both agents concurrently
    run.phase = "agents"
    for state in run.agents.values():
        state.status = "running"
    store.notify(run.run_id)
    async with httpx.AsyncClient(timeout=None) as client:
        research, developer = await asyncio.gather(
            _run_agent(client, run, "research", plan.research),
            _run_agent(client, run, "developer", plan.developer),
        )
    results: dict[AgentName, AgentResult] = {"research": research, "developer": developer}
    failed = [name for name, r in results.items() if r.status == "failed"]
    if len(failed) == 2:
        _finish(run, "failed", "Both agents failed; no findings to combine.")
        return

    # 3. Synthesis
    run.phase = "synthesis"
    store.notify(run.run_id)
    try:
        run.final_answer = await synthesize(run.query, plan, results)
    except Exception as exc:
        _finish(
            run, "failed",
            f"Agent findings are available, but the final answer could not be generated: {_describe(exc)}",
        )
        return

    if failed:
        _finish(run, "partial", f"The {failed[0]} agent failed; this answer uses only the other agent's findings.")
    else:
        _finish(run, "completed")


async def run_workflow(run_id: str) -> None:
    """Run one question to a final status. Never raises; always ends with phase "done"."""
    run = store.get(run_id)
    if run is None:
        return
    try:
        await _workflow(run)
    except Exception as exc:  # last-resort guard: a run must never stay "running"
        _finish(run, "failed", f"Unexpected backend error: {exc!r}")
