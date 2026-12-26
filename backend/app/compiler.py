import os
import re
from typing import Dict, List, Optional, Tuple

from .config import config
from .models import AssemblyInstructionModel, ExecutionErrorModel
from .security import run_limited_subprocess

MNEMONIC_EXPLANATIONS: Dict[str, str] = {
    "mov": "MOV copies data from the source operand into the destination operand.",
    "movabs": "MOVABS loads a 64-bit immediate constant or address into a register.",
    "movzx": "MOVZX zero-extends a smaller value (like char) into a larger register.",
    "movsx": "MOVSX sign-extends a smaller signed value into a larger register.",
    "movsxd": "MOVSXD sign-extends a 32-bit value into a 64-bit register.",
    "movss": "MOVSS moves a single-precision (32-bit) floating-point value.",
    "movsd": "MOVSD moves a double-precision (64-bit) floating-point value.",
    "lea": "LEA (Load Effective Address) computes a memory address without reading memory.",
    "add": "ADD adds the source operand to the destination and updates CPU flags.",
    "sub": "SUB subtracts the source operand from the destination and updates CPU flags.",
    "addss": "ADDSS adds two 32-bit floating-point values.",
    "addsd": "ADDSD adds two 64-bit floating-point values.",
    "imul": "IMUL performs signed integer multiplication.",
    "idiv": "IDIV performs signed integer division using RDX:RAX.",
    "cdq": "CDQ sign-extends EAX into EDX:EAX before signed 32-bit division.",
    "cmp": "CMP compares two operands by subtracting them internally and setting CPU flags.",
    "test": "TEST performs a bitwise AND internally to update CPU flags without altering operands.",
    "jmp": "JMP jumps unconditionally to the target instruction label.",
    "je": "JE jumps if equal (Zero Flag is set).",
    "jne": "JNE jumps if not equal (Zero Flag is clear).",
    "jg": "JG jumps if greater (signed).",
    "jge": "JGE jumps if greater or equal (signed).",
    "jl": "JL jumps if less (signed).",
    "jle": "JLE jumps if less or equal (signed).",
    "push": "PUSH decrements RSP and stores a value onto the top of the Stack.",
    "pop": "POP loads the top value from the Stack and increments RSP.",
    "call": "CALL pushes the return address onto the Stack and jumps to the target function.",
    "ret": "RET pops the return address from the Stack into RIP and returns to the caller.",
    "leave": "LEAVE restores RSP from RBP and pops the caller's saved RBP.",
    "xor": "XOR computes bitwise exclusive-OR (often used as 'xor eax, eax' to zero a register).",
    "nop": "NOP (No Operation) consumes one instruction slot without changing state.",
}

CANONICAL_REGS = {
    "rax": "RAX", "eax": "RAX", "ax": "RAX", "al": "RAX",
    "rbx": "RBX", "ebx": "RBX", "bx": "RBX", "bl": "RBX",
    "rcx": "RCX", "ecx": "RCX", "cx": "RCX", "cl": "RCX",
    "rdx": "RDX", "edx": "RDX", "dx": "RDX", "dl": "RDX",
    "rsi": "RSI", "esi": "RSI", "si": "RSI",
    "rdi": "RDI", "edi": "RDI", "di": "RDI",
    "rsp": "RSP", "esp": "RSP",
    "rbp": "RBP", "ebp": "RBP",
    "rip": "RIP", "eip": "RIP",
}


def extract_regs(operand_str: str) -> List[str]:
    found: List[str] = []
    for tok in re.findall(r"\b[a-zA-Z0-9]+\b", operand_str.lower()):
        canon = CANONICAL_REGS.get(tok)
        if canon and canon not in found:
            found.append(canon)
    return found


def explain_instruction(mnemonic: str, operands: str) -> Tuple[str, List[str], List[str]]:
    m = mnemonic.lower()
    base_desc = MNEMONIC_EXPLANATIONS.get(
        m, f"{mnemonic.upper()} executes the '{mnemonic}' x86-64 machine instruction."
    )
    parts = [p.strip() for p in operands.split(",")] if operands else []
    reads: List[str] = []
    writes: List[str] = []

    if parts:
        dst = parts[0]
        src = parts[1] if len(parts) > 1 else ""
        dst_regs = extract_regs(dst)
        src_regs = extract_regs(src)

        if "[" in dst:
            # Memory write: reads pointer/base regs in dst + src regs
            reads.extend(dst_regs)
            reads.extend(src_regs)
        elif m in {"cmp", "test"}:
            reads.extend(dst_regs + src_regs)
            writes.append("EFLAGS")
        elif m == "push":
            reads.extend(dst_regs + ["RSP"])
            writes.append("RSP")
        elif m == "pop":
            reads.append("RSP")
            writes.extend(dst_regs + ["RSP"])
        elif m == "call":
            reads.append("RSP")
            writes.extend(["RAX", "RSP", "RIP"])
        elif m == "ret":
            reads.append("RSP")
            writes.extend(["RIP", "RSP"])
        elif m in {"add", "sub", "imul", "xor"}:
            reads.extend(dst_regs + src_regs)
            writes.extend(dst_regs + ["EFLAGS"])
        else:
            reads.extend(src_regs)
            writes.extend(dst_regs)

    # Deduplicate while preserving order
    reads = list(dict.fromkeys(reads))
    writes = list(dict.fromkeys(writes))
    return base_desc, reads, writes


