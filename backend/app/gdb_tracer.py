import os
import queue
import re
import subprocess
import threading
import time
from typing import Any, Dict, List, Optional, Tuple

from .config import config
from .models import (
    ArrayElementCellModel,
    AssemblyInstructionModel,
    CallStackFrameModel,
    ExecutionErrorModel,
    ExecutionStepModel,
    ExecutionTraceModel,
    MemoryBlockModel,
    PointerConnectionModel,
    RegisterEntryModel,
    TargetArchModel,
)
from .security import sanitized_env

TARGET_REGS = [
    ("rax", "Accumulator & return values"),
    ("rbx", "Callee-saved general register"),
    ("rcx", "Counter / 1st arg (Win64) or 4th arg (SysV)"),
    ("rdx", "Data / 2nd arg (Win64) or 3rd arg (SysV)"),
    ("rsi", "Source index / 2nd arg (SysV)"),
    ("rdi", "Destination index / 1st arg (SysV)"),
    ("rsp", "Stack Pointer (top of Stack)"),
    ("rbp", "Base Pointer (current Stack Frame)"),
    ("rip", "Instruction Pointer (next CPU instruction)"),
    ("eflags", "CPU status flags (ZF, SF, CF, OF)"),
]


def parse_mi_value(text: str, idx: int) -> Tuple[Any, int]:
    """Minimal recursive-descent parser for GDB/MI output values."""
    if idx >= len(text):
        return "", idx
    ch = text[idx]
    if ch == '"':
        idx += 1
        out: List[str] = []
        while idx < len(text):
            c = text[idx]
            if c == "\\":
                idx += 1
                if idx < len(text):
                    esc = text[idx]
                    if esc == "n":
                        out.append("\n")
                    elif esc == "t":
                        out.append("\t")
                    elif esc == "r":
                        out.append("\r")
                    else:
                        out.append(esc)
                    idx += 1
            elif c == '"':
                idx += 1
                break
            else:
                out.append(c)
                idx += 1
        return "".join(out), idx
    if ch == "{":
        idx += 1
        obj: Dict[str, Any] = {}
        while idx < len(text) and text[idx] != "}":
            if text[idx] == ",":
                idx += 1
                continue
            eq = text.find("=", idx)
            if eq == -1:
                break
            key = text[idx:eq].strip()
            val, idx = parse_mi_value(text, eq + 1)
            obj[key] = val
        if idx < len(text) and text[idx] == "}":
            idx += 1
        return obj, idx
    if ch == "[":
        idx += 1
        arr: List[Any] = []
        while idx < len(text) and text[idx] != "]":
            if text[idx] == ",":
                idx += 1
                continue
            # List elements in GDB/MI may be key=value or plain values
            m = re.match(r"([a-zA-Z0-9_-]+)=", text[idx:])
            if m and text[idx] not in ('"', "{", "["):
                key = m.group(1)
                val, idx = parse_mi_value(text, idx + len(key) + 1)
                arr.append({key: val})
            else:
                val, idx = parse_mi_value(text, idx)
                arr.append(val)
        if idx < len(text) and text[idx] == "]":
            idx += 1
        return arr, idx
    # fallback bare token
    end = idx
    while end < len(text) and text[end] not in ",}]":
        end += 1
    return text[idx:end], end


def parse_mi_dict(body: str) -> Dict[str, Any]:
    res: Dict[str, Any] = {}
    idx = 0
    while idx < len(body):
        if body[idx] == ",":
            idx += 1
            continue
        eq = body.find("=", idx)
        if eq == -1:
            break
        key = body[idx:eq].strip()
        val, idx = parse_mi_value(body, eq + 1)
        res[key] = val
    return res


