import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, m, type Variants } from "motion/react";
import type { Artifact, Source } from "../types";
import { safeHref, sourceHost } from "../lib/timeline";
import { formatCell, isTableArtifact, numericColumns, parseCsv, splitLinks } from "../lib/artifacts";
import { ChevronIcon, CopyIcon, DocumentIcon, DrawnCheckIcon, ExternalIcon } from "./icons";
import { DURATION, EASE, fadeIn, popIn, stagger } from "../motion/tokens";

export function SourceItem({ source, marker, variants }: { source: Source; marker?: ReactNode; variants?: Variants }) {
  const href = safeHref(source.url);
  const host = sourceHost(source.url);
  return (
    <m.li variants={variants} className="flex min-w-0 gap-2.5 py-2">
      {marker}
      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="group min-w-0 flex-1 rounded-sm"
          title={source.title}
        >
          <span className="line-clamp-2 break-words text-sm text-ink group-hover:underline group-hover:decoration-ink-faint group-hover:underline-offset-4">
            {source.title || href}
          </span>
          <span className="mt-0.5 inline-flex items-center gap-1 text-2xs text-ink-faint">
            {host}
            <ExternalIcon size={11} />
            <span className="sr-only">(opens in a new tab)</span>
          </span>
        </a>
      ) : (
        <div className="min-w-0 flex-1" title={source.title}>
          <span className="line-clamp-2 break-words text-sm text-ink">{source.title || "Untitled document"}</span>
          <span className="mt-0.5 inline-flex items-center gap-1 text-2xs text-ink-faint">
            <DocumentIcon size={12} />
            {source.url ? "Local document (not a web link)" : "Local document"}
          </span>
        </div>
      )}
    </m.li>
  );
}

export function SourceList({ sources }: { sources: Source[] }) {
  return (
    <ul className="divide-y divide-line/70">
      {sources.map((s, i) => (
        <SourceItem key={`${s.url ?? "local"}-${s.title}-${i}`} source={s} />
      ))}
    </ul>
  );
}

const COLLAPSED_LINES = 12;
const COLLAPSED_HEIGHT = 224; // px: about 10 lines; "Show all" animates from here to the full height

/** A query result as a real table; Copy still copies the CSV. */
function CsvTable({ rows, label }: { rows: string[][]; label: string }) {
  const numeric = numericColumns(rows);
  const [header, ...body] = rows;
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={label}>
      <table className="w-full border-collapse text-[0.8rem] leading-snug">
        <thead>
          <tr className="border-b border-line text-left text-2xs text-ink-faint">
            {header?.map((h, c) => (
              <th key={c} scope="col" className={`px-3 py-1.5 font-medium whitespace-nowrap ${numeric[c] ? "text-right" : ""}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <m.tbody variants={stagger(0.05, 0.03)} initial="hidden" animate="show">
          {body.map((r, i) => (
            <m.tr key={i} variants={fadeIn} className="border-b border-line/60 last:border-0">
              {r.map((v, c) => (
                <td
                  key={c}
                  className={`px-3 py-1.5 whitespace-nowrap text-ink ${numeric[c] ? "text-right tabular-nums" : ""} ${
                    v === "NULL" ? "text-ink-faint" : ""
                  }`}
                >
                  {formatCell(v, numeric[c] ?? false)}
                </td>
              ))}
            </m.tr>
          ))}
        </m.tbody>
      </table>
    </div>
  );
}

/** Plain text with its http(s) addresses as links. */
function LinkedText({ text }: { text: string }) {
  return (
    <>
      {splitLinks(text).map((part, i) =>
        part.href ? (
          <a key={i} href={part.href} target="_blank" rel="noopener noreferrer" className="text-accent underline decoration-accent/40 underline-offset-2 hover:decoration-accent">
            {part.text}
          </a>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </>
  );
}

export function ArtifactView({ artifact }: { artifact: Artifact }) {
  const content = artifact.content ?? "";
  const table = isTableArtifact(artifact.name ?? "") ? parseCsv(content) : null;
  const lines = content.split("\n").length;
  const rows = table ? table.length - 1 : 0;
  const long = table ? rows > COLLAPSED_LINES : lines > COLLAPSED_LINES;
  const size = table ? (rows === 1 ? "1 row" : `${rows} rows`) : lines === 1 ? "1 line" : `${lines} lines`;
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const bodyId = useId();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1600);
    } catch {
      /* Clipboard can be unavailable (non-secure origin); the text is still selectable. */
    }
  };

  return (
    <div className="min-w-0 overflow-hidden rounded-lg border border-line bg-paper">
      <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-1.5">
        <p className="min-w-0 truncate text-sm font-medium text-ink" title={artifact.name}>
          {artifact.name || "Untitled artifact"}
        </p>
        <div className="flex shrink-0 items-center gap-1">
          <span className="mr-1 text-2xs text-ink-faint">{size}</span>
          <button
            type="button"
            onClick={copy}
            className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-2xs text-ink-muted hover:bg-stone hover:text-ink"
          >
            <span className="relative inline-flex h-[13px] w-[13px]">
              <AnimatePresence mode="popLayout" initial={false}>
                <m.span key={copied ? "done" : "copy"} className="inline-flex" variants={popIn} initial="hidden" animate="show" exit="exit">
                  {copied ? <DrawnCheckIcon size={13} className="text-mint-ink" /> : <CopyIcon size={13} />}
                </m.span>
              </AnimatePresence>
            </span>
            <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
          </button>
        </div>
      </div>
      <div className="relative">
        <m.div
          initial={false}
          animate={{ height: long && !open ? COLLAPSED_HEIGHT : "auto" }}
          transition={{ duration: DURATION.slow, ease: EASE.standard }}
          className="overflow-hidden"
        >
          {table ? (
            <div id={bodyId}>
              <CsvTable rows={table} label={`${artifact.name} table`} />
            </div>
          ) : (
            <pre
              id={bodyId}
              tabIndex={0}
              aria-label={`${artifact.name} content`}
              className="overflow-x-auto px-3 py-2.5 font-mono text-[0.8rem] leading-relaxed text-ink-muted"
            >
              {content ? <LinkedText text={content} /> : "(empty)"}
            </pre>
          )}
        </m.div>
        <AnimatePresence initial={false}>
          {long && !open && (
            <m.div
              key="fade"
              variants={fadeIn}
              initial="hidden"
              animate="show"
              exit="exit"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-paper to-transparent"
            />
          )}
        </AnimatePresence>
      </div>
      {long && (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen((o) => !o)}
          className="flex w-full items-center justify-center gap-1 border-t border-line py-1.5 text-2xs text-ink-muted hover:bg-stone hover:text-ink"
        >
          {open ? "Show less" : `Show all ${size}`}
          <ChevronIcon size={13} className={`transition-transform duration-300 ease-standard ${open ? "rotate-180" : ""}`} />
        </button>
      )}
    </div>
  );
}
