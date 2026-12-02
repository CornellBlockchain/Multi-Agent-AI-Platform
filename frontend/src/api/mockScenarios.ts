/**
 * Scripted demo runs for developing the dashboard without the backend.
 *
 * Each scenario is a list of timed steps applied to a run snapshot, so the
 * dashboard sees the same shapes, ordering quirks, and failures it will see
 * from the real backend. All content here is canned demo data.
 */
import type { AgentName, AgentResult, Artifact, RunState, Source, ToolEvent } from "../types";
import demo from "./demoContent.json";

export type ScenarioId = "completed" | "partial" | "failed" | "planning-failed" | "disconnect";

export const SCENARIOS: { id: ScenarioId; label: string; hint: string }[] = [
  { id: "completed", label: "Completed", hint: "Both agents succeed and the answer is synthesized." },
  { id: "partial", label: "Partial", hint: "The developer agent stops mid-run; research findings are kept." },
  { id: "failed", label: "Failed", hint: "Both agents fail (Gemini quota), so no answer is generated." },
  { id: "planning-failed", label: "Planning fails", hint: "Gemini planning fails before any agent starts." },
  { id: "disconnect", label: "Connection drops", hint: "Polling fails for a few seconds mid-run, then recovers." },
];

/**
 * The demo question (README "Meeting 4"). It is designed so every dashboard
 * section fills with practical results using only tools that need no extra
 * keys: course notes, Wikipedia, arXiv and its PDFs, C++ and Python in the
 * sandbox, the DuckDB GitHub snapshot and the browser.
 */
export const EXAMPLE_QUESTION =
  "I'm adding semantic search over 1 million text embeddings to a student project. Why can't a normal B-tree index find nearest neighbours, how does HNSW solve it, and should I use FAISS or pgvector? Use the HNSW paper and our course notes, time an exact brute-force search in C++ at a few sizes, estimate in Python the memory for 1 million 768-dimension embeddings with an HNSW index, compare FAISS, pgvector, Milvus, Qdrant and Chroma on GitHub, and show pgvector's setup from its README.";

export interface Step {
  at: number;
  apply: (run: RunState) => void;
}

export interface Script {
  steps: Step[];
  /** Polls in [from, to) ms after start fail as if the network dropped. */
  offline?: { from: number; to: number };
}

// ---------------------------------------------------------------------------
// Canned content
// ---------------------------------------------------------------------------

// Generated from real tool output and scripts/fake_gemini.py (see demoContent.json).
const PLAN = demo.PLAN;
const RESEARCH_SOURCES: Source[] = demo.RESEARCH_SOURCES;
const DEVELOPER_SOURCES: Source[] = demo.DEVELOPER_SOURCES;
const RESEARCH_ARTIFACTS: Artifact[] = demo.RESEARCH_ARTIFACTS;
const DEVELOPER_ARTIFACTS: Artifact[] = demo.DEVELOPER_ARTIFACTS;
const FINAL_ANSWER = demo.FINAL_ANSWER;

const PARTIAL_ANSWER = `**Partial answer.** The developer agent stopped before it reported, so there are no measured timings, memory estimate or GitHub comparison; this answer uses the research findings only.

**Recommendation:** you need a vector index such as HNSW for nearest-neighbour search over embeddings; a B-tree cannot provide it. Re-run the question to get the FAISS vs pgvector comparison.

### Why a B-tree cannot find nearest neighbours

A B-tree keeps keys in order, which makes exact lookups and range queries fast [S1]. Embeddings have no single order that keeps close vectors together, so a B-tree cannot narrow a nearest-neighbour search.

### How HNSW solves it

HNSW builds a multi-layer structure of proximity graphs; a search starts on the sparse top layer and greedily descends, which gives logarithmic search complexity [S4][S2]. Later work studies how to merge HNSW graphs [S5].

### Next steps

1. Re-run the question once the developer agent is back (\`docker compose start developer\`).
2. Read the HNSW paper's search algorithm section in the extracted PDF text [S6].`;

