import { describe, expect, it } from "vitest";
import { easeOutCubic, tweenValue } from "./tween";
import { DURATION, EASE } from "../motion/tokens";

describe("tweenValue", () => {
  it("starts at the old value, ends exactly at the new one, and moves monotonically", () => {
    expect(tweenValue(4, 9, 0, easeOutCubic)).toBe(4);
    expect(tweenValue(4, 9, 1, easeOutCubic)).toBe(9);
    expect(tweenValue(4, 9, 7, easeOutCubic)).toBe(9); // a late frame lands on the target
    const samples = [0.1, 0.3, 0.5, 0.7, 0.9].map((t) => tweenValue(4, 9, t, easeOutCubic));
    expect(samples).toEqual([...samples].sort((a, b) => a - b));
    expect(samples[2]).toBeGreaterThan(6.5); // decelerates: past halfway at half time
  });

  it("counts down as well as up", () => {
    expect(tweenValue(10, 2, 1, easeOutCubic)).toBe(2);
    expect(tweenValue(10, 2, 0.5, easeOutCubic)).toBeLessThan(6);
  });
});

describe("motion tokens", () => {
  it("keep durations ordered and short", () => {
    expect(DURATION.fast).toBeLessThan(DURATION.base);
    expect(DURATION.base).toBeLessThan(DURATION.slow);
    expect(DURATION.slow).toBeLessThan(DURATION.intro);
    expect(DURATION.intro).toBeLessThanOrEqual(0.6);
  });

  it("use valid cubic-bezier curves", () => {
    for (const [x1, , x2] of Object.values(EASE)) {
      expect(x1).toBeGreaterThanOrEqual(0);
      expect(x2).toBeLessThanOrEqual(1);
    }
  });
});
