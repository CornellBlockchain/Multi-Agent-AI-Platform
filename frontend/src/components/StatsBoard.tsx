import { useState, type ReactNode } from "react";
import { AnimatePresence, m } from "motion/react";
import { useAnimatedNumber } from "../hooks/useAnimatedNumber";
import { AutoHeight } from "./AutoHeight";
import { DURATION, EASE, fadeRise, SPRING, stagger } from "../motion/tokens";
import { AGENT_NAMES, type AgentName, type RunState } from "../types";
import type { CallStatus } from "../lib/timeline";
import { OUTCOMES, type OutcomeCounts, type RunStats } from "../lib/stats";
import { formatClock, formatDuration, humanizeTool, plural } from "../lib/format";
import { StatusIcon, StatusLabel } from "./Status";

/** Status colours for outcome marks. Text never wears them; labels stay in ink. */
const OUTCOME_COLOR: Record<CallStatus, string> = {
  completed: "var(--color-mint)",
  running: "var(--color-accent)",
  failed: "var(--color-danger)",
  stopped: "var(--color-amber)",
};
const OUTCOME_LABEL: Record<CallStatus, string> = {
  completed: "Completed",
  running: "Running",
  failed: "Failed",
  stopped: "Stopped",
};
const AGENT_LABEL: Record<AgentName, string> = { research: "Research", developer: "Developer" };

interface Props {
  run: RunState | null;
  stats: RunStats | null;
  elapsedMs: number | null;
}

export function StatsBoard({ run, stats, elapsedMs }: Props) {
  const finished = stats ? stats.outcomes.completed + stats.outcomes.failed + stats.outcomes.stopped : 0;
  const successRate = stats && finished > 0 ? Math.round((stats.outcomes.completed / finished) * 100) : null;
  const dash = "—";

  return (
    <section id="stats" aria-labelledby="stats-title" className="scroll-mt-6">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="stats-title" className="text-[1.25rem] leading-tight font-semibold tracking-[-0.01em] text-ink">
          Run statistics
        </h2>
        <p className="text-2xs text-ink-faint">
          {run ? "Live from this run's events" : "Shown once a question is asked"}
        </p>
      </div>

      <m.dl variants={stagger(0.1)} initial="hidden" animate="show" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Elapsed" text={elapsedMs === null ? dash : formatClock(elapsedMs)} note={run ? phaseNote(run) : undefined} />
        <Tile
          label="Tool calls"
          value={stats?.calls ?? null}
          format={count}
          note={stats ? `${stats.outcomes.running} running · ${stats.outcomes.failed} failed` : undefined}
        />
        <Tile
          label="Success rate"
          value={successRate}
          format={(n) => `${Math.round(n)}%`}
          note={stats && finished > 0 ? `${stats.outcomes.completed} of ${plural(finished, "finished call")}` : undefined}
        />
        <Tile
          label="Tool time"
          value={stats?.toolTimeMs ?? null}
          format={(n) => formatDuration(n)}
          note={stats ? "Summed across both agents" : undefined}
        />
        <Tile
          label="Sources"
          value={stats?.sources ?? null}
          format={count}
          note={stats ? `${stats.agents.research.sources} research · ${stats.agents.developer.sources} developer` : undefined}
        />
        <Tile
          label="Artifacts"
          value={stats?.artifacts ?? null}
          format={count}
          note={stats ? `${stats.agents.research.artifacts} research · ${stats.agents.developer.artifacts} developer` : undefined}
        />
        <Tile label="Events received" value={stats?.events ?? null} format={count} note={stats ? "Tool started and finished updates" : undefined} />
        <Tile
          label="Answer"
          value={stats && stats.answerWords > 0 ? stats.answerWords : null}
          format={(n) => plural(Math.round(n), "word")}
          note={stats && stats.answerWords > 0 ? plural(stats.citations, "citation") : undefined}
        />
      </m.dl>

      <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
        <AgentTable run={run} stats={stats} />
        <ToolTime stats={stats} />
      </div>
    </section>
  );
}

function phaseNote(run: RunState): string {
  if (run.status === "completed" || run.status === "partial" || run.status === "failed") return "Run finished";
  return { planning: "Planning", agents: "Agents working", synthesis: "Combining findings", done: "Done" }[run.phase];
}

const count = (n: number) => String(Math.round(n));

/**
 * One figure. A numeric value counts from its previous value to the new one
 * (useAnimatedNumber); `text` (the elapsed clock) is shown as is.
 */
