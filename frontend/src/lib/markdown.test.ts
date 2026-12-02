import { describe, expect, it } from "vitest";
import { plainMath } from "./markdown";

describe("plainMath", () => {
  it("turns inline LaTeX into readable text", () => {
    expect(plainMath("achieving $\\mathcal{O}(\\log N)$ complexity")).toBe("achieving O(log N) complexity");
    expect(plainMath("Total: $\\approx \\mathbf{3.22\\text{ GB}}$")).toBe("Total: ≈ 3.22 GB");
    expect(plainMath("each vector needs $768 \\times 4 = 3,072$ bytes")).toBe("each vector needs 768 × 4 = 3,072 bytes");
    expect(plainMath("for $M=16$ and $N$ vectors with $D \\ge 128$")).toBe("for M=16 and N vectors with D ≥ 128");
    expect(plainMath("**$5,000$ vectors: $2.155$ ms**")).toBe("**5,000 vectors: 2.155 ms**");
  });

  it("leaves money, code and plain text alone", () => {
    expect(plainMath("costs $5 and $10 a month")).toBe("costs $5 and $10 a month");
    expect(plainMath("run `echo $HOME` or `$\\times$`")).toBe("run `echo $HOME` or `$\\times$`");
    expect(plainMath("```\nprice = $x$\n```")).toBe("```\nprice = $x$\n```");
    expect(plainMath("no math here")).toBe("no math here");
  });
});
