# Build from the repository root (docker-compose.yml does this):
#   docker build -f backend/Dockerfile .

# 1) The dashboard. Its output is static files, so build it on the machine's own
#    platform even when the image targets another one (Akash: linux/amd64).
FROM --platform=$BUILDPLATFORM node:22-slim AS dashboard
WORKDIR /dashboard
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# 2) The API, serving the built dashboard at /
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1
WORKDIR /srv
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/app ./app
COPY --from=dashboard /dashboard/dist ./dashboard
ENV DASHBOARD_DIR=/srv/dashboard

EXPOSE 8000
# Exactly one worker: run history lives in memory. PORT lets Akash serve it on 80.
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
