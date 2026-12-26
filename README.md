# CodeLenzs — See Beyond the Code

CodeLenzs is an interactive educational C and C++ memory visualization laboratory built to make invisible computer operations visible, interactive, and intuitive for students.

## What CodeLenzs Visualizes

- **Live Memory Blocks**: Variable names, data types, values, hexadecimal addresses, byte sizes, and memory regions.
- **Memory Regions**: Stack (grouped by function call frames) and Heap shown prominently by default; Code/Text (`.text`), Initialized Data (`.data`), and Zero-Initialized Data (`.bss`) available in a collapsible panel.
- **Color-Coded Lifecycle**:
  - **Green**: Newly allocated variables
  - **Yellow**: Modified values
  - **Red**: Released / out-of-scope memory & runtime errors
  - **Purple**: Pointers & pointer-to-target connections
  - **Blue**: Stack memory
  - **Orange**: Heap memory
- **Pointer Visualization**: Dynamic SVG arrows from pointers to target variables/elements, dereferencing pulses, null pointers, double pointers, pointer arithmetic, and dangling pointer error detection.
- **Array & Struct Visualization**: Contiguous adjacent memory cells with individual indices, addresses, sizes, and element-level change highlighting.
- **Byte-Level Memory Inspector**: Click any variable to inspect individual bytes in Hexadecimal, Decimal, Binary, and ASCII Character formats with little-endian explanations.
- **Assembly on Hover**: Hover over any executable line to view mapped x86-64 Intel-syntax assembly instructions, hover individual instructions for plain-English explanations, and click instructions to highlight CPU registers or memory blocks.
- **Two Execution Engines**:
  1. **Browser Simulator (Stage 1)**: Instant, zero-setup educational C/C++ parser & interpreter with simulated addresses (clearly labeled as simulated) and illustrative x86-64 assembly.
  2. **Real GCC/G++ + GDB Backend (Stages 2 & 3)**: FastAPI service compiling with `gcc`/`g++ -g -O0 -masm=intel` and stepping via GDB Machine Interface (`gdb --interpreter=mi2`) to capture real process addresses, real bytes, real CPU registers (`RAX`, `RBX`, `RCX`, `RDX`, `RSI`, `RDI`, `RSP`, `RBP`, `RIP`, `EFLAGS`), and real compiler assembly.

---

## Project Structure

```text
Memory Layout/
├── frontend/                  # React + TypeScript + Vite + Tailwind + Monaco Editor
│   ├── src/
│   │   ├── engine/            # Lexer, recursive-descent parser, AST, memory & assembly models
│   │   ├── components/        # Editor, MemoryPanel, ByteInspector, AssemblyHoverTooltip, etc.
│   │   ├── data/              # 15 curated beginner/intermediate/advanced examples
│   │   └── services/          # Execution router (Simulator vs FastAPI GCC/GDB backend)
├── backend/                   # Python FastAPI + GCC/G++ + GDB/MI tracer
│   ├── app/
│   │   ├── main.py            # FastAPI endpoints (/api/health, /api/execute)
│   │   ├── compiler.py        # GCC/G++ compilation & .loc Intel assembly parser
│   │   ├── gdb_tracer.py      # GDB/MI step-by-step memory, frame, register & stdout tracer
│   │   └── security.py        # Isolated temp workdirs, rlimits, sanitized env
│   └── tests/                 # Backend integration tests
├── deploy/                    # Hardened container & compose manifests
└── docs/                      # Supported features, security, and deployment guides
```

---

## Quick Start (Local Development)

### Prerequisites
- **Node.js 20+** and **npm** (required for frontend)
- **Python 3.11+**, **GCC/G++**, and **GDB** (optional, required only for Real Compiler Mode)

### 1. Start the Frontend (Stage 1 Educational Simulator works immediately)

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser. The coding playground opens immediately with an interactive example loaded.

### 2. Start the Real Compiler & Debugger Backend (Optional — Stages 2 & 3)

```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

Once running, the **GCC/GDB** toggle in the top toolbar turns green and lets you switch seamlessly between the Browser Simulator and Real GCC/GDB execution.

---

## Running Tests

### Frontend (Vitest)
```bash
cd frontend
npm test
```

### Backend (Pytest + real GCC/GDB)
```bash
cd backend
python -m pytest -v
```

---

## Documentation
- [Supported & Unsupported Language Features](./docs/SUPPORTED_FEATURES.md)
- [Deployment & Security Architecture](./docs/DEPLOYMENT_AND_SECURITY.md)
