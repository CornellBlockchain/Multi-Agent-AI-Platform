import asyncio

import httpx
from pydantic import ValidationError

from .config import settings
from .models import AgentName, AgentResult, AgentTask


def _agent_url(agent: AgentName) -> str:
    return {
        "research": settings.research_agent_url,
        "developer": settings.developer_agent_url,
    }[agent]


def _failed(agent: AgentName, task: AgentTask, message: str) -> AgentResult:
    return AgentResult(
        run_id=task.run_id, task_id=task.task_id, agent=agent, status="failed", error=message
    )


async def call_agent(
    client: httpx.AsyncClient, agent: AgentName, task: AgentTask
) -> AgentResult:
    """POST the task to the agent's /execute. Never raises: every failure is a failed result."""
    url = f"{_agent_url(agent)}/execute"
    try:
        response = await asyncio.wait_for(
            client.post(url, json=task.model_dump()), timeout=settings.agent_timeout_s
        )
        response.raise_for_status()
        result = AgentResult.model_validate(response.json())
    except TimeoutError:
        return _failed(agent, task, f"{agent} agent timed out after {settings.agent_timeout_s:.0f}s")
    except httpx.HTTPStatusError as exc:
        return _failed(agent, task, f"{agent} agent returned HTTP {exc.response.status_code}")
    except httpx.HTTPError as exc:
        return _failed(agent, task, f"Could not reach {agent} agent: {exc!r}")
    except (ValidationError, ValueError) as exc:
        return _failed(agent, task, f"{agent} agent returned an invalid result: {exc}")

    if result.run_id != task.run_id or result.task_id != task.task_id:
        return _failed(agent, task, f"{agent} agent returned mismatched run/task identifiers")
    if result.agent != agent:
        return _failed(agent, task, f"{agent} agent reported itself as '{result.agent}'")
    return result
