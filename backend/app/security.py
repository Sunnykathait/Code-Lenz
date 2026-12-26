import os
import shutil
import subprocess
import tempfile
from contextlib import contextmanager
from typing import Dict, Iterator


def apply_posix_rlimits(max_memory_mb: int, cpu_seconds: int) -> None:
    """Apply OS-level resource limits on POSIX systems (ignored on Windows)."""
    try:
        import resource  # type: ignore

        mem_bytes = max_memory_mb * 1024 * 1024
        resource.setrlimit(resource.RLIMIT_AS, (mem_bytes, mem_bytes))
        resource.setrlimit(resource.RLIMIT_CPU, (cpu_seconds, cpu_seconds))
        resource.setrlimit(resource.RLIMIT_FSIZE, (1024 * 1024, 1024 * 1024))
        resource.setrlimit(resource.RLIMIT_NPROC, (16, 16))
    except Exception:
        pass


@contextmanager
def isolated_workdir() -> Iterator[str]:
    """Create a restricted temporary directory and ensure automatic cleanup."""
    tmp = tempfile.mkdtemp(prefix="codelenzs_run_")
    try:
        yield tmp
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def sanitized_env() -> Dict[str, str]:
    """Return a minimal environment without leaking host secrets."""
    keep = ["PATH", "SystemRoot", "TEMP", "TMP", "WINDIR"]
    env = {k: os.environ[k] for k in keep if k in os.environ}
    return env


def run_limited_subprocess(
    cmd: list[str],
    cwd: str,
    timeout: float,
) -> subprocess.CompletedProcess[str]:
    kwargs: Dict[str, object] = {
        "cwd": cwd,
        "env": sanitized_env(),
        "capture_output": True,
        "text": True,
        "timeout": timeout,
    }
    if os.name != "nt":
        kwargs["preexec_fn"] = lambda: apply_posix_rlimits(128, int(timeout))
    return subprocess.run(cmd, **kwargs)  # type: ignore[arg-type]
