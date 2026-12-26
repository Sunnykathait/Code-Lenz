# Supported & Unsupported Language Features

CodeLenzs provides two execution modes with clear accuracy guarantees.

---

## 1. Stage 1 — Browser Educational Simulator

The in-browser simulator uses a dedicated **Lexer → Recursive-Descent AST Parser → AST Interpreter** (no fragile regex evaluation) and executes against a simulated little-endian 64-bit memory model.

### Supported Features
- **Preprocessor**: `#include <...>` / `#include "..."` (recognized cleanly), simple `#define NAME NUMBER`.
- **Types**: `int`, `char`, `float`, `double`, `bool`, `short`, `long`, `long long`, `unsigned`, `void`, `size_t`, pointers (`*`, `**`), 1D & 2D arrays, `struct`, and basic C++ `class` with constructors and destructors.
- **Statements & Control Flow**: `if` / `else if` / `else`, `while`, `do-while`, `for`, `break`, `continue`, `return`, blocks `{ ... }`.
- **Operators**: Arithmetic (`+`, `-`, `*`, `/`, `%`), relational (`==`, `!=`, `<`, `<=`, `>`, `>=`), logical (`&&`, `||`, `!`), unary (`+`, `-`, `&`, `*`, `++`, `--`), compound assignments (`+=`, `-=`, `*=`, `/=`, `%=`), shifts (`<<`, `>>`), `sizeof(...)`, C-style casts.
- **Functions**: User-defined functions, parameters, return values, and recursion with isolated stack frames.
- **Memory & Pointers**:
  - Address-of (`&x`), dereferencing (`*p`), pointer reassignment, pointer arithmetic (`p + 1`, `*(arr + i)`), `NULL` / `nullptr`, double pointers (`**pp`).
  - Dynamic allocation: `malloc`, `calloc`, `free`, C++ `new`, `new[]`, `delete`, `delete[]`.
  - Runtime safety diagnostics: catches NULL dereference, uninitialized pointer dereference, dangling pointer access after `free`/`delete`, double free, and out-of-bounds array indexing.
- **I/O**: `printf`, `puts`, and C++ `std::cout << ... << std::endl`.
- **Safety**: 400-step execution cap to prevent infinite loops from freezing the browser.

### Unsupported in Browser Simulator (Use Real GCC/GDB Mode instead)
- Interactive `scanf` / `std::cin` blocking input.
- Standard library algorithms/containers (`<vector>`, `<string>`, `qsort`, `strlen`, etc. beyond `printf`/`puts`/`malloc`/`calloc`/`free`).
- C++ templates, exceptions (`try`/`catch`), virtual inheritance, lambdas, and operator overloading.
- Function pointers, unions, bitfields, `switch`/`case`, `goto`, variadic functions.
- Preprocessor macros with arguments or conditional compilation (`#ifdef`).

---

## 2. Stages 2 & 3 — Real GCC/G++ + GDB/MI Backend

Compiles your exact C (`-std=c11`) or C++ (`-std=c++17`) program using `gcc` / `g++` with `-g -O0 -fno-omit-frame-pointer -masm=intel` and traces execution via `gdb --interpreter=mi2`.

### Capabilities & Notes
- Supports full standard C11 and C++17 language syntax and standard library headers.
- Extracts real compiler-generated x86-64 Intel-syntax assembly mapped to source lines via DWARF `.loc` directives.
- Captures real variable addresses, sizes, little-endian memory bytes, CPU registers, and runtime signals (`SIGSEGV`, `SIGFPE`).
- Bounded by compilation timeout (8s), execution trace timeout (10s), max source size (32 KB), max output size (16 KB), and max traced steps (200).
- Interactive `scanf`/`cin` input is not enabled in automated trace mode.
