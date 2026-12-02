import type { ServiceName, Setup } from "../types";

/** Where each service's settings live in a local checkout. */
export const SETTINGS_FILE: Record<ServiceName, string> = {
  backend: "backend/.env",
  research: "agents/research/.env",
  developer: "agents/developer/.env",
};

const SERVICE_LABEL: Record<ServiceName, string> = {
  backend: "Backend",
  research: "Research agent",
  developer: "Developer agent",
};

/** What a missing optional setting costs, so the notice can say which tool stops working. */
const OPTIONAL_EFFECT: Record<string, string> = {
  BRAVE_API_KEY: "web search won't work",
  GITHUB_TOKEN: "GitHub search and repository tools won't work",
  SANDBOX_URL: "Python and C++ runs won't work",
  COURSE_NOTES_DIR: "course notes search won't work",
};

export interface SetupIssue {
  service: ServiceName;
  /** True when every run will fail (or lose this agent) until it is fixed. */
  blocking: boolean;
  text: string;
}

/** The problems in a health report, blocking ones first. Empty when all is set up. */
export function setupIssues(setup: Setup | null): SetupIssue[] {
  if (!setup) return [];
  const issues: SetupIssue[] = [];
  for (const service of ["backend", "research", "developer"] as const) {
    const s = setup[service];
    const label = SERVICE_LABEL[service];
    if (!s.reachable) {
      issues.push({ service, blocking: true, text: `${label} is not reachable from the backend.` });
      continue;
    }
    const required = s.missing.filter((m) => m === "GEMINI_API_KEY");
    const optional = s.missing.filter((m) => m !== "GEMINI_API_KEY");
    if (required.length) {
      issues.push({
        service,
        blocking: true,
        text:
          service === "backend"
            ? `${label}: GEMINI_API_KEY is not set, so no run can be planned.`
            : `${label}: GEMINI_API_KEY is not set, so this agent will fail every task.`,
      });
    }
    for (const m of optional) {
      issues.push({ service, blocking: false, text: `${label}: ${m} is not set, so ${OPTIONAL_EFFECT[m] ?? "some tools won't work"}.` });
    }
  }
  return issues.sort((a, b) => Number(b.blocking) - Number(a.blocking));
}
