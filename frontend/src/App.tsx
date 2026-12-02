import { useEffect, useMemo, useState, type ReactNode } from "react";
import { m } from "motion/react";
import { backend, getScenario, isDemo, setScenario } from "./api";
import { EXAMPLE_QUESTION, type ScenarioId } from "./api/mockScenarios";
import { AgentLane, AGENT_META } from "./components/AgentLane";
import { AnswerPanel } from "./components/AnswerPanel";
import { AutoHeight } from "./components/AutoHeight";
import { ChartIcon, DocumentIcon, QuestionIcon, WarningIcon } from "./components/icons";
import { QueryForm } from "./components/QueryForm";
import { RunHeader } from "./components/RunHeader";
import { StatsBoard } from "./components/StatsBoard";
import { StatusIcon, StatusLabel, statusText } from "./components/Status";
import { useHealth } from "./hooks/useHealth";
import { useNow } from "./hooks/useNow";
import { useRunFollower } from "./hooks/useRunFollower";
import { pipelineState, type EdgeState, type StageState } from "./lib/pipeline";
import { setupIssues, SETTINGS_FILE, type SetupIssue } from "./lib/setup";
import { fadeRise, SPRING, stagger } from "./motion/tokens";
import { runStats } from "./lib/stats";
import { agentActivity, groupToolCalls } from "./lib/timeline";
import type { Connection } from "./lib/runFollower";
import { AGENT_NAMES, type AgentName, type RunState } from "./types";

const SECTIONS = [
  { id: "ask", label: "Ask a question", icon: <QuestionIcon size={16} /> },
  { id: "stats", label: "Run statistics", icon: <ChartIcon size={16} /> },
  { id: "answer", label: "Combined answer", icon: <DocumentIcon size={16} /> },
  { id: "lane-research", label: "Research agent", icon: <LaneMark agent="research" /> },
  { id: "lane-developer", label: "Developer agent", icon: <LaneMark agent="developer" /> },
] as const;

