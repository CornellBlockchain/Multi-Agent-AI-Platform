import re

from google.genai import types

from .gemini import call_gemini
from .models import AgentName, AgentResult, Plan
from .planner import about_this_system

MAX_ARTIFACT_CHARS = 2000

SYNTHESIS_INSTRUCTIONS = """You combine findings from a research agent and a developer agent into
one clear, practical answer to the user's question.

- Use ONLY the findings provided. Do not invent facts, sources, code, or results.
- Begin with a short **Recommendation** paragraph that directly answers the user's main
  decision or question in two or three sentences.
- Then explain the reasoning in short sections with headings, in the order the user asked.
- When the user compares options, include one compact Markdown comparison table. Introduce
  it with one sentence that cites where its data came from (e.g. "From the GitHub
  snapshot [S6]:"), and never cite inside the cells.
- Quote measured numbers (program output, query results, estimates) exactly as the tools
  printed them, with units, and say in the sentence that they were measured or computed
  in the sandbox.
- Cite sources inline as [S1], [S2], ... using the numbered source list, on claims that come
  from a source. Only use numbers from that list: never write [sandbox] or invent a tag.
- If an agent failed or found nothing, say what is missing and how that limits the answer.
- If the user asks about you or this system (which model, what it can do), answer that part
  from "About this system" below; it needs no citation. Use the findings for the rest.
- End with a short "Next steps" list the user can act on (commands, settings, what to try).
- Use Markdown without LaTeX or $...$ math (write O(log N) and 3.07 GB as plain text).
  Be concise: about 300-500 words plus the table."""


def _format_findings(results: dict[AgentName, AgentResult]) -> str:
    """Findings text for Gemini. Sources are numbered [S1], [S2], ... research first,
    each agent's list de-duplicated by URL (or title for local documents): the same
    order and rule the dashboard uses to number its source list (allSources in
    frontend/src/lib/timeline.ts), so citations point at the right entry."""
    lines: list[str] = []
    n = 0
    for agent, result in results.items():
        lines.append(f"## {agent} agent: {result.status}")
        if result.error:
            lines.append(f"Error: {result.error}")
        if result.summary:
            lines.append(f"Summary:\n{result.summary}")
        seen: set[str] = set()
        for source in result.sources:
            key = source.url if source.url is not None else f"local:{source.title}"
            if key in seen:
                continue
            seen.add(key)
            n += 1
            lines.append(f"[S{n}] {source.title} - {source.url or 'local document'}")
        for artifact in result.artifacts:
            lines.append(f"Artifact '{artifact.name}':\n{artifact.content[:MAX_ARTIFACT_CHARS]}")
        lines.append("")
    return "\n".join(lines)


async def synthesize(
    query: str, plan: Plan, results: dict[AgentName, AgentResult]
) -> str:
    """Ask Gemini for the combined answer. Raises on a Gemini error or empty text."""
    prompt = (
        f"User question: {query}\n\n"
        f"Research assignment: {plan.research}\n"
        f"Developer assignment: {plan.developer}\n\n"
        f"Findings:\n{_format_findings(results)}"
    )
    response = await call_gemini(
        contents=prompt,
        config=types.GenerateContentConfig(
            system_instruction=f"{SYNTHESIS_INSTRUCTIONS}\n\n{about_this_system()}"
        ),
    )
    if not response.text:
        raise ValueError("Gemini returned an empty answer")
    return tidy_answer(response.text)


CELL_CITATION = re.compile(r"\s*\[S\d+(?:\s*[,;]\s*S?\d+)*\]")
# "[sandbox]", "[computed in sandbox]", "[measured in the sandbox]": not sources.
MADE_UP_TAG = re.compile(r"\s*\[[^\]\n]*\bsandbox\b[^\]\n]*\](?!\()", re.IGNORECASE)


def tidy_answer(text: str) -> str:
    """Remove the citation clutter models add despite the instructions.

    A citation in every table cell becomes none (the sentence introducing the
    table carries it), and tags that are not sources ("[sandbox]") go. Code
    blocks are left exactly as written.
    """
    lines, in_code = [], False
    for line in text.split("\n"):
        if line.lstrip().startswith("```"):
            in_code = not in_code
        elif not in_code:
            line = MADE_UP_TAG.sub("", line)
            if line.lstrip().startswith("|"):
                line = CELL_CITATION.sub("", line)
        lines.append(line)
    return "\n".join(lines)
