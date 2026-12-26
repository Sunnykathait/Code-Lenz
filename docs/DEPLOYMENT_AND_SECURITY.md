# Deployment & Security Architecture

## Security Warning for Untrusted Student Code

CodeLenzs compiles and executes student-submitted C and C++ code when **Real GCC/GDB Mode** is enabled. **Never run the FastAPI backend directly on an unisolated host server exposed to untrusted public users.**

> **Important:** Ordinary Docker containers alone do **not** guarantee complete isolation against kernel-level exploits from arbitrary untrusted native binaries. For multi-tenant public deployments, combine hardened container controls with strong OS/VM sandboxing (such as gVisor `runsc`, Kata Containers, Firecracker microVMs, or `nsjail`).

---

## Implemented Safeguards

1. **Isolated Temporary Workspaces**: Every execution gets an ephemeral directory in `/tmp` that is automatically deleted immediately after tracing finishes.
2. **Sanitized Environment**: Host environment variables and secrets are stripped before invoking compilers, debuggers, or binaries.
3. **Timeouts & Step Caps**: Compilation timeout (`8s`), debugger trace timeout (`10s`), and maximum step limit (`200` steps) prevent infinite loops and CPU exhaustion.
4. **POSIX Resource Limits**: On Linux/Unix hosts, `RLIMIT_AS` (128 MB), `RLIMIT_CPU`, `RLIMIT_FSIZE` (1 MB), and `RLIMIT_NPROC` (16) restrict child processes.
5. **Input & Output Caps**: Source code size capped at 32 KB (64 KB Nginx body limit) and captured stdout capped at 16 KB.
6. **Per-IP Rate Limiting & CORS**: Configurable via `CODELENZS_RATE_LIMIT_PER_MIN` (defaults to `40` req/min in Docker Compose) and `CODELENZS_ALLOWED_ORIGINS`.

---

## Production Deployment on a Linux VPS (Docker Compose + Nginx)

The deployment stack in `deploy/` runs two containers:
- **`frontend`** ([Dockerfile.frontend](../deploy/Dockerfile.frontend) + [nginx.conf](../deploy/nginx.conf)): Builds the Vite/React/Monaco SPA and serves it via Nginx, proxying `/api/*` to the internal backend.
- **`backend`** ([Dockerfile.backend](../deploy/Dockerfile.backend)): Hardened FastAPI + GCC + G++ + GDB service with:
  - Internal-only Docker network (`internal: true`, no outbound internet access from compiled code)
  - Non-root unprivileged user (`codelenzs`)
  - `cap_drop: [ALL]`
  - `security_opt: [no-new-privileges:true]`
  - `pids_limit: 64`, `mem_limit: 512m`, `cpus: "1.0"`
  - `read_only: true` root filesystem with `tmpfs` `/tmp` (`nosuid,nodev,size=64m`)

### 1. Configure Environment
```bash
cd deploy
cp .env.example .env
# Edit .env: set CODELENZS_ALLOWED_ORIGINS=https://your-domain.com (and port if behind host proxy)
```

### 2. Build & Start Full Stack
```bash
# Standard Docker runtime:
docker compose -f deploy/docker-compose.yml up -d --build
```

### 3. Recommended for Public Multi-Tenant VPS: Enable gVisor (`runsc`)
Once `runsc` is installed and registered in Docker on your Linux VPS, launch with the gVisor override:
```bash
docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.gvisor.yml up -d --build
```

### 4. Add HTTPS on the VPS
Set `CODELENZS_HTTP_PORT=8080` in `deploy/.env` and terminate TLS with **Caddy** (automatic Let's Encrypt HTTPS) on the host:
```caddyfile
codelenzs.example.com {
    reverse_proxy 127.0.0.1:8080
}
```
