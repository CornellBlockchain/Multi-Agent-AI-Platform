import { describe, expect, it } from "vitest";
import { charsAt, typingSchedule } from "./typing";
import { EXAMPLE_QUESTION } from "../api/mockScenarios";

describe("typingSchedule", () => {
  it("types at a steady pace and pauses after punctuation", () => {
    const t = typingSchedule("ab. cd, e");
    expect(t[1]! - t[0]!).toBe(18);
    expect(t[3]! - t[2]!).toBe(18 + 150); // the character after "." waits
    expect(t.every((v, i) => i === 0 || v > t[i - 1]!)).toBe(true);
  });

  it("types the demo question in a readable 7-11 seconds", () => {
    const total = typingSchedule(EXAMPLE_QUESTION).at(-1)!;
    expect(total).toBeGreaterThan(7000);
    expect(total).toBeLessThan(11000);
  });
});

describe("charsAt", () => {
  it("counts the characters due by a moment", () => {
    const t = typingSchedule("hello");
    expect(charsAt(t, 0)).toBe(0);
    expect(charsAt(t, 18)).toBe(1);
    expect(charsAt(t, 54)).toBe(3);
    expect(charsAt(t, 10_000)).toBe(5);
  });
});