class GdbMiSession:
    def __init__(self, exe_path: str, workdir: str) -> None:
        self.proc = subprocess.Popen(
            [config.gdb_path, "-nx", "-q", "--interpreter=mi2", exe_path],
            cwd=workdir,
            env=sanitized_env(),
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            bufsize=1,
        )
        self.console_chunks: List[str] = []
        self._line_queue: queue.Queue[Optional[str]] = queue.Queue()
        self._reader_thread = threading.Thread(target=self._read_stdout_loop, daemon=True)
        self._reader_thread.start()
        self._drain_until_prompt()

    def _read_stdout_loop(self) -> None:
        assert self.proc.stdout is not None
        try:
            for raw in self.proc.stdout:
                self._line_queue.put(raw)
        finally:
            self._line_queue.put(None)

    def _drain_until_prompt(self, timeout: float = 5.0) -> List[Tuple[str, str]]:
        lines: List[Tuple[str, str]] = []
        deadline = time.monotonic() + timeout
        while True:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                break
            try:
                raw = self._line_queue.get(timeout=min(0.25, remaining))
            except queue.Empty:
                continue
            if raw is None:
                break
            line = raw.rstrip("\r\n")
            if line.strip() == "(gdb)":
                break
            if line.startswith("~"):
                val, _ = parse_mi_value(line, 1)
                lines.append(("~", str(val)))
            elif line.startswith("@"):
                val, _ = parse_mi_value(line, 1)
                self.console_chunks.append(str(val))
                lines.append(("@", str(val)))
            elif line.startswith("^"):
                lines.append(("^", line[1:]))
            elif line.startswith("*"):
                lines.append(("*", line[1:]))
            elif line.startswith("="):
                lines.append(("=", line[1:]))
            else:
                if line and not line.startswith("&"):
                    self.console_chunks.append(line + "\n")
                lines.append(("raw", line))
        return lines

    def cmd(self, command: str, timeout: float = 4.0) -> Tuple[str, Dict[str, Any], List[Tuple[str, str]]]:
        assert self.proc.stdin is not None
        self.proc.stdin.write(command + "\n")
        self.proc.stdin.flush()
        records = self._drain_until_prompt(timeout=timeout)
        result_cls = ""
        result_data: Dict[str, Any] = {}
        for kind, payload in records:
            if kind == "^":
                parts = payload.split(",", 1)
                result_cls = parts[0]
                if len(parts) > 1:
                    result_data = parse_mi_dict(parts[1])
        return result_cls, result_data, records

    def wait_stop(self, timeout: float = 4.0) -> Tuple[Optional[Dict[str, Any]], List[Tuple[str, str]]]:
        deadline = time.monotonic() + timeout
        all_records: List[Tuple[str, str]] = []
        stop_info: Optional[Dict[str, Any]] = None
        while time.monotonic() < deadline:
            records = self._drain_until_prompt(timeout=max(0.2, deadline - time.monotonic()))
            all_records.extend(records)
            saw_error = False
            for kind, payload in records:
                if kind == "*" and payload.startswith("stopped,"):
                    stop_info = parse_mi_dict(payload[len("stopped,"):])
                elif kind == "^" and payload.startswith("error"):
                    saw_error = True
            if stop_info is not None or saw_error:
                break
            if not records:
                break
        return stop_info, all_records

    def close(self) -> None:
        try:
            if self.proc.stdin:
                self.proc.stdin.write("-gdb-exit\n")
                self.proc.stdin.flush()
            self.proc.wait(timeout=1.5)
        except Exception:
            self.proc.kill()


def _find_main_closing_line(source_code: str, fallback: int) -> int:
    """Return the 1-based line number of main()'s closing brace `}`."""
    m = re.search(r"\bmain\s*\(", source_code)
    if not m:
        return fallback
    start_line = source_code[: m.start()].count("\n") + 1
    lines = source_code.splitlines()
    depth = 0
    seen_open = False
    in_block_comment = False
    for idx in range(max(0, start_line - 1), len(lines)):
        line_text = lines[idx]
        i = 0
        in_str: Optional[str] = None
        while i < len(line_text):
            ch = line_text[i]
            nxt = line_text[i + 1] if i + 1 < len(line_text) else ""
            if in_block_comment:
                if ch == "*" and nxt == "/":
                    in_block_comment = False
                    i += 2
                    continue
                i += 1
                continue
            if in_str:
                if ch == "\\":
                    i += 2
                    continue
                if ch == in_str:
                    in_str = None
                i += 1
                continue
            if ch == "/" and nxt == "/":
                break
            if ch == "/" and nxt == "*":
                in_block_comment = True
                i += 2
                continue
            if ch in ('"', "'"):
                in_str = ch
                i += 1
                continue
            if ch == "{":
                depth += 1
                seen_open = True
            elif ch == "}":
                depth -= 1
                if seen_open and depth <= 0:
                    return idx + 1
            i += 1
    return fallback


