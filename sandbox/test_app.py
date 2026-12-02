"""Sandbox checks. They run real programs under the real limits, so they need
the sandbox image (Linux, g++, setpriv, prlimit):

    docker compose run --rm sandbox python -m pytest
"""
import asyncio
import glob
import os
import shutil

import pytest
from fastapi.testclient import TestClient

import app as sandbox

pytestmark = pytest.mark.skipif(
    shutil.which("prlimit") is None or shutil.which("g++") is None,
    reason="run inside the sandbox image: docker compose run --rm sandbox python -m pytest",
)

client = TestClient(sandbox.app)
SAMPLES = os.path.join(os.path.dirname(__file__), "samples")


def sample(name):
    with open(os.path.join(SAMPLES, name), encoding="utf-8") as f:
        return f.read()


def python(code):
    response = client.post("/python", json={"code": code})
    assert response.status_code == 200, response.text
    return response.json()


def cpp(code):
    response = client.post("/cpp", json={"code": code})
    assert response.status_code == 200, response.text
    return response.json()


def sandbox_processes():
    """Live processes still running as any sandbox user."""
    return [pid for uid in sandbox.RUN_UIDS for pid in sandbox.user_processes(uid)]


def test_health_reports_isolation():
    body = client.get("/health").json()
    assert body["status"] == "ok"
    assert body["isolation"] == ("separate-user" if os.geteuid() == 0 else "same-user")


# --- Python ------------------------------------------------------------------

def test_python_prints_its_output():
    run = python("print(sum(range(10)))")
    assert (run["exit_code"], run["stdout"], run["timed_out"]) == (0, "45\n", False)
    assert run["duration_ms"] >= 0


def test_python_error_returns_the_traceback():
    run = python("1/0")
    assert run["exit_code"] == 1
    assert "ZeroDivisionError" in run["stderr"]


@pytest.mark.skipif(os.geteuid() != 0, reason="the user switch needs the service to run as root")
def test_python_runs_as_the_sandbox_user_with_an_empty_environment():
    run = python("import os; print(os.getuid(), os.getgid(), os.getgroups()); print(sorted(os.environ))")
    ids, env = run["stdout"].splitlines()
    uid, gid, groups = ids.split(" ", 2)
    assert int(uid) in sandbox.RUN_UIDS and gid == uid and groups == "[]"
    assert set(eval(env)) <= {"PATH", "HOME", "TMPDIR", "LANG", "LC_CTYPE"}


def test_python_sees_only_the_standard_library():
    run = python("import json, sqlite3\nimport fastapi")
    assert "ModuleNotFoundError: No module named 'fastapi'" in run["stderr"]


def test_resource_limits_are_applied():
    run = python("import resource as r\n"
                 "print(*(r.getrlimit(x)[0] for x in (r.RLIMIT_AS, r.RLIMIT_NPROC, r.RLIMIT_CORE, r.RLIMIT_NOFILE)))")
    assert run["stdout"].split() == [str(sandbox.RUN_MEMORY_BYTES), str(sandbox.MAX_PROCESSES), "0",
                                     str(sandbox.MAX_OPEN_FILES)]


def test_memory_beyond_the_limit_fails():
    run = python("x = bytearray(512 * 1024 * 1024)")
    assert run["exit_code"] != 0
    assert "MemoryError" in run["stderr"]


@pytest.mark.skipif(os.geteuid() != 0, reason="needs the separate user")
def test_program_cannot_write_outside_its_directory():
    run = python("open('/srv/escape.txt', 'w')")
    assert run["exit_code"] == 1
    assert "PermissionError" in run["stderr"] or "Read-only file system" in run["stderr"]
    assert not os.path.exists("/srv/escape.txt")


def test_infinite_loop_times_out(monkeypatch):
    monkeypatch.setattr(sandbox, "PYTHON_TIMEOUT_S", 1)
    run = python("while True: pass")
    assert run["timed_out"] and run["exit_code"] == 124


def test_printing_forever_is_cut_and_stopped(monkeypatch):
    monkeypatch.setattr(sandbox, "PYTHON_TIMEOUT_S", 2)
    run = python("while True: print('spam')")
    # Stopped by the time limit, or by the output-file size limit ("File too large").
    assert run["timed_out"] or run["exit_code"] != 0
    assert run["stdout_truncated"] and len(run["stdout"]) == sandbox.MAX_OUTPUT_CHARS


def test_long_output_is_cut():
    run = python("print('x' * 10_000)")
    assert run["stdout_truncated"]
    assert run["stdout"] == "x" * sandbox.MAX_OUTPUT_CHARS


def test_processes_left_behind_are_killed():
    run = python("import subprocess\nsubprocess.Popen(['sleep', '30'])\nprint('started', flush=True)")
    assert run["stdout"] == "started\n"
    assert run["duration_ms"] < 5_000, "a background child must not hold the response open"
    assert sandbox_processes() == []


def test_processes_that_escape_their_group_are_killed():
    run = python("import os, subprocess\n"
                 "subprocess.Popen(['sleep', '30'], start_new_session=True)\nprint('escaped')")
    assert run["stdout"] == "escaped\n"
    assert sandbox_processes() == []


def test_each_run_directory_is_removed():
    before = set(glob.glob("/tmp/run-*"))
    python("open('scratch.txt', 'w').write('temporary')")
    assert set(glob.glob("/tmp/run-*")) == before


@pytest.mark.parametrize("code", ["", "   ", "x" * (sandbox.MAX_CODE_CHARS + 1)])
def test_empty_or_oversized_code_is_rejected(code):
    assert client.post("/python", json={"code": code}).status_code == 422
    assert client.post("/cpp", json={"code": code}).status_code == 422


def test_busy_sandbox_answers_503(monkeypatch):
    monkeypatch.setattr(sandbox, "free_uids", asyncio.Queue())  # every slot taken
    monkeypatch.setattr(sandbox, "SLOT_WAIT_S", 0.05)
    assert client.post("/python", json={"code": "print(1)"}).status_code == 503


# --- C++ (the developer agent's sample programs) ------------------------------

def test_cpp_hello_compiles_and_runs():
    run = cpp(sample("hello.cpp"))
    assert (run["compiled"], run["compile_exit"], run["run_exit"]) == (True, 0, 0)
    assert run["program_output"] == "Hello from C++\nsum 1..10 = 55\n"
    assert not run["run_timed_out"]


def test_cpp_compile_error_is_reported():
    run = cpp(sample("compile_error.cpp"))
    assert run["compiled"] is False and run["run_exit"] is None
    assert "'count' was not declared" in run["compiler_output"]


def test_cpp_runtime_crash_reports_the_signal():
    run = cpp(sample("runtime_error.cpp"))
    assert run["compiled"] and run["run_exit"] == 134  # abort, signal 6
    assert "about to read v[5]" in run["program_output"]
    assert "out_of_range" in run["program_output"]


def test_cpp_infinite_loop_times_out(monkeypatch):
    monkeypatch.setattr(sandbox, "CPP_RUN_TIMEOUT_S", 1)
    run = cpp(sample("infinite_loop.cpp"))
    assert run["compiled"] and run["run_timed_out"] and run["run_exit"] == 124


@pytest.mark.skipif(os.geteuid() != 0, reason="needs the separate user")
def test_cpp_program_runs_as_the_sandbox_user():
    run = cpp("#include <cstdio>\n#include <unistd.h>\nint main() { std::printf(\"%d\\n\", (int)getuid()); }")
    assert int(run["program_output"].strip()) in sandbox.RUN_UIDS
