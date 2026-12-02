"""call_gemini: the main model first, then the fast fallback after a timeout or overload."""
import asyncio

import pytest
from google.genai import errors as genai_errors

import app as mod

# This service's tests run without pytest-asyncio.
pytestmark = pytest.mark.anyio


@pytest.fixture
def anyio_backend():
    return "asyncio"


def install(monkeypatch, outcomes):
    calls = []
    outcomes = list(outcomes)

    class Models:
        async def generate_content(self, model, contents, config):
            calls.append(model)
            outcome = outcomes.pop(0)
            if outcome == "hang":
                await asyncio.sleep(10)
            if isinstance(outcome, Exception):
                raise outcome
            return outcome

    class Aio:
        models = Models()

        async def aclose(self):
            pass

    class Client:
        def __init__(self, **kwargs):
            self.aio = Aio()

    real_sleep = asyncio.sleep
    monkeypatch.setattr(mod.genai, "Client", Client)
    monkeypatch.setattr(mod.asyncio, "sleep", lambda s: real_sleep(min(s, 0.2)))
    monkeypatch.setattr(mod, "GEMINI_TIMEOUT_S", 0.05)
    monkeypatch.setenv("GEMINI_API_KEY", "k")
    monkeypatch.setenv("GEMINI_MODEL", "main")
    monkeypatch.setenv("GEMINI_FALLBACK_MODEL", "fast")
    return calls


async def test_timeout_falls_back_to_fast_model(monkeypatch):
    calls = install(monkeypatch, ["hang", "ok"])
    assert await mod.call_gemini("hi") == "ok"
    assert calls == ["main", "fast"]


async def test_quota_error_falls_back_to_fast_model(monkeypatch):
    calls = install(monkeypatch, [genai_errors.APIError(429, {"error": {"message": "quota"}}), "ok"])
    assert await mod.call_gemini("hi") == "ok"
    assert calls == ["main", "fast"]


async def test_every_attempt_timing_out_is_a_readable_agent_error(monkeypatch):
    install(monkeypatch, ["hang", "hang", "hang"])
    with pytest.raises(mod.AgentError, match="did not answer within"):
        await mod.call_gemini("hi")


async def test_bad_request_is_not_retried(monkeypatch):
    calls = install(monkeypatch, [genai_errors.APIError(400, {"error": {"message": "bad"}})])
    with pytest.raises(genai_errors.APIError):
        await mod.call_gemini("hi")
    assert calls == ["main"]


def quota_error(delay):
    return genai_errors.APIError(429, {"error": {"message": "quota", "details": [
        {"@type": "type.googleapis.com/google.rpc.RetryInfo", "retryDelay": delay}]}})


async def test_per_minute_quota_waits_as_long_as_google_asks(monkeypatch):
    calls = install(monkeypatch, [quota_error("7s"), "ok"])
    waits = []

    async def record(seconds):
        waits.append(seconds)

    monkeypatch.setattr(mod.asyncio, "sleep", record)
    assert await mod.call_gemini("hi") == "ok"
    assert waits == [7.5]
    assert calls == ["main", "fast"]


async def test_daily_quota_fails_at_once(monkeypatch):
    calls = install(monkeypatch, [quota_error("23796s")])
    with pytest.raises(genai_errors.APIError):
        await mod.call_gemini("hi")
    assert calls == ["main"]
