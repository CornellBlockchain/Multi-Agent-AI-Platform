#!/usr/bin/env python3
"""End-to-end check of the running application (local Docker or Akash).

    python3 scripts/smoke_run.py                        # http://localhost:8000
    python3 scripts/smoke_run.py --base http://<akash-uri>

It asks one real question and checks that:
  1. the API answers and the dashboard is served at /
  2. the question gets a plan with two assignments
  3. tool events arrive live: some agent's tool.started is visible while that
     agent is still running (events copied from a final result only appear
     once the agent has finished)
  4. the two agents worked at the same time: a tool event arrived while
     both agents were still running
  5. the run ends completed (or partial, with --allow-partial) with an answer
     and sources

Standard library only. Exits 0 when every check passes, 1 otherwise.
"""
import argparse
import json
import sys
import time
import urllib.error
import urllib.request

# The demo question (README "Meeting 4"): it uses every tool that works without
# the optional Brave and GitHub keys.
DEFAULT_QUERY = (
    "I'm adding semantic search over 1 million text embeddings to a student project. "
    "Why can't a normal B-tree index find nearest neighbours, how does HNSW solve it, and should I use "
    "FAISS or pgvector? Use the HNSW paper and our course notes, time an exact brute-force search in C++ "
    "at a few sizes, estimate in Python the memory for 1 million 768-dimension embeddings with an HNSW index, "
    "compare FAISS, pgvector, Milvus, Qdrant and Chroma on GitHub, and show pgvector's setup from its README."
)
AGENTS = ("research", "developer")
FINAL = ("completed", "partial", "failed")


def call(base, path, body=None, timeout=15):
    data = None if body is None else json.dumps(body).encode()
    request = urllib.request.Request(base + path, data=data, method="POST" if body is not None else "GET",
                                     headers={"Content-Type": "application/json", "Accept": "*/*"})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return response.status, response.read().decode()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--base", default="http://localhost:8000", help="application URL")
    parser.add_argument("--query", default=DEFAULT_QUERY)
    parser.add_argument("--timeout", type=float, default=300, help="seconds to wait for the run")
    parser.add_argument("--allow-partial", action="store_true", help="accept a partial run")
    args = parser.parse_args()
    base = args.base.rstrip("/")
    results = []

    def check(ok, label, detail=""):
        results.append(ok)
        print(f"{'PASS' if ok else 'FAIL'}  {label}" + (f" - {detail}" if detail else ""))

    # 1. API and dashboard
    try:
        status, body = call(base, "/api/health")
        health = json.loads(body)
        check(status == 200 and health.get("status") == "ok", "API health")
        for service, setup in (health.get("setup") or {}).items():
            if not setup.get("reachable"):
                print(f"WARN  {service} is not reachable from the backend")
            elif setup.get("missing"):
                print(f"WARN  {service} is missing {', '.join(setup['missing'])}")
        status, page = call(base, "/")
        check(status == 200 and 'id="root"' in page, "dashboard served at /")
    except (urllib.error.URLError, OSError, ValueError) as exc:
        check(False, f"reach {base}", str(exc))
        return 1

    # 2-5. One real question, polled twice a second
    status, body = call(base, "/api/runs", {"query": args.query})
    run_id = json.loads(body)["run_id"]
    print(f"      run {run_id} started (HTTP {status}); polling...")
    live = {agent: False for agent in AGENTS}
    overlap = False  # some tool event was seen while both agents were still running
    deadline, last_line, run = time.monotonic() + args.timeout, None, None
    while time.monotonic() < deadline:
        run = json.loads(call(base, f"/api/runs/{run_id}")[1])
        for agent in AGENTS:
            if run["agents"][agent]["status"] == "running" and any(e["agent"] == agent for e in run["events"]):
                live[agent] = True
        if run["events"] and all(run["agents"][a]["status"] == "running" for a in AGENTS):
            overlap = True
        line = (f"      phase={run['phase']} status={run['status']} "
                + " ".join(f"{a}={run['agents'][a]['status']}" for a in AGENTS)
                + f" events={len(run['events'])}")
        if line != last_line:
            print(line)
            last_line = line
        if run["status"] in FINAL:
            break
        time.sleep(0.5)
    else:
        check(False, "run finished", f"still {run and run['status']} after {args.timeout:.0f} s")
        return 1

    plan = run.get("plan") or {}
    check(bool(plan.get("research", "").strip() and plan.get("developer", "").strip()),
          "plan has two assignments")
    check(any(live.values()), "tool events arrived live",
          ", ".join(f"{a}: {'yes' if live[a] else 'no'}" for a in AGENTS))

    check(overlap, "agents worked at the same time",
          "tool events arrived while both agents were running" if overlap
          else "never saw both agents running after the first tool event")

    wanted = ("completed", "partial") if args.allow_partial else ("completed",)
    check(run["status"] in wanted, f"run {run['status']}", run.get("error") or "")
    for agent in AGENTS:
        result = run["agents"][agent].get("result") or {}
        print(f"      {agent}: {result.get('status')} with {len(result.get('sources') or [])} sources, "
              f"{len(result.get('artifacts') or [])} artifacts"
              + (f" (error: {result['error']})" if result.get("error") else ""))
    sources = sum(len((run["agents"][a].get("result") or {}).get("sources") or []) for a in AGENTS)
    check(bool((run.get("final_answer") or "").strip()), "final answer written",
          f"{len(run.get('final_answer') or '')} characters")
    check(sources > 0, "sources returned", str(sources))

    print("\nAll checks passed." if all(results) else "\nSome checks failed.")
    return 0 if all(results) else 1


if __name__ == "__main__":
    sys.exit(main())
