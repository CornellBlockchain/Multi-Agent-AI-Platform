import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { charsAt, typingSchedule } from "../lib/typing";
import { SCENARIOS, type ScenarioId } from "../api/mockScenarios";
import { DURATION, EASE, fadeDrop } from "../motion/tokens";
import { SpinnerIcon } from "./icons";

interface Props {
  onSubmit: (query: string) => void;
  submitting: boolean;
  error: string | null;
  example: string;
  demo?: { scenario: ScenarioId; onScenario: (id: ScenarioId) => void };
}

export function QueryForm({ onSubmit, submitting, error, example, demo }: Props) {
  const [value, setValue] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const inputId = useId();
  const errorId = useId();
  const hintId = useId();
  const shownError = localError ?? error;
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const mirrorRef = useRef<HTMLTextAreaElement>(null);
  const reduced = useReducedMotion();
  // The example being typed in, if any: the full text and the pending frame.
  const typing = useRef<{ full: string; frame: number } | null>(null);
  const [isTyping, setIsTyping] = useState(false);

  // Grow with the question (up to ~8 lines), then scroll. The height is measured
  // on a hidden copy, so the visible box can ease to it (CSS transition) instead
  // of snapping line by line.
  useLayoutEffect(() => {
    const el = textareaRef.current;
    const mirror = mirrorRef.current;
    if (!el || !mirror) return;
    mirror.value = value;
    el.style.height = `${Math.min(mirror.scrollHeight, 240)}px`;
    if (typing.current) {
      el.scrollTop = el.scrollHeight; // keep the newest words in view
      el.setSelectionRange(value.length, value.length);
    }
  }, [value]);

  const stopTyping = (complete: boolean) => {
    const t = typing.current;
    if (!t) return;
    cancelAnimationFrame(t.frame);
    typing.current = null;
    setIsTyping(false);
    if (complete) setValue(t.full);
  };
  useEffect(() => () => stopTyping(false), []); // eslint-disable-line react-hooks/exhaustive-deps

  /** Type the example in at a readable pace (instantly under reduced motion). */
  const typeExample = () => {
    stopTyping(false);
    setLocalError(null);
    textareaRef.current?.focus();
    if (reduced) {
      setValue(example);
      return;
    }
    const times = typingSchedule(example);
    const start = performance.now();
    let shown = -1;
    const step = (now: number) => {
      const n = charsAt(times, now - start);
      if (n !== shown) {
        shown = n;
        setValue(example.slice(0, n));
      }
      if (n < example.length && typing.current) typing.current.frame = requestAnimationFrame(step);
      else stopTyping(false);
    };
    setIsTyping(true);
    typing.current = { full: example, frame: requestAnimationFrame(step) };
  };

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    // Asking while the example is still being typed asks the whole example.
    const question = typing.current ? typing.current.full : value;
    stopTyping(true);
    if (!question.trim()) {
      setLocalError("Enter a question to start a run.");
      return;
    }
    setLocalError(null);
    onSubmit(question);
  };

  // Enter submits; Shift+Enter adds a new line.
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <label htmlFor={inputId} className="text-sm font-semibold text-ink">
        Ask a question for both agents
      </label>
      <div
        className={`relative rounded-lg border bg-paper transition-colors focus-within:border-accent focus-within:bg-canvas ${
          shownError ? "border-danger" : "border-line"
        }`}
      >
        <textarea
          id={inputId}
          ref={textareaRef}
          value={value}
          onChange={(e) => {
            stopTyping(false); // the person took over: keep what they typed
            setValue(e.target.value);
            if (localError) setLocalError(null);
          }}
          onKeyDown={onKeyDown}
          rows={2}
          placeholder="What do you want researched and built on?"
          aria-invalid={Boolean(shownError)}
          aria-busy={isTyping}
          aria-describedby={`${hintId}${shownError ? ` ${errorId}` : ""}`}
          className="block min-h-[5.5rem] w-full resize-none rounded-lg bg-transparent px-4 pt-3 pb-2 text-[1.125rem] leading-snug text-ink transition-[height] duration-200 ease-standard placeholder:text-ink-faint focus:outline-none focus-visible:outline-none motion-reduce:transition-none"
        />
        {/* Hidden copy used only to measure the height the question needs. */}
        <textarea
          ref={mirrorRef}
          aria-hidden
          tabIndex={-1}
          readOnly
          rows={1}
          className="pointer-events-none invisible absolute inset-x-0 top-0 block h-0 w-full resize-none overflow-hidden px-4 pt-3 pb-2 text-[1.125rem] leading-snug"
        />
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-3 py-2.5">
          <p id={hintId} className="text-2xs text-ink-faint">
            Press Enter to ask, Shift+Enter for a new line
          </p>
          <m.button
            type="submit"
            disabled={submitting}
            whileTap={submitting ? undefined : { scale: 0.97 }}
            transition={{ duration: DURATION.fast, ease: EASE.standard }}
            className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-accent-hover disabled:cursor-progress disabled:opacity-80"
          >
            <AnimatePresence initial={false}>
              {submitting && (
                <m.span
                  key="spin"
                  className="inline-flex"
                  initial={{ opacity: 0, width: 0 }}
                  animate={{ opacity: 1, width: 14 }}
                  exit={{ opacity: 0, width: 0 }}
                  transition={{ duration: DURATION.fast, ease: EASE.standard }}
                >
                  <SpinnerIcon size={14} />
                </m.span>
              )}
            </AnimatePresence>
            {submitting ? "Starting…" : "Ask both agents"}
          </m.button>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {shownError && (
          <m.p key="error" variants={fadeDrop} initial="hidden" animate="show" exit="exit" id={errorId} role="alert" className="text-sm text-danger-ink">
            {shownError}
          </m.p>
        )}
      </AnimatePresence>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <button
          type="button"
          onClick={typeExample}
          title={example}
          className="line-clamp-2 max-w-full text-left text-ink-muted underline decoration-line-strong underline-offset-4 hover:text-ink hover:decoration-ink-muted"
        >
          Use an example: <span className="text-ink">{example}</span>
        </button>
      </div>

      {demo && (
        <fieldset className="mt-1 flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-line-strong px-3 py-2">
          <legend className="px-1 text-2xs text-ink-faint">Demo data — scripted runs, not real agents</legend>
          {SCENARIOS.map((s) => (
            <label
              key={s.id}
              title={s.hint}
              className={`cursor-pointer rounded-lg border px-3 py-1 text-2xs font-medium transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent ${
                demo.scenario === s.id ? "border-accent bg-accent-wash text-accent" : "border-line bg-canvas text-ink-muted hover:text-ink"
              }`}
            >
              <input
                type="radio"
                name="demo-scenario"
                value={s.id}
                checked={demo.scenario === s.id}
                onChange={() => demo.onScenario(s.id)}
                className="sr-only"
              />
              {s.label}
            </label>
          ))}
          <span className="text-2xs text-ink-faint">
            {SCENARIOS.find((s) => s.id === demo.scenario)?.hint}
          </span>
        </fieldset>
      )}
    </form>
  );
}
