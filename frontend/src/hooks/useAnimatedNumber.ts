import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import { DURATION } from "../motion/tokens";
import { easeOutCubic, tweenValue } from "../lib/tween";

/**
 * The value to display while `target` changes: it counts from the previous
 * value to the new one over DURATION.slow. The first value, and every value
 * under reduced motion, is shown at once. Returns null while target is null.
 *
 * A tiny requestAnimationFrame tween rather than Motion's animate(), which
 * would pull the whole animation engine into the main bundle for a number.
 */
export function useAnimatedNumber(target: number | null): number | null {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState<number | null>(target);
  const current = useRef<number | null>(target);

  useEffect(() => {
    const from = current.current;
    if (target === null || from === null || reduced || from === target) {
      current.current = target;
      setShown(target);
      return;
    }
    const start = performance.now();
    const ms = DURATION.slow * 1000;
    let frame = requestAnimationFrame(function step(now) {
      const v = tweenValue(from, target, (now - start) / ms, easeOutCubic);
      current.current = v;
      setShown(v);
      if (v !== target) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [target, reduced]);

  return shown;
}