export default function App() {
  const { state, start } = useRunFollower(backend);
  const [scenario, setScenarioState] = useState<ScenarioId>(getScenario());
  const run = state.run;
  const active = state.submitting || state.following;
  const now = useNow(active);
  const health = useHealth(backend, state.following);
  const connection: Connection = state.following || state.submitting ? state.connection : health.connection;

  const calls = useMemo(() => (run ? groupToolCalls(run) : []), [run]);
  const activity = useMemo(
    () => ({ research: agentActivity(calls, "research"), developer: agentActivity(calls, "developer") }),
    [calls],
  );
  const stats = useMemo(() => (run ? runStats(run, calls, now) : null), [run, calls, now]);
  const startedAt = run ? Date.parse(run.started_at) : NaN;
  const elapsedMs = Number.isNaN(startedAt) ? null : Math.max(0, (state.finishedAt ?? now) - startedAt);
  const hasRun = Boolean(run || state.query);
  const planning = Boolean(state.submitting || (run && run.phase === "planning" && !run.plan && run.status !== "failed"));
  const current = useActiveSection(SECTIONS.map((s) => s.id));

  return (
    <div className="min-h-screen lg:flex">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-20 focus:rounded-lg focus:bg-accent focus:px-3 focus:py-2 focus:text-white"
      >
        Skip to content
      </a>

      {/* The column carries the background and border for the page's full height; the
          sidebar inside it stays in view while the main column scrolls. */}
      <div className="border-b border-line bg-paper lg:w-[264px] lg:shrink-0 lg:border-r lg:border-b-0">
      <m.aside
        variants={stagger(0.05)}
        initial="hidden"
        animate="show"
        className="lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:overflow-y-auto"
      >
        <m.div variants={fadeRise} className="flex items-center justify-between gap-3 px-5 py-4 lg:py-6">
          <Brand />
          <div className="lg:hidden">
            <ConnectionIndicator connection={connection} demo={isDemo} live={state.following} />
          </div>
        </m.div>

        <nav aria-label="Sections" className="hidden px-3 lg:block">
          <ul className="flex flex-col gap-0.5">
            {SECTIONS.map((s) => (
              <m.li key={s.id} variants={fadeRise} className="relative">
                {current === s.id && (
                  // One highlight shared by every item, so it slides to the section in view.
                  <m.span
                    layoutId="nav-current"
                    aria-hidden
                    transition={SPRING.snappy}
                    className="absolute inset-0 rounded-lg border-l-[3px] border-accent bg-canvas"
                  />
                )}
                <a
                  href={`#${s.id}`}
                  aria-current={current === s.id ? "location" : undefined}
                  className={`relative flex items-center gap-3 rounded-lg border-l-[3px] border-transparent px-3 py-2 text-sm font-medium transition-colors duration-200 ${
                    current === s.id ? "text-ink" : "text-ink-muted hover:bg-stone/70 hover:text-ink"
                  }`}
                >
                  <span className="flex w-4 justify-center">{s.icon}</span>
                  {s.label}
                </a>
              </m.li>
            ))}
          </ul>
        </nav>

        <m.div variants={fadeRise} className="hidden px-5 pt-8 lg:block">
          <p className="eyebrow mb-3">Agents</p>
          <ul className="flex flex-col gap-3">
            {AGENT_NAMES.map((agent) => (
              <li key={agent} className="flex items-start gap-3">
                <span className="mt-1.5">
                  <LaneMark agent={agent} />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink">{AGENT_META[agent].title}</p>
                  {run ? (
                    <StatusLabel status={sidebarStatus(run, agent)} className="text-2xs! font-normal!" />
                  ) : (
                    <p className="text-2xs text-ink-faint">Waiting for a question</p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </m.div>

        <m.div variants={fadeRise} className="mt-auto hidden flex-col gap-4 px-5 pt-8 pb-6 lg:flex">
          <div className="rounded-xl border border-line bg-canvas p-4">
            <p className="text-sm font-semibold text-ink">How a run works</p>
            <p className="mt-1 text-2xs text-ink-faint">
              Gemini splits your question into two assignments. Both agents work at the same time and report each tool
              as it runs; Gemini then combines their findings into one answer with numbered sources.
            </p>
          </div>
          <ConnectionIndicator connection={connection} demo={isDemo} live={state.following} />
        </m.div>
      </m.aside>
      </div>

      <main id="main" className="min-w-0 flex-1">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-12 px-4 pt-8 pb-16 sm:px-8">
          <Hero run={run} submitting={state.submitting}>
            <QueryForm
              onSubmit={(q) => void start(q)}
              submitting={state.submitting}
              error={state.submitError}
              example={EXAMPLE_QUESTION}
              demo={
                isDemo
                  ? {
                      scenario,
                      onScenario: (id) => {
                        setScenario(id);
                        setScenarioState(id);
                      },
                    }
                  : undefined
              }
            />
            <SetupNotice issues={setupIssues(health.setup)} />
            {!hasRun && connection === "offline" && (
              <p className="mt-3 text-sm text-amber-ink">
                The backend isn't answering its health check. You can still ask; the dashboard will report what happens.
              </p>
            )}
          </Hero>

          {/* The run header opens smoothly instead of pushing the page down at once. */}
          <div>
            <AutoHeight>{hasRun && <div className="pb-12"><RunHeader state={state} now={now} /></div>}</AutoHeight>
            <StatsBoard run={run} stats={stats} elapsedMs={elapsedMs} />
          </div>

          <AnswerPanel run={run} />

          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
            {AGENT_NAMES.map((agent) => (
              <AgentLane key={agent} agent={agent} run={run} activity={activity[agent]} now={now} planning={planning} />
            ))}
          </div>
        </div>
      </main>

      <Announcer run={run} />
    </div>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-3">
      <span aria-hidden className="flex gap-[3px]">
        <span className="h-5 w-[7px] rounded-[3px] bg-research" />
        <span className="h-5 w-[7px] rounded-[3px] bg-developer" />
      </span>
      <div>
        <p className="text-base leading-tight font-semibold tracking-[-0.01em] text-ink">Multi-Agent AI</p>
        <p className="text-2xs text-ink-faint">Research + developer agents</p>
      </div>
    </div>
  );
}

function LaneMark({ agent }: { agent: AgentName }) {
  return <span aria-hidden className={`lane-${agent} block h-2.5 w-2.5 rounded-[3px] bg-[var(--lane)]`} />;
}

function Hero({ children, run, submitting }: { children: ReactNode; run: RunState | null; submitting: boolean }) {
  return (
    <m.section
      id="ask"
      aria-labelledby="hero-title"
      variants={stagger(0.08)}
      initial="hidden"
      animate="show"
      className="scroll-mt-6 rounded-2xl border border-line bg-canvas p-6 sm:p-8"
    >
      {/* The headline spans the whole hero (above the form and the pipeline) so it fits on one line. */}
      <m.h1 variants={fadeRise} id="hero-title" className="text-[1.875rem] leading-[1.2] font-bold tracking-[-0.75px] text-ink">
        One complex question. Two agents. One combined answer.
      </m.h1>
      <div className="mt-2 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="min-w-0">
          <m.p variants={fadeRise} className="max-w-[60ch] text-base text-ink-faint">
            A research agent gathers background and sources while a developer agent inspects code, runs programs and
            queries data. Watch both work live, then read the answer they produce together.
          </m.p>
          <m.div variants={fadeRise} className="mt-6">
            {children}
          </m.div>
        </div>
        <Pipeline run={run} submitting={submitting} />
      </div>
    </m.section>
  );
}

const NODE_TONE: Record<StageState, string> = {
  idle: "border-line bg-paper text-ink",
  active: "border-accent bg-accent-wash text-accent",
  done: "border-line-strong bg-canvas text-ink",
  failed: "border-danger/40 bg-danger-wash text-danger-ink",
};

/** One box of the pipeline diagram; it lights up while its stage is working. */
function Node({
  state,
  children,
  className = "",
  idleTone = NODE_TONE.idle,
}: {
  state: StageState;
  children: ReactNode;
  className?: string;
  idleTone?: string;
}) {
  const tone = state === "idle" ? idleTone : NODE_TONE[state];
  return (
    <m.div
      variants={fadeRise}
      className={`relative rounded-lg border px-3 py-2 text-center text-2xs font-medium transition-colors duration-300 ease-standard ${tone} ${className}`}
    >
      {children}
      {state === "active" && (
        <span aria-hidden className="ping absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-accent text-accent" />
      )}
      {(state === "done" || state === "failed") && (
        <span className="absolute top-1 right-1">
          <StatusIcon status={state === "done" ? "completed" : "failed"} size={11} />
        </span>
      )}
    </m.div>
  );
}

/** A connector between pipeline rows: dashes move along it while data flows into the next stage. */
function Connector({ state }: { state: EdgeState }) {
  const stroke = state === "flow" ? "var(--color-accent)" : state === "done" ? "var(--color-ink-faint)" : "var(--color-line-strong)";
  return (
    <m.svg variants={fadeRise} aria-hidden width="2" height="18" viewBox="0 0 2 18" className="mx-auto block overflow-visible">
      <line
        x1="1"
        y1="0"
        x2="1"
        y2="18"
        stroke={stroke}
        strokeWidth={state === "flow" ? 1.6 : 1}
        strokeDasharray={state === "flow" ? "3 3" : undefined}
        className={`transition-[stroke] duration-300 ${state === "flow" ? "flow" : ""}`}
      />
    </m.svg>
  );
}

/** The hero's illustration doubles as a live diagram of the current run. */
function Pipeline({ run, submitting }: { run: RunState | null; submitting: boolean }) {
  const { stages, edges } = pipelineState(run, submitting);
  const describe = run ? `Run progress: planning ${stages.plan}, research ${stages.research}, developer ${stages.developer}, answer ${stages.answer}.` : "How a run flows";
  return (
    <m.figure variants={stagger(0.05, 0.06)} aria-label={describe} className="hidden self-center lg:block">
      <Node state={stages.question}>Your question</Node>
      <Connector state={edges.plan} />
      <Node state={stages.plan}>Gemini plans two assignments</Node>
      <Connector state={edges.agents} />
      <div className="grid grid-cols-2 gap-2">
        {(["research", "developer"] as const).map((agent) => (
          <Node key={agent} state={stages[agent]} className="flex flex-col items-center gap-1">
            <LaneMark agent={agent} />
            {agent === "research" ? "Research" : "Developer"}
          </Node>
        ))}
      </div>
      <Connector state={edges.answer} />
      {/* Until a run reaches it, the answer box keeps its accent: it is where the run is heading. */}
      <Node state={stages.answer} idleTone="border-accent bg-accent-wash text-accent">
        Combined answer + sources
      </Node>
    </m.figure>
  );
}

function sidebarStatus(run: RunState, agent: AgentName) {
  const s = run.agents[agent]?.status ?? "queued";
  const ended = run.status === "completed" || run.status === "partial" || run.status === "failed";
  return ended && (s === "queued" || s === "running") ? "stopped" : s;
}

/** The section nearest the top of the viewport, for the sidebar's active item. */
function useActiveSection(ids: readonly string[]): string {
  const [current, setCurrent] = useState(ids[0] ?? "");
  useEffect(() => {
    const update = () => {
      let best = ids[0] ?? "";
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= 120) best = id;
      }
      setCurrent(best);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [ids.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps
  return current;
}

function ConnectionIndicator({ connection, demo, live }: { connection: Connection; demo: boolean; live: boolean }) {
  const text =
    connection === "online"
      ? demo
        ? "Backend running"
        : live
          ? "Following the run live"
          : "Backend connected"
      : connection === "offline"
        ? "Backend unreachable"
        : "Checking backend";
  const dot = connection === "online" ? "bg-mint text-mint" : connection === "offline" ? "bg-danger" : "bg-ink-faint";
  return (
    <p className="inline-flex items-center gap-2 rounded-lg border border-line bg-canvas px-3 py-1.5 text-2xs whitespace-nowrap text-ink-muted" role="status">
      <span aria-hidden className={`relative h-1.5 w-1.5 rounded-full ${dot} ${connection === "online" && live ? "ping" : ""}`} />
      {text}
    </p>
  );
}

/** What the services still need before runs can work, from the backend's health check. */
function SetupNotice({ issues }: { issues: SetupIssue[] }) {
  if (issues.length === 0) return null;
  const blocking = issues.some((i) => i.blocking);
  const files = [...new Set(issues.filter((i) => !i.text.includes("not reachable")).map((i) => SETTINGS_FILE[i.service]))];
  return (
    <div
      role="status"
      className={`mt-4 flex items-start gap-2.5 rounded-lg border px-4 py-3 text-sm ${
        blocking ? "border-amber/40 bg-amber-wash text-amber-ink" : "border-line bg-paper text-ink-muted"
      }`}
    >
      <WarningIcon size={16} className="mt-0.5 shrink-0" />
      <div className="min-w-0">
        <p className="font-semibold">{blocking ? "Setup incomplete: runs will fail until this is fixed" : "Some tools are unavailable"}</p>
        <ul className="mt-1 list-disc pl-4">
          {issues.map((i) => (
            <li key={i.text}>{i.text}</li>
          ))}
        </ul>
        {files.length > 0 && (
          <p className="mt-2 text-2xs">
            Add the keys to {files.map((f, n) => (
              <span key={f}>
                {n > 0 && (n === files.length - 1 ? " and " : ", ")}
                <code className="font-mono">{f}</code>
              </span>
            ))}
            , then restart with <code className="font-mono">docker compose up -d</code>.
          </p>
        )}
      </div>
    </div>
  );
}

/** Screen-reader announcements for status changes only (not every tick). */
function Announcer({ run }: { run: RunState | null }) {
  const message = run
    ? [
        `Run ${statusText(run.status).toLowerCase()}.`,
        ...AGENT_NAMES.map((a) => `${a === "research" ? "Research" : "Developer"} agent ${statusText(run.agents[a]?.status ?? "queued").toLowerCase()}.`),
        run.final_answer ? "Combined answer ready." : "",
      ].join(" ")
    : "";
  return (
    <div className="sr-only" aria-live="polite" aria-atomic="true">
      {message}
    </div>
  );
}
