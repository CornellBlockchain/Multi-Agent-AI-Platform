"""LiveEventLog: events reach the backend while the agent works. The backend is
mocked with httpx.MockTransport, so no network is used.

agents/research/test_callbacks.py and agents/developer/test_callbacks.py are
identical, like the callbacks.py files they test."""
import asyncio
import json

import httpx

import callbacks
from callbacks import LiveEventLog, callback_url_from, without_callback

RealAsyncClient = httpx.AsyncClient
URL = "http://backend:8000/internal/runs/run-1/events"


def mock_backend(monkeypatch, handler):
    def factory(*args, **kwargs):
        return RealAsyncClient(transport=httpx.MockTransport(handler), **kwargs)
    monkeypatch.setattr(callbacks.httpx, "AsyncClient", factory)


def ev(n):
    return {"event_id": f"e{n}", "type": "tool.started", "message": f"event {n}"}


def test_each_appended_event_is_posted(monkeypatch):
    received = []

    def handler(request):
        received.append((str(request.url), json.loads(request.content)))
        return httpx.Response(200, json={"accepted": True})

    mock_backend(monkeypatch, handler)

    async def main():
        log = LiveEventLog(URL)
        log.append(ev(1))
        log.append(ev(2))
        await log.drain()
        return log

    log = asyncio.run(main())
    assert list(log) == [ev(1), ev(2)]  # still an ordinary list for the final result
    assert sorted(body["event_id"] for _, body in received) == ["e1", "e2"]
    assert all(url == URL for url, _ in received)


def test_no_callback_url_sends_nothing(monkeypatch):
    def handler(request):
        raise AssertionError("nothing should be sent")

    mock_backend(monkeypatch, handler)

    async def main():
        log = LiveEventLog(None)
        log.append(ev(1))
        await log.drain()
        return log

    assert asyncio.run(main()) == [ev(1)]


def test_unreachable_backend_is_logged_not_raised(monkeypatch, capsys):
    def handler(request):
        raise httpx.ConnectError("refused")

    mock_backend(monkeypatch, handler)

    async def main():
        log = LiveEventLog(URL)
        log.append(ev(1))
        await log.drain()

    asyncio.run(main())
    assert "[callback] could not deliver tool.started: ConnectError" in capsys.readouterr().out


def test_callback_url_comes_from_context_only_if_http():
    assert callback_url_from({"callback_url": URL}) == URL
    assert callback_url_from({"callback_url": "file:///etc/passwd"}) is None
    assert callback_url_from({}) is None
    assert callback_url_from(None) is None
    assert without_callback({"callback_url": URL, "query": "q"}) == {"query": "q"}
    assert without_callback(None) == {}
