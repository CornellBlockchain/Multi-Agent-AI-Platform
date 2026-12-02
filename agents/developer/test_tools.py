"""Tool tests for the developer agent.

Two kinds of test live here:

    python -m pytest test_tools.py            offline: GitHub is faked, no keys, ~1 s
    python -m pytest test_tools.py -m live    live: real GitHub API, needs GITHUB_TOKEN

Offline tests run the real tool code; only the network is swapped out (see
`fake_github`). Live tests check that GitHub still answers the way the fakes
assume.

Adding a tool? Copy one of the tool sections below:
  1. offline tests for its success, empty and failure cases,
  2. one or two @pytest.mark.live tests against the real service.
The registry tests at the bottom check the TOOLS / TOOL_DECLARATIONS wiring
automatically.
"""

import asyncio
import inspect
import os
from types import SimpleNamespace

import duckdb
import httpx
import pytest
from dotenv import load_dotenv

import tools
from tools import ToolError

load_dotenv(".env")


# --- Helpers -------------------------------------------------------------------

def run(coro):
    return asyncio.run(coro)


def new_ctx():
    return {"run_id": "r1", "task_id": "t1", "events": [], "sources": [], "artifacts": []}


def call_tool(name, **args):
    """Run a tool through run_tool, the way the agent does. Returns (result, ctx)."""
    ctx = new_ctx()
    result = run(tools.run_tool(name, args, ctx))
    return result, ctx


def json_response(data, status=200):
    return httpx.Response(status, json=data)


def text_response(text, status=200):
    return httpx.Response(status, text=text, headers={"content-type": "text/plain"})


@pytest.fixture
def fake_github(monkeypatch):
    """Answer GitHub requests from a dict of {url path: httpx.Response}.

    Every httpx.AsyncClient in tools.py gets a fake transport, so the real tool
    code runs -- headers, status handling, parsing -- without the network.
    Unknown paths return 404, like GitHub. Requests are recorded in `.requests`.
    """
    routes: dict[str, httpx.Response] = {}
    requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return routes.get(request.url.path, httpx.Response(404, json={"message": "Not Found"}))

    real_client = httpx.AsyncClient
    monkeypatch.setattr(
        tools.httpx, "AsyncClient",
        lambda **kw: real_client(transport=httpx.MockTransport(handler), **kw),
    )
    monkeypatch.setenv("GITHUB_TOKEN", "test-token")

    class Fake:
        pass

    fake = Fake()
    fake.routes = routes
    fake.requests = requests
    return fake


needs_token = pytest.mark.skipif(not os.getenv("GITHUB_TOKEN"), reason="GITHUB_TOKEN not set")


# --- Event contract (applies to every tool) -------------------------------------

def assert_event_pair(ctx, expected_end):
    """One started event, then exactly one terminal event for the same call."""
    started, end = ctx["events"]
    assert started["type"] == "tool.started"
    assert end["type"] == expected_end
    assert started["tool_call_id"] == end["tool_call_id"]
    assert started["event_id"] != end["event_id"]
    for e in ctx["events"]:
        assert e["run_id"] == "r1" and e["task_id"] == "t1" and e["agent"] == "developer"
        assert e["timestamp"].endswith("+00:00")
    if expected_end == "tool.completed":
        assert end["duration_ms"] >= 0


def test_unknown_tool_fails_cleanly():
    result, ctx = call_tool("does_not_exist")
    assert "error" in result
    assert_event_pair(ctx, "tool.failed")


def test_search_limit_refuses_the_third_search_in_a_task(fake_github):
    fake_github.routes["/search/repositories"] = json_response({"items": []})
    ctx = new_ctx()
    for _ in range(2):
        assert "error" not in run(tools.run_tool("github_search", {"query": "x"}, ctx))

    result = run(tools.run_tool("github_search", {"query": "x"}, ctx))

    assert "Limit of 2 github_search calls" in result["error"]
    assert len(fake_github.requests) == 2, "the refused search never reaches GitHub"
    # No tool ran, so the refused call adds no events (no row on the dashboard).
    assert len(ctx["events"]) == 4

    _, fresh = call_tool("github_search", query="x")
    assert_event_pair(fresh, "tool.completed")


def test_unexpected_exception_hides_detail(monkeypatch, capsys):
    async def broken(**kwargs):
        raise RuntimeError("token ghp_SECRET leaked")

    monkeypatch.setitem(tools.TOOLS, "broken", {"fn": broken, "start": "Breaking"})
    result, ctx = call_tool("broken")

    assert result == {"error": "RuntimeError"}
    assert "ghp_SECRET" not in ctx["events"][-1]["message"]
    assert "ghp_SECRET" in capsys.readouterr().out, "detail must still reach the log"


def test_tool_error_message_is_shown(monkeypatch):
    async def fails(**kwargs):
        raise ToolError("readable reason")

    monkeypatch.setitem(tools.TOOLS, "fails", {"fn": fails, "start": "Failing"})
    result, ctx = call_tool("fails")

    assert result == {"error": "readable reason"}
    assert "readable reason" in ctx["events"][-1]["message"]


def test_each_call_gets_a_new_tool_call_id(fake_github):
    fake_github.routes["/search/repositories"] = json_response({"items": []})
    ctx = new_ctx()
    run(tools.run_tool("github_search", {"query": "a"}, ctx))
    run(tools.run_tool("github_search", {"query": "a"}, ctx))
    assert len({e["tool_call_id"] for e in ctx["events"]}) == 2


