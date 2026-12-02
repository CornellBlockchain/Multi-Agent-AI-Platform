/**
 * Models sometimes write LaTeX ($\mathcal{O}(\log N)$, $\approx 3.07\text{ GB}$)
 * although the dashboard renders plain Markdown. This turns inline math into
 * readable text and leaves code (fenced blocks and `inline code`) untouched.
 */
const COMMANDS: [RegExp, string][] = [
  [/\\(?:text|mathbf|mathrm|mathit|mathcal|mathbb|textbf|textit|operatorname)\{([^{}]*)\}/g, "$1"],
  [/\\times/g, "×"],
  [/\\cdot/g, "·"],
  [/\\approx/g, "≈"],
  [/\\(?:leq|le)(?![a-z])/g, "≤"],
  [/\\(?:geq|ge)(?![a-z])/g, "≥"],
  [/\\(?:neq|ne)(?![a-z])/g, "≠"],
  [/\\sim(?![a-z])/g, "~"],
  [/\\pm(?![a-z])/g, "±"],
  [/\\infty(?![a-z])/g, "∞"],
  [/\\(?:rightarrow|to)(?![a-z])/g, "→"],
  [/\\(log|ln|exp|max|min)(?![a-z])/g, "$1"],
  [/\\(?:,|;|!|quad|qquad)/g, " "],
  [/\\%/g, "%"],
];

function toPlain(math: string): string {
  let s = math;
  // Nested groups (\mathbf{3.22\text{ GB}}) unwrap from the inside out.
  for (let pass = 0; pass < 3; pass++) for (const [re, rep] of COMMANDS) s = s.replace(re, rep);
  s = s.replace(/\^\{([^{}]*)\}/g, "^$1").replace(/_\{([^{}]*)\}/g, "_$1").replace(/[{}]/g, "");
  return s.replace(/\s+/g, " ").trim();
}

/** Math-looking: commands or operators, a short variable such as N or ef, or a bare number. */
function looksLikeMath(inner: string): boolean {
  if (inner !== inner.trim() || inner.length > 120) return false; // "$5 and $10" is money
  return (
    /[\\^_{}=]/.test(inner) || /^[A-Za-z][A-Za-z0-9]{0,2}$/.test(inner) || /^-?\d[\d,]*(\.\d+)?$/.test(inner)
  );
}

function plainLine(line: string): string {
  // Odd parts are `inline code`, which stays as written.
  return line
    .split(/(`[^`]*`)/)
    .map((part, i) =>
      i % 2 === 1
        ? part
        : part
            .replace(/\$\$([^$]+?)\$\$/g, (m, inner: string) => (looksLikeMath(inner.trim()) ? toPlain(inner) : m))
            .replace(/\$([^$\n]+?)\$/g, (m, inner: string) => (looksLikeMath(inner) ? toPlain(inner) : m)),
    )
    .join("");
}

export function plainMath(markdown: string): string {
  let inFence = false;
  return markdown
    .split("\n")
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) {
        inFence = !inFence;
        return line;
      }
      return inFence ? line : plainLine(line);
    })
    .join("\n");
}
