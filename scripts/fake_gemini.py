"""Scripted stand-in for the Gemini API: try the whole stack locally with no API keys.

    docker compose -f docker-compose.yml -f docker-compose.fake-gemini.yml up --build

Services find it through GOOGLE_GEMINI_BASE_URL (read by google-genai). It answers
generateContent like Gemini would for each caller, recognised by its system
instruction, and always plays the demo question (README "Meeting 4"):

- the planner gets the demo plan;
- each agent first gets the demo's tool calls, then a summary;
- synthesis writes the answer from the findings it is sent: it numbers its
  citations from the source list, quotes the real program output and turns the
  DuckDB result into a table.

The tools are real (course notes, Wikipedia, arXiv and its PDFs, the sandbox's
C++ and Python, DuckDB, the browser), so every dashboard section shows real
results. Only the model's words are scripted: every question gets this plan.
"""
import asyncio
import csv
import io
import json
import re

from fastapi import FastAPI, Request

app = FastAPI()
DELAY_S = 1.5  # model "thinking" time, so live events can be seen before results

PLAN = {
    "research": (
        "Explain why an ordinary B-tree database index cannot answer nearest-neighbour queries "
        "over 768-dimension text embeddings, using the course notes on indexes, and how HNSW "
        "(Hierarchical Navigable Small World graphs) solves it, using the original HNSW paper "
        "(read its PDF) and Wikipedia."
    ),
    "developer": (
        "Time an exact brute-force nearest-neighbour search in C++ at a few dataset sizes of "
        "768-dimension vectors and extrapolate to 1 million; estimate in Python the memory for "
        "1 million 768-dimension float32 embeddings plus an HNSW index (M=16); compare "
        "facebookresearch/faiss, pgvector/pgvector, milvus-io/milvus, qdrant/qdrant and "
        "chroma-core/chroma in the GitHub snapshot; and read pgvector's README for its setup SQL."
    ),
}

CPP_BENCHMARK = r"""#include <chrono>
#include <cstdio>
#include <random>
#include <vector>

// Exact nearest neighbour by scanning every vector: the cost an index avoids.
int main() {
    const int dim = 768, queries = 5, max_n = 40000;  // 40,000 x 768 floats = 123 MB
    std::mt19937 rng(42);
    std::normal_distribution<float> dist;
    std::vector<float> data((size_t)max_n * dim);
    for (auto& x : data) x = dist(rng);
    std::vector<float> q(dim);

    std::printf("%10s %14s\n", "vectors", "ms per query");
    double last_ms = 0;
    for (int n : {10000, 20000, 40000}) {
        double total = 0;
        for (int t = 0; t < queries; ++t) {
            for (auto& x : q) x = dist(rng);
            auto start = std::chrono::steady_clock::now();
            float best = 1e30f;
            for (int i = 0; i < n; ++i) {
                const float* v = &data[(size_t)i * dim];
                float d = 0;
                for (int j = 0; j < dim; ++j) { float diff = v[j] - q[j]; d += diff * diff; }
                if (d < best) best = d;
            }
            total += std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start).count();
            if (best < 0) return 1;
        }
        last_ms = total / queries;
        std::printf("%10d %14.2f\n", n, last_ms);
    }
    std::printf("%10d %14.0f  (extrapolated: time grows linearly with the vectors)\n", 1000000, last_ms * 25);
}
"""

PY_MEMORY = """n, d = 1_000_000, 768
M = 16  # HNSW links per vector (the default in pgvector and FAISS)
float32 = n * d * 4
float16 = n * d * 2
graph = n * 2 * M * 4  # layer-0 neighbour ids, 4 bytes each; upper layers add about 1/M more
rows = [
    ("float32 vectors", float32),
    ("float16 vectors", float16),
    ("HNSW graph links (M=16)", graph),
    ("float32 + HNSW graph", float32 + graph),
]
print(f"{'item':<26}{'GiB':>8}")
for name, size in rows:
    print(f"{name:<26}{size / 2**30:>8.2f}")
"""

DUCKDB_SQL = (
    "SELECT full_name, language, stars, forks, license, CAST(pushed_at AS DATE) AS last_push "
    "FROM repos WHERE full_name IN ('facebookresearch/faiss', 'pgvector/pgvector', "
    "'milvus-io/milvus', 'qdrant/qdrant', 'chroma-core/chroma') ORDER BY stars DESC"
)

