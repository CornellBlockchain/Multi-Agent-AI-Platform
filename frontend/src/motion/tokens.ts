/**
 * The dashboard's motion vocabulary. Every animation uses these values, so
 * motion feels like one system: short, purposeful, and never decorative.
 * CSS-only effects use the same curves (index.css: --ease-standard, ...).
 */
import type { Transition, Variants } from "motion/react";

/** Seconds. fast: icon swaps and presses. base: most state changes. slow: entrances. intro: page load. */
export const DURATION = { fast: 0.16, base: 0.24, slow: 0.4, intro: 0.6 } as const;

type Curve = [number, number, number, number];

/** standard: moves within the page. emphasized: things arriving. exit: things leaving. */
export const EASE: Record<"standard" | "emphasized" | "exit", Curve> = {
  standard: [0.2, 0, 0, 1],
  emphasized: [0.05, 0.7, 0.1, 1],
  exit: [0.3, 0, 0.8, 0.15],
};

/** Springs for layout moves and indicators (snappy) and for values that settle (gentle). No overshoot. */
export const SPRING = {
  snappy: { type: "spring", stiffness: 520, damping: 44, mass: 1 },
  gentle: { type: "spring", stiffness: 240, damping: 32, mass: 1 },
} as const satisfies Record<string, Transition>;

/** Delay between siblings in a staggered entrance. */
export const STAGGER = 0.035;

const arrive: Transition = { duration: DURATION.slow, ease: EASE.emphasized };
const leave: Transition = { duration: DURATION.fast, ease: EASE.exit };

/** Opacity plus a short rise: content arriving. */
export const fadeRise: Variants = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: arrive },
  exit: { opacity: 0, y: -4, transition: leave },
};

/** Opacity plus a short drop: banners and notices arriving from above. */
export const fadeDrop: Variants = {
  hidden: { opacity: 0, y: -6 },
  show: { opacity: 1, y: 0, transition: arrive },
  exit: { opacity: 0, y: -6, transition: leave },
};

/** Opacity only: text that changes in place. */
export const fadeIn: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { duration: DURATION.base, ease: EASE.standard } },
  exit: { opacity: 0, transition: leave },
};

/** Slight scale: icons and small marks swapping. */
export const popIn: Variants = {
  hidden: { opacity: 0, scale: 0.6 },
  show: { opacity: 1, scale: 1, transition: { duration: DURATION.base, ease: EASE.emphasized } },
  exit: { opacity: 0, scale: 0.6, transition: leave },
};

/** A parent whose children enter one after another. */
export function stagger(delayChildren = 0, step = STAGGER): Variants {
  return { hidden: {}, show: { transition: { staggerChildren: step, delayChildren } } };
}
