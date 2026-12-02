import asyncio
import uuid

from .models import AgentName, AgentState, Event, RunState, utc_now


class RunStore:
    """In-memory run history. Only valid with ONE Uvicorn worker."""

    def __init__(self) -> None:
        self._runs: dict[str, RunState] = {}
        self._seen_events: dict[str, set[str]] = {}
        self._changed: dict[str, asyncio.Event] = {}

    def create(self, query: str) -> RunState:
        run_id = uuid.uuid4().hex
        run = RunState(
            run_id=run_id,
            query=query,
            started_at=utc_now(),
            agents={
                "research": AgentState(task_id=uuid.uuid4().hex),
                "developer": AgentState(task_id=uuid.uuid4().hex),
            },
        )
        self._runs[run_id] = run
        self._seen_events[run_id] = set()
        self._changed[run_id] = asyncio.Event()
        return run

    def get(self, run_id: str) -> RunState | None:
        return self._runs.get(run_id)

    def changed(self, run_id: str) -> asyncio.Event:
        """The Event that will be set on the next change to this run."""
        return self._changed[run_id]

    def notify(self, run_id: str) -> None:
        # Wake everyone waiting on the current Event, then swap in a fresh one
        # so later waiters block until the *next* change.
        self._changed[run_id].set()
        self._changed[run_id] = asyncio.Event()

    def add_events(self, run_id: str, events: list[Event]) -> int:
        """Attach events to the run. Returns how many were new.

        Silently skips repeated event IDs and events whose run_id/task_id don't
        belong to this run, so callbacks and the final result's copy can both
        be merged safely.
        """
        run = self._runs[run_id]
        seen = self._seen_events[run_id]
        task_ids = {state.task_id for state in run.agents.values()}
        added = 0
        for event in events:
            if event.event_id in seen:
                continue
            if event.run_id != run_id or event.task_id not in task_ids:
                continue
            seen.add(event.event_id)
            run.events.append(event)
            added += 1
        if added:
            run.events.sort(key=lambda e: e.timestamp)
            self.notify(run_id)
        return added

    def close_open_tool_calls(self, run_id: str, agent: AgentName, message: str) -> None:
        """Give every started-but-unfinished tool call of this agent a tool.failed event."""
        run = self._runs[run_id]
        task_id = run.agents[agent].task_id
        mine = [e for e in run.events if e.task_id == task_id]
        finished = {e.tool_call_id for e in mine if e.type != "tool.started"}
        synthetic = [
            Event(
                event_id=uuid.uuid4().hex,
                run_id=run_id,
                task_id=task_id,
                agent=agent,
                tool_call_id=e.tool_call_id,
                tool=e.tool,
                type="tool.failed",
                timestamp=utc_now(),
                message=message,
            )
            for e in mine
            if e.type == "tool.started" and e.tool_call_id not in finished
        ]
        self.add_events(run_id, synthetic)


store = RunStore()
