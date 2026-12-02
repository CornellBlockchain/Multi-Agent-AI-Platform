"""call_gemini: the shared model-calling convention (shared/README.md#shared-gemini-calling-convention).

Same name and signature as backend/app/gemini.py and the copy in
agents/developer/app.py, so the three can become one shared helper later.
"""
import asyncio
import os

from google import genai
from google.genai import errors as genai_errors
from google.genai import types

# Fast and available on free-tier keys; see backend/app/config.py.
DEFAULT_MODEL = "gemini-flash-lite-latest"
DEFAULT_FALLBACK_MODEL = "gemini-flash-lite-latest"
GEMINI_TIMEOUT_S = float(os.getenv("GEMINI_TIMEOUT_S", "30"))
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


class AgentError(Exception):
    """An agent failure whose message is ours and safe to show Team C."""


def gemini_failure(code: int | None) -> str:
    """A safe, readable reason for a Gemini HTTP error (the body can echo the request)."""
    hint = {
        400: "check the API key and model name",
        403: "the API key is not allowed to use this model",
        404: "unknown model; check GEMINI_MODEL",
        429: "quota exceeded; a free-tier key has low limits, so check the key's plan and billing",
    }.get(code or 0)
    return f"Gemini request failed (HTTP {code}{': ' + hint if hint else ''})"


def gemini_model() -> str:
    # An empty GEMINI_MODEL= line (the old .env.example) means "use the default".
    return os.getenv("GEMINI_MODEL") or DEFAULT_MODEL


def models_to_try() -> list[str]:
    """The main model first; retries use the fallback, which answers in about a second.

    gemini-flash-latest usually answers in 5-15 s but sometimes takes minutes,
    so a retry on the same model rarely helps.
    """
    first = gemini_model()
    fallback = os.getenv("GEMINI_FALLBACK_MODEL") or DEFAULT_FALLBACK_MODEL
    return [first] + [fallback] * GEMINI_RETRIES


async def call_gemini(contents, config=None):
    """Send one generate_content request; a timeout on every attempt raises AgentError."""
    if not os.getenv("GEMINI_API_KEY"):
        raise AgentError("GEMINI_API_KEY is not set in agents/research/.env")
    # v1beta serves the "-latest" model aliases; the SDK's default v1 does not.
    # A client per call is cheap and never outlives the event loop it was made in.
    client = genai.Client(
        api_key=os.environ["GEMINI_API_KEY"],
        http_options=types.HttpOptions(api_version="v1beta"),
    ).aio
    models = models_to_try()
    try:
        for attempt, model in enumerate(models):
            last = attempt == len(models) - 1
            try:
                return await asyncio.wait_for(
                    client.models.generate_content(model=model, contents=contents, config=config),
                    timeout=GEMINI_TIMEOUT_S,
                )
            except TimeoutError:
                if last:
                    raise AgentError(
                        f"Gemini did not answer within {GEMINI_TIMEOUT_S:.0f} s ({len(models)} attempts)"
                    ) from None
                print(f"[retry] {model} timed out, attempt {attempt + 1}", flush=True)
            except genai_errors.APIError as exc:
                wait = retry_wait(exc, attempt) if exc.code in RETRY_CODES else None
                if wait is None or last:
                    raise
                print(f"[retry] {model} HTTP {exc.code}, waiting {wait:.0f} s, attempt {attempt + 1}", flush=True)
                await asyncio.sleep(wait)
    finally:
        await client.aclose()
