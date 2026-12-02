"""Code sandbox: runs untrusted Python and C++ for the developer agent.

    GET  /health
    POST /python  {"code": ...}   run with the base interpreter (standard library only)
    POST /cpp     {"code": ...}   compile with g++ -std=c++17 -O2, then run

This container holds no API keys, so a program cannot reach any. Each run:

- gets a fresh directory, an empty environment and no stdin;
- runs as its own unprivileged user (setpriv), one user per run slot, so every
  process a run leaves behind can be found and killed afterwards, even one
  that left its process group;
- runs under resource limits (prlimit: memory, processes, file size, open
  files, no core dumps) and a wall-clock limit (timeout);
- writes its output to anonymous temporary files rather than pipes, so a
  background child holding the output open cannot stall the response, and the
  file-size limit bounds a program that prints forever. Only the first
  MAX_OUTPUT_CHARS are returned.

In docker-compose the container sits on an internal network with no internet
access. On Akash it keeps outbound network access. The limits match what the
developer agent's tools enforced when they started their own containers.

Run it with:  uvicorn app:app --port 8000   (inside the sandbox image: Linux only)
"""
import asyncio
import os
import shutil
import signal
import tempfile
import time

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field, field_validator

# Dedicated uids, not "nobody" (65534): per-user process limits then count only
# this sandbox's programs, and one uid per slot lets a finished run's
# leftovers be killed without touching a run still in progress.
RUN_UIDS = (10101, 10102)
PYTHON = "/usr/local/bin/python3"  # the base interpreter; the service's own packages live in /opt/venv

PYTHON_TIMEOUT_S = 10
CPP_COMPILE_TIMEOUT_S = 20
CPP_RUN_TIMEOUT_S = 10
BACKSTOP_S = 5             # past a run's limit, before the whole process group is killed
MAX_CODE_CHARS = 20_000
MAX_OUTPUT_CHARS = 4_000
RUN_MEMORY_BYTES = 256 * 1024 * 1024
COMPILE_MEMORY_BYTES = 1024 * 1024 * 1024
MAX_PROCESSES = 128
MAX_FILE_BYTES = 16 * 1024 * 1024
MAX_OPEN_FILES = 128
SLOT_WAIT_S = 5            # how long a request waits for a free slot before a 503

app = FastAPI(title="Code Sandbox")
free_uids: asyncio.Queue[int] = asyncio.Queue()
for _uid in RUN_UIDS:
    free_uids.put_nowait(_uid)


class Code(BaseModel):
    code: str = Field(max_length=MAX_CODE_CHARS)

    @field_validator("code")
    @classmethod
    def not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("must not be empty")
        return value


class PythonRun(BaseModel):
    exit_code: int
    stdout: str
    stderr: str
    stdout_truncated: bool
    stderr_truncated: bool
    timed_out: bool
    duration_ms: int


class CppRun(BaseModel):
    compiled: bool
    compile_exit: int
    compile_timed_out: bool
    compiler_output: str
    compiler_truncated: bool
    run_exit: int | None
    run_timed_out: bool
    program_output: str
    program_truncated: bool
    duration_ms: int


def isolated() -> bool:
    """True when this process can start programs as another user (it runs as root)."""
    return os.geteuid() == 0


def limited(argv: list[str], *, uid: int, memory_bytes: int) -> list[str]:
    """argv wrapped to run as `uid`, under resource limits."""
    drop = (["setpriv", f"--reuid={uid}", f"--regid={uid}", "--clear-groups", "--no-new-privs"]
            if isolated() else [])
    return [*drop, "prlimit", f"--as={memory_bytes}", f"--nproc={MAX_PROCESSES}",
            f"--fsize={MAX_FILE_BYTES}", f"--nofile={MAX_OPEN_FILES}", "--core=0", "--", *argv]


def clean_env(workdir: str, lang: str = "C.UTF-8") -> dict[str, str]:
    """Nothing from this service's environment reaches the program."""
    return {"PATH": "/usr/local/bin:/usr/bin:/bin", "HOME": workdir, "TMPDIR": workdir, "LANG": lang}


def read_head(f) -> tuple[str, bool]:
    """The first MAX_OUTPUT_CHARS bytes of an output file, and whether there was more."""
    size = os.fstat(f.fileno()).st_size
    f.seek(0)
    text = f.read(MAX_OUTPUT_CHARS).decode("utf-8", errors="replace")
    return text, size > MAX_OUTPUT_CHARS


def kill_group(pid: int) -> None:
    try:
        os.killpg(pid, signal.SIGKILL)
    except (ProcessLookupError, PermissionError):
        pass


def user_processes(uid: int) -> list[int]:
    """Live (non-zombie) processes whose real uid is `uid`."""
    pids = []
    for entry in os.listdir("/proc"):
        if not entry.isdigit():
            continue
        try:
            with open(f"/proc/{entry}/status") as f:
                fields = dict(line.split(":", 1) for line in f if ":" in line)
        except OSError:
            continue  # already gone
        if fields.get("State", "").strip().startswith("Z"):
            continue  # finished; the init process reaps it
        if fields.get("Uid", "").split()[:1] == [str(uid)]:
            pids.append(int(entry))
    return pids


