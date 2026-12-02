import { useRef } from "react";
import { AnimatePresence, m } from "motion/react";
import type { AgentStatus, RunStatus } from "../types";
import type { CallStatus } from "../lib/timeline";
import { popIn } from "../motion/tokens";
import { CheckIcon, CrossIcon, DrawnCheckIcon, DrawnCrossIcon, QueuedIcon, SpinnerIcon, StopIcon, WarningIcon } from "./icons";

type AnyStatus = AgentStatus | RunStatus | CallStatus | "idle";

const LABELS: Record<AnyStatus, string> = {
  idle: "Waiting for a question",
  queued: "Queued",
  running: "Running",
  completed: "Completed",
  partial: "Partial",
  failed: "Failed",
  stopped: "Stopped",
};

const TONE: Record<AnyStatus, string> = {
  idle: "text-ink-faint",
  queued: "text-ink-faint",
  running: "text-accent",
  completed: "text-mint-ink",
  partial: "text-amber",
  failed: "text-danger",
  stopped: "text-amber",
};

function Glyph({ status, size, drawn }: { status: AnyStatus; size: number; drawn: boolean }) {
  switch (status) {
    case "running":
      return <SpinnerIcon size={size} />;
    case "completed":
      return drawn ? <DrawnCheckIcon size={size} /> : <CheckIcon size={size} />;
    case "failed":
      return drawn ? <DrawnCrossIcon size={size} /> : <CrossIcon size={size} />;
    case "partial":
      return <WarningIcon size={size} />;
    case "stopped":
      return <StopIcon size={size} />;
    default:
      return <QueuedIcon size={size} />;
  }
}

/**
 * Status glyph. Colour is never the only signal: every glyph has a distinct
 * shape and is paired with a text label (visible or screen-reader only).
 *
 * When the status changes the glyphs cross-fade, and a check or cross that
 * appears because something just finished draws itself. A status that was
 * already there when the icon mounted (e.g. after a page reload) is shown
 * still, so polling never replays an animation.
 */
export function StatusIcon({ status, size = 16, className = "" }: { status: AnyStatus; size?: number; className?: string }) {
  const firstStatus = useRef(status);
  const changed = status !== firstStatus.current;
  return (
    <span className={`relative inline-flex shrink-0 ${TONE[status]} ${className}`} style={{ width: size, height: size }}>
      <AnimatePresence mode="popLayout" initial={false}>
        <m.span key={status} className="inline-flex" variants={popIn} initial="hidden" animate="show" exit="exit">
          <Glyph status={status} size={size} drawn={changed} />
        </m.span>
      </AnimatePresence>
    </span>
  );
}

export function StatusLabel({ status, className = "" }: { status: AnyStatus; className?: string }) {
  const tone =
    status === "failed"
      ? "text-danger-ink"
      : status === "partial" || status === "stopped"
        ? "text-amber-ink"
        : status === "idle" || status === "queued"
          ? "text-ink-faint"
          : "text-ink";
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm font-medium ${tone} ${className}`}>
      <StatusIcon status={status} size={15} />
      {LABELS[status]}
    </span>
  );
}

export function statusText(status: AnyStatus): string {
  return LABELS[status];
}