# --- github_get / check_repo -----------------------------------------------------

@pytest.mark.parametrize("given, expected", [
    ("duckdb/duckdb", "duckdb/duckdb"),
    ("  duckdb/duckdb  ", "duckdb/duckdb"),
    ("https://github.com/duckdb/duckdb", "duckdb/duckdb"),
    ("https://github.com/duckdb/duckdb/", "duckdb/duckdb"),
    ("my-org/my.repo_name", "my-org/my.repo_name"),
])
def test_check_repo_accepts(given, expected):
    assert tools.check_repo(given) == expected


@pytest.mark.parametrize("bad", ["justaword", "a/b/c", "", "owner/", "/name", "a b/c"])
def test_check_repo_rejects(bad):
    with pytest.raises(ToolError, match="owner/name"):
        tools.check_repo(bad)


def test_github_get_sends_token_and_headers(fake_github):
    fake_github.routes["/repos/a/b"] = json_response({"ok": True})
    run(tools.github_get("/repos/a/b"))

    sent = fake_github.requests[0]
    assert sent.headers["Authorization"] == "Bearer test-token"
    assert sent.headers["Accept"] == "application/vnd.github+json"


def test_github_get_raw_asks_for_plain_text(fake_github):
    fake_github.routes["/repos/a/b/readme"] = text_response("# Hello")
    r = run(tools.github_get("/repos/a/b/readme", raw=True))

    assert r.text == "# Hello"
    assert fake_github.requests[0].headers["Accept"] == "application/vnd.github.raw"


def test_github_get_404(fake_github):
    with pytest.raises(ToolError, match="Not found on GitHub"):
        run(tools.github_get("/repos/nobody/nothing"))


def test_github_get_other_error(fake_github):
    fake_github.routes["/repos/a/b"] = httpx.Response(403, json={"message": "rate limited"})
    with pytest.raises(ToolError, match="HTTP 403"):
        run(tools.github_get("/repos/a/b"))


def test_github_get_without_token(monkeypatch):
    monkeypatch.delenv("GITHUB_TOKEN", raising=False)
    with pytest.raises(ToolError, match="GITHUB_TOKEN"):
        run(tools.github_get("/repos/a/b"))


# --- github_search ---------------------------------------------------------------

def repo_item(name, stars=100, language="Python", description="A repo"):
    return {
        "full_name": name, "html_url": f"https://github.com/{name}",
        "stargazers_count": stars, "language": language, "description": description,
    }


def test_github_search_returns_repos(fake_github):
    fake_github.routes["/search/repositories"] = json_response({"items": [
        repo_item("duckdb/duckdb", 40000, "C++"),
        repo_item("duckdb/duckdb-wasm", 1500, "TypeScript", None),
    ]})
    result, ctx = call_tool("github_search", query="duckdb")

    assert_event_pair(ctx, "tool.completed")
    assert result["message"] == "Found 2 repositories"
    assert "duckdb/duckdb (C++, 40000 stars)" in result["summary"]
    assert "no description" in result["summary"]
    assert ctx["sources"] == [
        {"title": "duckdb/duckdb", "url": "https://github.com/duckdb/duckdb"},
        {"title": "duckdb/duckdb-wasm", "url": "https://github.com/duckdb/duckdb-wasm"},
    ]
    assert fake_github.requests[0].url.params["q"] == "duckdb"


def test_github_search_no_results_is_success(fake_github):
    fake_github.routes["/search/repositories"] = json_response({"items": []})
    result, ctx = call_tool("github_search", query="zzqxv")

    assert_event_pair(ctx, "tool.completed")
    assert result["message"] == "No repositories found"
    assert ctx["sources"] == []


def test_github_search_http_error(fake_github):
    fake_github.routes["/search/repositories"] = httpx.Response(422, json={})
    result, ctx = call_tool("github_search", query="x")

    assert_event_pair(ctx, "tool.failed")
    assert "422" in result["error"]


def test_github_search_without_token(monkeypatch):
    monkeypatch.delenv("GITHUB_TOKEN", raising=False)
    result, ctx = call_tool("github_search", query="x")

    assert_event_pair(ctx, "tool.failed")
    assert "GITHUB_TOKEN" in result["error"]


@pytest.mark.live
@needs_token
def test_live_github_search():
    result, ctx = call_tool("github_search", query="duckdb")
    assert_event_pair(ctx, "tool.completed")
    assert any(s["url"].startswith("https://github.com/") for s in ctx["sources"])


@pytest.mark.live
@needs_token
def test_live_github_search_results_follow_the_query():
    _, a = call_tool("github_search", query="vector database")
    _, b = call_tool("github_search", query="rust web framework")
    assert {s["url"] for s in a["sources"]} != {s["url"] for s in b["sources"]}


# --- repo_overview ---------------------------------------------------------------

def overview_routes(fake_github, repo="acme/app", files=("README.md", "src/main.py"), readme="# App"):
    fake_github.routes[f"/repos/{repo}"] = json_response({
        "full_name": repo, "html_url": f"https://github.com/{repo}", "default_branch": "main",
        "description": "Demo app", "stargazers_count": 42, "language": "Python",
    })
    if readme is not None:
        fake_github.routes[f"/repos/{repo}/readme"] = text_response(readme)
    fake_github.routes[f"/repos/{repo}/git/trees/main"] = json_response({"tree": [
        {"path": p, "type": "blob"} for p in files
    ] + [{"path": "src", "type": "tree"}]})


