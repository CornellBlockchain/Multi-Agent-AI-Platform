import { describe, expect, it } from "vitest";
import { formatCell, isTableArtifact, numericColumns, parseCsv, splitLinks } from "./artifacts";

describe("parseCsv", () => {
  it("reads a header and rows as csv.writer writes them", () => {
    const csv = 'full_name,stars,description\nmilvus-io/milvus,46654,"Cloud-native, fast"\nqdrant/qdrant,35540,"Say ""hi"""\n';
    expect(parseCsv(csv)).toEqual([
      ["full_name", "stars", "description"],
      ["milvus-io/milvus", "46654", "Cloud-native, fast"],
      ["qdrant/qdrant", "35540", 'Say "hi"'],
    ]);
  });

  it("keeps newlines inside quoted cells", () => {
    expect(parseCsv('a,b\n"line 1\nline 2",x\n')).toEqual([
      ["a", "b"],
      ["line 1\nline 2", "x"],
    ]);
  });

  it("returns null for text that is not a table", () => {
    expect(parseCsv("just one line")).toBeNull();
    expect(parseCsv("a,b\n1,2,3\n")).toBeNull(); // ragged
    expect(parseCsv('a,b\n"unterminated,2\n')).toBeNull();
    expect(parseCsv("name\nonly one column\n")).toBeNull();
  });
});

describe("table helpers", () => {
  it("recognises query results by name", () => {
    expect(isTableArtifact("Query result (5 rows)")).toBe(true);
    expect(isTableArtifact("Query result (first 50 of 1733 rows)")).toBe(true);
    expect(isTableArtifact("Python output")).toBe(false);
  });

  it("right-aligns columns that hold only numbers and formats thousands", () => {
    const rows = [
      ["name", "stars", "license"],
      ["a", "46654", "MIT"],
      ["b", "NULL", "NULL"],
    ];
    expect(numericColumns(rows)).toEqual([false, true, false]);
    expect(formatCell("46654", true)).toBe("46,654");
    expect(formatCell("3.25", true)).toBe("3.25");
    expect(formatCell("2026", false)).toBe("2026");
  });
});

describe("splitLinks", () => {
  it("turns http(s) addresses into links and leaves trailing punctuation as text", () => {
    expect(splitLinks("PDF: https://arxiv.org/pdf/1603.09320v4. Done")).toEqual([
      { text: "PDF: " },
      { text: "https://arxiv.org/pdf/1603.09320v4", href: "https://arxiv.org/pdf/1603.09320v4" },
      { text: ". Done" },
    ]);
  });

  it("leaves text without links alone", () => {
    expect(splitLinks("no links here")).toEqual([{ text: "no links here" }]);
    expect(splitLinks("")).toEqual([]);
  });
});
