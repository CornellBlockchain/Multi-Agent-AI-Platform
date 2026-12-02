import { describe, expect, it } from "vitest";
import { countCitations, countWords, runStats } from "./stats";
import { groupToolCalls } from "./timeline";
import type { AgentResult, RunState, ToolEvent } from "../types";

const T0 = Date.parse("2026-11-26T10:00:00.000Z");
const iso = (ms: number) => new Date(T0 + ms).toISOString();

let n = 0;
function ev(partial: Partial<ToolEvent> & Pick<ToolEvent, "type" | "tool_call_id">, at: number): ToolEvent {
  n += 1;
  return {
    event_id: `e${n}`,
    run_id: "run-1",
    task_id: partial.agent === "developer" ? "task-d" : "task-r",
    agent: "research",
    tool: "wikipedia",
    timestamp: iso(at),
    message: partial.type,
    ...partial,
  };
}

function result(agent: "research" | "developer", patch: Partial<AgentResult> = {}): AgentResult {
  return {
    run_id: "run-1", task_id: agent === "research" ? "task-r" : "task-d", agent, status: "completed",
    summary: "s", sources: [], artifacts: [], events: [], error: null, ...patch,
  };
}

const RUN: RunState = {
  run_id: "run-1",
  query: "q",
  started_at: iso(0),
  status: "running",
  phase: "agents",
  plan: { research: "r", developer: "d" },
  agents: {
    research: {
      task_id: "task-r", status: "completed",
      result: result("research", {
        sources: [{ title: "A", url: "https://a" }, { title: "A again", url: "https://a" }, { title: "notes.md", url: null }],
        artifacts: [{ name: "x", content: "y" }],
      }),
    },
    developer: { task_id: "task-d", status: "running", result: null },
  },
  events: [
    ev({ type: "tool.started", tool_call_id: "w1" }, 1000),
    ev({ type: "tool.completed", tool_call_id: "w1", duration_ms: 400 }, 1400),
    ev({ type: "tool.started", tool_call_id: "w2" }, 1500),
    ev({ type: "tool.failed", tool_call_id: "w2", duration_ms: 100 }, 1600),
    ev({ type: "tool.started", tool_call_id: "p1", agent: "developer", tool: "python_execution" }, 2000),
  ],
  final_answer: "Vector search [S1] uses ANN [S2][S1].",
  error: null,
};

describe("runStats", () => {
  const stats = runStats(RUN, groupToolCalls(RUN), T0 + 5000);

  it("counts calls by outcome and sums finished tool time", () => {
    expect(stats.calls).toBe(3);
    expect(stats.outcomes).toEqual({ completed: 1, running: 1, failed: 1, stopped: 0 });
    expect(stats.toolTimeMs).toBe(500);
    expect(stats.events).toBe(5);
  });

  it("counts sources the way the answer numbers them", () => {
    expect(stats.agents.research.sources).toBe(2); // the repeated URL counts once
    expect(stats.sources).toBe(2);
    expect(stats.artifacts).toBe(1);
  });

  it("keeps per-agent figures and measures a running agent up to now", () => {
    expect(stats.agents.research.outcomes.failed).toBe(1);
    expect(stats.agents.research.activeMs).toBe(600);
    expect(stats.agents.developer.calls).toBe(1);
    expect(stats.agents.developer.activeMs).toBe(3000);
  });

  it("ranks tools by time spent", () => {
    expect(stats.tools.map((t) => [t.agent, t.tool, t.calls, t.failed, t.totalMs])).toEqual([
      ["research", "wikipedia", 2, 1, 500],
      ["developer", "python_execution", 1, 0, 0],
    ]);
  });

  it("reads the answer's citations and length", () => {
    expect(stats.citations).toBe(2);
    expect(stats.answerWords).toBe(4); // citations are not words
    expect(countCitations(null)).toBe(0);
    expect(countCitations("A [S1, S3] and [S2; research agent findings] and [S1]. [link](x) [Sx]")).toBe(3);
    expect(countWords("Two words [S1, Research Agent findings].")).toBe(2);
    expect(countWords("  ")).toBe(0);
  });
});