RESEARCH_SUMMARY = """**Why a B-tree cannot help.** The course notes describe B-tree-family indexes as an
ordered structure that makes exact lookups and range queries efficient (03_databases.md).
Nearest-neighbour search over embeddings asks "which vectors are closest?", and 768-dimension
vectors have no single order that keeps close vectors next to each other, so a B-tree cannot
narrow the search.

**How HNSW solves it.** The HNSW paper (Malkov and Yashunin) builds a multi-layer structure of
proximity graphs: upper layers are sparse long-range links, lower layers are dense local links.
A search starts at the top layer and greedily moves to closer neighbours, descending layer by
layer, which gives logarithmic search complexity (arXiv 1603.09320; Wikipedia: Hierarchical
navigable small world)."""


def reply(parts):
    return {"candidates": [{"content": {"role": "model", "parts": parts}, "finishReason": "STOP", "index": 0}],
            "usageMetadata": {"promptTokenCount": 1, "candidatesTokenCount": 1, "totalTokenCount": 2},
            "modelVersion": "fake-gemini"}


def calls(*items):
    return reply([{"functionCall": {"name": name, "args": args}} for name, args in items])


def text(value):
    return reply([{"text": value}])


def tool_results(contents) -> dict:
    """The function responses so far, by tool name (the latest one wins)."""
    found = {}
    for content in contents:
        for part in content.get("parts", []):
            response = part.get("functionResponse")
            if response:
                found[response.get("name")] = response.get("response") or {}
    return found


def artifact(result: dict, prefix: str) -> str:
    for item in result.get("artifacts") or []:
        if str(item.get("name", "")).startswith(prefix):
            return str(item.get("content", ""))
    return ""


def block(value: str) -> str:
    """Text for a code block: no blank edges, but keep the first line's indentation."""
    return value.strip("\n").rstrip()


def stdout_of(output: str) -> str:
    """The stdout block of a "Python output" artifact."""
    match = re.search(r"stdout:\n(.*?)\n\nstderr:", output, re.DOTALL)
    return block(match.group(1) if match else output)


def developer_summary(results: dict) -> str:
    cpp = block(artifact(results.get("run_cpp", {}), "C++ program output"))
    memory = stdout_of(artifact(results.get("python_execution", {}), "Python output"))
    query = results.get("duckdb_query", {}).get("summary", "")
    page = results.get("playwright_browse", {}).get("message", "")
    return (
        "**Brute-force search (C++, measured in the sandbox):**\n\n```\n" + (cpp or "(no output)") + "\n```\n\n"
        "**Memory for 1 million 768-dimension embeddings (Python, computed in the sandbox):**\n\n```\n"
        + (memory or "(no output)") + "\n```\n\n"
        "**GitHub snapshot (DuckDB):** " + (query.split("\n", 1)[0] or "no rows") + "\n\n"
        "**pgvector README:** " + (page or "not read") + "; it shows `CREATE EXTENSION vector` and "
        "`CREATE INDEX ... USING hnsw`."
    )


# --- synthesis: an answer built from the findings it is sent ------------------

def artifact_in_prompt(prompt: str, prefix: str) -> str:
    match = re.search(r"Artifact '" + re.escape(prefix) + r"[^']*':\n(.*?)(?=\nArtifact '|\n## |\Z)",
                      prompt, re.DOTALL)
    return block(match.group(1)) if match else ""


def csv_to_markdown(text_csv: str) -> str:
    rows = [r for r in csv.reader(io.StringIO(text_csv)) if r]
    if len(rows) < 2:
        return ""
    lines = ["| " + " | ".join(rows[0]) + " |", "|" + "---|" * len(rows[0])]
    for row in rows[1:]:
        lines.append("| " + " | ".join(f"{int(v):,}" if v.isdigit() and len(v) > 3 else v for v in row) + " |")
    return "\n".join(lines)


