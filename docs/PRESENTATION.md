# Course presentation guide

How the three teams built the platform across four meetings, and the script for the Meeting 4 joint presentation. For what the project is and how to run it, see the [main README](../README.md).

## Four-meeting roadmap

**Integration starts in Meeting 3.** Meetings 1–2 focus on independent team development against agreed interfaces and local fixtures; Meeting 4 is the final presentation.

| Meeting | Team A · Research | Team B · Developer | Team C · Full Stack |
| :--- | :--- | :--- | :--- |
| **01 · Foundations** | Set up keys and shared helpers; start Brave, Wikipedia, and local tool-event checks. | Set up keys and shared helpers; start GitHub API and local tool-event checks. | Agree contracts; develop FastAPI and dashboard skeletons independently with fixtures. |
| **02 · Development** | Complete research tools and validate structured results independently. | Complete developer tools and validate structured results independently. | Build and test planning, orchestration, synthesis, and dashboard components with local fixtures. |
| **03 · Integration** | Dockerize and connect the real research pipeline; verify events and sources. | Dockerize and connect the real developer pipeline; verify events and artifacts. | Integrate real outputs, polish the dashboard, deploy, and rehearse. |
| **04 · Final Demo** | Present the research pipeline and tools. | Present the developer pipeline and tools. | Present the dashboard, architecture, and integrated application. |

**Meeting 3 checkpoint:** Connect both real agents, backend, and dashboard; verify concurrent execution, live tool events, combined results, and deployment on Akash. `scripts/smoke_run.py` checks all of these against a local stack or the Akash URL.

## Meeting 4 · joint presentation

### The demo question

> I'm adding semantic search over 1 million text embeddings to a student project. Why can't a normal B-tree index find nearest neighbours, how does HNSW solve it, and should I use FAISS or pgvector? Use the HNSW paper and our course notes, time an exact brute-force search in C++ at a few sizes, estimate in Python the memory for 1 million 768-dimension embeddings with an HNSW index, compare FAISS, pgvector, Milvus, Qdrant and Chroma on GitHub, and show pgvector's setup from its README.

It is the dashboard's **Use an example** link. Each clause is aimed at a tool that needs no key beyond Gemini's (Brave and GitHub keys are optional), so every section of the dashboard fills with something you can check:

| Section | What to point at |
| :--- | :--- |
| **Run statistics** | About 7–9 tool calls across both agents, 100% success, sources and artifacts split per agent, and the answer's word and citation counts. "Time by tool" shows where the time went. |
| **Research lane** | Course notes ("Indexes and B-Trees", a local document) explain what a B-tree is good at; arXiv finds the HNSW paper, whose PDF is then read (13 pages); Wikipedia adds background. |
| **Developer lane** | A C++ program times brute-force search at several sizes and extrapolates to 1M; Python estimates memory (about 2.86 GiB of float32 vectors plus the HNSW graph); DuckDB compares the five projects from the GitHub snapshot, shown as a table; the browser reads pgvector's README. |
| **Combined answer** | A recommendation first, the reasoning with `[S1]`-style citations to both agents' sources, the measured numbers, a comparison table, and next steps with pgvector's real setup SQL. |

`python3 scripts/smoke_run.py` asks this question by default (add `--base http://<akash-uri>` for Akash).

### The failure case

Stop one agent and ask again (easiest on the local stack): `docker compose stop developer`. The run ends as a clearly labelled **partial** answer built from the research findings, and the developer lane shows why. `docker compose start developer` brings it back.

### Before presenting

- **Quota.** One run makes about 10–14 Gemini requests. A free-tier key allows 15 requests per minute per model, so wait about a minute between runs, or turn on billing for the key's Google Cloud project (then a stronger `GEMINI_MODEL` such as `gemini-flash-latest` becomes practical).
- **Backups.** If Gemini is unavailable mid-demo, the same story runs without it: the level 1 stack (`docker compose -f docker-compose.yml -f docker-compose.fake-gemini.yml up --build`) runs the real tools with scripted Gemini.
- **Rehearse on Akash** with the same question, and check the setup notice on the dashboard: it lists any key a service is missing.