def parse_compiler_diagnostics(stderr: str) -> Tuple[Optional[ExecutionErrorModel], List[Dict[str, object]]]:
    diagnostics: List[Dict[str, object]] = []
    first_error: Optional[ExecutionErrorModel] = None

    pattern = re.compile(r"^(?:[A-Za-z]:)?[^:\n]+:(\d+):(\d+):\s+(fatal error|error|warning|note):\s+(.+)$")
    for raw_line in stderr.splitlines():
        m = pattern.match(raw_line.strip())
        if m:
            line_no = int(m.group(1))
            col_no = int(m.group(2))
            kind = m.group(3)
            if kind == "note":
                continue
            sev = "warning" if kind == "warning" else "error"
            msg = m.group(4).strip()
            diagnostics.append({"line": line_no, "column": col_no, "message": msg, "severity": sev})
            if sev == "error" and first_error is None:
                hint = "Check syntax, missing semicolons, or undeclared variables near the highlighted line."
                if "expected ';'" in msg:
                    hint = "It looks like a semicolon (;) is missing at the end of a statement."
                elif "undeclared" in msg or "was not declared" in msg:
                    hint = "Make sure every variable and function is declared before it is used, and required headers are included."
                first_error = ExecutionErrorModel(
                    type="compile",
                    line=line_no,
                    column=col_no,
                    message=msg,
                    beginnerHint=hint,
                )

    if first_error is None and stderr.strip():
        first_error = ExecutionErrorModel(
            type="compile",
            line=1,
            message=stderr.strip().splitlines()[0],
            beginnerHint="Compilation failed. Review the compiler message in the Console tab.",
        )

    return first_error, diagnostics


def parse_gcc_intel_asm(asm_text: str, source_basename: str) -> Tuple[Dict[int, List[AssemblyInstructionModel]], str]:
    """Parse real GCC/G++ -S -g -masm=intel assembly and map .loc directives to source lines."""
    line_map: Dict[int, List[AssemblyInstructionModel]] = {}
    clean_lines: List[str] = [
        "; Real Compiler-Generated x86-64 Assembly (Intel syntax, -O0 -g)",
        "",
    ]

    main_file_id: Optional[str] = None
    current_file_id: Optional[str] = None
    current_source_line: Optional[int] = None
    instr_counter = 1

    file_dir_re = re.compile(r'^\.file\s+(\d+)\s+"([^"]+)"(?:\s+"([^"]+)")?')
    loc_re = re.compile(r"^\.loc\s+(\d+)\s+(\d+)(?:\s+(\d+))?")

    for raw in asm_text.splitlines():
        stripped = raw.strip()
        if not stripped:
            continue

        fm = file_dir_re.match(stripped)
        if fm:
            fid, path1, path2 = fm.group(1), fm.group(2), fm.group(3) or ""
            if source_basename in path1 or source_basename in path2:
                main_file_id = fid
            continue

        lm = loc_re.match(stripped)
        if lm:
            current_file_id = lm.group(1)
            if main_file_id is None or current_file_id == main_file_id:
                current_source_line = int(lm.group(2))
            else:
                current_source_line = None
            continue

        # Skip assembler metadata directives
        if stripped.startswith(".") or stripped.startswith("#"):
            continue

        # Label line (e.g. main:)
        if stripped.endswith(":"):
            clean_lines.append(stripped)
            continue

        # Strip inline verbose comment if present
        code_part = stripped.split("#", 1)[0].split(";", 1)[0].strip()
        if not code_part:
            continue

        tokens = code_part.split(None, 1)
        mnemonic = tokens[0]
        operands = tokens[1] if len(tokens) > 1 else ""
        explanation, reads, writes = explain_instruction(mnemonic, operands)

        clean_lines.append(f"  {code_part}" + (f"   ; line {current_source_line}" if current_source_line else ""))

        if current_source_line is not None and current_source_line > 0:
            instr = AssemblyInstructionModel(
                id=f"real-asm-{instr_counter}",
                mnemonic=mnemonic,
                operands=operands,
                fullText=code_part,
                explanation=explanation,
                readsRegisters=reads,
                writesRegisters=writes,
                targetMemoryIds=[],
                sourceLine=current_source_line,
                isIllustrative=False,
            )
            instr_counter += 1
            line_map.setdefault(current_source_line, []).append(instr)

    return line_map, "\n".join(clean_lines)