def kill_user(uid: int) -> None:
    """Kill everything still running as a run's user, including escaped background processes."""
    if not isolated():
        return
    for _ in range(5):
        pids = user_processes(uid)
        if not pids:
            return
        for pid in pids:
            try:
                os.kill(pid, signal.SIGKILL)
            except ProcessLookupError:
                pass


async def run(argv: list[str], *, uid: int, cwd: str, timeout_s: float, memory_bytes: int,
              merge_stderr: bool = False, lang: str = "C.UTF-8") -> dict:
    """Run one limited program. Returns exit code, output, timed_out and duration."""
    command = ["timeout", "-k", "1", str(timeout_s), *limited(argv, uid=uid, memory_bytes=memory_bytes)]
    with tempfile.TemporaryFile(dir="/tmp") as out, tempfile.TemporaryFile(dir="/tmp") as err:
        start = time.monotonic()
        proc = await asyncio.create_subprocess_exec(
            *command, cwd=cwd, env=clean_env(cwd, lang), start_new_session=True,
            stdin=asyncio.subprocess.DEVNULL, stdout=out, stderr=out if merge_stderr else err,
        )
        backstop = False
        try:
            exit_code = await asyncio.wait_for(proc.wait(), timeout=timeout_s + BACKSTOP_S)
        except TimeoutError:
            # timeout(1) should have stopped it already; something outlived the limit.
            backstop = True
            kill_group(proc.pid)
            exit_code = await proc.wait()
        finally:
            if proc.returncode is None:  # the request itself was cancelled
                kill_group(proc.pid)
            kill_group(proc.pid)  # children it left running in its group
            kill_user(uid)        # and any that left the group
        seconds = time.monotonic() - start

        stdout, stdout_cut = read_head(out)
        stderr, stderr_cut = ("", False) if merge_stderr else read_head(err)

    # A program killed by signal N shows as -N here; report 128+N like a shell.
    # timeout(1) re-raises the program's signal on itself, so this covers crashes too.
    if exit_code < 0:
        exit_code = 128 - exit_code
    # timeout(1) exits 124 when the limit hits, or 137 if the program needed SIGKILL.
    timed_out = backstop or exit_code == 124 or (exit_code == 137 and seconds >= timeout_s)
    return {"exit_code": 124 if timed_out else exit_code, "stdout": stdout, "stderr": stderr,
            "stdout_truncated": stdout_cut, "stderr_truncated": stderr_cut,
            "timed_out": timed_out, "duration_ms": round(seconds * 1000)}


class Slot:
    """One run slot: a free uid and a fresh working directory, both returned afterwards."""

    async def __aenter__(self) -> "Slot":
        try:
            self.uid = await asyncio.wait_for(free_uids.get(), timeout=SLOT_WAIT_S)
        except TimeoutError:
            raise HTTPException(status_code=503, detail="The sandbox is busy; try again shortly.")
        self.workdir = tempfile.mkdtemp(prefix="run-", dir="/tmp")
        self.chown(self.workdir)
        return self

    def chown(self, path: str) -> None:
        if isolated():
            os.chown(path, self.uid, self.uid)

    def write(self, name: str, text: str) -> None:
        path = os.path.join(self.workdir, name)
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)
        self.chown(path)

    async def __aexit__(self, *exc) -> None:
        kill_user(self.uid)
        shutil.rmtree(self.workdir, ignore_errors=True)
        free_uids.put_nowait(self.uid)


@app.get("/health")
async def health() -> dict:
    return {"status": "ok", "service": "sandbox", "isolation": "separate-user" if isolated() else "same-user"}


@app.post("/python", response_model=PythonRun)
async def run_python(body: Code) -> PythonRun:
    async with Slot() as slot:
        slot.write("main.py", body.code)
        result = await run([PYTHON, "-I", "main.py"], uid=slot.uid, cwd=slot.workdir,
                           timeout_s=PYTHON_TIMEOUT_S, memory_bytes=RUN_MEMORY_BYTES)
    return PythonRun(**result)


@app.post("/cpp", response_model=CppRun)
async def run_cpp(body: Code) -> CppRun:
    async with Slot() as slot:
        slot.write("main.cpp", body.code)
        # LANG=C keeps compiler messages in plain ASCII quotes.
        compiled = await run(["g++", "-std=c++17", "-O2", "-o", "main", "main.cpp"], uid=slot.uid,
                             cwd=slot.workdir, timeout_s=CPP_COMPILE_TIMEOUT_S,
                             memory_bytes=COMPILE_MEMORY_BYTES, merge_stderr=True, lang="C")
        ran = None
        if compiled["exit_code"] == 0:
            ran = await run(["./main"], uid=slot.uid, cwd=slot.workdir, timeout_s=CPP_RUN_TIMEOUT_S,
                            memory_bytes=RUN_MEMORY_BYTES, merge_stderr=True)

    return CppRun(
        compiled=compiled["exit_code"] == 0,
        compile_exit=compiled["exit_code"],
        compile_timed_out=compiled["timed_out"],
        compiler_output=compiled["stdout"],
        compiler_truncated=compiled["stdout_truncated"],
        run_exit=ran["exit_code"] if ran else None,
        run_timed_out=bool(ran and ran["timed_out"]),
        program_output=ran["stdout"] if ran else "",
        program_truncated=bool(ran and ran["stdout_truncated"]),
        duration_ms=compiled["duration_ms"] + (ran["duration_ms"] if ran else 0),
    )
