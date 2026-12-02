"""Send each tool event to the backend while the agent is still working.

The backend puts a callback address in every task (context.callback_url). Tools
record events by appending them to one list; when that list is a LiveEventLog,
each appended event is also POSTed there in the background. That is how the
dashboard shows a tool as running before the agent's final result exists
(shared/README.md#tool-results-and-live-activity).

Delivery is best effort: the final result still carries every event, and the
backend merges both copies by event_id.

agents/research/callbacks.py and agents/developer/callbacks.py are identical:
change both together.
"""
import asyncio
from urllib.parse import urlsplit

import httpx

CALLBACK_TIMEOUT_S = 5


def callback_url_from(context) -> str | None:
    """The callback address in a task's context, if it is an http(s) URL."""
    url = context.get("callback_url") if isinstance(context, dict) else None
    if isinstance(url, str) and urlsplit(url).scheme in ("http", "https"):
        return url
    return None


def without_callback(context) -> dict:
    """The task context minus the callback address (Gemini doesn't need it)."""
    if not isinstance(context, dict):
        return {}
    return {k: v for k, v in context.items() if k != "callback_url"}


class LiveEventLog(list):
    """An agent's event list: append() also POSTs the event to callback_url."""

    def __init__(self, callback_url: str | None = None):
        super().__init__()
        self.callback_url = callback_url
        self._pending: set[asyncio.Task] = set()

    def append(self, event: dict) -> None:
        super().append(event)
        if self.callback_url:
            task = asyncio.get_running_loop().create_task(self._post(dict(event)))
            self._pending.add(task)
            task.add_done_callback(self._pending.discard)

    async def _post(self, event: dict) -> None:
        try:
            async with httpx.AsyncClient(timeout=CALLBACK_TIMEOUT_S) as client:
                response = await client.post(self.callback_url, json=event)
            if response.status_code >= 400:
                print(f"[callback] backend answered HTTP {response.status_code} "
                      f"for {event.get('type')}", flush=True)
        except Exception as exc:  # a background send must never crash the agent
            print(f"[callback] could not deliver {event.get('type')}: {type(exc).__name__}", flush=True)

    async def drain(self, timeout: float = 3.0) -> None:
        """Wait briefly for events still in flight, so they reach the backend before the result."""
        if self._pending:
            await asyncio.wait(set(self._pending), timeout=timeout)
