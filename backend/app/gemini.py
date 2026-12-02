"""call_gemini: the shared model-calling convention (shared/README.md#shared-gemini-calling-convention).

Every Python service has its own copy with this exact name and signature
(agents/developer/app.py, agents/research/gemini.py), so they can be swapped
for one shared helper later without touching callers.
"""
import asyncio

from google import genai
from google.genai import errors as genai_errors
from google.genai import types

from .config import settings

GEMINI_RETRIES = 2  # a slow or overloaded model is common and brief: retry
RETRY_CODES = (429, 500, 503)


MAX_RETRY_WAIT_S = 60  # a per-minute quota clears within this; a daily one does not


def retry_wait(exc: genai_errors.APIError, attempt: int) -> float | None:
    """Seconds to wait before retrying, or None when waiting cannot help.

    A 429 carries Google's RetryInfo (e.g. "7s" for a per-minute quota, hours
    for a daily one); other overload errors back off briefly.
    """
    delay = float(2 ** attempt)
    details = exc.details.get("error", {}).get("details", []) if isinstance(exc.details, dict) else []
    for item in details:
        if isinstance(item, dict) and str(item.get("@type", "")).endswith("RetryInfo"):
            try:
                delay = float(str(item.get("retryDelay", "")).rstrip("s")) + 0.5
            except ValueError:
                pass
    return delay if delay <= MAX_RETRY_WAIT_S else None


class GeminiError(Exception):
    """A Gemini failure with a message that is safe to show on the dashboard."""


def models_to_try() -> list[str]:
    """The main model first; retries use the fallback, which answers in about a second."""
    fallback = settings.gemini_fallback_model
    first = settings.gemini_model
    return [first] + [fallback if fallback != first else first] * GEMINI_RETRIES


async def call_gemini(
    contents, config: types.GenerateContentConfig | None = None
) -> types.GenerateContentResponse:
    """Send one generate_content request. Raises GeminiError with a readable message."""
    if not settings.gemini_api_key:
        raise GeminiError("GEMINI_API_KEY is not set in backend/.env")
    # v1beta serves the "-latest" model aliases; the SDK's default v1 does not.
    # A client per call is cheap and never outlives the event loop it was made in.
    client = genai.Client(
        api_key=settings.gemini_api_key,
        http_options=types.HttpOptions(api_version="v1beta"),
    ).aio
    models = models_to_try()
    try:
        for attempt, model in enumerate(models):
            last = attempt == len(models) - 1
            try:
                return await asyncio.wait_for(
                    client.models.generate_content(model=model, contents=contents, config=config),
                    timeout=settings.gemini_timeout_s,
                )
            except TimeoutError:
                if last:
                    raise GeminiError(
                        f"Gemini did not answer within {settings.gemini_timeout_s:.0f} s "
                        f"({len(models)} attempts)"
                    ) from None
                print(f"[retry] {model} timed out, attempt {attempt + 1}", flush=True)
            except genai_errors.APIError as exc:
                wait = retry_wait(exc, attempt) if exc.code in RETRY_CODES else None
                if wait is None or last:
                    detail = str(exc.message or exc.status or "")[:200]
                    raise GeminiError(f"Gemini request failed (HTTP {exc.code}): {detail}".rstrip(": ")) from None
                print(f"[retry] {model} HTTP {exc.code}, waiting {wait:.0f} s, attempt {attempt + 1}", flush=True)
                await asyncio.sleep(wait)
    finally:
        await client.aclose()