function Tile({
  label,
  value = null,
  format = count,
  text,
  note,
}: {
  label: string;
  value?: number | null;
  format?: (n: number) => string;
  text?: string;
  note?: string;
}) {
  const shown = useAnimatedNumber(value);
  const display = text ?? (shown === null ? "—" : format(shown));
  return (
    <m.div variants={fadeRise} className="flex min-w-0 flex-col rounded-xl border border-line bg-surface p-4">
      <dt className="text-2xs font-medium text-ink-faint">{label}</dt>
      <dd className="mt-1 truncate text-[1.25rem] leading-tight font-semibold tabular-nums tracking-[-0.01em] text-ink">
        {display}
      </dd>
      {/* Always present (blank until there is a note), so the tile never changes height. */}
      <dd className="mt-1 truncate text-2xs text-ink-faint">{note ?? "\u00a0"}</dd>
    </m.div>
  );
}

function Card({ title, children, hint }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <m.div variants={fadeRise} initial="hidden" animate="show" className="min-w-0 rounded-xl border border-line bg-surface p-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink">{title}</h3>
        {hint && <p className="text-2xs text-ink-faint">{hint}</p>}
      </div>
      <AutoHeight>{children}</AutoHeight>
    </m.div>
  );
}

/** One whole split into its outcomes: thin, no text (the table carries the figures). */
function OutcomeBar({ outcomes, total }: { outcomes: OutcomeCounts; total: number }) {
  if (total === 0) return <div aria-hidden className="h-2 rounded-full bg-stone" />;
  return (
    // Percent widths that sum to 100%; a 2px border in the card's colour separates segments.
    <div aria-hidden className="flex h-2 overflow-hidden rounded-full">
      <AnimatePresence initial={false}>
        {OUTCOMES.filter((o) => outcomes[o] > 0).map((o) => (
          <m.span
            key={o}
            data-k={o}
            className="h-full shrink-0 border-r-2 border-surface last:border-r-0"
            initial={{ width: "0%" }}
            animate={{ width: `${(outcomes[o] / total) * 100}%` }}
            exit={{ width: "0%" }}
            transition={{ duration: DURATION.slow, ease: EASE.standard }}
            style={{ background: OUTCOME_COLOR[o] }}
          />
        ))}
      </AnimatePresence>
    </div>
  );
}

