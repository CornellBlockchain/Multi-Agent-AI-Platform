import { describe, expect, it } from "vitest";
import { setupIssues } from "./setup";
import type { Setup } from "../types";

const ready: Setup = {
  backend: { reachable: true, missing: [] },
  research: { reachable: true, missing: [] },
  developer: { reachable: true, missing: [] },
};

describe("setupIssues", () => {
  it("is empty when every service is ready, or when the backend did not report", () => {
    expect(setupIssues(ready)).toEqual([]);
    expect(setupIssues(null)).toEqual([]);
  });

  it("lists a missing Gemini key as blocking, before optional keys", () => {
    const issues = setupIssues({
      ...ready,
      research: { reachable: true, missing: ["BRAVE_API_KEY", "GEMINI_API_KEY"] },
    });
    expect(issues.map((i) => [i.service, i.blocking])).toEqual([
      ["research", true],
      ["research", false],
    ]);
    expect(issues[1]?.text).toContain("web search won't work");
  });

  it("reports an unreachable agent as blocking and ignores its (unknown) settings", () => {
    const issues = setupIssues({ ...ready, developer: { reachable: false, missing: [] } });
    expect(issues).toEqual([{ service: "developer", blocking: true, text: "Developer agent is not reachable from the backend." }]);
  });
});