// ---------------------------------------------------------------------------
// Script builder
// ---------------------------------------------------------------------------

class ScriptBuilder {
  steps: Step[] = [];
  private eventN = 0;
  private callN = 0;
  /** Events recorded per agent so they can be echoed in the agent result. */
  private agentEvents: Record<AgentName, ToolEvent[]> = { research: [], developer: [] };

  constructor(
    private runId: string,
    private startedAt: number,
  ) {}

  at(ms: number, apply: (run: RunState) => void) {
    this.steps.push({ at: ms, apply });
    return this;
  }

  private event(agent: AgentName, callId: string, tool: string, type: ToolEvent["type"], at: number, message: string, durationMs?: number): ToolEvent {
    this.eventN += 1;
    const e: ToolEvent = {
      event_id: `${this.runId}-evt-${this.eventN}`,
      run_id: this.runId,
      task_id: `${this.runId}-${agent}`,
      agent,
      tool_call_id: callId,
      tool,
      type,
      timestamp: new Date(this.startedAt + at).toISOString(),
      message,
    };
    if (durationMs !== undefined) e.duration_ms = durationMs;
    this.agentEvents[agent].push(e);
    return e;
  }

  /**
   * One tool invocation. `end` omitted = the call never reports an outcome.
   * `callbackMissed` = the start event never reaches the live log and is only
   * recovered from the agent's final result. `terminalFirst` = the terminal
   * event is appended to the log before the start event.
   */
  tool(
    agent: AgentName,
    tool: string,
    start: number,
    startMsg: string,
    end?: { at: number; ok: boolean; message: string },
    quirks: { callbackMissed?: boolean; terminalFirst?: boolean } = {},
  ) {
    this.callN += 1;
    const callId = `${agent}-call-${this.callN}`;
    const started = this.event(agent, callId, tool, "tool.started", start, startMsg);
    const finished = end
      ? this.event(agent, callId, tool, end.ok ? "tool.completed" : "tool.failed", end.at, end.message, end.at - start)
      : null;

    if (quirks.terminalFirst && finished) {
      this.at(end!.at, (r) => r.events.push(finished));
      this.at(end!.at + 400, (r) => r.events.push(started));
      return this;
    }
    if (!quirks.callbackMissed) this.at(start, (r) => r.events.push(started));
    if (finished) this.at(end!.at, (r) => r.events.push(finished));
    return this;
  }

  plan(at: number) {
    return this.at(at, (r) => {
      r.plan = { ...PLAN };
      r.phase = "agents";
      r.status = "running";
      for (const a of ["research", "developer"] as const) r.agents[a] = { task_id: `${this.runId}-${a}`, status: "running", result: null };
    });
  }

  finishAgent(agent: AgentName, at: number, result: Omit<AgentResult, "run_id" | "task_id" | "agent" | "events">) {
    // Echo every event this agent produced, like a real agent result would.
    const events = () => [...this.agentEvents[agent]];
    return this.at(at, (r) => {
      r.agents[agent] = {
        task_id: `${this.runId}-${agent}`,
        status: result.status,
        result: { run_id: this.runId, task_id: `${this.runId}-${agent}`, agent, events: events(), ...result },
      };
    });
  }

  phase(at: number, phase: RunState["phase"]) {
    return this.at(at, (r) => {
      r.phase = phase;
    });
  }

  end(at: number, patch: Partial<RunState>) {
    return this.at(at, (r) => {
      Object.assign(r, { phase: "done" }, patch);
    });
  }
}

const P = 1800; // planning time before agents start

function researchHappyPath(b: ScriptBuilder) {
  b.tool("research", "course_notes_search", P + 300, "Searching course notes", { at: P + 800, ok: true, message: "Found 1 matching passages" }, { terminalFirst: true })
    .tool("research", "wikipedia", P + 300, "Searching Wikipedia", { at: P + 1200, ok: true, message: "Found 2 Wikipedia pages." })
    .tool("research", "paper_search", P + 300, "Searching arXiv", { at: P + 2100, ok: true, message: "Found 2 papers." })
    .tool("research", "pdf_extraction", P + 3700, "Downloading and reading PDF", { at: P + 6300, ok: true, message: "Extracted text from 13 pages." }, { callbackMissed: true });
}

