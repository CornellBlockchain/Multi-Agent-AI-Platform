# Team C · Backend & Integration

[Project overview](../README.md) · [Shared interface](../shared/README.md) · [Dashboard](../frontend/README.md) · [Akash](../deploy/README.md)

**Status: implemented.** The FastAPI coordinator plans each question, calls both agents concurrently, collects their live tool events, synthesizes the answer, and serves the built dashboard. [PLAN.md](PLAN.md) holds the original task plan. Tasks 1–5 and 7 are done; Task 6 (an SSE stream) was skipped because the dashboard polls.

## How a Question Runs

```mermaid
sequenceDiagram
    participant UI as Dashboard
    participant B as Backend
    participant G as Gemini
    participant R as Research agent
    participant D as Developer agent
    UI->>B: POST /api/runs {query}
    B-->>UI: 202 {run_id}
    B->>G: plan (JSON: research, developer)
    par both at once
        B->>R: POST /execute {run_id, task_id, instruction, context.callback_url}
        R-->>B: POST /internal/runs/{id}/events (each tool event, live)
        R-->>B: final AgentResult
    and
        B->>D: POST /execute
        D-->>B: live events, then final AgentResult
    end
    B->>G: synthesize (findings, numbered sources)
    loop every second
        UI->>B: GET /api/runs/{run_id}
    end
```

| File | Role |
| :--- | :--- |
| `app/main.py` | Routes; starts the workflow in the background; serves the dashboard at `/` when `DASHBOARD_DIR` is set |
| `app/workflow.py` | `run_workflow`: plan → both agents via `asyncio.gather` → synthesis. Never raises and always ends with `phase: done` |
| `app/planner.py` / `app/synthesis.py` | Gemini prompts. The planner returns schema-checked JSON; synthesis cites sources as `[S1]`, `[S2]`… |
| `app/agents.py` | `call_agent`: one agent request with a timeout. Every failure becomes a `failed` result |
| `app/store.py` | In-memory runs. Events are de-duplicated by `event_id`, and a stopped agent's open tool calls are closed |
| `app/gemini.py` | `call_gemini`, the shared calling convention: retries on 429/500/503, v1beta API |

## Run the Backend

With the whole stack: `docker compose up --build` from the repository root (see the [Quick Start](../README.md#quick-start)). On its own:

```bash
cd backend
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # fill in GEMINI_API_KEY
uvicorn app.main:app --host 0.0.0.0 --port 8000
python -m pytest       # orchestration tests: no keys, no agents needed
```

> **Run exactly ONE worker.** Run history lives in memory: `--workers 2+` gives each worker its own history, and runs will 404 at random. Restarting the backend clears all history. On Akash, keep `count: 1`.

To serve the dashboard from a local run, build it (`cd frontend && npm run build`) and set `DASHBOARD_DIR=../frontend/dist`. For dashboard development, use `npm run dev` instead: it proxies `/api` to this backend.

| Setting | Purpose | Default |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | Gemini key for planning and synthesis | (required) |
| `GEMINI_MODEL` | Gemini model; a `-latest` alias survives model retirements. With a billed key, try `gemini-flash-latest` or `gemini-pro-latest` | `gemini-flash-lite-latest` |
| `GEMINI_FALLBACK_MODEL` | Used for retries when the main model times out or is overloaded (429/500/503) | `gemini-flash-lite-latest` |
| `RESEARCH_AGENT_URL` | Research agent base URL | `http://localhost:8001` |
| `DEVELOPER_AGENT_URL` | Developer agent base URL | `http://localhost:8002` |
| `CALLBACK_BASE_URL` | Address the **agents** use to post events back here | `http://localhost:8000` |
| `DASHBOARD_DIR` | Built dashboard to serve at `/` (the Docker image sets it) | empty: API only |
| `DASHBOARD_ORIGIN` | Extra origin allowed by CORS (only needed if the dashboard is served elsewhere) | `http://localhost:5173` |
| `AGENT_TIMEOUT_S` | Max seconds per agent request (the agents stop themselves at 100 s) | `120` |
| `GEMINI_TIMEOUT_S` | Max seconds per Gemini request | `30` |
| `PORT` | Port the Docker image listens on (Akash uses 80) | `8000` |

**Routes:** `GET /api/health`, `POST /api/runs` (202 → `run_id`; a blank query is 422), `GET /api/runs/{id}` (404 for an unknown run), and `POST /internal/runs/{id}/events`. The last one is for the agents: it ignores repeated `event_id`s, returns 422 for an event whose run or task doesn't match, and has **no authentication** (see Known Limits). Each task carries `context.callback_url`, which agents use to post events.

## State & Failure Behavior

| Situation | Outcome |
| :--- | :--- |
| Planning succeeds | Move from planning to agent execution. |
| Both agents succeed | Synthesize both results; run `completed`. |
| One agent fails | Keep the successful result; run `partial`, with an explanation. |
| Both agents fail | Run `failed`: "Both agents failed; no findings to combine." |
| Planning or synthesis fails | Run `failed` with the reason; agent findings stay visible. |
| An agent stops during a tool | That tool call gets a `tool.failed` event ("agent stopped before this tool finished"). |

Overall status: `queued`, `running`, `completed`, `partial`, `failed`. Phases: `planning`, `agents`, `synthesis`, `done`.

## Definition of Success

- [x] One question produces two independent assignments.
- [x] Both agents run concurrently and return actual findings.
- [x] Tool activity appears while operations are still running.
- [x] Source links and text/code artifacts reach the dashboard.
- [x] Gemini produces a combined answer grounded in the returned evidence.
- [x] A failed tool or agent produces an understandable outcome.
- [ ] The complete application runs in Docker on Akash. Images and SDL are ready ([deploy guide](../deploy/README.md)); the live deployment needs your registry and Akash account.

All but the last were checked on the full Docker stack with `scripts/smoke_run.py`, including a stopped agent (`partial`) and a stopped sandbox.

## Known Limits (accepted)

- `/internal/runs/{id}/events` has no authentication: anyone who can reach the backend can post events to a run whose IDs they know.
- History is lost on restart, and memory grows with every run (fine for a demo).
