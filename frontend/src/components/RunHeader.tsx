import { Fragment, useEffect, useMemo, useState, type CSSProperties } from "react";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { analyzeQuestion, type PartKind } from "../lib/questionParts";
import type { Plan, RunState } from "../types";
import { isTerminalRun } from "../types";
import type { FollowerState } from "../lib/runFollower";
import { formatClock, formatTimeOfDay } from "../lib/format";
import { CheckIcon, CrossIcon, OfflineIcon, QueuedIcon, SpinnerIcon, WarningIcon } from "./icons";
import { StatusLabel } from "./Status";
import { DURATION, EASE, fadeDrop, fadeRise, popIn } from "../motion/tokens";

type StepState = "done" | "current" | "upcoming" | "failed" | "skipped" | "partial";

const PHASES = ["planning", "agents", "synthesis", "done"] as const;

export function phaseSteps(run: RunState): { label: string; state: StepState }[] {
  const labels = ["Planning", "Agents working", "Combining findings", "Done"];
  const idx = Math.max(0, PHASES.indexOf(run.phase));

  if (run.status === "completed") return labels.map((label) => ({ label, state: "done" }));
  if (run.status === "partial") {
    return labels.map((label, i) => (i < 3 ? { label, state: "done" } : { label: "Partial", state: "partial" }));
  }
  if (run.status === "failed") {
    // Planning failed if no plan; agents failed if none completed; otherwise synthesis.
    const anyCompleted = Object.values(run.agents).some((a) => a?.status === "completed");
    const failIdx = !run.plan ? 0 : !anyCompleted || run.phase === "agents" ? 1 : 2;
    const effective = run.phase === "done" ? failIdx : Math.min(idx, failIdx);
    return labels.map((label, i) => {
      if (i === 3) return { label: "Failed", state: "failed" };
      if (i < effective) return { label, state: "done" };
      if (i === effective) return { label, state: "failed" };
      return { label, state: "skipped" };
    });
  }
  return labels.map((label, i) => ({ label, state: i < idx ? "done" : i === idx ? "current" : "upcoming" }));
}

const READING = "Reading the question";

/**
 * The workflow with the dashboard's own first step: reading the question,
 * while its parts are highlighted. It is done once that has played, or as soon
 * as the plan exists.
 */
export function workflowSteps(run: RunState, read: boolean): { label: string; state: StepState }[] {
  const steps = phaseSteps(run);
  if (read || run.plan || isTerminalRun(run.status)) return [{ label: READING, state: "done" }, ...steps];
  return [
    { label: READING, state: "current" },
    ...steps.map((s) => (s.state === "current" ? { ...s, state: "upcoming" as const } : s)),
  ];
}

const KIND_LABEL: Record<PartKind, string> = {
  research: "Research agent",
  developer: "Developer agent",
  answer: "Combined answer",
  context: "Context",
};
const KIND_ORDER: PartKind[] = ["research", "developer", "answer", "context"];
const SWEEP_MS = 170; // between parts; matches .q-seg in index.css
const SWEEP_LENGTH_MS = 560;

/**
 * The question, read part by part: each request is highlighted in the colour
 * of whoever handles it, one after another, then a legend explains the
 * colours. Calls onRead when the last highlight has landed.
 */
function QuestionText({ question, plan, onRead }: { question: string; plan: Plan | null; onRead: () => void }) {
  const parts = useMemo(() => analyzeQuestion(question, plan), [question, plan]);
  const reduced = useReducedMotion();
  const [lit, setLit] = useState(false);
  const clauses = parts.filter((p) => p.kind).length;
  const total = reduced ? 0 : clauses * SWEEP_MS + SWEEP_LENGTH_MS;

  useEffect(() => {
    // Two frames: the parts paint unlit once, so the sweep has a start.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setLit(true));
    });
    const done = setTimeout(onRead, total);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(done);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const kinds = KIND_ORDER.filter((k) => parts.some((p) => p.kind === k));
  let order = 0;
  return (
    <>
      <p
        className={`max-w-[72ch] text-[1.25rem] leading-[1.6] font-semibold tracking-[-0.01em] break-words text-ink ${lit ? "q-lit" : ""}`}
      >
        {parts.map((p, i) =>
          p.kind ? (
            <span key={i} title={KIND_LABEL[p.kind]} className={`q-seg q-${p.kind}`} style={{ "--i": order++ } as CSSProperties}>
              {p.text}
            </span>
          ) : (
            <Fragment key={i}>{p.text}</Fragment>
          ),
        )}
      </p>
      <m.ul
        aria-label="Who handles each part of the question"
        className="flex flex-wrap gap-x-4 gap-y-1 text-2xs text-ink-muted"
        initial={{ opacity: 0, y: 4 }}
        animate={lit ? { opacity: 1, y: 0 } : undefined}
        transition={{ duration: DURATION.slow, ease: EASE.emphasized, delay: total / 1000 - 0.2 }}
      >
        {kinds.map((k) => (
          <li key={k} className="flex items-center gap-1.5">
            <span aria-hidden className={`q-seg q-${k} q-swatch inline-block h-2.5 w-4`} />
            {KIND_LABEL[k]}
          </li>
        ))}
      </m.ul>
    </>
  );
}