function finishResearch(b: ScriptBuilder, at: number) {
  b.finishAgent("research", at, {
    status: "completed",
    summary: demo.RESEARCH_SUMMARY,
    sources: RESEARCH_SOURCES,
    artifacts: RESEARCH_ARTIFACTS,
  });
}

export function buildScript(id: ScenarioId, runId: string, startedAt: number): Script {
  const b = new ScriptBuilder(runId, startedAt);

  if (id === "planning-failed") {
    b.end(2600, { status: "failed", error: "Planning failed: Gemini did not answer within 30 s (3 attempts)" });
    return { steps: b.steps };
  }

  b.plan(P);

  if (id === "completed" || id === "disconnect") {
    researchHappyPath(b);
    b.tool("developer", "duckdb_query", P + 500, "Querying DuckDB", { at: P + 900, ok: true, message: "Query returned 5 rows" })
      .tool("developer", "python_execution", P + 500, "Running Python", { at: P + 1400, ok: true, message: "Execution completed (exit 0)" })
      .tool("developer", "run_cpp", P + 500, "Compiling C++", { at: P + 3300, ok: true, message: "Execution completed (exit 0)" })
      .tool("developer", "playwright_browse", P + 500, "Opening page", {
        at: P + 4300,
        ok: true,
        message: "Read GitHub - pgvector/pgvector: Open-source vector similarity search for Postgres",
      })
      .finishAgent("developer", P + 6200, {
        status: "completed",
        summary: demo.DEVELOPER_SUMMARY,
        sources: DEVELOPER_SOURCES,
        artifacts: DEVELOPER_ARTIFACTS,
      });
    finishResearch(b, P + 8000);
    b.phase(P + 8100, "synthesis").end(P + 10600, { status: "completed", final_answer: FINAL_ANSWER });
    return { steps: b.steps, offline: id === "disconnect" ? { from: P + 2800, to: P + 6800 } : undefined };
  }

  if (id === "partial") {
    researchHappyPath(b);
    // The developer agent goes away mid-run (as with `docker compose stop developer`):
    // the backend closes its open tool call and reports it as failed.
    b.tool("developer", "duckdb_query", P + 500, "Querying DuckDB", { at: P + 900, ok: true, message: "Query returned 5 rows" })
      .tool("developer", "run_cpp", P + 500, "Compiling C++", { at: P + 5200, ok: false, message: "developer agent stopped before this tool finished" })
      .finishAgent("developer", P + 5200, {
        status: "failed",
        summary: "",
        sources: [],
        artifacts: [],
        error: "Could not reach developer agent: the connection was closed",
      });
    finishResearch(b, P + 8000);
    b.phase(P + 8100, "synthesis").end(P + 10200, {
      status: "partial",
      final_answer: PARTIAL_ANSWER,
      error: "The developer agent failed; this answer uses only the other agent's findings.",
    });
    return { steps: b.steps };
  }

  // Both agents fail: a free-tier Gemini key ran out of quota mid-run.
  const quota = "Gemini request failed (HTTP 429: quota exceeded; a free-tier key has low limits, so check the key's plan and billing)";
  b.tool("research", "course_notes_search", P + 300, "Searching course notes", { at: P + 800, ok: true, message: "Found 1 matching passages" })
    .tool("research", "paper_search", P + 300, "Searching arXiv")
    .tool("developer", "duckdb_query", P + 500, "Querying DuckDB", { at: P + 900, ok: true, message: "Query returned 5 rows" })
    .finishAgent("developer", P + 2600, { status: "failed", summary: "The developer agent could not finish the assignment.", sources: [], artifacts: [], error: quota })
    .finishAgent("research", P + 4200, { status: "failed", summary: "Research could not be completed.", sources: [], artifacts: [], error: quota })
    .end(P + 4400, { status: "failed", error: "Both agents failed; no findings to combine." });
  return { steps: b.steps };
}
