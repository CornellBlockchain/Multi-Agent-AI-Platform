"""The research agent's tools: how Gemini sees them and how the agent runs them.

Each entry wraps one of Team A's tool functions unchanged. run_tool() is the
only way a tool runs during a task. It records one tool.started and exactly
one tool.completed / tool.failed event (events.run_tool_with_events), never
raises, and keeps sources and artifacts for the final result.
"""
import asyncio
import os
import re

import httpx
from google.genai import types

from events import run_tool_with_events
from paper_search_tool import search_papers
from pdf_tool import extract_pdf
from tools.brave import BraveSearchError, brave_search
from tools.course_notes import CourseNotesError, course_notes_search, list_sections
from weather_tool import get_weather
from wikipedia_tool import search_wikipedia


class ToolError(Exception):
    """A tool failure whose message is safe to show."""


MAX_TEXT_FOR_GEMINI = 8_000   # per summary or artifact handed back to Gemini
MAX_ARTIFACT_CHARS = 20_000   # per artifact kept in the final result

# limit: calls allowed per task, so a model that keeps searching moves on.
# defaults: arguments used when Gemini leaves them out (fewer, more relevant results).
TOOLS = {
    "brave_search": {"fn": brave_search, "start": "Searching the web with Brave",
                     "label": "Brave search", "limit": 3},
    "wikipedia": {"fn": search_wikipedia, "start": "Searching Wikipedia",
                  "label": "Wikipedia search", "limit": 3, "defaults": {"limit": 2}},
    "paper_search": {"fn": search_papers, "start": "Searching arXiv",
                     "label": "arXiv search", "limit": 2, "defaults": {"limit": 2}},
    "pdf_extraction": {"fn": extract_pdf, "start": "Downloading and reading PDF",
                       "label": "PDF extraction", "limit": 2},
    "course_notes_search": {"fn": course_notes_search, "start": "Searching course notes",
                            "label": "Course notes search", "limit": 2},
    "weather": {"fn": get_weather, "start": "Checking the weather",
                "label": "Weather lookup", "limit": 2},
}

INTEGER_ARGS = {"limit"}

# Tools that cannot work without a setting. They are not offered to Gemini
# while it is missing: every call would fail and show as a failed tool.
REQUIRES = {"brave_search": "BRAVE_API_KEY", "course_notes_search": "COURSE_NOTES_DIR"}

# Exceptions whose message we wrote ourselves (tool input checks, provider
# errors we translated), so it is safe to pass on to Gemini and Team C.
SAFE_ERRORS = (ToolError, ValueError, RuntimeError, BraveSearchError, CourseNotesError)


def _string(description):
    return {"type": "STRING", "description": description}


def _integer(description):
    return {"type": "INTEGER", "description": description}


TOOL_DECLARATIONS = [
    types.FunctionDeclaration(
        name="brave_search",
        description="Search the web with Brave. Returns page titles, URLs and snippets. "
                    "Use it for current or practical information from the web.",
        parameters={"type": "OBJECT", "properties": {
            "query": _string("Short web search query, e.g. 'pgvector vs FAISS performance'"),
        }, "required": ["query"]},
    ),
    types.FunctionDeclaration(
        name="wikipedia",
        description="Search English Wikipedia. Returns article titles, short snippets and "
                    "links. Use it for definitions and encyclopedic background.",
        parameters={"type": "OBJECT", "properties": {
            "query": _string("Topic or keywords, e.g. 'vector database'"),
            "limit": _integer("How many articles to return, 1-10 (default 2)"),
        }, "required": ["query"]},
    ),
    types.FunctionDeclaration(
        name="paper_search",
        description="Search arXiv for academic papers. Returns titles, authors, abstracts, "
                    "paper links and PDF links (usable with pdf_extraction). Use 2-4 "
                    "distinctive keywords: every word must appear in the paper, so a long "
                    "query finds nothing.",
        parameters={"type": "OBJECT", "properties": {
            "query": _string("Research keywords, e.g. 'approximate nearest neighbor search'"),
            "limit": _integer("How many papers to return, 1-10 (default 2)"),
        }, "required": ["query"]},
    ),
    types.FunctionDeclaration(
        name="pdf_extraction",
        description="Download one public PDF and extract its text with page numbers. Use it "
                    "on a PDF link from paper_search, or a PDF named in the assignment, when "
                    "the abstract is not enough.",
        parameters={"type": "OBJECT", "properties": {
            "url": _string("Full http(s) address of the PDF"),
        }, "required": ["url"]},
    ),
    types.FunctionDeclaration(
        name="course_notes_search",
        description="Search the course's lecture notes (local text and Markdown files). "
                    "Returns matching passages and the document names they come from. "
                    "These sources are local documents without web links.",
        parameters={"type": "OBJECT", "properties": {
            "query": _string("Question or keywords, e.g. 'gradient descent learning rate'"),
        }, "required": ["query"]},
    ),
    types.FunctionDeclaration(
        name="weather",
        description="Current weather for a place (temperature, feels-like, humidity, wind "
                    "and precipitation, with the observation time) from Open-Meteo.",
        parameters={"type": "OBJECT", "properties": {
            "location": _string("City or place name, e.g. 'Ithaca'"),
        }, "required": ["location"]},
    ),
]


PARAMETERS = {d.name: d.parameters for d in TOOL_DECLARATIONS}


