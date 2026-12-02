import asyncio
from pathlib import Path

import httpx

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from .config import settings
from .models import CreateRunRequest, CreateRunResponse, Event, RunState
from .store import store
from .workflow import run_workflow

app = FastAPI(title="Multi-Agent Backend")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.dashboard_origin],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Keep references so background tasks are not garbage-collected mid-run.
_background_tasks: set[asyncio.Task] = set()


def _get_run_or_404(run_id: str) -> RunState:
    run = store.get(run_id)
    if run is None:
        raise HTTPException(status_code=404, detail=f"Unknown run: {run_id}")
    return run


async def _agent_setup(client: httpx.AsyncClient, agent: str, url: str) -> dict:
    try:
        response = await client.get(f"{url}/health")
        response.raise_for_status()
        missing = response.json().get("missing", [])
        return {"reachable": True, "missing": [str(m) for m in missing][:10]}
    except (httpx.HTTPError, ValueError, AttributeError):
        return {"reachable": False, "missing": []}


@app.get("/api/health")
async def health() -> dict:
    """The backend is up; `setup` says what each service still needs (names only, never values)."""
    async with httpx.AsyncClient(timeout=2) as client:
        research, developer = await asyncio.gather(
            _agent_setup(client, "research", settings.research_agent_url),
            _agent_setup(client, "developer", settings.developer_agent_url),
        )
    backend = {"reachable": True, "missing": [] if settings.gemini_api_key else ["GEMINI_API_KEY"]}
    return {"status": "ok", "setup": {"backend": backend, "research": research, "developer": developer}}


@app.post("/api/runs", status_code=202, response_model=CreateRunResponse)
async def create_run(body: CreateRunRequest) -> CreateRunResponse:
    run = store.create(body.query)
    task = asyncio.create_task(run_workflow(run.run_id))
    _background_tasks.add(task)
    task.add_done_callback(_background_tasks.discard)
    return CreateRunResponse(run_id=run.run_id)


@app.get("/api/runs/{run_id}", response_model=RunState)
async def get_run(run_id: str) -> RunState:
    return _get_run_or_404(run_id)


@app.post("/internal/runs/{run_id}/events")
async def receive_event(run_id: str, event: Event) -> dict:
    """Agents post each tool event here while they work (context.callback_url)."""
    run = _get_run_or_404(run_id)
    if event.run_id != run_id or event.task_id != run.agents[event.agent].task_id:
        raise HTTPException(status_code=422, detail="Event run_id/task_id do not match this run")
    added = store.add_events(run_id, [event])
    return {"accepted": added == 1}


# The built dashboard (frontend/dist) is served at "/". This must stay after
# every API route: the mount catches whatever the routes above do not match.
if settings.dashboard_dir and Path(settings.dashboard_dir).is_dir():
    app.mount("/", StaticFiles(directory=settings.dashboard_dir, html=True), name="dashboard")
