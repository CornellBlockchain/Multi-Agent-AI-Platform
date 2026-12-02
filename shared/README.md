# Shared Interface

[Project overview](../README.md) · [Research](../agents/research/README.md) · [Developer](../agents/developer/README.md) · [Backend](../backend/README.md) · [Dashboard](../frontend/README.md) · [Sandbox](../sandbox/README.md)

**Status: implemented.** Every service follows the contract below. There is no shared code package: each service builds its own Docker image from its own folder, so each keeps its own small copy of the helpers, with identical names and behavior. Change a contract here first, then in every service that uses it.

## Meeting 1 · Agreements

- [x] Task, result, source, artifact, and event fields (below; `backend/app/models.py` and `frontend/src/types.ts`).
- [x] Agent names: `research` and `developer`.
- [x] One Gemini calling interface: `call_gemini(contents, config=None)` in every Python service.
- [x] Local credentials in each service's git-ignored `.env`, created from `.env.example` by `scripts/setup_env.py`.
- [x] Service addresses and callbacks: the backend sends each agent a `context.callback_url`; no callback authentication (an accepted limit).

## Task and Result Fields

| Payload | Fields | Behavior |
| :--- | :--- | :--- |
| **Agent task** | `run_id`, `task_id`, `instruction`, `context` | `context.callback_url` is where the agent posts live events. Agents don't show it to Gemini. |
| **Agent result** | `run_id`, `task_id`, `agent`, `status`, `summary`, `sources`, `artifacts`, `events`, `error` | Echoes the identifiers. `status` is `completed` or `failed`, and a failure still carries the event log. |
| **Agent state** | `task_id`, `status`, `result` | `result` stays null until the agent finishes. |
| **Source** | `title`, `url` | `url` is null for a local document (course notes, the DuckDB snapshot). |
| **Artifact** | `name`, `content` | Portable text: code, extracted passages, query output, page text. |
| **Plan** | `research`, `developer` | Two self-contained assignments that run concurrently. |
| **Run state** | `run_id`, `query`, `started_at`, `status`, `phase`, `plan`, `agents`, `events`, `final_answer`, `error` | The dashboard's complete view of one question. |

- Identifiers and text fields are strings. The backend creates one `run_id` per question and a separate `task_id` for each agent; agents echo both.
- Agent status: `queued`, `running`, `completed`, `failed`. Run status adds `partial`. Phase: `planning`, `agents`, `synthesis`, `done`.
- `started_at` and event `timestamp` are UTC ISO 8601 strings. `duration_ms` is a nonnegative number.

## HTTP Interfaces

| Owner | Route | Behavior |
| :--- | :--- | :--- |
| Both agents | `GET /health` | `{"status": "ok", "agent": "<name>"}` |
| Both agents | `POST /execute` | Runs the task and returns its final result (HTTP 200 even when the task fails; 422 for a malformed task). |
| Backend | `GET /api/health` | Dashboard connection status. |
| Backend | `POST /api/runs` | `{"query": ...}` → 202 `{"run_id": ...}`; 422 for an empty query. |
| Backend | `GET /api/runs/{run_id}` | Full run state; 404 for an unknown run. The dashboard polls it every second. |
| Backend · internal | `POST /internal/runs/{run_id}/events` | One event from an agent. `{"accepted": true}` if new, `false` if repeated; 422 if the run or task doesn't match. |
| Sandbox · internal | `POST /python`, `POST /cpp` | Runs a program for the developer agent ([sandbox API](../sandbox/README.md#api)). |

## Shared Gemini Calling Convention

`call_gemini(contents, config=None)` returns the Gemini SDK response, so each service can read text, structured JSON or tool calls. Every copy reads the service's `GEMINI_API_KEY` / `GEMINI_MODEL`, uses the v1beta API (which serves `-latest` model aliases), applies `GEMINI_TIMEOUT_S`, and retries 429/500/503 twice with backoff.

| Copy | Used for |
| :--- | :--- |
| `backend/app/gemini.py` | Structured planning (JSON schema) and synthesis |
| `agents/research/gemini.py` | Research tool loop |
| `agents/developer/app.py` | Developer tool loop |

Agents keep automatic function calling off, so every tool call goes through their `run_tool` and produces events.

## Tool Results and Live Activity

Every tool returns `message` (a short public outcome), `summary` (findings from the actual input), `sources`, and `artifacts`.

| Stage | Event type | Example message |
| :--- | :--- | :--- |
| Before the operation | `tool.started` | "Searching Wikipedia" |
| Successful completion | `tool.completed` | "Found 3 pages" |
| Failure or interruption | `tool.failed` | "Wikipedia search failed: the request timed out" |

Each event has `event_id`, `run_id`, `task_id`, `agent`, `tool_call_id`, `tool`, `type`, `timestamp`, and `message`. Terminal events add `duration_ms`, and completions add `result_count`. Every call gets a new `tool_call_id` and exactly one terminal event, and every event gets a distinct `event_id`. Messages never contain keys, raw provider responses or model reasoning.

**Delivery:** each agent's events go into a `LiveEventLog` (`callbacks.py`, identical in both agents), which POSTs every event to `context.callback_url` in the background as it is recorded. The final result carries the same events, so callbacks that were missed are recovered: the backend and dashboard merge both copies by `event_id`. If an agent stops mid-tool, the backend closes that call with a `tool.failed` event.

## Credentials

| Service | Settings |
| :--- | :--- |
| Research | `GEMINI_API_KEY`, `GEMINI_MODEL`, `BRAVE_API_KEY`, `COURSE_NOTES_DIR` |
| Developer | `GEMINI_API_KEY`, `GEMINI_MODEL`, `GITHUB_TOKEN`, `SANDBOX_URL` |
| Backend | `GEMINI_API_KEY`, `GEMINI_MODEL`, agent URLs, `CALLBACK_BASE_URL`, timeouts |
| Sandbox | none, ever: it runs untrusted code |

Teams may use different Gemini keys; separate keys are better, because one question makes up to about 20 Gemini calls. Every build context has a `.dockerignore` that keeps `.env` files out of images. Provider keys never reach the browser.

## Development & Checks

| Service | Checks (no keys needed) |
| :--- | :--- |
| Backend | `cd backend && python -m pytest` |
| Research | `cd agents/research && python -m pytest` |
| Developer | `cd agents/developer && python -m pytest` (`-m live` and `-m prompt` call real services) |
| Sandbox | `docker compose run --rm sandbox python -m pytest` |
| Dashboard | `cd frontend && npm test && npm run build` |
| Everything together | `docker compose up --build`, then `python3 scripts/smoke_run.py` (needs keys) |

`scripts/smoke_run.py` checks a real run end to end: the dashboard is served, the plan has two assignments, tool events arrive while the agents are still working, the agents overlap in time, and the run ends with an answer and sources. Point it at Akash with `--base http://<uri>`.
