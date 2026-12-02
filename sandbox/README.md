# Code Sandbox

[Project overview](../README.md) · [Developer agent](../agents/developer/README.md)

The developer agent's `python_execution` and `run_cpp` tools send programs here. Programs come from Gemini, and page text can steer Gemini, so they are untrusted. This service runs them in its own container, which **holds no API keys**.

## API

| Route | Body | Returns |
| :--- | :--- | :--- |
| `GET /health` | | `{"status": "ok", "isolation": "separate-user"}` |
| `POST /python` | `{"code": "..."}` | `exit_code`, `stdout`, `stderr`, `timed_out`, `duration_ms`, truncation flags |
| `POST /cpp` | `{"code": "..."}` | `compiled`, `compile_exit`, `compile_timed_out`, `compiler_output`, `run_exit`, `run_timed_out`, `program_output`, `duration_ms`, truncation flags |

Empty code or code over 20,000 characters is a 422. When both run slots are busy for 5 s, the request gets a 503. A program crashing or timing out is a normal answer: a crash is reported as exit `128 + signal`, a timeout as `timed_out: true`.

## Isolation

Each run:

- gets a fresh directory under `/tmp`, an empty environment and no stdin;
- runs as its own unprivileged user (`setpriv`; one uid per run slot), so the service can kill everything a run left behind, even processes that left its process group;
- runs under `prlimit` limits: 256 MB of memory (1 GB for the compiler), 128 processes, 16 MB files, 128 open files, no core dumps;
- has a wall-clock limit (`timeout`): Python 10 s; C++ 20 s to compile and 10 s to run;
- writes output to anonymous temporary files rather than pipes, so a lingering child can't hold the response open. Only the first 4,000 characters are returned.

Python programs run with the base interpreter (`python3 -I`), which sees only the standard library: the service's own packages live in a separate venv. `tini` runs as PID 1 and reaps finished processes.

In `docker compose` the sandbox is on an **internal network with no internet access**: only the developer agent can reach it, and programs can't reach out. On Akash the SDL has no egress control, so programs there **can** make outbound requests, but there are still no keys to steal. Treat the Akash sandbox as untrusted code with internet access.

## Run and Test

The isolation needs Linux tools (`setpriv`, `prlimit`) and root inside the container, so run the sandbox in its image:

```bash
docker compose up sandbox                          # with the stack (internal network only)
docker build -t mas-sandbox sandbox && docker run --rm -p 127.0.0.1:8003:8000 mas-sandbox   # standalone
docker compose run --rm sandbox python -m pytest   # 23 tests: real programs under the real limits
```

The tests run the developer agent's sample programs in `samples/` and check the separate user, the empty environment, the resource limits, timeouts, cut-off output, cleanup of leftover processes and run directories, and the busy response.
