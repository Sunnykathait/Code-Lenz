import os
import shutil
from dataclasses import dataclass


def _parse_origins(raw: str) -> tuple[str, ...]:
    items = [part.strip() for part in raw.split(",") if part.strip()]
    return tuple(items) if items else ("*",)


def _parse_int_env(name: str, default: int) -> int:
    raw = os.environ.get(name, "").strip()
    if not raw:
        return default
    try:
        return max(0, int(raw))
    except ValueError:
        return default


@dataclass(frozen=True)
class BackendConfig:
    compile_timeout_sec: float = 8.0
    trace_timeout_sec: float = 10.0
    max_source_bytes: int = 32_768
    max_steps: int = 200
    max_output_bytes: int = 16_384
    max_memory_mb: int = 128
    gcc_path: str = os.environ.get("CODELENZS_GCC") or shutil.which("gcc") or "gcc"
    gxx_path: str = os.environ.get("CODELENZS_GXX") or shutil.which("g++") or "g++"
    gdb_path: str = os.environ.get("CODELENZS_GDB") or shutil.which("gdb") or "gdb"
    objdump_path: str = os.environ.get("CODELENZS_OBJDUMP") or shutil.which("objdump") or "objdump"
    sandbox_mode: str = os.environ.get("CODELENZS_SANDBOX_MODE", "process-limits")
    allowed_origins: tuple[str, ...] = _parse_origins(
        os.environ.get("CODELENZS_ALLOWED_ORIGINS", "*")
    )
    rate_limit_per_min: int = _parse_int_env("CODELENZS_RATE_LIMIT_PER_MIN", 0)


config = BackendConfig()
