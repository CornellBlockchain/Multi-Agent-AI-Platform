# Team B · Developer Agent

[Project overview](../../README.md) · [Shared interface](../../shared/README.md) · [Code sandbox](../../sandbox/README.md)

**Status: implemented.** Gemini reads the backend's assignment, chooses among seven developer tools, and writes a summary of what was actually inspected, queried or run. Every tool call is reported to the backend live and again in the final result.

## How It Works

| File | Role |
| :--- | :--- |
| `app.py` | `GET /health`, `POST /execute`; the Gemini tool loop (10 turns, 100 s budget, last turn forced to answer) |
| `tools.py` | The tool registry (`TOOLS`, `TOOL_DECLARATIONS`) and `run_tool`, which records one `tool.started` and exactly one terminal event per call |
| `callbacks.py` | `LiveEventLog`: each recorded event is also POSTed to the task's `context.callback_url` |
| `data/` | The DuckDB dataset: a 2026-11-13 snapshot of ~1,700 popular GitHub repositories (rebuild with `data/build_repos.py`) |

## Tools

| Tool | Does | Notes |
| :--- | :--- | :--- |
| `github_search` | Search repositories | Needs `GITHUB_TOKEN`; at most 2 calls per task |
| `repo_overview` | README, folder outline and file tree of one repository | Pass `path` to list one folder of a big repository |
| `read_repo_file` | Source of one file | Capped at 12,000 characters |
| `playwright_browse` | Visible text of a public page in headless Chromium | Private and local addresses are refused, including after redirects |
| `duckdb_query` | One read-only SQL query on the repository snapshot | No files, network or settings changes from SQL; 10 s limit |
| `python_execution` | Run a Python program (standard library only) | Runs in the [code sandbox](../../sandbox/README.md) |
| `run_cpp` | Compile (g++ -std=c++17 -O2) and run a C++ program | Runs in the code sandbox |

**Code execution** goes to the separate sandbox service (`SANDBOX_URL`). The sandbox holds no API keys; it runs each program in a fresh directory, as an unprivileged user, under memory, process, file and time limits (Python 10 s; C++ 20 s to compile, 10 s to run). The tools report compile errors, crashes (e.g. exit 134 = signal 6), timeouts and cut-off output as results, and report an unreachable or busy sandbox as a tool failure.

## Run and Test

With the whole stack: `docker compose up --build` from the repository root. On its own:

```bash
cd agents/developer
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
playwright install chromium        # the browser for playwright_browse
cp .env.example .env               # GEMINI_API_KEY, GITHUB_TOKEN, SANDBOX_URL
# code execution needs the sandbox running:
docker build -t mas-sandbox ../../sandbox && docker run --rm -p 127.0.0.1:8003:8000 mas-sandbox
#   ...and SANDBOX_URL=http://localhost:8003 in .env
uvicorn app:app --reload --port 8002

python -m pytest                   # offline: 161 tests, GitHub/Gemini/sandbox faked
python -m pytest -m live           # real GitHub, pages and sandbox (needs keys / SANDBOX_URL)
python -m pytest -m prompt         # real Gemini chooses tools (costs calls)
```

| Setting | Purpose |
| :--- | :--- |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Gemini access (default model `gemini-flash-lite-latest`) |
| `GITHUB_TOKEN` | GitHub search, repository overview, file reading |
| `SANDBOX_URL` | The code sandbox (`http://sandbox:8000` in compose) |
| `AGENT_BUDGET_S`, `GEMINI_TIMEOUT_S` | Time limits (100 s per task, 30 s per Gemini call) |

The Docker image installs Chromium with `playwright install --with-deps`. The browser runs inside the developer container; the sandbox does not need one.

## Finish Checklist

- [x] All seven tools operate on actual inputs and return actual results.
- [x] Different searches return relevant repositories and inspected sources.
- [x] Code executes in isolation with clear compiler/runtime errors and timeouts (sandbox service; `sandbox/test_app.py`).
- [x] Gemini can choose completed tools and describe what was actually inspected or run.
- [x] Results follow the agreed contract and preserve assigned identifiers.
- [x] Start events occur before tool completion; failures have clear terminal messages.
- [x] The containerized agent returns findings and live events to Team C (`scripts/smoke_run.py`).

## Four-Meeting Milestones

| Meeting | Team B's work |
| :--- | :--- |
| **1 · Foundations** | Agree interfaces; build the agent loop and GitHub search; configure credentials locally. |
| **2 · Development** | Complete browsing, Python/C++, DuckDB, and repository analysis independently. |
| **3 · Integration** | Connect to Team C in Docker; verify artifacts, errors, and live activity on Akash. |
| **4 · Presentation** | Explain the developer pipeline and show its contribution to the combined answer. |
