<div align="center">

<img src="docs/assets/cornell-blockchain.png" alt="Cornell Blockchain Engineering" height="72">&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;<img src="docs/assets/akash.png" alt="Akash Network" height="44">

# Multi-Agent AI Platform

**One complex question. Two agents. One combined answer.**

A [Cornell Blockchain Engineering](#contributors) project, deployed on [Akash Network](https://akash.network)

[Demo video](#demo-video) · [Quick start](#quick-start) · [How it works](#how-it-works) · [Documentation](#documentation) · [Contributors](#contributors)

</div>

---

<p align="center"><img src="docs/assets/hero.jpg" alt="The question is read and split into research and developer work" width="860"></p>

Multi-Agent AI answers questions that need both research and hands-on work. An LLM planner (Gemini by default) splits the question into two assignments. A **research agent** gathers sources from the web, papers, Wikipedia and course notes, while a **developer agent** inspects code, runs programs in a sandbox and queries data, both **at the same time**. Their findings are combined into one answer that cites every source, and a live dashboard shows each tool call as it happens.

## Highlights

- **Two agents in parallel, twelve tools.** Research and development run concurrently, and the dashboard streams every tool call live.
- **Answers you can check.** Every claim is cited (`[S1]`, `[S2]`, …) to a source from either agent, and the numbers come from code that actually ran.
- **Safe code execution.** Python and C++ run in an isolated sandbox with no API keys and no internet access.
- **Run statistics.** Elapsed time, tool calls, success rate, sources, artifacts and time per tool, live for every run.
- **Graceful failure.** If one agent fails, the run ends as a clearly labelled partial answer instead of an error.
- **Runs anywhere.** One `docker compose` command runs the whole stack locally, and the same images deploy to Akash.

<p align="center"><img src="docs/assets/stats.jpg" alt="Run statistics for a demo run" width="860"></p>

## Demo video

A 53-second product video of a real demo run: the question being read and split, both agents working live, the computed results, the run statistics, and the cited answer.

**[▶ Watch the demo video](video/multi-agent-ai-promo.mp4)**

Group-photo backdrops for projectors: [16:9 (3840×2160)](docs/assets/backdrop/backdrop-16x9-3840x2160.png) · [16:10 (2560×1600)](docs/assets/backdrop/backdrop-16x10-2560x1600.png)

## How it works

```mermaid
flowchart LR
    Q[User question] --> P[Planner LLM]
    P --> R[Research agent]
    P --> D[Developer agent]
    D --> X[Code sandbox]
    R --> S[Synthesis LLM]
    D --> S
    S --> A[Answer + sources]
```

1. **Plan.** The backend asks the LLM to split the question into one assignment per agent.
2. **Work in parallel.** Both agents choose their own tools and report every tool start and finish to the backend, which streams them to the dashboard.
3. **Combine.** The LLM writes one answer from both agents' findings, numbering every source it cites.

| Agent | Tools |
| :--- | :--- |
| **Research** | Brave web search · Wikipedia · arXiv paper search · PDF extraction · course notes · weather |
| **Developer** | GitHub search · repository analysis · web browsing · Python execution · C++ execution · DuckDB queries |

**Stack:** FastAPI backend and agents (Python), React + Tailwind dashboard, a Docker sandbox for code, Docker Compose locally and Akash in production.

## Quick start

Pick the level you need:

| Level | Needs | Command | Open |
| :--- | :--- | :--- | :--- |
| **1. Whole stack, no keys** (real tools, scripted LLM) | Docker | `docker compose -f docker-compose.yml -f docker-compose.fake-gemini.yml up --build` | http://localhost:8000 |
| **2. Whole stack, real answers** | Docker + API keys | see below | http://localhost:8000 |

Level 1 runs every real service and tool (course notes, Wikipedia, arXiv and its PDFs, the sandbox's Python and C++, DuckDB, the browser), so the dashboard's live activity and statistics behave exactly as in production. Only the LLM's words are scripted ([scripts/fake_gemini.py](scripts/fake_gemini.py)): whatever you type, it plays the [demo question](docs/PRESENTATION.md#the-demo-question), and the answer is built from the real tool output.

For level 2, with Docker running, from the repository root:

```bash
python3 scripts/setup_env.py     # creates backend/.env, agents/research/.env, agents/developer/.env
# fill in GEMINI_API_KEY (all three), BRAVE_API_KEY (research), GITHUB_TOKEN (developer)
docker compose up --build        # the first build takes a few minutes (Chromium for the developer agent)
```

Open **http://localhost:8000** and ask a question. To check the whole pipeline from the command line (either level):

```bash
python3 scripts/smoke_run.py     # plan, live tool events, concurrency, answer and sources
```

Stop the stack with `docker compose down`. To deploy, follow the [Akash guide](deploy/README.md). Keys stay in each service's git-ignored `.env` file and never reach the browser or the sandbox.

| Service | Address | What it does |
| :--- | :--- | :--- |
| `backend` | http://localhost:8000 | API (`/api/*`) and the built dashboard at `/` |
| `research` | http://localhost:8001 | Research agent |
| `developer` | http://localhost:8002 | Developer agent |
| `sandbox` | internal only | Runs the developer agent's Python and C++ with no keys and no internet |

## Documentation

| Area | Guide |
| :--- | :--- |
| Backend: planning, orchestration, synthesis | [backend/README.md](backend/README.md) |
| Dashboard | [frontend/README.md](frontend/README.md) |
| Research agent | [agents/research/README.md](agents/research/README.md) |
| Developer agent | [agents/developer/README.md](agents/developer/README.md) · [Code sandbox](sandbox/README.md) |
| Contracts, LLM calling convention, tool-event protocol | [shared/README.md](shared/README.md) |
| Deployment on Akash | [deploy/README.md](deploy/README.md) |
| Course roadmap and presentation script | [docs/PRESENTATION.md](docs/PRESENTATION.md) |

Each service can also run on its own for development, and each has its own test suite ([shared checks](shared/README.md#development--checks)).

## Repository layout

```text
agents/research/    research agent and its six tools
agents/developer/   developer agent and its six tools
backend/            FastAPI: planning, orchestration, synthesis, run store
frontend/           React + Tailwind dashboard
sandbox/            isolated Python and C++ execution
shared/             contracts and helpers shared by every service
deploy/             Akash deployment
scripts/            setup, smoke test and the scripted LLM
docs/               presentation guide, projector backdrops, README images
video/              the demo video
```

## Contributors

**President:** [Hrishabh Ayush](https://github.com/hrishabhayush) · **Head of Engineering:** [Weitao Su](https://github.com/weitaosu)

**AI-research team**
- [Zahin Tasnin](https://github.com/ZahinTasnin): Brave, course notes
- [Yala Huang Feng](https://github.com/yalah5084): Wikipedia, PDFs
- [Saanvi Movva](https://github.com/saanvimovva): arXiv, weather

**AI-developer team**
- [Santino Pasquale](https://github.com/pasquario): GitHub, repository analysis
- [Michael Tommaso](https://github.com/michaeljtommaso): C++ code execution (sandboxed benchmarks), DuckDB
- [Harini Dave](https://github.com/hdave07): browsing, Python code execution (calculations and estimates)

**Full Stack team**
- [Marc Jeric Teo Ong](https://github.com/mteoong): backend API, run store
- [Danny McCance](https://github.com/dannym231): Docker Compose setup
- [David Sun](https://github.com/js3872): dashboard, UI/UX

## Acknowledgments

Sponsored by [Akash Network](https://akash.network), which hosts the deployment. Built by Cornell Blockchain Engineering.
