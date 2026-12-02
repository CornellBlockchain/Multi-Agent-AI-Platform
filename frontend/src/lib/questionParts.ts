import type { Plan } from "../types";

/** Who handles a part of the question. */
export type PartKind = "research" | "developer" | "answer" | "context";
/** A run of the question: a clause with its kind, or the whitespace between clauses (kind null). */
export interface QuestionPart {
  text: string;
  kind: PartKind | null;
}

const STARTERS =
  "use|time|estimate|compare|show|run|find|explain|measure|list|read|search|write|build|check|benchmark|test|calculate|compute|query|summari[sz]e|describe|cite|give|include|plot|analy[sz]e|look|inspect|how|why|what|which|should|can|could|does|do|when|where|is|are";
// A clause ends after . ? ! or at a comma/semicolon that starts a new request ("..., time an exact ...").
const SPLIT = new RegExp(`(?<=[.?!])\\s+|(?<=[,;])\\s+(?=(?:and\\s+|or\\s+|then\\s+)?(?:${STARTERS})\\b)`, "gi");

const ANSWER = /\b(should (i|we)|which (one|is|should|would)|recommend|is it better|better to|choose between|worth it)\b/;
const DEVELOPER =
  /(^|\W)c\+\+|\b(python|code|program|script|benchmark|time an?|timing|run|execute|compile|github|repos?|repositor(y|ies)|readme|duckdb|sql|query|estimate|compute|calculate|measure|stars|forks|setup|install|docs?|documentation|api|implement\w*)\b/;
const RESEARCH =
  /\b(why|how (does|do|is|are)|explain|papers?|arxiv|wikipedia|notes|course|lectures?|background|history|what (is|are)|theory|research|sources?|cite|survey|weather|define|definition)\b/;
const CONTEXT = /^(i'm|i am|we're|we are|i have|we have|i want|we want|my|our)\b/;

const STOP = new Set(
  "the and for with from that this into over about your our their its are was were has have how why what which should use show find time".split(" "),
);
function words(text: string): Set<string> {
  return new Set(
    (text.toLowerCase().match(/[a-z0-9+]+/g) ?? []).filter((w) => w.length > 2 && !STOP.has(w)).map((w) => w.replace(/s$/, "")),
  );
}

function count(re: RegExp, text: string): number {
  return (text.match(new RegExp(re.source, "g")) ?? []).length;
}

/** The kind of one clause from its own words (before a plan exists). */
export function classifyClause(clause: string): PartKind {
  const t = clause.toLowerCase();
  if (ANSWER.test(t)) return "answer";
  const dev = count(DEVELOPER, t);
  const research = count(RESEARCH, t);
  if (dev === 0 && research === 0) return "context";
  if (CONTEXT.test(t) && dev + research <= 1) return "context";
  return dev > research ? "developer" : "research";
}

/**
 * Split a question into its requests and label each one with who will handle
 * it. With Gemini's plan, a request is assigned to the agent whose assignment
 * shares clearly more of its words, so the colours follow the actual split.
 */
export function analyzeQuestion(question: string, plan?: Plan | null): QuestionPart[] {
  const parts: QuestionPart[] = [];
  const planWords = plan ? { research: words(plan.research), developer: words(plan.developer) } : null;
  let last = 0;
  const pieces: string[] = [];
  for (const match of question.matchAll(SPLIT)) {
    const at = match.index ?? 0;
    pieces.push(question.slice(last, at), match[0]);
    last = at + match[0].length;
  }
  pieces.push(question.slice(last));

  pieces.forEach((piece, i) => {
    if (!piece) return;
    if (i % 2 === 1) {
      parts.push({ text: piece, kind: null }); // the whitespace between clauses
      return;
    }
    // Keep leading/trailing whitespace outside the highlight.
    const lead = piece.match(/^\s*/)?.[0] ?? "";
    const trail = piece.match(/\s*$/)?.[0] ?? "";
    const text = piece.slice(lead.length, piece.length - trail.length);
    if (lead) parts.push({ text: lead, kind: null });
    if (text) {
      let kind = classifyClause(text);
      if (planWords && (kind === "research" || kind === "developer")) {
        const mine = words(text);
        const r = [...mine].filter((w) => planWords.research.has(w)).length;
        const d = [...mine].filter((w) => planWords.developer.has(w)).length;
        if (r - d >= 2) kind = "research";
        else if (d - r >= 2) kind = "developer";
      }
      parts.push({ text, kind });
    }
    if (trail) parts.push({ text: trail, kind: null });
  });
  return parts;
}
