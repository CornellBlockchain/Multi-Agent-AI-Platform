"""Weather lookup with Open-Meteo mocked: no network."""
import httpx
import pytest

import weather_tool
from weather_tool import get_weather, run_weather_with_events

RealAsyncClient = httpx.AsyncClient
PLACE = {"results": [{"name": "Ithaca", "admin1": "New York", "country": "United States",
                      "latitude": 42.44, "longitude": -76.5}]}
FORECAST = {
    "current": {"time": "2026-11-25T09:00", "temperature_2m": 38.5, "apparent_temperature": 33.1,
                "relative_humidity_2m": 81, "precipitation": 0.02, "wind_speed_10m": 9.4},
    "current_units": {"temperature_2m": "°F", "apparent_temperature": "°F",
                      "relative_humidity_2m": "%", "precipitation": "inch", "wind_speed_10m": "mp/h"},
}


def mock_open_meteo(monkeypatch, geocoding, forecast=FORECAST, forecast_status=200):
    seen = []

    def handler(request):
        seen.append(request)
        if request.url.host == "geocoding-api.open-meteo.com":
            return httpx.Response(200, json=geocoding)
        return httpx.Response(forecast_status, json=forecast)

    monkeypatch.setattr(weather_tool.httpx, "AsyncClient",
                        lambda *a, **k: RealAsyncClient(transport=httpx.MockTransport(handler), **k))
    return seen


async def test_reports_place_time_units_and_source(monkeypatch):
    seen = mock_open_meteo(monkeypatch, PLACE)
    result = await get_weather("  Ithaca ")

    assert result["message"] == "Got current weather for Ithaca, New York, United States."
    assert "observed 2026-11-25T09:00 local time" in result["summary"]
    assert "Temperature: 38.5°F (feels like 33.1°F)" in result["summary"]
    assert "Wind: 9.4 mp/h" in result["summary"]
    assert result["sources"] == [{"title": "Open-Meteo", "url": "https://open-meteo.com/"}]
    assert seen[0].url.params["name"] == "Ithaca"
    assert seen[1].url.params["latitude"] == "42.44"


async def test_unknown_place_is_a_normal_result(monkeypatch):
    mock_open_meteo(monkeypatch, {})
    result = await get_weather("whakjs")
    assert result["message"] == "No matching location found."
    assert result["sources"] == []


async def test_empty_location_is_rejected():
    with pytest.raises(ValueError):
        await get_weather("   ")


async def test_provider_error_raises(monkeypatch):
    mock_open_meteo(monkeypatch, PLACE, forecast={}, forecast_status=500)
    with pytest.raises(httpx.HTTPStatusError):
        await get_weather("Ithaca")


async def test_wrapper_emits_started_then_failed_on_error(monkeypatch):
    mock_open_meteo(monkeypatch, PLACE, forecast={}, forecast_status=500)
    events = []
    with pytest.raises(httpx.HTTPStatusError):
        await run_weather_with_events("Ithaca", "r", "t", events)
    assert [e["type"] for e in events] == ["tool.started", "tool.failed"]
    assert {e["tool"] for e in events} == {"weather"}