def test_repo_overview_returns_readme_and_files(fake_github):
    overview_routes(fake_github)
    result, ctx = call_tool("repo_overview", repo="acme/app")

    assert_event_pair(ctx, "tool.completed")
    assert result["message"] == "Inspected acme/app (2 files)"
    assert "42 stars" in result["summary"]
    assert "# App" in result["summary"]
    assert "src/main.py" in result["summary"]
    assert "\nsrc\n" not in result["summary"], "directories are not listed as files"
    assert ctx["sources"][0] == {"title": "acme/app", "url": "https://github.com/acme/app"}
    assert ctx["artifacts"][0]["name"] == "acme/app file tree"


def test_repo_overview_accepts_url(fake_github):
    overview_routes(fake_github)
    _, ctx = call_tool("repo_overview", repo="https://github.com/acme/app")
    assert_event_pair(ctx, "tool.completed")


def test_repo_overview_without_readme_still_works(fake_github):
    overview_routes(fake_github, readme=None)
    result, ctx = call_tool("repo_overview", repo="acme/app")

    assert_event_pair(ctx, "tool.completed")
    assert "(no README)" in result["summary"]


def test_repo_overview_caps_large_trees(fake_github):
    many = [f"f{i}.py" for i in range(tools.MAX_TREE_PATHS + 50)]
    overview_routes(fake_github, files=many)
    result, _ = call_tool("repo_overview", repo="acme/app")

    assert "... 50 more files" in result["summary"]
    assert f"f{tools.MAX_TREE_PATHS}.py" not in result["summary"]


def test_repo_overview_missing_repo(fake_github):
    result, ctx = call_tool("repo_overview", repo="nobody/nothing")
    assert_event_pair(ctx, "tool.failed")
    assert "Not found on GitHub" in result["error"]


def test_repo_overview_bad_input_makes_no_request(fake_github):
    result, ctx = call_tool("repo_overview", repo="justaword")
    assert_event_pair(ctx, "tool.failed")
    assert fake_github.requests == []


# A repo shaped like fastapi: the docs sort first and fill the file list.
DOCS_FIRST = ([f"docs/page{i}.md" for i in range(tools.MAX_TREE_PATHS)]
              + ["fastapi/params.py", "fastapi/dependencies/utils.py", "README.md"])


def test_repo_overview_outline_shows_folders_the_file_list_cuts_off(fake_github):
    overview_routes(fake_github, files=DOCS_FIRST)
    result, _ = call_tool("repo_overview", repo="acme/app")

    assert "fastapi/params.py" not in result["summary"], "the cap still hides it"
    assert f"docs/ ({tools.MAX_TREE_PATHS} files)" in result["summary"]
    assert "fastapi/ (2 files)" in result["summary"]
    assert "path set to a folder" in result["summary"]


def test_repo_overview_path_lists_one_folder(fake_github):
    overview_routes(fake_github, files=DOCS_FIRST)
    result, ctx = call_tool("repo_overview", repo="acme/app", path="/fastapi/")

    assert_event_pair(ctx, "tool.completed")
    assert result["message"] == "Inspected acme/app/fastapi (2 files)"
    assert "fastapi/params.py" in result["summary"]
    assert "fastapi/dependencies/ (1 files)" in result["summary"]
    assert "docs/" not in result["summary"]
    assert ctx["sources"] == [{"title": "acme/app/fastapi",
                               "url": "https://github.com/acme/app/tree/main/fastapi"}]
    assert not any(r.url.path.endswith("/readme") for r in fake_github.requests)


def test_repo_overview_unknown_folder_fails(fake_github):
    overview_routes(fake_github)
    result, ctx = call_tool("repo_overview", repo="acme/app", path="nope")

    assert_event_pair(ctx, "tool.failed")
    assert "No folder 'nope'" in result["error"]


def test_repo_overview_rejects_parent_path_without_a_request(fake_github):
    result, ctx = call_tool("repo_overview", repo="acme/app", path="../secrets")

    assert_event_pair(ctx, "tool.failed")
    assert fake_github.requests == []


@pytest.mark.live
@needs_token
def test_live_repo_overview_follows_renames():
    """tiangolo/fastapi moved to fastapi/fastapi; GitHub answers with a 301."""
    result, ctx = call_tool("repo_overview", repo="tiangolo/fastapi")
    assert_event_pair(ctx, "tool.completed")
    assert "fastapi" in result["summary"].lower()


# --- read_repo_file ----------------------------------------------------------------

def test_read_repo_file_returns_contents(fake_github):
    fake_github.routes["/repos/acme/app/contents/src/main.py"] = text_response("print('hi')")
    result, ctx = call_tool("read_repo_file", repo="acme/app", path="src/main.py")

    assert_event_pair(ctx, "tool.completed")
    assert result["message"] == "Read src/main.py"
    assert result["summary"] == "print('hi')"
    assert ctx["sources"] == [{"title": "acme/app/src/main.py",
                               "url": "https://github.com/acme/app/blob/HEAD/src/main.py"}]
    assert ctx["artifacts"] == [{"name": "acme/app/src/main.py", "content": "print('hi')"}]


