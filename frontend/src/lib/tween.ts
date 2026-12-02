/** Decelerating curve for values settling on their new number (close to EASE.standard). */
export function easeOutCubic(t: number): number {
  return 1 - (1 - t) ** 3;
}

/** The value at progress t (0..1, clamped) of a tween from `from` to `to`; exactly `to` at the end. */
export function tweenValue(from: number, to: number, t: number, ease: (t: number) => number): number {
  if (t >= 1) return to;
  if (t <= 0) return from;
  return from + (to - from) * ease(t);
}
