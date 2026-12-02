"""call_gemini: the main model first, the fast fallback on a timeout or overload."""
import asyncio

import pytest
from google.genai import errors as genai_errors

from app import gemini
from app.config import settings


class FakeModels:
    def __init__(self, outcomes):
        self.outcomes = list(outcomes)
        self.models = []

    async def generate_content(self, model, contents, config):
        self.models.append(model)
        outcome = self.outcomes.pop(0)
        if outcome == "hang":
            await asyncio.sleep(10)
        if isinstance(outcome, Exception):
            raise outcome
        return outcome


@pytest.fixture
def fake_client(monkeypatch):
    def install(outcomes):
        models = FakeModels(outcomes)

        class Aio:
            def __init__(self):
                self.models = models

            async def aclose(self):
                pass

        class Client:
            def __init__(self, **kwargs):
                self.aio = Aio()

        monkeypatch.setattr(gemini.genai, "Client", Client)
        monkeypatch.setattr(gemini.asyncio, "sleep", _no_sleep)
        monkeypatch.setattr(settings, "gemini_api_key", "k")
        monkeypatch.setattr(settings, "gemini_model", "main")
        monkeypatch.setattr(settings, "gemini_fallback_model", "fast")
        monkeypatch.setattr(settings, "gemini_timeout_s", 0.05)
        return models

    return install


_real_sleep = asyncio.sleep


async def _no_sleep(seconds):
    await _real_sleep(min(seconds, 0.2))


def api_error(code):
    return genai_errors.APIError(code, {"error": {"message": f"boom {code}", "status": "X"}})


async def test_first_answer_is_returned(fake_client):
    models = fake_client(["ok"])
    assert await gemini.call_gemini("hi") == "ok"
    assert models.models == ["main"]


async def test_timeout_falls_back_to_fast_model(fake_client):
    models = fake_client(["hang", "ok"])
    assert await gemini.call_gemini("hi") == "ok"
    assert models.models == ["main", "fast"]


async def test_overload_falls_back_to_fast_model(fake_client):
    models = fake_client([api_error(503), "ok"])
    assert await gemini.call_gemini("hi") == "ok"
    assert models.models == ["main", "fast"]


async def test_every_attempt_timing_out_gives_a_readable_error(fake_client):
    fake_client(["hang", "hang", "hang"])
    with pytest.raises(gemini.GeminiError, match="did not answer within"):
        await gemini.call_gemini("hi")


async def test_non_retryable_error_is_raised_at_once_with_its_code(fake_client):
    models = fake_client([api_error(400)])
    with pytest.raises(gemini.GeminiError, match=r"HTTP 400\): boom 400"):
        await gemini.call_gemini("hi")
    assert models.models == ["main"]


async def test_same_main_and_fallback_model_retries_that_model(fake_client, monkeypatch):
    models = fake_client(["hang", "ok"])
    monkeypatch.setattr(settings, "gemini_fallback_model", "main")
    assert await gemini.call_gemini("hi") == "ok"
    assert models.models == ["main", "main"]


async def test_missing_key_names_the_file(monkeypatch):
    monkeypatch.setattr(settings, "gemini_api_key", "")
    with pytest.raises(gemini.GeminiError, match="backend/.env"):
        await gemini.call_gemini("hi")


def quota_error(delay):
    return genai_errors.APIError(429, {"error": {"message": "quota", "details": [
        {"@type": "type.googleapis.com/google.rpc.RetryInfo", "retryDelay": delay}]}})


async def test_per_minute_quota_waits_as_long_as_google_asks(fake_client, monkeypatch):
    waits = []

    async def record(seconds):
        waits.append(seconds)

    models = fake_client([quota_error("7s"), "ok"])
    monkeypatch.setattr(gemini.asyncio, "sleep", record)
    assert await gemini.call_gemini("hi") == "ok"
    assert waits == [7.5]
    assert models.models == ["main", "fast"]


async def test_daily_quota_fails_at_once(fake_client):
    models = fake_client([quota_error("23796s")])
    with pytest.raises(gemini.GeminiError, match="HTTP 429"):
        await gemini.call_gemini("hi")
    assert models.models == ["main"]
