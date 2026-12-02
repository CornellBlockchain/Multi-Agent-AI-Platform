import { AnimatePresence, m } from "motion/react";
import type { RunState } from "../types";
import { AGENT_NAMES, isTerminalAgent } from "../types";
import { allSources } from "../lib/timeline";
import { CrossIcon, SpinnerIcon, WarningIcon } from "./icons";
import { SourceItem } from "./Findings";
import { Markdown } from "./Markdown";
import { AutoHeight } from "./AutoHeight";
import { fadeDrop, fadeRise, stagger } from "../motion/tokens";

/** Placeholder lines while the answer is still to come (opacity pulse; static under reduced motion). */
function Skeleton() {
  return (
    <div aria-hidden className="flex max-w-[72ch] flex-col gap-2.5 pt-1">
      {["w-[92%]", "w-[84%]", "w-[88%]", "w-[56%]"].map((w, i) => (
        <span key={w} className={`skeleton block h-2.5 rounded-full bg-stone ${w}`} style={{ animationDelay: `${i * 120}ms` }} />
      ))}
    </div>
  );
}

function Waiting({ run }: { run: RunState }) {
  if (run.phase === "synthesis") {
    return (
      <p className="flex items-center gap-2 text-sm text-ink-muted">
        <SpinnerIcon size={15} className="text-accent" />
        Gemini is combining both agents' findings.
      </p>
    );
  }
  const done = AGENT_NAMES.filter((a) => isTerminalAgent(run.agents[a]?.status)).length;
  return (
    <p className="text-sm text-ink-muted">
      {run.phase === "planning"
        ? "The answer is written after the plan is made and both agents report back."
        : `Waiting for both agents to report: ${done} of 2 finished.`}
    </p>
  );
}

export function AnswerPanel({ run }: { run: RunState | null }) {
  const sources = run ? allSources(run) : [];
  const answer = run?.final_answer ?? null;
  const ended = run && (run.status === "completed" || run.status === "partial" || run.status === "failed");

  return (
    <section
      id="answer"
      aria-labelledby="answer-title"
      className="flex min-w-0 scroll-mt-6 flex-col rounded-xl border border-line bg-surface"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-5 pt-4 pb-3.5 sm:px-6">
        <h2 id="answer-title" className="text-[1.25rem] leading-tight font-semibold tracking-[-0.01em] text-ink">
          Combined answer
        </h2>
        <p className="text-2xs text-ink-faint">Written by Gemini from both agents' findings</p>
      </div>

      <AutoHeight>
      <div className="grid grid-cols-1 gap-8 px-5 pt-5 pb-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-5">
          {!run && <p className="text-sm text-ink-faint">The answer appears here once both agents have reported.</p>}

          {run?.status === "partial" && (
            <m.div
              variants={fadeDrop}
              initial="hidden"
              animate="show"
              className="flex items-start gap-2.5 rounded-lg border border-amber/40 bg-amber-wash px-4 py-3 text-sm text-amber-ink"
            >
              <WarningIcon size={16} className="mt-0.5 shrink-0" />
              <p>
                <span className="font-semibold">Partial result.</span>{" "}
                {run.error ?? "One agent did not finish; the answer uses the findings that were returned."}
              </p>
            </m.div>
          )}

          {run?.status === "failed" && (
            <m.div
              variants={fadeDrop}
              initial="hidden"
              animate="show"
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-danger/40 bg-danger-wash px-4 py-3 text-sm text-danger-ink"
            >
              <CrossIcon size={16} className="mt-0.5 shrink-0" />
              <p>
                <span className="font-semibold">No answer was generated.</span> {run.error ?? "The run failed."}
                {sources.length > 0 && " The findings that were returned are listed in the agent lanes."}
              </p>
            </m.div>
          )}

          {run && !ended && <Waiting run={run} />}
          {run && !ended && !answer && <Skeleton />}

          {/* initial={false}: an answer already there on page load is shown still. */}
          <AnimatePresence initial={false}>
            {answer && (
              <m.div key="answer" variants={fadeRise} initial="hidden" animate="show">
                <Markdown text={answer} className="answer-prose" />
              </m.div>
            )}
          </AnimatePresence>
          {!answer && (
            ended &&
            run.status !== "failed" && (
              <p className="text-sm text-ink-muted">
                The final answer couldn't be generated. {run.error ?? ""} The agents' findings are still shown in their lanes.
              </p>
            )
          )}
        </div>

        <div className="min-w-0 lg:border-l lg:border-line lg:pl-6">
          <h3 className="eyebrow mb-1 flex items-baseline gap-2">
            Sources
            <span className="tabular-nums tracking-normal">{sources.length}</span>
          </h3>
          {sources.length > 0 && (ended || answer) ? (
            <>
              <p className="mb-1 text-2xs text-ink-faint">Numbered as the answer cites them: [S1], [S2], …</p>
              <m.ul variants={stagger(0.12, 0.05)} initial="hidden" animate="show" className="divide-y divide-line">
                {/* allSources orders and de-duplicates exactly as the backend numbers
                    sources for Gemini (backend/app/synthesis.py), so S{n} matches [Sn]. */}
                {sources.map((s, i) => (
                  <SourceItem
                    key={s.key}
                    variants={fadeRise}
                    source={s}
                    marker={
                      <span
                        className={`lane-${s.agent} mt-0.5 h-fit shrink-0 rounded-lg border border-line bg-paper px-2 py-0.5 text-2xs font-medium tabular-nums text-[var(--lane-ink)]`}
                      >
                        S{i + 1} · {s.agent === "research" ? "Research" : "Developer"}
                      </span>
                    }
                  />
                ))}
              </m.ul>
            </>
          ) : (
            <p className="text-sm text-ink-faint">Listed here once the agents report.</p>
          )}
        </div>
      </div>
      </AutoHeight>
    </section>
  );
}
