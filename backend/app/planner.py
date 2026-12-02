from google.genai import types

from .config import settings
from .gemini import call_gemini
from .models import Plan


def about_this_system() -> str:
    """What the planner and the answer writer may say when the user asks about the system itself."""
    return (
        "About this system: a multi-agent platform. Google Gemini "
        f"(model {settings.gemini_model}) plans each question and writes the final answer. "
        "A research agent (web search, Wikipedia, arXiv papers, PDFs, course notes, weather) "
        "and a developer agent (GitHub search and repository reading, web browsing, DuckDB, "
        "sandboxed Python and C++) work on their assignments at the same time, and Gemini "
        "combines their findings into one answer with numbered sources."
    )

PLANNER_INSTRUCTIONS = """You split a user's question into exactly two independent assignments.

- "research": for a research agent that can search the web, Wikipedia, academic papers
  (arXiv) and read their PDFs, the course's lecture notes, and weather. Ask it for
  background, explanations, facts and sources.
- "developer": for a developer agent that can query a DuckDB snapshot of about 1,700
  popular GitHub repositories (stars, forks, license, language, last push), read web pages
  such as documentation and READMEs, run sandboxed Python and C++ programs (benchmarks,
  calculations, estimates), and search and read GitHub repositories. Ask it for executed
  results, numbers, code and repository facts.

Each assignment must be specific and self-contained: the agent will NOT see the original
question or the other assignment. The two must be able to run at the same time.
Put every deliverable the user names into the assignment of the agent whose tools can
produce it, keeping the user's numbers, names and sizes (papers and course notes go to
research; programs, timings, estimates, GitHub comparisons and docs pages go to developer).

If the question is a greeting or asks about this system itself, still give each agent a
useful assignment that helps answer it (for example: research the Gemini model family's
publicly documented capabilities; demonstrate one developer tool with a tiny example).
Never ask an agent to inspect its own environment, configuration, or secrets.
Return JSON only."""


async def make_plan(query: str) -> Plan:
    """Ask Gemini for the two assignments. Raises on a Gemini error, timeout, or bad JSON."""
    response = await call_gemini(
        contents=f"User question: {query}",
        config=types.GenerateContentConfig(
            system_instruction=f"{PLANNER_INSTRUCTIONS}\n\n{about_this_system()}",
            response_mime_type="application/json",
            response_schema=Plan,
        ),
    )
    if not response.text:
        raise ValueError("Gemini returned an empty plan")
    plan = Plan.model_validate_json(response.text)
    if not plan.research.strip() or not plan.developer.strip():
        raise ValueError("Gemini returned a blank assignment")
    return plan