def test_read_repo_file_strips_leading_slash(fake_github):
    fake_github.routes["/repos/acme/app/contents/src/main.py"] = text_response("x")
    _, ctx = call_tool("read_repo_file", repo="acme/app", path="/src/main.py")
    assert_event_pair(ctx, "tool.completed")


def test_read_repo_file_truncates_big_files(fake_github):
    big = "x" * (tools.MAX_FILE_CHARS + 100)
    fake_github.routes["/repos/acme/app/contents/big.py"] = text_response(big)
    result, _ = call_tool("read_repo_file", repo="acme/app", path="big.py")

    assert result["message"] == "Read big.py (truncated)"
    assert len(result["summary"]) == tools.MAX_FILE_CHARS


def test_read_repo_file_directory(fake_github):
    fake_github.routes["/repos/acme/app/contents/src"] = json_response([{"name": "main.py"}])
    result, ctx = call_tool("read_repo_file", repo="acme/app", path="src")

    assert_event_pair(ctx, "tool.failed")
    assert "is a directory" in result["error"]


def test_read_repo_file_missing(fake_github):
    result, ctx = call_tool("read_repo_file", repo="acme/app", path="nope.py")
    assert_event_pair(ctx, "tool.failed")
    assert "Not found on GitHub" in result["error"]


@pytest.mark.parametrize("path", ["../../etc/passwd", "src/../../x", "", "   "])
def test_read_repo_file_rejects_bad_paths_without_a_request(fake_github, path):
    result, ctx = call_tool("read_repo_file", repo="acme/app", path=path)

    assert_event_pair(ctx, "tool.failed")
    assert "Invalid file path" in result["error"]
    assert fake_github.requests == []


# --- duckdb_query ------------------------------------------------------------------

@pytest.fixture
def tiny_repos(monkeypatch, tmp_path):
    """Point duckdb_query at a three-repo snapshot written for the test."""
    path = tmp_path / "repos.parquet"
    con = duckdb.connect()
    con.execute(f"""COPY (SELECT * FROM (VALUES
        ('a/one', 'First', 'Python', 300, 'MIT', ['llm']),
        ('b/two', 'Second', 'Python', 100, NULL, []),
        ('c/three', NULL, 'Rust', 200, 'MIT', ['cli', 'llm'])
    ) t(full_name, description, language, stars, license, topics)) TO '{path}' (FORMAT parquet)""")
    con.close()
    monkeypatch.setattr(tools, "REPOS_PARQUET", path)
    return tmp_path


def test_duckdb_query_aggregates(tiny_repos):
    result, ctx = call_tool("duckdb_query",
                            sql="SELECT language, count(*) AS n FROM repos GROUP BY language ORDER BY n DESC")

    assert_event_pair(ctx, "tool.completed")
    assert result["message"] == "Query returned 2 rows"
    assert result["summary"].startswith("2 rows. Columns: language, n")
    assert "Python | 2" in result["summary"]
    assert ctx["sources"] == [{"title": f"GitHub repos snapshot {tools.REPOS_SNAPSHOT}", "url": None}]
    assert ctx["artifacts"][0]["content"] == "language,n\nPython,2\nRust,1\n"


def test_duckdb_query_reads_lists_and_nulls(tiny_repos):
    result, _ = call_tool("duckdb_query",
                          sql="SELECT full_name, description FROM repos WHERE list_contains(topics, 'cli')")
    assert "c/three | NULL" in result["summary"]


def test_duckdb_query_caps_rows(tiny_repos):
    result, _ = call_tool("duckdb_query", sql=f"SELECT * FROM range({tools.MAX_QUERY_ROWS + 25})")

    assert result["message"] == f"Query returned {tools.MAX_QUERY_ROWS + 25} rows"
    assert result["summary"].startswith(f"First {tools.MAX_QUERY_ROWS} of {tools.MAX_QUERY_ROWS + 25} rows")
    assert result["artifacts"][0]["content"].count("\n") == tools.MAX_QUERY_ROWS + 1  # header + rows


def test_duckdb_query_caps_cell_text(tiny_repos):
    result, _ = call_tool("duckdb_query", sql="SELECT repeat('x', 5000) AS long")
    assert "x" * tools.MAX_CELL_CHARS + "..." in result["summary"]
    assert "x" * (tools.MAX_CELL_CHARS + 1) not in result["summary"]


@pytest.mark.parametrize("sql", ["", "   "])
def test_duckdb_query_empty_sql_opens_nothing(monkeypatch, sql):
    monkeypatch.setattr(tools.duckdb, "connect", lambda *a, **kw: pytest.fail("connected"))
    result, ctx = call_tool("duckdb_query", sql=sql)

    assert_event_pair(ctx, "tool.failed")
    assert result["error"] == "Empty SQL query"


def test_duckdb_query_bad_sql_shows_duckdb_message(tiny_repos):
    result, ctx = call_tool("duckdb_query", sql="SELECT nope FROM repos")

    assert_event_pair(ctx, "tool.failed")
    assert result["error"].startswith("DuckDB: Binder Error")
    assert "nope" in result["error"]


def test_duckdb_query_one_statement_only(tiny_repos):
    result, _ = call_tool("duckdb_query", sql="SELECT 1; SELECT 2")
    assert result["error"] == "Send exactly one SQL statement"


