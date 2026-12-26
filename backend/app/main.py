from collections import defaultdict, deque
import shutil
import subprocess
import threading
import time
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware

from .ai_explainer import explain_selection_with_ai
from .compiler import check_syntax_only, compile_source
from .config import config
from .gdb_tracer import trace_with_gdb
from .models import (
    CheckResponse,
    ExecuteRequest,
    ExecutionTraceModel,
    HealthResponse,
    SelectionExplainRequest,
    SelectionExplainResponse,
    TargetArchModel,
)
from .security import isolated_workdir

app = FastAPI(
    title="CodeLenzs Real Compiler & Debugger Backend",
    version="1.0.0",
    description="Compiles C/C++ with GCC/G++ (-O0 -g -masm=intel) and traces execution via GDB/MI.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=list(config.allowed_origins),
    allow_methods=["*"],
    allow_headers=["*"],
)

_rate_lock = threading.Lock()
_rate_buckets: dict[str, deque[float]] = defaultdict(deque)


def _enforce_rate_limit(request: Request, bucket_prefix: str) -> None:
    limit = config.rate_limit_per_min
    if limit <= 0:
        return
    forwarded = request.headers.get("x-forwarded-for", "")
    client_ip = (
        forwarded.split(",")[0].strip()
        if forwarded
        else (request.client.host if request.client else "unknown")
    )
    key = f"{bucket_prefix}:{client_ip}"
    now = time.monotonic()
    cutoff = now - 60.0
    with _rate_lock:
        q = _rate_buckets[key]
        while q and q[0] < cutoff:
            q.popleft()
        if len(q) >= limit:
            raise HTTPException(
                status_code=429,
                detail="Rate limit exceeded. Please wait a moment before running more requests.",
            )
        q.append(now)


def _tool_version(binary: str) -> str | None:
    if not shutil.which(binary) and not binary.endswith(".exe"):
        return None
    try:
        out = subprocess.run([binary, "--version"], capture_output=True, text=True, timeout=3)
        if out.returncode == 0 and out.stdout:
            return out.stdout.splitlines()[0].strip()
    except Exception:
        pass
    return None


@app.get("/api/health", response_model=HealthResponse)
def health() -> HealthResponse:
    gcc_ver = _tool_version(config.gcc_path)
    gxx_ver = _tool_version(config.gxx_path)
    gdb_ver = _tool_version(config.gdb_path)
    return HealthResponse(
        status="ok" if (gcc_ver and gdb_ver) else "degraded",
        gcc_available=bool(gcc_ver),
        gxx_available=bool(gxx_ver),
        gdb_available=bool(gdb_ver),
        gcc_version=gcc_ver,
        gdb_version=gdb_ver,
        sandbox_mode=config.sandbox_mode,
        security_notice=(
            "Untrusted code should run inside an isolated container/VM with --network=none, "
            "unprivileged user, seccomp/AppArmor, CPU/memory/PID limits, and read-only rootfs. "
            "Ordinary containers alone do not guarantee full isolation against kernel exploits."
        ),
    )


@app.post("/api/check", response_model=CheckResponse)
def check_code(req: ExecuteRequest, request: Request) -> CheckResponse:
    _enforce_rate_limit(request, "check")
    if len(req.code.encode("utf-8")) > config.max_source_bytes:
        raise HTTPException(status_code=400, detail="Source code exceeds maximum allowed size.")
    with isolated_workdir() as workdir:
        compiler_label, ok, diags = check_syntax_only(req.code, req.language, workdir)
        return CheckResponse(compiler=compiler_label, ok=ok, diagnostics=diags)


@app.post("/api/execute", response_model=ExecutionTraceModel)
def execute_code(req: ExecuteRequest, request: Request) -> ExecutionTraceModel:
    _enforce_rate_limit(request, "execute")
    if len(req.code.encode("utf-8")) > config.max_source_bytes:
        raise HTTPException(status_code=400, detail="Source code exceeds maximum allowed size.")

    with isolated_workdir() as workdir:
        exe_path, line_asm_map, full_asm, compile_err, diagnostics = compile_source(
            req.code, req.language, workdir
        )

        if compile_err is not None or exe_path is None:
            return ExecutionTraceModel(
                engine="backend",
                language=req.language,
                targetArch=TargetArchModel(
                    name="x86-64 Real Compiler (GCC/G++)",
                    endianness="little",
                    pointerSize=8,
                    typeSizes={"char": 1, "short": 2, "int": 4, "float": 4, "double": 8, "pointer": 8},
                    isSimulated=False,
                    abiNote="Compilation failed before execution.",
                ),
                steps=[],
                lineAssemblyMap=line_asm_map,
                fullAssemblyText=full_asm,
                assemblySourceMode="real-compiler",
                compileError=compile_err,
                diagnostics=diagnostics,
                textSegmentSummary=[],
            )

        return trace_with_gdb(
            exe_path=exe_path,
            workdir=workdir,
            source_code=req.code,
            language=req.language,
            line_asm_map=line_asm_map,
            full_asm=full_asm,
            diagnostics=diagnostics,
        )


@app.post("/api/explain-selection", response_model=SelectionExplainResponse)
def explain_selection(req: SelectionExplainRequest, request: Request) -> SelectionExplainResponse:
    _enforce_rate_limit(request, "explain")
    if len(req.code.encode("utf-8")) > config.max_source_bytes:
        raise HTTPException(status_code=400, detail="Source code exceeds maximum allowed size.")
    if not req.selectedText.strip():
        raise HTTPException(status_code=400, detail="Selected text cannot be empty.")
    return explain_selection_with_ai(req)
