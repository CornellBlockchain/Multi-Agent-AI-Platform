FROM python:3.12-slim

# g++ for C++ programs; tini as PID 1 reaps the processes a finished program
# leaves behind (Kubernetes on Akash runs no init for us). setpriv and prlimit
# (util-linux) and timeout (coreutils) already come with the base image.
RUN apt-get update \
 && apt-get install -y --no-install-recommends g++ tini \
 && rm -rf /var/lib/apt/lists/*

# The service's own packages live in a venv, so programs run with the base
# interpreter (/usr/local/bin/python3 -I) see only the standard library.
RUN python -m venv /opt/venv
ENV PATH=/opt/venv/bin:$PATH \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /srv
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .

EXPOSE 8000
ENTRYPOINT ["/usr/bin/tini", "--"]
# Runs as root only so that each program can be started as an unprivileged
# user (RUN_UIDS in app.py). The container holds no API keys.
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000"]