def synthesis_answer(prompt: str) -> str:
    # Source lines look like "[S3] Title - https://..." (or "- local document").
    sources = re.findall(r"^\[S(\d+)\] (.+) - (\S+(?: document)?)$", prompt, re.MULTILINE)

    def cite(needle: str, limit: int = 1) -> str:
        """The first source whose title or address contains needle, as [S#]."""
        hits = [n for n, title, where in sources if needle.lower() in f"{title} {where}".lower()]
        return "".join(f"[S{n}]" for n in hits[:limit])

    cpp = artifact_in_prompt(prompt, "C++ program output")
    memory = stdout_of(artifact_in_prompt(prompt, "Python output"))
    table = csv_to_markdown(artifact_in_prompt(prompt, "Query result"))
    notes, hnsw, wiki = cite("03_databases"), cite("arxiv.org/abs/1603.09320"), cite("wikipedia.org")
    pgvector, snapshot = cite("github.com/pgvector"), cite("snapshot")

    parts = [
        "**Recommendation:** use **pgvector** if your project already runs PostgreSQL: it keeps the "
        f"embeddings next to your rows and builds HNSW indexes with one SQL statement {pgvector}. "
        "Choose **FAISS** when you need the fastest in-process search, GPU support or many index types, "
        "and can manage the index yourself.",
        "### Why a B-tree cannot find nearest neighbours",
        "A B-tree keeps keys in order, which makes exact lookups and range queries fast "
        f"{notes}. Embeddings have no single order that keeps close vectors together, so a B-tree "
        "cannot narrow a nearest-neighbour search: without a vector index every query scans every row.",
        "### How HNSW solves it",
        "HNSW links vectors into layered proximity graphs. A search starts on the sparse top layer, "
        "greedily moves to closer neighbours and descends layer by layer, so it visits a tiny fraction "
        f"of the data with logarithmic search complexity {hnsw}{wiki}.",
    ]
    if cpp:
        parts += ["### Measured in the sandbox",
                  "Exact brute-force search in C++ (time per query grows linearly with the data):",
                  f"```\n{cpp}\n```"]
    if memory:
        parts += ["Memory for 1 million 768-dimension embeddings, computed in Python:", f"```\n{memory}\n```"]
    if table:
        parts += ["### FAISS, pgvector and the alternatives on GitHub",
                  f"From the GitHub snapshot {snapshot}:", table]
    parts += [
        "### Next steps",
        f"1. In PostgreSQL: `CREATE EXTENSION vector;` then add a `vector(768)` column {pgvector}.\n"
        "2. Build the index: `CREATE INDEX ON items USING hnsw (embedding vector_cosine_ops);`.\n"
        "3. Compare recall and latency against the brute-force numbers above on your own data.",
    ]
    return "\n\n".join(parts)


@app.post("/{version}/models/{model_action}")
async def generate(version: str, model_action: str, request: Request):
    body = await request.json()
    system = " ".join(p.get("text", "") for p in (body.get("systemInstruction") or {}).get("parts", []))
    contents = body.get("contents", [])
    results = tool_results(contents)
    tools_off = ((body.get("toolConfig") or {}).get("functionCallingConfig") or {}).get("mode") == "NONE"

    if "split a user's question" in system:
        return text(json.dumps(PLAN))
    if "combine findings" in system:
        prompt = " ".join(p.get("text", "") for c in contents for p in c.get("parts", []))
        return text(synthesis_answer(prompt))

    await asyncio.sleep(DELAY_S)
    if "research agent" in system:
        if tools_off or "pdf_extraction" in results:
            return text(RESEARCH_SUMMARY)
        if not results:
            return calls(("course_notes_search", {"query": "Indexes and B-Trees"}),
                         ("wikipedia", {"query": "hierarchical navigable small world", "limit": 2}),
                         ("paper_search", {"query": "hierarchical navigable small world", "limit": 2}))
        return calls(("pdf_extraction", {"url": "https://arxiv.org/pdf/1603.09320"}))
    if "developer agent" in system:
        if results or tools_off:
            return text(developer_summary(results))
        return calls(("run_cpp", {"code": CPP_BENCHMARK}),
                     ("python_execution", {"code": PY_MEMORY}),
                     ("duckdb_query", {"sql": DUCKDB_SQL}),
                     ("playwright_browse", {"url": "https://github.com/pgvector/pgvector"}))
    return text("Unrecognised caller.")
