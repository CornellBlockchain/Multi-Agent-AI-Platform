# Team A · Research Agent

[Project overview](../../README.md) · [Shared interface](../../shared/README.md)

**Status: implemented.** Gemini reads the backend's assignment, chooses among six research tools, and writes a summary grounded in what they returned. Every tool call is reported to the backend live and again in the final result.

## How It Works

| File | Role |
| :--- | :--- |
| `app.py` | `GET /health`, `POST /execute`; the Gemini tool loop (8 turns, 100 s budget, last turn forced to answer) |
| `registry.py` | The six tools as Gemini sees them (`TOOL_DECLARATIONS`), and `run_tool`, the only way a tool runs |
| `events.py` | `run_tool_with_events` (one `tool.started`, exactly one `tool.completed`/`tool.failed`) and `create_tool_event` |
| `callbacks.py` | `LiveEventLog`: each recorded event is also POSTed to the task's `context.callback_url` |
| `gemini.py` | `call_gemini`, the shared calling convention (retries on 429/500/503) |

`run_tool` never raises. A failure goes back to Gemini as `{"error": <reason>}` so it can try something else. Our own error messages pass through; other errors show only their type or HTTP status, never a key or a provider's raw response. It also checks arguments against the declarations, enforces per-task call limits, and caps the text sent to Gemini (8,000 characters) and kept in artifacts (20,000).

The result is `failed` when every tool call failed, or when Gemini or the budget fails. It is `completed` otherwise, including searches that found nothing.

## Tools

| Tool (event name) | Function | Input | Returns |
| :--- | :--- | :--- | :--- |
| `brave_search` | `tools/brave.py` | query | titles, URLs, snippets (needs `BRAVE_API_KEY`) |
| `wikipedia` | `wikipedia_tool.search_wikipedia` | query, limit | article titles, snippets, links |
| `paper_search` | `paper_search_tool.search_papers` | keywords, limit | arXiv titles, authors, abstracts, paper and PDF links |
| `pdf_extraction` | `pdf_tool.extract_pdf` | PDF URL | text with page references, the PDF's title |
| `course_notes_search` | `tools/course_notes.py` | question or keywords | matching passages with document names (`url: null`) |
| `weather` | `weather_tool.get_weather` | location | place, observation time, values with units (Open-Meteo) |

**PDF safety:** Gemini chooses the URL, so `extract_pdf` refuses private and local addresses (the backend, the sandbox, a cloud metadata address), checking again after every redirect. Downloads stop at 20 MB and at most 60 pages are read; non-PDFs, damaged files and password-protected PDFs are refused with a clear message.

## Course Notes Search

`tools/course_notes.py` searches local `.txt`, `.md` and `.markdown` files (recursively) for passages matching a question. PDFs are not supported. Real notes are not stored in this repository.

- **Docker:** `docker compose` points `COURSE_NOTES_DIR` at the bundled synthetic demo notes (`course_notes_demo/`). To search your own notes, add `volumes: ["/path/to/notes:/course-notes:ro"]` to the research service and set `COURSE_NOTES_DIR: /course-notes`.
- **Local run:** set `COURSE_NOTES_DIR=/Users/you/course-notes` in `agents/research/.env`.

**Ranking:** notes are split into passages (paragraphs, tagged with their Markdown heading). Query words (minus stop words) are scored per passage by frequency weighted by rarity (IDF), with a small bonus for words in the heading or file name. Passages scoring 0 are dropped. Of the rest, only passages scoring at least 25% of the best passage (`MIN_RELATIVE_SCORE = 0.25`) are kept, up to 5 (`MAX_RESULTS`).

**Sources:** local documents are listed by relative file name with `url: null`, so no web link is invented. Only files inside `COURSE_NOTES_DIR` are read. Do not commit course materials unless the team has confirmed they may be shared.

## Run and Test

```bash
cd agents/research
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env              # GEMINI_API_KEY, BRAVE_API_KEY, COURSE_NOTES_DIR
uvicorn app:app --reload --port 8001
python -m pytest                  # 139 tests: Gemini and providers are mocked, no keys needed
python check_course_notes_demo.py # course-notes check against the bundled demo notes
```

Each tool file still runs on its own for a manual check, for example `python wikipedia_tool.py` or `python pdf_tool.py`.

| Setting | Purpose |
| :--- | :--- |
| `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL` | Gemini access (default and fallback model `gemini-flash-lite-latest`) |
| `BRAVE_API_KEY` | Brave search; without it that one tool fails and the others still work |
| `COURSE_NOTES_DIR` | Folder of notes for `course_notes_search` |
| `AGENT_BUDGET_S`, `GEMINI_TIMEOUT_S` | Time limits (100 s per task, 30 s per Gemini call) |

## Finish Checklist

- [x] All six tools retrieve or compute actual results from their inputs (checked live against Wikipedia, arXiv, Open-Meteo and a real arXiv PDF).
- [x] Different queries return relevant results rather than fixed output.
- [x] Gemini can choose completed tools and cite the evidence it receives.
- [x] Results follow the agreed contract and preserve assigned identifiers.
- [x] Start events occur before tool completion; failures have clear terminal messages.
- [x] Empty searches, missing credentials, provider errors, and invalid PDFs are checked independently (`test_*.py`).
- [x] The containerized agent returns findings and live events to Team C (`scripts/smoke_run.py`).

## Four-Meeting Milestones

| Meeting | Team A's work |
| :--- | :--- |
| **1 · Foundations** | Agree interfaces; build the agent loop, Brave, and Wikipedia; configure credentials locally. |
| **2 · Development** | Complete papers, PDFs, notes, and weather; check tools and event payloads independently. |
| **3 · Integration** | Connect to Team C in Docker; verify sources, errors, and live activity on Akash. |
| **4 · Presentation** | Explain the research pipeline and show its contribution to the combined answer. |
