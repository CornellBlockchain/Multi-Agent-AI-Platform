import { describe, expect, it } from "vitest";
import { workflowSteps } from "../components/RunHeader";
import type { RunState } from "../types";

const base = {
  run_id: "r", query: "q", started_at: "2026-11-27T10:00:00Z", events: [], final_answer: null, error: null,
  agents: { research: { task_id: "a", status: "queued", result: null }, developer: { task_id: "b", status: "queued", result: null } },
} as unknown as RunState;

describe("workflowSteps", () => {
  it("starts by reading the question, with planning waiting behind it", () => {
    const steps = workflowSteps({ ...base, status: "running", phase: "planning", plan: null }, false);
    expect(steps.map((s) => [s.label, s.state])).toEqual([
      ["Reading the question", "current"],
      ["Planning", "upcoming"],
      ["Agents working", "upcoming"],
      ["Combining findings", "upcoming"],
      ["Done", "upcoming"],
    ]);
  });

  it("marks reading done once it has played, or as soon as a plan exists", () => {
    const planning = { ...base, status: "running", phase: "planning", plan: null } as RunState;
    expect(workflowSteps(planning, true).slice(0, 2).map((s) => s.state)).toEqual(["done", "current"]);
    const agents = { ...base, status: "running", phase: "agents", plan: { research: "r", developer: "d" } } as RunState;
    expect(workflowSteps(agents, false).slice(0, 3).map((s) => s.state)).toEqual(["done", "done", "current"]);
  });
});