def trace_with_gdb(
    exe_path: str,
    workdir: str,
    source_code: str,
    language: str,
    line_asm_map: Dict[int, List[AssemblyInstructionModel]],
    full_asm: str,
    diagnostics: List[Dict[str, Any]],
) -> ExecutionTraceModel:
    src_ext = "cpp" if language == "cpp" else "c"
    src_basename = f"program.{src_ext}"
    stdout_path = os.path.join(workdir, "inferior_stdout.txt")

    arch_info = TargetArchModel(
        name="x86-64 Real Binary (GCC/G++ -O0 -g)",
        endianness="little",
        pointerSize=8,
        typeSizes={
            "char": 1,
            "bool": 1,
            "short": 2,
            "int": 4,
            "float": 4,
            "long": 4 if os.name == "nt" else 8,
            "long long": 8,
            "double": 8,
            "pointer": 8,
        },
        isSimulated=False,
        abiNote=(
            f"Actual compiled binary debugged via GDB/MI ({'Windows LLP64' if os.name == 'nt' else 'System V LP64'}). "
            "Addresses, type sizes, and CPU registers come directly from the real running process."
        ),
    )

    gdb = GdbMiSession(exe_path, workdir)
    steps: List[ExecutionStepModel] = []
    heap_allocs: Dict[int, int] = {}  # addr -> requested size
    freed_heap_addrs: set[int] = set()
    prev_values: Dict[str, str] = {}
    prev_block_ids: set[str] = set()

    try:
        # Discover register names
        _, reg_names_data, _ = gdb.cmd("-data-list-register-names")
        reg_names: List[str] = reg_names_data.get("register-names", [])
        target_reg_indices: Dict[str, int] = {}
        for idx, rname in enumerate(reg_names):
            if isinstance(rname, str) and rname.lower() in {t[0] for t in TARGET_REGS}:
                target_reg_indices[rname.lower()] = idx

        # Find global variables declared in program.c / program.cpp
        _, _, iv_records = gdb.cmd('-interpreter-exec console "info variables"')
        global_names: List[str] = []
        in_user_file = False
        for kind, payload in iv_records:
            if kind == "~":
                for line in payload.splitlines():
                    if line.startswith("File "):
                        in_user_file = src_basename in line
                    elif in_user_file and line.strip().endswith(";"):
                        m = re.search(r"\b([A-Za-z_]\w*)\s*(?:\[[^\]]*\])?\s*;$", line.strip())
                        if m:
                            global_names.append(m.group(1))

        # Skip stepping into C++ standard library / CRT internals so stepping stays fast and focused on student code
        gdb.cmd('-interpreter-exec console "skip -rfu ^std::"')
        gdb.cmd('-interpreter-exec console "skip -rfu ^__gnu_cxx::"')
        gdb.cmd('-interpreter-exec console "skip -rfu ^__cxxabiv1::"')

        # Start execution at main
        gdb.cmd("-break-insert main")
        gdb.cmd("-exec-run")
        stop_info, _ = gdb.wait_stop(timeout=config.trace_timeout_sec)

        step_count = 0
        start_time = time.monotonic()
        last_user_line = 1
        use_next_once = False
        exited_normally = False

        while stop_info and step_count < config.max_steps:
            if time.monotonic() - start_time > config.trace_timeout_sec:
                break

            reason = stop_info.get("reason", "")
            if reason in ("exited-normally", "exited"):
                exited_normally = True
                break
            if reason == "exited-signalled":
                break

            frame = stop_info.get("frame", {})
            cur_file = str(frame.get("file", "") or frame.get("fullname", ""))
            cur_func = str(frame.get("func", "main"))
            cur_line = int(frame.get("line", 1) or 1)

            # Stop cleanly if execution returned out of main into CRT runtime
            if cur_func in ("__tmainCRTStartup", "mainCRTStartup", "__libc_start_main", "_start") or (
                not cur_file and cur_func != "main"
            ):
                exited_normally = True
                break

            # If stepped into a system header / CRT function, finish out and advance past that line
            if cur_file and src_basename not in cur_file:
                gdb.cmd("-exec-finish")
                stop_info, _ = gdb.wait_stop(timeout=3.0)
                use_next_once = True
                continue

            if use_next_once and cur_line == last_user_line:
                use_next_once = False
                gdb.cmd("-exec-next")
                stop_info, _ = gdb.wait_stop(timeout=3.0)
                continue
            use_next_once = False
            last_user_line = cur_line

            # Check for runtime signal (e.g. SIGSEGV, SIGFPE)
            runtime_err: Optional[ExecutionErrorModel] = None
            if reason == "signal-received":
                sig_name = str(stop_info.get("signal-name", "SIGNAL"))
                sig_meaning = str(stop_info.get("signal-meaning", "Runtime signal"))
                runtime_err = ExecutionErrorModel(
                    type="runtime",
                    line=cur_line,
                    message=f"{sig_name}: {sig_meaning}",
                    beginnerHint=(
                        "A segmentation fault (SIGSEGV) usually means the program dereferenced NULL, a dangling pointer, or an out-of-bounds address."
                        if sig_name == "SIGSEGV"
                        else f"The program received signal {sig_name} ({sig_meaning})."
                    ),
                )

            console_text = "".join(gdb.console_chunks)[: config.max_output_bytes]
            if os.path.exists(stdout_path):
                with open(stdout_path, "r", encoding="utf-8", errors="replace") as sf:
                    file_out = sf.read(config.max_output_bytes)
                    if file_out:
                        console_text = file_out

            # Collect Call Stack Frames
            _, frames_data, _ = gdb.cmd("-stack-list-frames")
            raw_frames = frames_data.get("stack", [])
            call_stack: List[CallStackFrameModel] = []
            user_frames: List[Tuple[int, str, int, str]] = []
            for rf in raw_frames:
                fobj = rf.get("frame", rf) if isinstance(rf, dict) else {}
                ffile = str(fobj.get("file", "") or fobj.get("fullname", ""))
                ffunc = str(fobj.get("func", "?"))
                fline = int(fobj.get("line", 0) or 0)
                flevel = int(fobj.get("level", 0) or 0)
                faddr = str(fobj.get("addr", ""))
                if src_basename in ffile or ffunc == "main":
                    user_frames.append((flevel, ffunc, fline, faddr))

            # Reverse so caller (main) is at index 0, active frame last
            for flevel, ffunc, fline, faddr in reversed(user_frames):
                call_stack.append(
                    CallStackFrameModel(
                        frameId=f"gdb-frame-{flevel}-{ffunc}",
                        functionName=ffunc,
                        line=fline,
                        isActive=(flevel == 0),
                        returnAddress=faddr,
                        parameters=[],
                        status="active",
                    )
                )

            # Collect Registers
            _, reg_vals_data, _ = gdb.cmd("-data-list-register-values x")
            reg_val_map: Dict[int, str] = {}
            for rv in reg_vals_data.get("register-values", []):
                if isinstance(rv, dict) and "number" in rv and "value" in rv:
                    reg_val_map[int(rv["number"])] = str(rv["value"])

            asm_for_line = line_asm_map.get(cur_line, [])
            read_regs_set = {r for ins in asm_for_line for r in ins.readsRegisters}
            write_regs_set = {r for ins in asm_for_line for r in ins.writesRegisters}

            registers: List[RegisterEntryModel] = []
            for r_lower, r_role in TARGET_REGS:
                r_upper = r_lower.upper()
                idx = target_reg_indices.get(r_lower)
                val_str = reg_val_map.get(idx, "N/A") if idx is not None else "N/A"
                access = "none"
                if r_upper in read_regs_set and r_upper in write_regs_set:
                    access = "read-write"
                elif r_upper in write_regs_set:
                    access = "write"
                elif r_upper in read_regs_set:
                    access = "read"
                registers.append(
                    RegisterEntryModel(
                        name=r_upper,
                        value=val_str,
                        role=r_role,
                        access=access,  # type: ignore[arg-type]
                        isAvailable=(idx is not None and val_str != "N/A"),
                    )
                )

            # Collect Variables (Locals per user frame + Globals)
            blocks: List[MemoryBlockModel] = []
            addr_to_block_id: Dict[int, str] = {}
            pointer_candidates: List[Tuple[str, int, int, str]] = []  # (block_id, from_addr, target_addr, name)

            def inspect_symbol(
                var_name: str,
                var_type: str,
                var_val: str,
                region: str,
                frame_id: Optional[str],
                frame_level: Optional[int],
            ) -> None:
                if frame_level is not None:
                    gdb.cmd(f"-stack-select-frame {frame_level}")
                cls_a, addr_res, _ = gdb.cmd(f'-data-evaluate-expression "(void*)&{var_name}"')
                cls_s, size_res, _ = gdb.cmd(f'-data-evaluate-expression "sizeof({var_name})"')
                if cls_a != "done" or cls_s != "done":
                    return

                raw_addr_str = str(addr_res.get("value", "0x0")).split()[0]
                try:
                    addr_num = int(raw_addr_str, 16)
                except ValueError:
                    addr_num = 0
                try:
                    byte_size = max(1, min(int(str(size_res.get("value", "4"))), 256))
                except ValueError:
                    byte_size = 4

                # Read real bytes from inferior memory
                raw_bytes: List[int] = []
                if addr_num > 0:
                    cls_m, mem_res, _ = gdb.cmd(f"-data-read-memory-bytes {raw_addr_str} {byte_size}")
                    if cls_m == "done":
                        mem_list = mem_res.get("memory", [])
                        if mem_list and isinstance(mem_list[0], dict):
                            hex_str = str(mem_list[0].get("contents", ""))
                            raw_bytes = [int(hex_str[i:i+2], 16) for i in range(0, len(hex_str), 2)]

                is_ptr = "*" in var_type and "[" not in var_type
                is_arr = "[" in var_type
                block_id = f"real:{region}:{frame_id or 'global'}:{var_name}:{raw_addr_str}"

                status = "normal"
                if block_id not in prev_block_ids:
                    status = "allocated"
                elif prev_values.get(block_id) != var_val:
                    status = "modified"
                prev_values[block_id] = var_val

                addr_to_block_id[addr_num] = block_id
                ptr_target_addr: Optional[int] = None
                ptr_status: Optional[str] = None

                if is_ptr:
                    m_hex = re.search(r"0x[0-9a-fA-F]+", var_val)
                    if m_hex:
                        ptr_target_addr = int(m_hex.group(0), 16)
                        if ptr_target_addr == 0:
                            ptr_status = "null"
                        elif ptr_target_addr in freed_heap_addrs:
                            ptr_status = "dangling"
                        else:
                            ptr_status = "valid"
                            pointer_candidates.append((block_id, addr_num, ptr_target_addr, var_name))
                    elif var_val.strip() in ("0", "0x0", "NULL"):
                        ptr_status = "null"

                elements: Optional[List[ArrayElementCellModel]] = None
                if is_arr:
                    m_dim = re.search(r"\[(\d+)\]", var_type)
                    count = min(int(m_dim.group(1)), 32) if m_dim else 0
                    if count > 0:
                        elem_sz = max(1, byte_size // count)
                        elements = []
                        for idx in range(count):
                            el_addr = addr_num + idx * elem_sz
                            el_id = f"{block_id}:el:{idx}"
                            addr_to_block_id[el_addr] = el_id
                            cls_el, el_res, _ = gdb.cmd(f'-data-evaluate-expression "{var_name}[{idx}]"')
                            el_val = str(el_res.get("value", "?")) if cls_el == "done" else "?"
                            el_bytes = raw_bytes[idx * elem_sz : (idx + 1) * elem_sz]
                            elements.append(
                                ArrayElementCellModel(
                                    id=el_id,
                                    index=idx,
                                    label=f"[{idx}]",
                                    type=re.sub(r"\[\d+\]", "", var_type).strip(),
                                    value=el_val,
                                    address=f"0x{el_addr:x}",
                                    addressNum=el_addr,
                                    size=elem_sz,
                                    status="normal",
                                    bytes=el_bytes,
                                )
                            )

                blocks.append(
                    MemoryBlockModel(
                        id=block_id,
                        name=var_name,
                        type=var_type,
                        value=var_val,
                        address=f"0x{addr_num:x}" if addr_num else raw_addr_str,
                        addressNum=addr_num,
                        size=byte_size,
                        region=region,  # type: ignore[arg-type]
                        frameId=frame_id,
                        status=status,  # type: ignore[arg-type]
                        isPointer=is_ptr,
                        pointsToAddress=f"0x{ptr_target_addr:x}" if ptr_target_addr else None,
                        pointerStatus=ptr_status,
                        bytes=raw_bytes,
                        elements=elements,
                        isArray=is_arr,
                        isStruct=("struct " in var_type or "class " in var_type),
                        isSimulated=False,
                    )
                )

            # Inspect Globals
            for g_name in global_names:
                cls_t, t_res, _ = gdb.cmd(f'-data-evaluate-expression "{g_name}"')
                if cls_t == "done":
                    val_str = str(t_res.get("value", ""))
                    # Infer type with ptype
                    _, _, pt_rec = gdb.cmd(f'-interpreter-exec console "ptype {g_name}"')
                    g_type = "int"
                    for k, p in pt_rec:
                        if k == "~" and "type =" in p:
                            g_type = p.split("type =", 1)[1].strip()
                    reg = "bss" if val_str in ("0", "0x0", "'\\000'") else "data"
                    inspect_symbol(g_name, g_type, val_str, reg, None, None)

            # Inspect Stack Frame Locals
            for flevel, ffunc, _fline, _faddr in reversed(user_frames):
                frame_id = f"gdb-frame-{flevel}-{ffunc}"
                gdb.cmd(f"-stack-select-frame {flevel}")
                _, vars_data, _ = gdb.cmd("-stack-list-variables --all-values")
                for v in vars_data.get("variables", []):
                    if isinstance(v, dict) and "name" in v:
                        vname = str(v["name"])
                        vval = str(v.get("value", "?"))
                        _, _, pt_rec = gdb.cmd(f'-interpreter-exec console "ptype {vname}"')
                        vtype = "auto"
                        for k, p in pt_rec:
                            if k == "~" and "type =" in p:
                                vtype = p.split("type =", 1)[1].strip()
                        inspect_symbol(vname, vtype, vval, "stack", frame_id, flevel)

            # Restore frame 0
            gdb.cmd("-stack-select-frame 0")

            # Also inspect active heap targets pointed to by user pointers not in stack/globals
            for _bid, _faddr, t_addr, ptr_name in pointer_candidates:
                if t_addr not in addr_to_block_id and t_addr not in freed_heap_addrs:
                    # Dereference via GDB to show real heap block!
                    cls_d, d_res, _ = gdb.cmd(f'-data-evaluate-expression "*{ptr_name}"')
                    if cls_d == "done":
                        d_val = str(d_res.get("value", "?"))
                        cls_ds, ds_res, _ = gdb.cmd(f'-data-evaluate-expression "sizeof(*{ptr_name})"')
                        h_size = int(str(ds_res.get("value", "4"))) if cls_ds == "done" else 4
                        h_bytes: List[int] = []
                        cls_hm, hm_res, _ = gdb.cmd(f"-data-read-memory-bytes 0x{t_addr:x} {min(h_size, 64)}")
                        if cls_hm == "done":
                            ml = hm_res.get("memory", [])
                            if ml and isinstance(ml[0], dict):
                                hx = str(ml[0].get("contents", ""))
                                h_bytes = [int(hx[i:i+2], 16) for i in range(0, len(hx), 2)]
                        h_id = f"real:heap:0x{t_addr:x}"
                        h_status = "allocated" if h_id not in prev_block_ids else ("modified" if prev_values.get(h_id) != d_val else "normal")
                        prev_values[h_id] = d_val
                        addr_to_block_id[t_addr] = h_id
                        heap_allocs[t_addr] = h_size
                        blocks.append(
                            MemoryBlockModel(
                                id=h_id,
                                name=f"*{ptr_name} (heap)",
                                type="heap object",
                                value=d_val,
                                address=f"0x{t_addr:x}",
                                addressNum=t_addr,
                                size=h_size,
                                region="heap",
                                status=h_status,  # type: ignore[arg-type]
                                isPointer=False,
                                bytes=h_bytes,
                                isSimulated=False,
                                note="Observed via real pointer dereference in GDB",
                            )
                        )

            # Wire pointer connections
            connections: List[PointerConnectionModel] = []
            for idx_c, (from_id, from_addr, t_addr, pname) in enumerate(pointer_candidates):
                target_id = addr_to_block_id.get(t_addr)
                if target_id:
                    for b in blocks:
                        if b.id == from_id:
                            b.pointsToId = target_id
                    connections.append(
                        PointerConnectionModel(
                            id=f"real-conn-{idx_c}",
                            fromId=from_id,
                            toId=target_id,
                            fromAddress=f"0x{from_addr:x}",
                            toAddress=f"0x{t_addr:x}",
                            status="valid",
                            label=pname,
                        )
                    )

            prev_block_ids = {b.id for b in blocks}

            src_lines = source_code.splitlines()
            line_text = src_lines[cur_line - 1].strip() if 1 <= cur_line <= len(src_lines) else ""

            steps.append(
                ExecutionStepModel(
                    stepIndex=len(steps),
                    sourceLine=cur_line,
                    activeFunction=cur_func,
                    callStack=call_stack,
                    blocks=blocks,
                    pointerConnections=connections,
                    registers=registers,
                    registersAvailable=True,
                    assemblyForLine=asm_for_line,
                    assemblySourceMode="real-compiler",
                    beginnerExplanation=f"Executed line {cur_line} in {cur_func}(): `{line_text}` (Real GCC/GDB binary snapshot).",
                    advancedExplanation=f"GDB stopped at {cur_func}() line {cur_line}; inspected {len(blocks)} live symbols and CPU registers.",
                    consoleOutput=console_text,
                    error=runtime_err,
                )
            )
            step_count += 1

            if runtime_err is not None:
                break

            # Advance to next source line (stepping into user-defined functions)
            gdb.cmd("-exec-step")
            stop_info, _ = gdb.wait_stop(timeout=3.0)

    finally:
        gdb.close()

    if exited_normally and steps and steps[-1].error is None:
        closing_line = _find_main_closing_line(source_code, fallback=steps[-1].sourceLine)
        prev_step = steps[-1]
        remaining_blocks = [
            (
                b.model_copy(update={"status": "normal"})
                if hasattr(b, "model_copy")
                else b.copy(update={"status": "normal"})
            )
            for b in prev_step.blocks
            if b.region != "stack"
        ]
        remaining_ids = {b.id for b in remaining_blocks}
        remaining_conns = [
            c for c in prev_step.pointerConnections if c.fromId in remaining_ids and c.toId in remaining_ids
        ]
        steps.append(
            ExecutionStepModel(
                stepIndex=len(steps),
                sourceLine=closing_line,
                activeFunction="global",
                callStack=[],
                blocks=remaining_blocks,
                pointerConnections=remaining_conns,
                registers=[],
                registersAvailable=False,
                assemblyForLine=line_asm_map.get(closing_line, []),
                assemblySourceMode="real-compiler",
                beginnerExplanation="main() has finished returning. Its entire Stack frame is cleared and the Call Stack is now empty.",
                advancedExplanation="Execution exited main() cleanly; Stack frame torn down and 0 active Stack frames remain.",
                consoleOutput=prev_step.consoleOutput,
                error=None,
            )
        )

    return ExecutionTraceModel(
        engine="backend",
        language=language,  # type: ignore[arg-type]
        targetArch=arch_info,
        steps=steps,
        lineAssemblyMap=line_asm_map,
        fullAssemblyText=full_asm,
        assemblySourceMode="real-compiler",
        diagnostics=diagnostics,
        textSegmentSummary=[
            {
                "name": "Compiled Machine Code (.text)",
                "address": "Actual process .text",
                "sizeNote": "x86-64 ELF/PE",
                "description": "Compiled by GCC/G++ with -O0 -g -masm=intel",
            }
        ],
    )
