import { describe, expect, it } from "vitest";
import { pipelineState } from "./pipeline";
import type { AgentStatus, RunState } from "../types";

function run(patch: Partial<RunState> & { research?: AgentStatus; developer?: AgentStatus }): RunState {
  const { research = "queued", developer = "queued", ...rest } = patch;
  return {
    run_id: "r",
    query: "q",
    started_at: "2026-11-27T10:00:00Z",
    status: "running",
    phase: "planning",
    plan: null,
    agents: {
      research: { task_id: "t1", status: research, result: null },
      developer: { task_id: "t2", status: developer, result: null },
    },
    events: [],
    final_answer: null,
    error: null,
    ...rest,
  } as RunState;
}

const PLAN = { research: "r", developer: "d" };

describe("pipelineState", () => {
  it("is idle before a question, and lights the question while it is sent", () => {
    expect(pipelineState(null, false).stages.question).toBe("idle");
    expect(pipelineState(null, true).stages.question).toBe("active");
  });

  it("flows into the planner while Gemini plans", () => {
    const p = pipelineState(run({}), false);
    expect(p.stages).toMatchObject({ question: "done", plan: "active", research: "idle", answer: "idle" });
    expect(p.edges).toEqual({ plan: "flow", agents: "idle", answer: "idle" });
  });

  it("flows into the agents while either works, and marks each one as it finishes", () => {
    const p = pipelineState(run({ phase: "agents", plan: PLAN, research: "completed", developer: "running" }), false);
    expect(p.stages).toMatchObject({ plan: "done", research: "done", developer: "active" });
    expect(p.edges.agents).toBe("flow");
  });

  it("flows into the answer during synthesis and ends done", () => {
    const writing = pipelineState(run({ phase: "synthesis", plan: PLAN, research: "completed", developer: "completed" }), false);
    expect(writing.stages.answer).toBe("active");
    expect(writing.edges).toEqual({ plan: "done", agents: "done", answer: "flow" });
    const done = pipelineState(
      run({ status: "completed", phase: "done", plan: PLAN, research: "completed", developer: "completed", final_answer: "a" }),
      false,
    );
    expect(done.stages.answer).toBe("done");
    expect(done.edges.answer).toBe("done");
  });

  it("shows where a run failed", () => {
    const planning = pipelineState(run({ status: "failed", phase: "done" }), false);
    expect(planning.stages.plan).toBe("failed");
    expect(planning.stages.answer).toBe("idle");
    const partial = pipelineState(
      run({ status: "partial", phase: "done", plan: PLAN, research: "completed", developer: "failed", final_answer: "a" }),
      false,
    );
    expect(partial.stages).toMatchObject({ research: "done", developer: "failed", answer: "done" });
  });
});
