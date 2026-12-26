from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field


class ExecuteRequest(BaseModel):
    code: str = Field(..., min_length=1, max_length=32768)
    language: Literal["c", "cpp"] = "c"


class CheckResponse(BaseModel):
    compiler: str
    ok: bool
    diagnostics: List[Dict[str, Any]] = []


class HealthResponse(BaseModel):
    status: str
    gcc_available: bool
    gxx_available: bool
    gdb_available: bool
    gcc_version: Optional[str] = None
    gdb_version: Optional[str] = None
    sandbox_mode: str
    security_notice: str


class ExecutionErrorModel(BaseModel):
    type: Literal["compile", "runtime", "unsupported"]
    line: Optional[int] = None
    column: Optional[int] = None
    message: str
    beginnerHint: str


class AssemblyInstructionModel(BaseModel):
    id: str
    address: Optional[str] = None
    mnemonic: str
    operands: str
    fullText: str
    explanation: str
    readsRegisters: List[str] = []
    writesRegisters: List[str] = []
    targetMemoryIds: List[str] = []
    sourceLine: int
    isIllustrative: bool = False


class RegisterEntryModel(BaseModel):
    name: str
    value: str
    decimal: Optional[str] = None
    role: str
    access: Literal["none", "read", "write", "read-write"] = "none"
    isAvailable: bool = True


class ArrayElementCellModel(BaseModel):
    id: str
    index: Any
    label: str
    type: str
    value: str
    address: str
    addressNum: int
    size: int
    status: Literal["normal", "allocated", "modified", "released", "error"]
    bytes: List[int]
    isPointer: bool = False
    pointsToId: Optional[str] = None
    pointsToAddress: Optional[str] = None
    pointerStatus: Optional[str] = None


class MemoryBlockModel(BaseModel):
    id: str
    name: str
    type: str
    value: str
    address: str
    addressNum: int
    size: int
    region: Literal["text", "data", "bss", "heap", "stack"]
    frameId: Optional[str] = None
    status: Literal["normal", "allocated", "modified", "released", "error"]
    isPointer: bool = False
    pointsToId: Optional[str] = None
    pointsToAddress: Optional[str] = None
    pointerStatus: Optional[str] = None
    bytes: List[int]
    elements: Optional[List[ArrayElementCellModel]] = None
    isArray: bool = False
    isStruct: bool = False
    isSimulated: bool = False
    note: Optional[str] = None


class PointerConnectionModel(BaseModel):
    id: str
    fromId: str
    toId: Optional[str] = None
    fromAddress: str
    toAddress: Optional[str] = None
    status: str
    label: str
    isActivePulse: bool = False


class CallStackFrameModel(BaseModel):
    frameId: str
    functionName: str
    line: int
    isActive: bool
    returnAddress: Optional[str] = None
    rbpAddress: Optional[str] = None
    parameters: List[Dict[str, str]] = []
    returnValue: Optional[str] = None
    status: Literal["active", "returning", "popped"] = "active"


class ExecutionStepModel(BaseModel):
    stepIndex: int
    sourceLine: int
    activeFunction: str
    callStack: List[CallStackFrameModel]
    blocks: List[MemoryBlockModel]
    pointerConnections: List[PointerConnectionModel]
    registers: List[RegisterEntryModel]
    registersAvailable: bool
    assemblyForLine: List[AssemblyInstructionModel]
    assemblySourceMode: Literal["real-compiler", "illustrative"] = "real-compiler"
    beginnerExplanation: str
    advancedExplanation: str
    consoleOutput: str
    error: Optional[ExecutionErrorModel] = None


class TargetArchModel(BaseModel):
    name: str
    endianness: Literal["little", "big"] = "little"
    pointerSize: int = 8
    typeSizes: Dict[str, int]
    isSimulated: bool = False
    abiNote: str


class ExecutionTraceModel(BaseModel):
    engine: Literal["simulator", "backend"] = "backend"
    language: Literal["c", "cpp"]
    targetArch: TargetArchModel
    steps: List[ExecutionStepModel]
    lineAssemblyMap: Dict[int, List[AssemblyInstructionModel]]
    fullAssemblyText: str
    assemblySourceMode: Literal["real-compiler", "illustrative"] = "real-compiler"
    compileError: Optional[ExecutionErrorModel] = None
    diagnostics: List[Dict[str, Any]] = []
    textSegmentSummary: List[Dict[str, str]] = []


class SelectionContextBlockModel(BaseModel):
    name: str
    type: str
    value: str
    region: str
    size: int = 0
    isPointer: bool = False
    pointerStatus: Optional[str] = None
    pointsToName: Optional[str] = None
    isConst: bool = False
    storageClass: Optional[str] = None


class SelectionExplainRequest(BaseModel):
    code: str
    language: Literal["c", "cpp"] = "c"
    selectedText: str
    startLine: int = 1
    endLine: int = 1
    activeFunction: Optional[str] = None
    liveBlocks: List[SelectionContextBlockModel] = []
    lineAssembly: List[Dict[str, str]] = []


class SelectionExplainResponse(BaseModel):
    selectedText: str
    statementKind: str
    summary: str
    programConclusion: str
    memoryImpact: str
    referencedSymbols: List[str] = []
    source: Literal["ai-llm", "context-analyzer"] = "context-analyzer"
    provider: Optional[str] = None
