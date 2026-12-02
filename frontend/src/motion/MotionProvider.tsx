import type { ReactNode } from "react";
import { LazyMotion, MotionConfig } from "motion/react";
import { DURATION, EASE } from "./tokens";

const loadFeatures = () => import("./features").then((module) => module.default);

/**
 * Motion for the whole app. `strict` makes any full `motion.*` component an
 * error (use the light `m.*` ones), and reducedMotion="user" follows the
 * operating system: with "reduce motion" on, transform and layout animations
 * are skipped and only short fades remain.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={loadFeatures} strict>
      <MotionConfig reducedMotion="user" transition={{ duration: DURATION.base, ease: EASE.standard }}>
        {children}
      </MotionConfig>
    </LazyMotion>
  );
}
