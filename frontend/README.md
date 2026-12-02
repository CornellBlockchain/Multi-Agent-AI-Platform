# Team C · Dashboard Plan

[Project overview](../README.md) · [Backend plan](../backend/README.md) · [Shared interface plan](../shared/README.md)

**Status: integrated.** A React + TypeScript + Tailwind dashboard with every view below, live polling, and a built-in demo backend for working without the API. It runs against the real backend and agents: the backend's Docker image builds it and serves it at `/` (http://localhost:8000 with `docker compose up --build`).

## Goal & Ownership

Build a React + Tailwind dashboard that lets a user ask a question, follow both agents, and review their combined findings. Team C should build the interface and coordinate its data contract with the backend.

## Start Here

1. Read the [planned run-state and event fields](../shared/README.md#task-and-result-fields).
2. Design the query form, two agent cards, activity timeline, and answer area.
3. Build the views and state handling independently during Meetings 1–2.
4. Connect the actual backend and agent activity in Meeting 3.
5. Check the deployed application before the joint presentation.

Setup and build commands are under [Local Development](#local-development).

**First working checkpoint:** Build a query form and two agent cards, then check waiting, running, and completed views with locally prepared data matching the shared fields. Confirm these views before adding polling and the full timeline.

## Local Development

Requires Node.js 20 or newer. Run everything from `frontend/`.

```bash
npm install
npm run dev:mock     # demo backend in the browser, no API needed → http://localhost:5173
npm run dev          # real API: proxies /api to BACKEND_URL (default http://localhost:8000)
npm test             # unit tests: timeline grouping and polling behaviour
npm run build        # type-check and build to frontend/dist
```

**Demo mode.** `npm run dev:mock`, or `?demo` on any URL (e.g. `http://localhost:5173/?demo=partial`), swaps in a scripted backend. The scenario chips under the form switch between *Completed*, *Partial*, *Failed*, *Planning fails*, and *Connection drops*. The scripts deliberately include a terminal event that arrives before its start event and a start event that only arrives with the agent's final result, so ordering handling is exercised. Demo runs are labelled on screen and never call real agents.

**Configuration** (`.env.example`): `BACKEND_URL` sets the dev proxy target; `VITE_API_BASE` is only needed if the build is served from a different origin than the API. The dashboard holds no provider credentials.

**Serving the build from FastAPI.** The build uses relative asset paths, so the backend mounts it after its API routes (`backend/app/main.py`, enabled by `DASHBOARD_DIR`). `backend/Dockerfile` runs `npm ci && npm run build` in a Node stage and copies `dist/` into the backend image, so there is no separate dashboard container. For a local backend, run `npm run build` and set `DASHBOARD_DIR=../frontend/dist`.

### Code Layout

| Path | Contents |
| :--- | :--- |
| `src/types.ts` | The shared contract as TypeScript types. Change field names here only. |
| `src/api/client.ts` | HTTP client for `GET /api/health`, `POST /api/runs`, `GET /api/runs/{run_id}`; FastAPI error parsing. |
| `src/api/mock.ts`, `mockScenarios.ts` | Demo backend and scripted runs. |
| `src/lib/runFollower.ts` | Starts a run, polls the snapshot every second, stops on `completed`/`partial`/`failed`, ignores responses for superseded questions, keeps the last state and backs off when the connection drops. |
| `src/lib/timeline.ts` | Groups events into one row per `(task_id, tool_call_id)`; merges events returned with agent results; de-duplicates by `event_id`; a terminal event always wins over a late start. |
| `src/components/` | Query form, run header and workflow steps, agent lanes (card, assignment, activity, findings, sources, artifacts), combined answer. |

### Contract Assumptions to Confirm with the Backend

- Snapshots follow the **Run state** fields exactly; `agents` is keyed `research` / `developer`.
- `final_answer` is rendered as Markdown (GitHub-flavoured, raw HTML ignored). Links in it open in a new tab. Its `[S1]`, `[S2]`… citations match the numbered list under the answer: both sides order sources research first and de-duplicate them per agent the same way (`allSources` here, `_format_findings` in `backend/app/synthesis.py`).
- Tool names such as `brave_search`, `github_search`, `python_execution` get display names in `src/lib/format.ts`; unknown names are made readable (`some_tool` becomes "Some tool").
- A tool row still running when its agent or the run has finished is shown as **Stopped** ("No result reported"), not Failed. The backend should still send `tool.failed` for interrupted calls.
- A gateway error (502/503/504) or an empty 5xx body is treated as "backend unreachable" and retried; a `404` for a run stops polling with an explanation (the backend may have restarted and cleared history).
- Elapsed times compare server timestamps with the browser clock and are clamped at zero; large clock skew would show up there.

## Dashboard TODOs

| View | Work to build | Completion criteria |
| :--- | :--- | :--- |
| **Query form** | Text input, submit action, and a useful example question. | A valid question starts a run; empty input does not. |
| **Task plan** | Show the research and developer assignments. | Users can see what each agent is responsible for. |
| **Agent cards** | Show both agents, current status, active tool, and elapsed time. | Concurrent work is visible without switching views. |
| **Activity timeline** | Group start and terminal events into one row per tool invocation. | Running calls change to completed or failed with a concise message and duration. |
| **Sources** | Display returned source titles and actual links. | Users can trace findings to retrieved material; local documents remain clearly identified. |
| **Artifacts** | Show returned code, extracted text, or data results. | Content is readable, expandable where useful, and matches agent output. |
| **Combined answer** | Render the final synthesis clearly. | The answer and citations are easy to read alongside the supporting findings. |
| **Connection and errors** | Show pending requests, unavailable services, and partial failures. | Users can understand what happened without reading server logs. |

## Planned Live Updates

Use the [proposed backend API](../shared/README.md#http-interfaces) to start a run and fetch its complete snapshot about once per second. Stop polling once the run is complete, partial, or failed.

Apply the final snapshot's events before stopping. When a new question starts, stop following the old run so delayed responses cannot replace the new question's state. Use `started_at` and event timestamps for elapsed-time displays.

Show the start message while a tool is working, then update the same row when completion or failure arrives. Group by the task and tool-call identifiers so repeated calls to the same tool remain distinct.

A completed or failed tool row should stay finished if an older start event arrives late.

Display actual events, elapsed time, source counts, and outcomes. Avoid invented progress percentages. All provider credentials should remain on the server.

## Presentation & Interaction

An editorial, near-monochrome light theme (tokens in `src/index.css`):

- **Surfaces:** canvas `#f9fafb` for the page and cards, paper `#f4f5f7` for nested elements, stone `#e6e8eb` for insets. No pure white, and no shadows: 1px fog `#d1d4d9` hairlines separate everything.
- **One accent:** blueprint blue `#1d52de` carries the primary action (the single filled button), links, running state, and the developer lane. The research lane reads in ink. Mint marks completion; amber and red appear only for warnings and failures, always with an icon and a label.
- **Type:** Inter (the stand-in for Suisse Intl) with `ss01`, `calt`, `kern` and `liga` on; 16px body, 18/20px headings, a 30px bold hero headline, small uppercase labels for sections; JetBrains Mono for code and data artifacts.
- **Radii:** 10px for controls and tags, 14px for cards, 18px for the hero panel.
- **Layout:** a left sidebar (section navigation with the active section marked, both agents' live status, the connection) beside a 1200px main column: the question hero, the run's workflow, **Run statistics**, the combined answer with its numbered sources, then the two agent lanes. On narrow screens the sidebar folds into a top bar and the lanes stack.

**Run statistics** (`src/components/StatsBoard.tsx`, computed by `src/lib/stats.ts`) shows everything the run reports, live: elapsed time, tool calls, success rate, summed tool time, sources and artifacts (per agent), events received, and the answer's length and citations. Below the tiles, a table compares the agents side by side (calls, failures, active and tool time, sources, artifacts, plus a thin bar splitting each agent's calls by outcome), and ranked bars show time per tool, with a tooltip on hover or focus.

## Motion

Animations use [Motion](https://motion.dev) (`motion`, pinned) through `m.*` components inside `MotionProvider` (`src/motion/MotionProvider.tsx`). The animation features load as a separate chunk after first paint, and `strict` mode rejects the heavier `motion.*` components.

- **Tokens.** `src/motion/tokens.ts` defines the durations (`fast` 0.16 s, `base` 0.24 s, `slow` 0.4 s, `intro` 0.6 s), the easings (`standard`, `emphasized`, `exit`), the springs (`snappy`, `gentle`) and shared variants (`fadeRise`, `fadeDrop`, `fadeIn`, `popIn`, `stagger`). CSS-only loops in `index.css` use the same curves (`ease-standard`, ...). Don't invent new values: pick a token.
- **What moves.**
  - The hero pipeline lights up and shows flowing dashes along the active connector (`lib/pipeline.ts`).
  - Workflow connectors fill as each step completes, and the current step pulses.
  - Status glyphs cross-fade; checks and crosses draw themselves when something finishes.
  - Tool rows rise in, and a running lane shows a progress line.
  - Statistics count up; tool-time bars grow and re-rank.
  - The answer, sources and banners reveal.
  - The sidebar highlight slides between sections, and artifacts expand smoothly.
  - **Reading the question** (the workflow's first step): `lib/questionParts.ts` splits the question into its requests and colours each by who handles it: research agent, developer agent, the combined answer (the decision asked for), or context. The colours sweep in one by one. Before the plan exists the split uses keyword cues; once Gemini's plan arrives, each request follows the assignment it matches, and its colour changes smoothly.
  - "Use an example" types the question in at a readable pace (`lib/typing.ts`, about 9 s). Typing in the box or pressing Ask takes over at once.
  - Containers whose content grows (stat cards, lanes, the answer, the run header) ease to their new height (`components/AutoHeight.tsx`) instead of jumping, so everything below glides too.
- **Rules.**
  - Anything that runs repeatedly animates only `transform` and `opacity` (bars use `scaleX`, not `width`).
  - The dashboard re-renders every second during a run, so nothing may replay on a poll. Key animated items by their stable ids, wrap lists in `AnimatePresence initial={false}` (mounted even while empty, so the first item animates), and give `layout` a `layoutDependency`.
  - Markdown renders through the memoized `components/Markdown.tsx`.
  - Motion never carries meaning on its own: icons and labels stay.
- **Reduced motion.** `MotionConfig reducedMotion="user"` drops transform and layout animation and keeps short fades. The CSS loops (flow, ping, pulse, progress line, skeleton) stop under `prefers-reduced-motion: reduce`.
- **Checked** in a browser on `?demo=completed`, with and without reduced motion: no console errors, cumulative layout shift 0.0002, no long tasks, and frames at 16.8 ms (p95). A frame-by-frame recording of every animated element's size, position and scale found no single-frame jumps.

## States to Check

| State | Expected interface |
| :--- | :--- |
| Before a question | Ready query form and inactive agent cards. |
| Planning | Visible waiting state until assignments are available. |
| Agents running | Two active lanes and tool-start messages as they arrive. |
| Completed | Final answer, sources, artifacts, and completed activity. |
| Partial | Available findings plus a clear explanation of the failed agent. |
| Failed | An understandable error with running indicators ended for stopped work. |
| Disconnected | A connection message and the last known state; refresh when the connection returns. |

Connection loss alone should not claim that an agent has failed; use the backend's reported result when it becomes available.

## Meeting 3 Handoff

Prepare the [shared checks](../shared/README.md#development--checks) and record how to build/serve the interface after it exists. With the backend, verify one complete question, a partial result, and a connection interruption. Confirm that displayed source links and artifact content come from returned results.

## Finish Checklist

Verified against the demo backend and against the real Docker stack (backend, both agents, sandbox).

- [x] A submitted question shows two independent assignments.
- [x] Each agent's current tool and actual status are visible.
- [x] Tool-start messages appear before their final results.
- [x] Completion/failure updates the matching tool call.
- [x] Sources, artifacts, and final answer match backend data.
- [x] Long content, narrow screens, keyboard access, and connection failures are checked.
- [ ] The integrated interface works on Akash (the images and SDL are ready: [deploy guide](../deploy/README.md)).

## Four-Meeting Milestones

| Meeting | Team C's dashboard work |
| :--- | :--- |
| **1 · Foundations** | Agree data fields; design and build the query form and agent cards independently. |
| **2 · Development** | Complete plan, timeline, source, artifact, and answer views independently. |
| **3 · Integration** | Connect the backend and both agents; verify live updates and rehearse on Akash. |
| **4 · Presentation** | Present the dashboard and run the complete application. |