def available_declarations() -> list[types.FunctionDeclaration]:
    """The tools Gemini may call right now.

    A tool whose setting is missing is left out, and the course notes tool lists
    the sections it can search, so Gemini knows when the notes are relevant and
    which words will match.
    """
    declarations = []
    for declaration in TOOL_DECLARATIONS:
        setting = REQUIRES.get(declaration.name)
        if setting and not os.getenv(setting):
            continue
        if declaration.name == "course_notes_search":
            sections = list_sections()
            if not sections:
                continue  # configured, but no readable notes: a search would find nothing
            declaration = declaration.model_copy(update={"description": (
                f"{declaration.description} The notes contain only these sections: "
                f"{'; '.join(sections)}. Search with words from these section titles."
            )})
        declarations.append(declaration)
    return declarations


def _check_args(name: str, args: dict) -> None:
    """Reject arguments the tool does not declare, with a reason Gemini can act on."""
    schema = PARAMETERS[name]
    unknown = sorted(set(args) - set(schema.properties or {}))
    missing = [p for p in (schema.required or []) if p not in args]
    if unknown:
        raise ToolError(f"{name} does not take {', '.join(unknown)}")
    if missing:
        raise ToolError(f"{name} needs {', '.join(missing)}")


def safe_message(exc: BaseException) -> str:
    """A short reason for a failed call that never carries keys or raw provider text."""
    if isinstance(exc, asyncio.CancelledError):
        return "the call was cancelled"
    if isinstance(exc, httpx.TimeoutException):
        return "the request timed out"
    if isinstance(exc, httpx.HTTPStatusError):
        return f"the service answered HTTP {exc.response.status_code}"
    if isinstance(exc, httpx.HTTPError):
        return "could not connect to the service"
    if isinstance(exc, SAFE_ERRORS):
        return str(exc) or type(exc).__name__
    return type(exc).__name__


def clip(text: str, limit: int) -> str:
    if len(text) <= limit:
        return text
    return text[:limit] + f"\n... (cut off at {limit} characters)"


def _coerce(args: dict) -> dict:
    """Gemini sometimes sends 3.0 for an INTEGER parameter; the tools want 3."""
    return {
        k: int(v) if k in INTEGER_ARGS and isinstance(v, float) and v.is_integer() else v
        for k, v in args.items()
    }


def _for_gemini(result: dict) -> dict:
    """The tool result Gemini reads, with long text cut short."""
    return {
        "message": result["message"],
        "summary": clip(result["summary"], MAX_TEXT_FOR_GEMINI),
        "sources": result["sources"],
        "artifacts": [{"name": a["name"], "content": clip(a["content"], MAX_TEXT_FOR_GEMINI)}
                      for a in result["artifacts"]],
    }


async def run_tool(name: str, args: dict, ctx: dict) -> dict:
    """Run one tool call. Returns the result for Gemini, or {"error": reason}; never raises."""
    spec = TOOLS.get(name)
    if spec is not None:
        # Refused before any event: no tool runs, so the dashboard shows nothing.
        used = sum(e["type"] == "tool.started" and e["tool"] == name for e in ctx["events"])
        if used >= spec["limit"]:
            return {"error": f"Limit of {spec['limit']} {name} calls reached for this task. "
                             "Use the results you already have."}

    async def call():
        if spec is None:
            raise ToolError(f"Unknown tool '{name}'")
        _check_args(name, args)
        return await spec["fn"](**{**spec.get("defaults", {}), **_coerce(args)})

    label = spec["label"] if spec else name
    try:
        result = await run_tool_with_events(
            name, call, (),
            run_id=ctx["run_id"], task_id=ctx["task_id"], events=ctx["events"],
            start_message=spec["start"] if spec else f"Running {name}",
            done_message=lambda r: r["message"],
            fail_message=lambda exc: f"{label} failed: {safe_message(exc)}",
        )
    except Exception as exc:
        if not isinstance(exc, (*SAFE_ERRORS, httpx.HTTPError)):
            # Only the type travels, so keep the detail here or it is lost.
            print(f"[error] {name}: {type(exc).__name__}: {exc}", flush=True)
        return {"error": safe_message(exc)}

    if name == "pdf_extraction":
        result = _name_pdf_after_paper(result, ctx)
    ctx["sources"].extend(result["sources"])
    ctx["artifacts"].extend(
        {"name": a["name"], "content": clip(a["content"], MAX_ARTIFACT_CHARS)}
        for a in result["artifacts"]
    )
    return _for_gemini(result)


ARXIV_ID = re.compile(r"arxiv\.org/(?:abs|pdf)/([^?#\s]+?)(?:v\d+)?(?:\.pdf)?(?:[?#].*)?$", re.IGNORECASE)


def _name_pdf_after_paper(result: dict, ctx: dict) -> dict:
    """Title an arXiv PDF after the paper paper_search found, not the PDF's own metadata.

    PDF metadata titles are often template leftovers ("Transaction / Regular Paper
    Title"); the arXiv entry already found in this task has the real title.
    """
    if not result["sources"]:
        return result
    match = ARXIV_ID.search(result["sources"][0].get("url") or "")
    if not match:
        return result
    paper = next((s["title"] for s in ctx["sources"]
                  if (m := ARXIV_ID.search(s.get("url") or "")) and m.group(1) == match.group(1)), None)
    if not paper:
        return result
    return {
        **result,
        # "PDF: " first, so it stays distinguishable from the abstract page when cut short.
        "sources": [{**result["sources"][0], "title": f"PDF: {paper}"}, *result["sources"][1:]],
        "artifacts": [{**a, "name": f"PDF text: {paper}"} if a["name"].startswith("PDF text:") else a
                      for a in result["artifacts"]],
    }
