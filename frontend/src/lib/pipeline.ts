import type { AgentName, RunState } from "../types";
import { AGENT_NAMES, isTerminalRun } from "../types";

export type StageState = "idle" | "active" | "done" | "failed";
export type Stage = "question" | "plan" | AgentName | "answer";

export interface PipelineState {
  stages: Record<Stage, StageState>;
  /** The connector into each later stage: "flow" while data is moving into it. */
  edges: { plan: EdgeState; agents: EdgeState; answer: EdgeState };
}
export type EdgeState = "idle" | "flow" | "done";

const IDLE: PipelineState = {
  stages: { question: "idle", plan: "idle", research: "idle", developer: "idle", answer: "idle" },
  edges: { plan: "idle", agents: "idle", answer: "idle" },
};

function edge(into: StageState): EdgeState {
  return into === "active" ? "flow" : into === "done" || into === "failed" ? "done" : "idle";
}

/** How far a run has got, for the hero's live pipeline diagram. */
export function pipelineState(run: RunState | null, submitting: boolean): PipelineState {
  if (!run) {
    if (!submitting) return IDLE;
    return { ...IDLE, stages: { ...IDLE.stages, question: "active" } };
  }
  const ended = isTerminalRun(run.status);
  const plan: StageState = run.plan ? "done" : ended ? "failed" : "active";

  const agent = (name: AgentName): StageState => {
    if (!run.plan) return "idle";
    const s = run.agents[name]?.status;
    if (s === "completed") return "done";
    if (s === "failed") return "failed";
    if (ended) return "idle"; // the run ended before this agent reported
    return "active";
  };
  const research = agent("research");
  const developer = agent("developer");

  const answer: StageState = run.final_answer
    ? "done"
    : run.phase === "synthesis" && !ended
      ? "active"
      : ended && run.plan
        ? "failed"
        : "idle";

  const agentsInto: StageState = AGENT_NAMES.some((a) => agent(a) === "active")
    ? "active"
    : research === "idle" && developer === "idle"
      ? "idle"
      : "done";

  return {
    stages: { question: "done", plan, research, developer, answer },
    edges: { plan: edge(plan), agents: edge(agentsInto), answer: edge(answer) },
  };
}