@pytest.mark.parametrize("sql", [
    "DROP TABLE repos",
    "INSERT INTO repos (full_name) VALUES ('x/y')",
    "CREATE TABLE t AS SELECT 1",
    "COPY repos TO 'out.csv'",
    "ATTACH 'other.db'",
    "INSTALL httpfs",
    "LOAD httpfs",
    "SET enable_external_access = true",
    "PRAGMA enable_profiling",
])
def test_duckdb_query_refuses_anything_but_reads(tiny_repos, sql):
    result, ctx = call_tool("duckdb_query", sql=sql)

    assert_event_pair(ctx, "tool.failed")
    assert result["error"].startswith("Only read queries are allowed")
    assert sorted(p.name for p in tiny_repos.iterdir()) == ["repos.parquet"]


@pytest.mark.parametrize("sql", [
    "SELECT * FROM read_csv('{f}')",
    "SELECT * FROM '{f}'",
    "SELECT * FROM read_text('{f}')",
    "SELECT * FROM glob('{d}/*')",
])
def test_duckdb_query_cannot_read_files(tiny_repos, sql):
    secret = tiny_repos / "secret.csv"
    secret.write_text("token\nghp_SECRET\n")
    result, ctx = call_tool("duckdb_query", sql=sql.format(f=secret, d=tiny_repos))

    assert_event_pair(ctx, "tool.failed")
    assert "Permission Error" in result["error"]
    assert "ghp_SECRET" not in str(result)


@pytest.mark.parametrize("sql", [
    "COPY repos TO '{d}/out.csv'",
    "ATTACH '{d}/other.db'",
    "INSTALL httpfs",
    "LOAD httpfs",
    "SET enable_external_access = true",
    "SET lock_configuration = false",
])
def test_duckdb_locked_even_past_the_statement_check(tiny_repos, sql):
    """Second line of defence: had a write slipped past the type check, DuckDB still refuses it."""
    con = duckdb.connect()
    tools.open_repos_db(con)
    with pytest.raises(duckdb.Error):
        con.execute(sql.format(d=tiny_repos))
    assert sorted(p.name for p in tiny_repos.iterdir()) == ["repos.parquet"]


def test_duckdb_query_timeout_interrupts(tiny_repos, monkeypatch):
    real_connect = duckdb.connect
    spies = []

    class Spy:
        def __init__(self):
            self.con = real_connect()
            self.interrupted = False
            spies.append(self)

        def interrupt(self):
            self.interrupted = True
            self.con.interrupt()

        def __getattr__(self, name):
            return getattr(self.con, name)

    monkeypatch.setattr(tools.duckdb, "connect", lambda *a, **kw: Spy())
    monkeypatch.setattr(tools, "QUERY_TIMEOUT_S", 0.5)
    result, ctx = call_tool("duckdb_query",
                            sql="SELECT count(*) FROM range(100000000000) WHERE range % 7 = 3")

    assert_event_pair(ctx, "tool.failed")
    assert "took longer than 0.5 s" in result["error"]
    assert spies[0].interrupted  # and the test only finishes because the worker thread stopped


def test_duckdb_real_snapshot_loads():
    assert tools.REPOS_PARQUET.exists(), "run data/build_repos.py"
    result, ctx = call_tool("duckdb_query", sql="DESCRIBE repos")

    assert_event_pair(ctx, "tool.completed")
    columns = [line.split(" | ")[0] for line in result["summary"].splitlines()[3:]]
    assert columns == ["full_name", "description", "language", "stars", "forks", "open_issues",
                       "license", "topics", "created_at", "pushed_at", "archived", "html_url"]
    description = DECLARED["duckdb_query"].description
    assert all(c in description for c in columns), "Gemini must be told every column"


@pytest.mark.live
@needs_token
def test_live_read_repo_file():
    result, ctx = call_tool("read_repo_file", repo="fastapi/fastapi", path="README.md")
    assert_event_pair(ctx, "tool.completed")
    assert "FastAPI" in result["summary"]


# --- Code execution: run_cpp and python_execution ----------------------------------
#
# Both tools send programs to the sandbox service (sandbox/app.py). Offline, the
# sandbox is faked: `fake_sandbox` replaces tools.sandbox_post, so the real tool
# code turns the sandbox's answer into its result. The sandbox's own limits
# (user, memory, processes, time, cleanup) are tested in sandbox/test_app.py.
# With the sandbox running and SANDBOX_URL set, `python -m pytest -m live -k
# "cpp or python"` runs real programs. The sample programs in samples/cpp/ are
# the inputs.

SAMPLES = os.path.join(os.path.dirname(__file__), "samples", "cpp")


def sample(name):
    with open(os.path.join(SAMPLES, name), encoding="utf-8") as f:
        return f.read()


def cpp_answer(compiled=True, compile_timed_out=False, compiler="", compiler_truncated=False,
               run_exit=0, run_timed_out=False, program="", program_truncated=False, ms=850):
    """What POST /cpp on the sandbox returns."""
    return {
        "compiled": compiled, "compile_exit": 0 if compiled else (124 if compile_timed_out else 1),
        "compile_timed_out": compile_timed_out, "compiler_output": compiler,
        "compiler_truncated": compiler_truncated, "run_exit": run_exit if compiled else None,
        "run_timed_out": run_timed_out, "program_output": program,
        "program_truncated": program_truncated, "duration_ms": ms,
    }


