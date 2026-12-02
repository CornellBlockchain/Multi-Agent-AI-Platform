import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { m, useReducedMotion } from "motion/react";
import { DURATION, EASE } from "../motion/tokens";

/**
 * A container whose height follows its content smoothly. When rows, results
 * or an answer arrive, the box grows over DURATION.slow instead of jumping,
 * so everything below it glides too. Content is clipped only while the height
 * is moving, so tooltips and focus rings are never cut off at rest.
 */
export function AutoHeight({ children, className = "" }: { children: ReactNode; className?: string }) {
  const inner = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const [height, setHeight] = useState<number | "auto">("auto");
  const [moving, setMoving] = useState(false);

  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      setHeight(entry?.borderBoxSize?.[0]?.blockSize ?? el.offsetHeight);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <m.div
      className={className}
      initial={false}
      animate={{ height }}
      transition={reduced ? { duration: 0 } : { duration: DURATION.slow, ease: EASE.standard }}
      onAnimationStart={() => setMoving(true)}
      onAnimationComplete={() => setMoving(false)}
      style={{ overflow: moving ? "hidden" : "visible" }}
    >
      <div ref={inner}>{children}</div>
    </m.div>
  );
}