def compile_source(
    code: str,
    language: str,
    workdir: str,
) -> Tuple[Optional[str], Dict[int, List[AssemblyInstructionModel]], str, Optional[ExecutionErrorModel], List[Dict[str, object]]]:
    ext = "cpp" if language == "cpp" else "c"
    src_name = f"program.{ext}"
    src_path = os.path.join(workdir, src_name)
    exe_name = "program.exe" if os.name == "nt" else "program"
    exe_path = os.path.join(workdir, exe_name)
    asm_path = os.path.join(workdir, "program.s")

    with open(src_path, "w", encoding="utf-8") as f:
        f.write(code)

    compiler_bin = config.gxx_path if language == "cpp" else config.gcc_path
    std_flag = "-std=c++17" if language == "cpp" else "-std=c11"

    # Tiny stdio capture + unbuffered constructor helper (linked separately so user line numbers stay exact)
    helper_path = os.path.join(workdir, "_ml_stdio.c")
    stdout_c_path = os.path.join(workdir, "inferior_stdout.txt").replace("\\", "\\\\")
    with open(helper_path, "w", encoding="utf-8") as hf:
        hf.write(
            "#include <stdio.h>\n"
            "__attribute__((constructor)) static void _ml_unbuf(void) {\n"
            f'    freopen("{stdout_c_path}", "w", stdout);\n'
            "    setvbuf(stdout, NULL, _IONBF, 0);\n"
            "    setvbuf(stderr, NULL, _IONBF, 0);\n"
            "}\n"
        )

    # 1. Compile binary with DWARF debug symbols & disabled optimizations
    compile_cmd = [
        compiler_bin,
        std_flag,
        "-g",
        "-O0",
        "-fno-omit-frame-pointer",
        "-masm=intel",
        src_path,
        helper_path,
        "-o",
        exe_path,
    ]
    if os.name == "nt" and language == "cpp":
        compile_cmd.extend(["-static-libstdc++", "-static-libgcc", "-static"])

    res = run_limited_subprocess(
        compile_cmd,
        cwd=workdir,
        timeout=config.compile_timeout_sec,
    )

    if res.returncode != 0:
        err, diags = parse_compiler_diagnostics(res.stderr)
        return None, {}, "", err, diags

    # 2. Generate real Intel-syntax assembly with .loc line mappings
    asm_res = run_limited_subprocess(
        [
            compiler_bin,
            std_flag,
            "-S",
            "-g",
            "-O0",
            "-fno-omit-frame-pointer",
            "-masm=intel",
            src_path,
            "-o",
            asm_path,
        ],
        cwd=workdir,
        timeout=config.compile_timeout_sec,
    )

    line_map: Dict[int, List[AssemblyInstructionModel]] = {}
    full_asm = ""
    if asm_res.returncode == 0 and os.path.exists(asm_path):
        with open(asm_path, "r", encoding="utf-8", errors="replace") as af:
            asm_raw = af.read()
        line_map, full_asm = parse_gcc_intel_asm(asm_raw, src_name)

    _, diags = parse_compiler_diagnostics(res.stderr)
    return exe_path, line_map, full_asm, None, diags


def check_syntax_only(code: str, language: str, workdir: str) -> Tuple[str, bool, List[Dict[str, object]]]:
    """Run gcc/g++ -fsyntax-only -Wall -Wextra for fast live IDE diagnostics without linking or executing."""
    ext = "cpp" if language == "cpp" else "c"
    src_name = f"program.{ext}"
    src_path = os.path.join(workdir, src_name)
    with open(src_path, "w", encoding="utf-8") as f:
        f.write(code)

    compiler_bin = config.gxx_path if language == "cpp" else config.gcc_path
    std_flag = "-std=c++17" if language == "cpp" else "-std=c11"
    compiler_label = f"{'g++' if language == 'cpp' else 'gcc'} {std_flag}"

    res = run_limited_subprocess(
        [
            compiler_bin,
            std_flag,
            "-fsyntax-only",
            "-Wall",
            "-Wextra",
            src_name,
        ],
        cwd=workdir,
        timeout=config.compile_timeout_sec,
    )
    _, diags = parse_compiler_diagnostics(res.stderr)
    return compiler_label, res.returncode == 0, diags