def python_answer(exit_code=0, stdout="", stderr="", timed_out=False,
                  stdout_truncated=False, stderr_truncated=False, ms=40):
    """What POST /python on the sandbox returns."""
    return {"exit_code": exit_code, "stdout": stdout, "stderr": stderr, "timed_out": timed_out,
            "stdout_truncated": stdout_truncated, "stderr_truncated": stderr_truncated, "duration_ms": ms}


@pytest.fixture
def fake_sandbox(monkeypatch):
    """Answer each sandbox_post with the next item in `.answers` (an exception is raised).
    Every call is recorded in `.calls` as (path, code, timeout_s)."""
    fake = SimpleNamespace(calls=[], answers=[])

    async def fake_post(path, code, timeout_s):
        fake.calls.append((path, code, timeout_s))
        answer = fake.answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return answer

    monkeypatch.setattr(tools, "sandbox_post", fake_post)
    return fake


def test_run_cpp_success(fake_sandbox):
    fake_sandbox.answers.append(cpp_answer(program="Hello from C++\nsum 1..10 = 55\n"))
    result, ctx = call_tool("run_cpp", code=sample("hello.cpp"))

    assert_event_pair(ctx, "tool.completed")
    assert ctx["events"][0]["message"] == "Compiling C++"
    assert result["message"] == "Execution completed (exit 0)"
    assert "Compiled: yes. Exit status: 0. Timed out: no." in result["summary"]
    assert "sum 1..10 = 55" in result["summary"]
    assert ctx["sources"] == []
    assert ctx["artifacts"] == [
        {"name": "C++ program", "content": sample("hello.cpp")},  # the source, like python_execution
        {"name": "C++ program output", "content": "Hello from C++\nsum 1..10 = 55\n"},
    ]


def test_run_cpp_sends_the_code_to_the_sandbox(fake_sandbox):
    fake_sandbox.answers.append(cpp_answer())
    code = sample("hello.cpp")
    call_tool("run_cpp", code=code)

    path, sent, timeout_s = fake_sandbox.calls[0]
    assert (path, sent) == ("/cpp", code)
    assert timeout_s > tools.CPP_COMPILE_TIMEOUT_S + tools.CPP_RUN_TIMEOUT_S


def test_run_cpp_compile_error_is_a_result(fake_sandbox):
    fake_sandbox.answers.append(cpp_answer(
        compiled=False, compiler="main.cpp:5:18: error: 'count' was not declared in this scope"))
    result, ctx = call_tool("run_cpp", code=sample("compile_error.cpp"))

    assert_event_pair(ctx, "tool.completed")
    assert result["message"] == "Compilation failed"
    assert "Compiled: no. Exit status: not run." in result["summary"]
    assert "'count' was not declared" in result["summary"]
    assert "Program output:\n(not run)" in result["summary"]
    assert [a["name"] for a in ctx["artifacts"]] == ["C++ program", "C++ compiler output"]


def test_run_cpp_compile_timeout(fake_sandbox):
    fake_sandbox.answers.append(cpp_answer(compiled=False, compile_timed_out=True))
    result, _ = call_tool("run_cpp", code="int main() {}")
    assert result["message"] == "Compilation timed out"
    assert "Timed out: yes" in result["summary"]


def test_run_cpp_runtime_crash_is_a_result(fake_sandbox):
    fake_sandbox.answers.append(cpp_answer(
        run_exit=134, program="about to read v[5]\nterminate called after throwing an instance "
                              "of 'std::out_of_range'\n"))
    result, ctx = call_tool("run_cpp", code=sample("runtime_error.cpp"))

    assert_event_pair(ctx, "tool.completed")
    assert result["message"] == "Execution completed (exit 134)"
    assert "Exit status: 134 (killed by signal 6)" in result["summary"]
    assert "out_of_range" in result["summary"]


def test_run_cpp_nonzero_exit(fake_sandbox):
    fake_sandbox.answers.append(cpp_answer(run_exit=3))
    result, _ = call_tool("run_cpp", code="int main() { return 3; }")
    assert "Exit status: 3." in result["summary"]
    assert "Program output:\n(none)" in result["summary"]


def test_run_cpp_program_timeout_is_a_result(fake_sandbox):
    fake_sandbox.answers.append(cpp_answer(run_exit=124, run_timed_out=True))
    result, ctx = call_tool("run_cpp", code=sample("infinite_loop.cpp"))

    assert_event_pair(ctx, "tool.completed")
    assert result["message"] == f"Program timed out after {tools.CPP_RUN_TIMEOUT_S} s"
    assert "Timed out: yes" in result["summary"]


def test_run_cpp_truncated_output_says_so(fake_sandbox):
    fake_sandbox.answers.append(cpp_answer(program="x" * tools.MAX_CPP_OUTPUT_CHARS, program_truncated=True))
    result, ctx = call_tool("run_cpp", code="int main() {}")

    assert f"Program output (truncated to {tools.MAX_CPP_OUTPUT_CHARS} chars)" in result["summary"]
    output = next(a for a in ctx["artifacts"] if a["name"] == "C++ program output")
    assert len(output["content"]) == tools.MAX_CPP_OUTPUT_CHARS


@pytest.mark.parametrize("code", ["   ", "x" * (tools.MAX_CODE_CHARS + 1)])
def test_run_cpp_bad_code_sends_nothing(fake_sandbox, code):
    result, ctx = call_tool("run_cpp", code=code)

    assert_event_pair(ctx, "tool.failed")
    assert "error" in result
    assert fake_sandbox.calls == []