function Glyph({ state }: { state: StepState }) {
  switch (state) {
    case "done":
      return <CheckIcon size={14} className="text-ink" />;
    case "current":
      return <SpinnerIcon size={14} className="text-accent" />;
    case "failed":
      return <CrossIcon size={14} className="text-danger" />;
    case "partial":
      return <WarningIcon size={14} className="text-amber" />;
    default:
      return <QueuedIcon size={14} className="text-ink-faint" />;
  }
}

/** The step's glyph pops when its state changes; the current step breathes. */
function StepIcon({ state }: { state: StepState }) {
  return (
    <span className={`relative inline-flex h-3.5 w-3.5 shrink-0 rounded-full ${state === "current" ? "step-pulse" : ""}`}>
      <AnimatePresence mode="popLayout" initial={false}>
        <m.span key={state} className="inline-flex" variants={popIn} initial="hidden" animate="show" exit="exit">
          <Glyph state={state} />
        </m.span>
      </AnimatePresence>
    </span>
  );
}

/** The line between two steps fills from the left once the earlier step is done. */
function StepConnector({ filled }: { filled: boolean }) {
  return (
    <span aria-hidden className="relative mx-1 hidden h-px w-6 overflow-hidden bg-line-strong sm:block">
      <m.span
        className="absolute inset-0 origin-left bg-ink"
        initial={false}
        animate={{ scaleX: filled ? 1 : 0 }}
        transition={{ duration: DURATION.slow, ease: EASE.emphasized }}
      />
    </span>
  );
}

const STEP_SR: Record<StepState, string> = {
  done: "done",
  current: "in progress",
  upcoming: "not started",
  failed: "failed",
  skipped: "skipped",
  partial: "finished with missing findings",
};

interface Props {
  state: FollowerState;
  now: number;
}

export function RunHeader({ state, now }: Props) {
  const run = state.run;
  const question = run?.query ?? state.query ?? "";
  const startedAt = run ? Date.parse(run.started_at) : null;
  const end = state.finishedAt ?? now;
  const elapsed = startedAt !== null && !Number.isNaN(startedAt) ? end - startedAt : null;
  const terminal = isTerminalRun(run?.status);
  // Which question has finished its reading animation (a new question reads again).
  const [readQuestion, setReadQuestion] = useState<string | null>(null);

  return (
    <m.section aria-label="Current run" variants={fadeRise} initial="hidden" animate="show" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <p className="eyebrow">Question</p>
        <QuestionText key={question} question={question} plan={run?.plan ?? null} onRead={() => setReadQuestion(question)} />
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        {run ? (
          <StatusLabel status={run.status} />
        ) : (
          <span className="inline-flex items-center gap-1.5 text-sm text-ink-muted">
            <SpinnerIcon size={15} className="text-accent" />
            {state.submitting ? "Sending question" : "Waiting for the first update"}
          </span>
        )}

        {run && (
          <ol className="flex flex-wrap items-center gap-x-3 gap-y-2 sm:gap-x-1" aria-label="Workflow">
            {workflowSteps(run, readQuestion === question).map((s, i, steps) => (
              <li key={i} className="flex items-center gap-1">
                {i > 0 && <StepConnector filled={steps[i - 1]?.state === "done"} />}
                <StepIcon state={s.state} />
                <span
                  className={`text-sm transition-colors duration-300 ${
                    s.state === "current"
                      ? "font-semibold text-ink"
                      : s.state === "upcoming" || s.state === "skipped"
                        ? "text-ink-faint"
                        : s.state === "failed"
                          ? "text-danger-ink"
                          : s.state === "partial"
                            ? "text-amber-ink"
                            : "text-ink-muted"
                  }`}
                >
                  {s.label}
                </span>
                <span className="sr-only">({STEP_SR[s.state]})</span>
              </li>
            ))}
          </ol>
        )}

        {elapsed !== null && (
          <p className="text-sm text-ink-muted">
            {terminal ? "Took" : "Elapsed"} <span className="font-medium tabular-nums text-ink">{formatClock(elapsed)}</span>
          </p>
        )}

        {run?.final_answer && (
          <a href="#answer" className="text-sm text-accent underline underline-offset-4">
            Jump to the answer
          </a>
        )}
      </div>

      <AnimatePresence initial={false}>
      {state.connection === "offline" && state.following && (
        <m.div
          key="offline"
          variants={fadeDrop}
          initial="hidden"
          animate="show"
          exit="exit"
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-amber/40 bg-amber-wash px-4 py-3 text-sm text-amber-ink"
        >
          <OfflineIcon size={16} className="mt-0.5 shrink-0" />
          <p>
            <span className="font-semibold">Connection to the backend lost.</span>{" "}
            {state.lastUpdatedAt
              ? `Showing the last update from ${formatTimeOfDay(state.lastUpdatedAt)}.`
              : "No update has arrived yet."}{" "}
            Agents may still be working; this view refreshes when the connection returns.
            <span className="sr-only"> {state.connectionMessage}</span>
          </p>
        </m.div>
      )}
      </AnimatePresence>

      {state.followError && (
        <m.div
          variants={fadeDrop}
          initial="hidden"
          animate="show"
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-danger/40 bg-danger-wash px-4 py-3 text-sm text-danger-ink"
        >
          <CrossIcon size={16} className="mt-0.5 shrink-0" />
          <p>{state.followError}</p>
        </m.div>
      )}
    </m.section>
  );
}
