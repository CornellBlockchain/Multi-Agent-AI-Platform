import { AGENT_NAMES, type AgentName, type RunState } from "../types";
import { allSources, collectEvents, type CallStatus, type ToolCall } from "./timeline";

/** Tool-call outcomes, in the fixed order every view shows them. */
export const OUTCOMES: readonly CallStatus[] = ["completed", "running", "failed", "stopped"];

export type OutcomeCounts = Record<CallStatus, number>;

export interface AgentStats {
  calls: number;
  outcomes: OutcomeCounts;
  /** Sum of finished calls' durations. */
  toolTimeMs: number;
  sources: number;
  artifacts: number;
  /** First to last tool event, or to `now` while the agent still runs. */
  activeMs: number | null;
}

export interface ToolStats {
  key: string;
  tool: string;
  agent: AgentName;
  calls: number;
  failed: number;
  totalMs: number;
}

export interface RunStats {
  calls: number;
  outcomes: OutcomeCounts;
  toolTimeMs: number;
  /** De-duplicated per agent, exactly as the answer numbers them. */
  sources: number;
  artifacts: number;
  events: number;
  /** Distinct [S#] citations in the final answer. */
  citations: number;
  answerWords: number;
  agents: Record<AgentName, AgentStats>;
  /** One row per (agent, tool), most time first. */
  tools: ToolStats[];
}

function emptyOutcomes(): OutcomeCounts {
  return { completed: 0, running: 0, failed: 0, stopped: 0 };
}

/** Distinct sources cited, in any bracket form: [S1], [S1, S3], [S2; research findings]. */
export function countCitations(answer: string | null): number {
  if (!answer) return 0;
  const cited = new Set<string>();
  for (const group of answer.match(/\[[^\]\n]*\]/g) ?? []) {
    for (const ref of group.match(/\bS\d+\b/g) ?? []) cited.add(ref);
  }
  return cited.size;
}

/** Words of prose, not counting citation markers or Markdown symbols. */
export function countWords(text: string | null): number {
  if (!text) return 0;
  const prose = text.replace(/\[[^\]\n]*\bS\d+\b[^\]\n]*\]/g, " ");
  return (prose.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) ?? []).length;
}

export function runStats(run: RunState, calls: ToolCall[], now: number): RunStats {
  const outcomes = emptyOutcomes();
  const agents = {} as Record<AgentName, AgentStats>;
  const tools = new Map<string, ToolStats>();
  let toolTimeMs = 0;

  for (const agent of AGENT_NAMES) {
    const result = run.agents[agent]?.result ?? null;
    agents[agent] = {
      calls: 0,
      outcomes: emptyOutcomes(),
      toolTimeMs: 0,
      sources: 0,
      artifacts: result?.artifacts.length ?? 0,
      activeMs: null,
    };
  }
  for (const s of allSources(run)) agents[s.agent].sources += 1;

  const spans: Partial<Record<AgentName, { first: number; last: number }>> = {};
  for (const c of calls) {
    const a = agents[c.agent];
    if (!a) continue;
    a.calls += 1;
    a.outcomes[c.status] += 1;
    outcomes[c.status] += 1;
    const ms = c.status === "running" || c.durationMs === null ? 0 : c.durationMs;
    a.toolTimeMs += ms;
    toolTimeMs += ms;

    const key = `${c.agent}::${c.tool}`;
    const t = tools.get(key) ?? { key, tool: c.tool, agent: c.agent, calls: 0, failed: 0, totalMs: 0 };
    t.calls += 1;
    if (c.status === "failed") t.failed += 1;
    t.totalMs += ms;
    tools.set(key, t);

    for (const at of [c.startedAt, c.endedAt]) {
      if (at === null) continue;
      const span = spans[c.agent];
      spans[c.agent] = span ? { first: Math.min(span.first, at), last: Math.max(span.last, at) } : { first: at, last: at };
    }
  }

  for (const agent of AGENT_NAMES) {
    const span = spans[agent];
    if (!span) continue;
    const running = run.agents[agent]?.status === "running";
    agents[agent].activeMs = Math.max(0, (running ? now : span.last) - span.first);
  }

  return {
    calls: calls.length,
    outcomes,
    toolTimeMs,
    sources: AGENT_NAMES.reduce((n, a) => n + agents[a].sources, 0),
    artifacts: AGENT_NAMES.reduce((n, a) => n + agents[a].artifacts, 0),
    events: collectEvents(run).length,
    citations: countCitations(run.final_answer),
    answerWords: countWords(run.final_answer),
    agents,
    tools: [...tools.values()].sort((a, b) => b.totalMs - a.totalMs || b.calls - a.calls),
  };
}