def test_run_cpp_sandbox_problem_is_a_failed_call(fake_sandbox):
    fake_sandbox.answers.append(ToolError("The code sandbox is not reachable"))
    result, ctx = call_tool("run_cpp", code=sample("hello.cpp"))

    assert_event_pair(ctx, "tool.failed")
    assert result == {"error": "The code sandbox is not reachable"}


def test_python_execution_returns_output(fake_sandbox):
    fake_sandbox.answers.append(python_answer(stdout="45\n"))
    result, ctx = call_tool("python_execution", code="print(sum(range(10)))")

    assert_event_pair(ctx, "tool.completed")
    assert result["message"] == "Execution completed (exit 0)"
    assert "45" in result["summary"]
    assert fake_sandbox.calls[0][:2] == ("/python", "print(sum(range(10)))")
    names = [a["name"] for a in ctx["artifacts"]]
    assert names == ["Python program", "Python output"]


def test_python_error_is_a_completed_run_with_the_traceback(fake_sandbox):
    fake_sandbox.answers.append(python_answer(exit_code=1, stderr="ZeroDivisionError: division by zero\n"))
    result, ctx = call_tool("python_execution", code="1/0")

    assert_event_pair(ctx, "tool.completed")
    assert result["message"] == "Execution completed (exit 1)"
    assert "ZeroDivisionError" in result["summary"]


def test_python_memory_kill_is_explained(fake_sandbox):
    fake_sandbox.answers.append(python_answer(exit_code=137))
    result, _ = call_tool("python_execution", code="x = 'a' * 10**10")
    assert "256 MB" in result["message"]


def test_python_memory_error_says_how_to_fix_it(fake_sandbox):
    fake_sandbox.answers.append(python_answer(exit_code=1, stderr="Traceback ...\nMemoryError\n"))
    result, _ = call_tool("python_execution", code="x = [0] * 10**10")
    assert result["message"] == tools.OUT_OF_MEMORY
    assert "extrapolate" in result["summary"]


def test_cpp_bad_alloc_says_how_to_fix_it(fake_sandbox):
    fake_sandbox.answers.append(cpp_answer(
        run_exit=134, program="terminate called after throwing an instance of 'std::bad_alloc'\n"))
    result, ctx = call_tool("run_cpp", code="int main() {}")
    assert_event_pair(ctx, "tool.completed")  # the program ran; the tool worked
    assert result["message"] == tools.OUT_OF_MEMORY
    assert "about 40,000" in result["summary"]


def test_python_timeout_fails(fake_sandbox):
    fake_sandbox.answers.append(python_answer(exit_code=124, timed_out=True))
    result, ctx = call_tool("python_execution", code="while True: pass")

    assert_event_pair(ctx, "tool.failed")
    assert result == {"error": f"Execution timed out after {tools.PYTHON_TIMEOUT_S} s"}


@pytest.mark.parametrize("code", ["", "   ", "x" * (tools.MAX_CODE_CHARS + 1)])
def test_python_bad_code_sends_nothing(fake_sandbox, code):
    result, _ = call_tool("python_execution", code=code)
    assert "error" in result
    assert fake_sandbox.calls == []


def test_python_long_output_is_cut(fake_sandbox):
    fake_sandbox.answers.append(python_answer(stdout="x" * tools.MAX_OUTPUT_CHARS, stdout_truncated=True))
    result, _ = call_tool("python_execution", code="print('x' * 5000)")
    assert f"cut off at {tools.MAX_OUTPUT_CHARS} characters" in result["summary"]


def test_python_sandbox_problem_is_a_failed_call(fake_sandbox):
    fake_sandbox.answers.append(ToolError("The code sandbox is busy; try again shortly"))
    result, ctx = call_tool("python_execution", code="print(1)")

    assert_event_pair(ctx, "tool.failed")
    assert "busy" in result["error"]


# --- sandbox_post: the HTTP call itself (the sandbox's answers are faked) --------

@pytest.fixture
def fake_sandbox_http(monkeypatch):
    """Point SANDBOX_URL at a fake server whose handler a test sets in `.handler`."""
    fake = SimpleNamespace(handler=lambda r: httpx.Response(200, json={"ok": True}), requests=[])

    def handler(request):
        fake.requests.append(request)
        return fake.handler(request)

    real_client = httpx.AsyncClient
    monkeypatch.setattr(tools.httpx, "AsyncClient",
                        lambda **kw: real_client(transport=httpx.MockTransport(handler), **kw))
    monkeypatch.setenv("SANDBOX_URL", "http://sandbox:8000/")
    return fake


def test_sandbox_post_sends_json_and_returns_the_answer(fake_sandbox_http):
    answer = run(tools.sandbox_post("/python", "print(1)", 5))

    assert answer == {"ok": True}
    request = fake_sandbox_http.requests[0]
    assert str(request.url) == "http://sandbox:8000/python"
    assert request.content == b'{"code":"print(1)"}'


@pytest.mark.parametrize("status, expected", [
    (503, "busy"), (422, "refused the program"), (500, "returned HTTP 500"),
])
def test_sandbox_post_explains_error_statuses(fake_sandbox_http, status, expected):
    fake_sandbox_http.handler = lambda r: httpx.Response(status, json={"detail": "x"})
    with pytest.raises(ToolError, match=expected):
        run(tools.sandbox_post("/cpp", "int main() {}", 5))


