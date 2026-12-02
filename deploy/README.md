# Deploying on Akash

[Project overview](../README.md) · [Backend](../backend/README.md) · [Sandbox](../sandbox/README.md)

Akash runs the same four images as `docker compose`, pulled from a container registry. Only the backend is public: it serves the dashboard and the API on port 80. The research agent, the developer agent and the sandbox are reachable only from the services that call them.

```mermaid
flowchart LR
    U[Browser] -->|port 80| B[backend<br/>API + dashboard]
    B --> R[research :8000]
    B --> D[developer :8000]
    R -->|live tool events| B
    D -->|live tool events| B
    D --> S[sandbox :8000<br/>no keys]
```

## 1. Build and push the images

This Mac is arm64 and most Akash providers run x86-64, so build for `linux/amd64`. The examples use GitHub Container Registry; Docker Hub works the same way. Use a new tag for every push (for example the commit hash), because providers may keep an image they already pulled under an unchanged tag.

```bash
echo "$GITHUB_PAT" | docker login ghcr.io -u <github-user> --password-stdin   # a token with write:packages
OWNER=<github-user-or-org>; TAG=$(git rev-parse --short HEAD)

docker buildx build --platform linux/amd64 -f backend/Dockerfile -t ghcr.io/$OWNER/mas-backend:$TAG --push .
docker buildx build --platform linux/amd64 -t ghcr.io/$OWNER/mas-research:$TAG  --push agents/research
docker buildx build --platform linux/amd64 -t ghcr.io/$OWNER/mas-developer:$TAG --push agents/developer
docker buildx build --platform linux/amd64 -t ghcr.io/$OWNER/mas-sandbox:$TAG   --push sandbox
```

Make the four packages public in GitHub (Package settings → Change visibility), or add a `credentials:` block to each service in the SDL for a private registry.

**Before pushing, check that no key is inside an image.** The `.dockerignore` files keep `.env` out, but check anyway: images in a public registry can be pulled by anyone.

```bash
for image in mas-backend mas-research mas-developer mas-sandbox; do
  docker run --rm --platform linux/amd64 --entrypoint sh ghcr.io/$OWNER/$image:$TAG -c 'ls -a /srv; ! ls -a /srv | grep -q "^\.env$"' \
    && echo "$image: no .env"
done
```

## 2. Write the deployment file

```bash
cp deploy/akash.example.yaml deploy/akash.yaml   # git ignores deploy/akash.yaml
```

In `deploy/akash.yaml`, replace `OWNER`, `TAG` and every `REPLACE_ME` with your image names and keys: Gemini for all three Python services, Brave for research, GitHub for developer. The sandbox gets no keys.

| Service | Exposed | Settings that matter |
| :--- | :--- | :--- |
| `backend` | port 80, public, and to `research` / `developer` | `PORT=80`, agent URLs, `CALLBACK_BASE_URL=http://backend`, one replica only |
| `research` | 8000 to `backend` | `BRAVE_API_KEY`, `COURSE_NOTES_DIR` (bundled demo notes) |
| `developer` | 8000 to `backend` | `GITHUB_TOKEN`, `SANDBOX_URL=http://sandbox:8000`, 2 GiB for Chromium |
| `sandbox` | 8000 to `developer` | nothing: it runs untrusted code and must hold no keys |

## 3. Deploy

1. Open [Akash Console](https://console.akash.network) and connect a funded wallet.
2. **Deploy** → **Upload SDL** → choose `deploy/akash.yaml`, then review the pricing.
3. Accept a provider's bid. When the lease is active, open the backend's URI: it serves the dashboard.

To ship a new version, push images with a new tag, change the tags in `deploy/akash.yaml`, and use **Update deployment** in Console.

## 4. Check the deployment

```bash
python3 scripts/smoke_run.py --base http://<backend-uri>
```

It runs one real question and checks the dashboard, the plan, live tool events, concurrency, the final status, the answer and its sources.

| Symptom | Likely cause |
| :--- | :--- |
| Tool rows appear only when an agent finishes ("tool events arrived live" fails) | The agents can't reach `CALLBACK_BASE_URL`. Open a shell on the research service in Console and run `python -c "import urllib.request; print(urllib.request.urlopen('http://backend/api/health').read())"`. |
| `python_execution` / `run_cpp` report "The code sandbox is not reachable" | The sandbox service isn't running, or `SANDBOX_URL` is wrong. |
| A run fails with "Gemini request failed (HTTP 400/403)" | Wrong or missing `GEMINI_API_KEY`. HTTP 404 means the model name is wrong; 429 means the quota ran out. |
| The dashboard says the backend "no longer has this run" | The backend restarted. Run history is in memory, so ask the question again. |

On Akash the sandbox keeps outbound network access, because the SDL has no egress control. Locally, docker compose puts it on an internal network with none.
