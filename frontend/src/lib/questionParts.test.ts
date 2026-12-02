import { describe, expect, it } from "vitest";
import { analyzeQuestion, classifyClause } from "./questionParts";
import { EXAMPLE_QUESTION } from "../api/mockScenarios";

describe("analyzeQuestion", () => {
  it("splits the demo question into its requests and labels who handles each", () => {
    const parts = analyzeQuestion(EXAMPLE_QUESTION).filter((p) => p.kind);
    expect(parts.map((p) => [p.kind, p.text.slice(0, 22)])).toEqual([
      ["context", "I'm adding semantic se"],
      ["research", "Why can't a normal B-t"],
      ["research", "how does HNSW solve it"],
      ["answer", "and should I use FAISS"],
      ["research", "Use the HNSW paper and"],
      ["developer", "time an exact brute-fo"],
      ["developer", "estimate in Python the"],
      ["developer", "compare FAISS, pgvecto"],
      ["developer", "and show pgvector's se"],
    ]);
  });

  it("keeps every character, so the question reads exactly as typed", () => {
    for (const q of [EXAMPLE_QUESTION, "hello", "  Why?  Run it in C++, and compare A, B and C.  "]) {
      expect(analyzeQuestion(q).map((p) => p.text).join("")).toBe(q);
    }
  });

  it("follows Gemini's plan when it clearly assigns a request to the other agent", () => {
    const q = "Explain the benchmark results, and list the theory behind them.";
    const plan = { research: "List the theory behind the results", developer: "Explain and rerun the benchmark results with timing code" };
    const kinds = analyzeQuestion(q, plan).filter((p) => p.kind).map((p) => p.kind);
    expect(kinds).toEqual(["developer", "research"]);
  });
});

describe("classifyClause", () => {
  it("recognises decisions, code work, research and framing", () => {
    expect(classifyClause("Which one should I pick for my app?")).toBe("answer");
    expect(classifyClause("benchmark it in Python")).toBe("developer");
    expect(classifyClause("cite two papers on it")).toBe("research");
    expect(classifyClause("I'm building a chat app for my club.")).toBe("context");
  });
});