@pytest.mark.parametrize("error, expected", [
    (httpx.ConnectError("refused"), "not reachable"),
    (httpx.ReadTimeout("slow"), "did not answer within 5 s"),
])
def test_sandbox_post_network_problems(fake_sandbox_http, error, expected):
    def fail(request):
        raise error

    fake_sandbox_http.handler = fail
    with pytest.raises(ToolError, match=expected):
        run(tools.sandbox_post("/cpp", "int main() {}", 5))


def test_sandbox_post_unreadable_answer(fake_sandbox_http):
    fake_sandbox_http.handler = lambda r: httpx.Response(200, text="not json")
    with pytest.raises(ToolError, match="could not be read"):
        run(tools.sandbox_post("/python", "print(1)", 5))


def test_sandbox_post_without_sandbox_url(monkeypatch):
    monkeypatch.delenv("SANDBOX_URL", raising=False)
    with pytest.raises(ToolError, match="SANDBOX_URL is not set"):
        run(tools.sandbox_post("/python", "print(1)", 5))


needs_sandbox = pytest.mark.skipif(not os.getenv("SANDBOX_URL"), reason="SANDBOX_URL not set")


@pytest.mark.live
@needs_sandbox
def test_live_run_cpp():
    """Needs the sandbox service running and SANDBOX_URL set (see .env.example)."""
    result, ctx = call_tool("run_cpp", code=sample("hello.cpp"))
    assert_event_pair(ctx, "tool.completed")
    assert "sum 1..10 = 55" in result["summary"]


@pytest.mark.live
@needs_sandbox
def test_live_python_runs_real_code():
    result, ctx = call_tool("python_execution", code="print(sum(range(10)))")
    assert_event_pair(ctx, "tool.completed")
    assert "45" in result["summary"]


@pytest.mark.live
@needs_sandbox
def test_live_python_sandbox_holds():
    code = "\n".join([
        "import os",
        "try:",
        "    open('/escape.txt', 'w'); print('FILESYSTEM WRITABLE')",
        "except OSError:",
        "    print('filesystem protected')",
        "print('uid', os.getuid())",
        "print('env', sorted(os.environ))",
    ])
    result, _ = call_tool("python_execution", code=code)

    assert "filesystem protected" in result["summary"]
    assert "uid 0" not in result["summary"]
    for secret in ("GEMINI_API_KEY", "GITHUB_TOKEN"):
        assert secret not in result["summary"]


@pytest.mark.live
@needs_sandbox
def test_live_python_infinite_loop_times_out():
    result, ctx = call_tool("python_execution", code="while True: pass")
    assert_event_pair(ctx, "tool.failed")
    assert "timed out" in result["error"]


# --- Registry wiring (checks every tool automatically) -------------------------------

DECLARED = {d.name: d for d in tools.TOOL_DECLARATIONS}


def test_every_tool_is_declared_to_gemini():
    missing = set(tools.TOOLS) - set(DECLARED)
    assert not missing, f"add these to TOOL_DECLARATIONS so Gemini can call them: {missing}"


def test_every_declaration_has_a_tool():
    orphans = set(DECLARED) - set(tools.TOOLS)
    assert not orphans, f"declared to Gemini but missing from TOOLS: {orphans}"


@pytest.mark.parametrize("name", sorted(tools.TOOLS))
def test_tool_entry_is_well_formed(name):
    entry = tools.TOOLS[name]
    assert inspect.iscoroutinefunction(entry["fn"]), "tools must be async functions"
    assert entry["start"].strip(), "needs a start message for the dashboard"


@pytest.mark.parametrize("name", sorted(set(tools.TOOLS) & set(DECLARED)))
def test_declared_parameters_match_the_function(name):
    """Gemini sends exactly the declared parameters as keyword arguments."""
    params = DECLARED[name].parameters
    declared = set(params.properties or {})
    required = set(params.required or [])
    signature = inspect.signature(tools.TOOLS[name]["fn"]).parameters

    assert declared <= set(signature), f"declared but not accepted: {declared - set(signature)}"
    needed = {p for p, v in signature.items() if v.default is inspect.Parameter.empty}
    assert needed <= required, f"function needs these but they are not required: {needed - required}"
    assert DECLARED[name].description, "Gemini picks tools by description; write one"


# --- which tools Gemini is offered -------------------------------------------

def offered(monkeypatch, **env):
    for key in ("GITHUB_TOKEN", "SANDBOX_URL"):
        monkeypatch.delenv(key, raising=False)
    for key, value in env.items():
        monkeypatch.setenv(key, value)
    return {d.name for d in tools.available_declarations()}


def test_tools_needing_a_missing_setting_are_not_offered(monkeypatch):
    assert offered(monkeypatch) == {"playwright_browse", "duckdb_query"}


def test_all_tools_are_offered_when_configured(monkeypatch):
    assert offered(monkeypatch, GITHUB_TOKEN="t", SANDBOX_URL="http://sandbox") == set(tools.TOOLS)


def test_code_runs_are_capped_per_task(fake_sandbox):
    ctx = new_ctx()
    for _ in range(3):
        fake_sandbox.answers.append(cpp_answer())
        assert "error" not in run(tools.run_tool("run_cpp", {"code": "int main() {}"}, ctx))
    refused = run(tools.run_tool("run_cpp", {"code": "int main() {}"}, ctx))
    assert "Limit of 3 run_cpp calls" in refused["error"]
    assert len(fake_sandbox.calls) == 3
