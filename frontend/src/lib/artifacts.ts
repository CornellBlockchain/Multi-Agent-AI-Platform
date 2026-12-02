import { safeHref } from "./timeline";

/** Artifacts whose content is CSV with a header row (the developer agent's DuckDB results). */
export function isTableArtifact(name: string): boolean {
  return /^query result\b/i.test(name.trim());
}

/**
 * Parse CSV as Python's csv.writer produces it: commas, double-quoted cells,
 * "" for a quote inside a cell, newlines allowed inside quotes.
 * Returns null unless there is a header plus at least one row, all the same width,
 * so a malformed artifact falls back to plain text.
 */
export function parseCsv(text: string): string[][] | null {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let i = 0;
  const src = text.replace(/\r\n?/g, "\n");
  while (i < src.length) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i += 2;
          continue;
        }
        quoted = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"' && cell === "") {
      quoted = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
    i += 1;
  }
  if (quoted) return null; // an unterminated quote: not CSV we understand
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  const width = rows[0]?.length ?? 0;
  if (rows.length < 2 || width < 2 || rows.some((r) => r.length !== width)) return null;
  return rows;
}

const NUMBER = /^-?\d+(\.\d+)?$/;

/** Columns whose every non-empty, non-NULL cell is a number (shown right-aligned). */
export function numericColumns(rows: string[][]): boolean[] {
  const body = rows.slice(1);
  return (rows[0] ?? []).map((_, c) =>
    body.some((r) => NUMBER.test(r[c] ?? "")) &&
    body.every((r) => {
      const v = r[c] ?? "";
      return v === "" || v === "NULL" || NUMBER.test(v);
    }),
  );
}

/** 46654 -> "46,654"; decimals and non-numbers are left as written. */
export function formatCell(value: string, numeric: boolean): string {
  if (numeric && /^-?\d{4,}$/.test(value)) return Number(value).toLocaleString("en-US");
  return value;
}

export type TextPart = { text: string; href?: string };

/** Split text into plain runs and http(s) links (trailing punctuation stays text). */
export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = [];
  const re = /https?:\/\/[^\s<>"'`]+/g;
  let last = 0;
  for (const match of text.matchAll(re)) {
    const url = match[0].replace(/[.,;:!?)\]}]+$/, "");
    const start = match.index ?? 0;
    const href = safeHref(url);
    if (!href) continue;
    if (start > last) parts.push({ text: text.slice(last, start) });
    parts.push({ text: url, href });
    last = start + url.length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}