function AgentTable({ run, stats }: { run: RunState | null; stats: RunStats | null }) {
  return (
    <Card title="Agents side by side" hint="Bars split each agent's tool calls by outcome">
      <div className="-mx-1 overflow-x-auto">
        <table className="w-full min-w-[460px] border-collapse text-sm">
          <thead>
            <tr className="text-left text-2xs text-ink-faint">
              <th scope="col" className="px-1 pb-2 font-medium">Agent</th>
              <th scope="col" className="px-1 pb-2 text-right font-medium">Calls</th>
              <th scope="col" className="px-1 pb-2 text-right font-medium">Failed</th>
              <th scope="col" className="px-1 pb-2 text-right font-medium">Active</th>
              <th scope="col" className="px-1 pb-2 text-right font-medium">Tool time</th>
              <th scope="col" className="px-1 pb-2 text-right font-medium">Sources</th>
              <th scope="col" className="px-1 pb-2 text-right font-medium">Artifacts</th>
            </tr>
          </thead>
          <tbody>
            {AGENT_NAMES.map((agent) => {
              const a = stats?.agents[agent];
              const status = run?.agents[agent]?.status ?? "queued";
              return (
                <tr key={agent} className="border-t border-line align-top">
                  <th scope="row" className="px-1 py-2.5 text-left font-normal">
                    <span className="flex items-center gap-2">
                      <span aria-hidden className={`lane-${agent} h-2.5 w-2.5 shrink-0 rounded-[3px] bg-[var(--lane)]`} />
                      <span className="font-medium text-ink">{AGENT_LABEL[agent]}</span>
                    </span>
                    <span className="mt-1 block">
                      {run ? <StatusLabel status={status} className="text-2xs! font-normal!" /> : <span className="text-2xs text-ink-faint">Idle</span>}
                    </span>
                    <span className="mt-2 block w-28">
                      <OutcomeBar outcomes={a?.outcomes ?? { completed: 0, running: 0, failed: 0, stopped: 0 }} total={a?.calls ?? 0} />
                    </span>
                  </th>
                  <Num value={a ? String(a.calls) : "—"} />
                  <Num value={a ? String(a.outcomes.failed) : "—"} tone={a && a.outcomes.failed > 0 ? "text-danger-ink" : undefined} />
                  <Num value={a?.activeMs != null ? formatDuration(a.activeMs) : "—"} />
                  <Num value={a ? formatDuration(a.toolTimeMs) : "—"} />
                  <Num value={a ? String(a.sources) : "—"} />
                  <Num value={a ? String(a.artifacts) : "—"} />
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-2xs text-ink-muted" aria-label="Outcome legend">
        {OUTCOMES.map((o) => (
          <li key={o} className="flex items-center gap-1.5">
            <span aria-hidden className="h-2 w-2 rounded-[2px]" style={{ background: OUTCOME_COLOR[o] }} />
            {OUTCOME_LABEL[o]}
            {stats && <span className="tabular-nums text-ink-faint">{stats.outcomes[o]}</span>}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Num({ value, tone }: { value: string; tone?: string }) {
  return <td className={`px-1 py-2.5 text-right tabular-nums ${tone ?? "text-ink"}`}>{value}</td>;
}

/** Ranked horizontal bars: one hue, largest first, one shared baseline. */
function ToolTime({ stats }: { stats: RunStats | null }) {
  const [hover, setHover] = useState<string | null>(null);
  const rows = stats?.tools ?? [];
  const max = Math.max(1, ...rows.map((r) => r.totalMs));
  const order = rows.map((r) => r.key).join("|");

  return (
    <Card title="Time by tool" hint="Finished calls, most time first">
      {/* Mounted while empty, so the first finished tool animates in as well. */}
      {rows.length === 0 && <p className="text-sm text-ink-faint">No tool has run yet.</p>}
      <ul className="flex flex-col gap-2.5">
          <AnimatePresence initial={false}>
          {rows.map((r) => {
            const width = r.totalMs > 0 ? Math.max(2, (r.totalMs / max) * 100) : 0;
            const label = `${humanizeTool(r.tool)} (${AGENT_LABEL[r.agent]}): ${formatDuration(r.totalMs)} over ${plural(r.calls, "call")}${r.failed ? `, ${r.failed} failed` : ""}`;
            const shown = hover === r.key;
            return (
              <m.li
                key={r.key}
                data-k={r.key}
                layout="position"
                layoutDependency={order}
                transition={SPRING.snappy}
                variants={fadeRise}
                initial="hidden"
                animate="show"
                exit="exit"
                tabIndex={0}
                aria-label={label}
                onMouseEnter={() => setHover(r.key)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(r.key)}
                onBlur={() => setHover(null)}
                className="relative -mx-2 rounded-lg px-2 py-1 outline-offset-0 hover:bg-paper focus-visible:bg-paper"
              >
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate">
                    <span className="font-medium text-ink">{humanizeTool(r.tool)}</span>
                    <span className="text-2xs text-ink-faint"> · {AGENT_LABEL[r.agent]}</span>
                  </span>
                  <span className="shrink-0 text-2xs tabular-nums text-ink-muted">
                    {formatDuration(r.totalMs)} · {plural(r.calls, "call")}
                  </span>
                </div>
                <div aria-hidden className="mt-1 h-2">
                  {/* scaleX, not width: the bar grows on the GPU without relayout. */}
                  <m.div
                    className="h-full w-full origin-left rounded-r-[4px] bg-accent"
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: width / 100 }}
                    transition={{ duration: DURATION.slow, ease: EASE.emphasized }}
                  />
                </div>
                <AnimatePresence>
                  {shown && (
                    <m.div
                      key="tip"
                      role="tooltip"
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 4 }}
                      transition={{ duration: DURATION.fast, ease: EASE.standard }}
                      className="pointer-events-none absolute top-0 right-2 z-10 -translate-y-full rounded-lg border border-line bg-canvas px-3 py-2 text-2xs text-ink-muted"
                    >
                      <p className="font-medium text-ink">{humanizeTool(r.tool)}</p>
                      <p>
                        {plural(r.calls, "call")} · {r.failed} failed · avg {formatDuration(r.calls ? r.totalMs / r.calls : 0)}
                      </p>
                    </m.div>
                  )}
                </AnimatePresence>
              </m.li>
            );
          })}
          </AnimatePresence>
      </ul>
      {stats && stats.outcomes.running > 0 && (
        <p className="mt-3 flex items-center gap-1.5 text-2xs text-ink-faint">
          <StatusIcon status="running" size={12} /> Running calls count once they finish.
        </p>
      )}
    </Card>
  );
}
