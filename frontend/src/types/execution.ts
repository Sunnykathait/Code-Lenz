export type LanguageMode = 'c' | 'cpp';
export type LearningMode = 'beginner' | 'advanced';
export type EngineMode = 'simulator' | 'backend';

export type MemoryRegion = 'text' | 'data' | 'bss' | 'heap' | 'stack';
export type BlockStatus = 'normal' | 'allocated' | 'modified' | 'released' | 'error';
export type PointerStatus = 'valid' | 'null' | 'dangling' | 'uninitialized' | 'invalid';
export type StorageClass = 'auto' | 'static' | 'extern' | 'register';

export interface ArrayElementCell {
  id: string;
  index: number | string; // numeric index or field name for structs/2D indices
  label: string;
  type: string;
  value: string;
  address: string;
  addressNum: number;
  size: number;
  status: BlockStatus;
  bytes: number[];
  isPointer?: boolean;
  pointsToId?: string;
  pointsToAddress?: string;
  pointerStatus?: PointerStatus;
}

export interface MemoryBlockData {
  id: string;
  name: string;
  type: string;
  value: string;
  address: string;
  addressNum: number;
  size: number;
  region: MemoryRegion;
  frameId?: string;
  status: BlockStatus;
  isPointer: boolean;
  pointsToId?: string;
  pointsToAddress?: string;
  pointerStatus?: PointerStatus;
  bytes: number[];
  elements?: ArrayElementCell[];
  isArray?: boolean;
  isStruct?: boolean;
  isSimulated: boolean;
  isConst?: boolean;
  isReference?: boolean;
  referenceTargetId?: string;
  referenceTargetName?: string;
  passingMode?: 'value' | 'reference' | 'pointer';
  storageClass?: StorageClass;
  initialized?: boolean;
  declLine?: number;
  note?: string;
}

export interface PointerConnection {
  id: string;
  fromId: string;
  toId?: string;
  fromAddress: string;
  toAddress?: string;
  status: PointerStatus;
  label: string;
  isActivePulse?: boolean;
}

export interface CallStackFrame {
  frameId: string;
  functionName: string;
  line: number;
  isActive: boolean;
  returnAddress?: string;
  rbpAddress?: string;
  parameters: { name: string; type: string; value: string; passingMode?: 'value' | 'reference' | 'pointer' }[];
  returnValue?: string;
  status: 'active' | 'returning' | 'popped';
}

export interface RegisterEntry {
  name: string;
  value: string;
  decimal?: string;
  role: string;
  access: 'none' | 'read' | 'write' | 'read-write';
  isAvailable: boolean;
}

export interface AssemblyInstruction {
  id: string;
  address?: string;
  mnemonic: string;
  operands: string;
  fullText: string;
  explanation: string;
  readsRegisters: string[];
  writesRegisters: string[];
  targetMemoryIds: string[];
  sourceLine: number;
  isIllustrative: boolean;
}

export interface ExecutionError {
  type: 'compile' | 'runtime' | 'unsupported';
  line?: number;
  column?: number;
  message: string;
  beginnerHint: string;
}

export interface TargetArchInfo {
  name: string;
  endianness: 'little' | 'big';
  pointerSize: number;
  typeSizes: Record<string, number>;
  isSimulated: boolean;
  abiNote: string;
}

export interface ExecutionStep {
  stepIndex: number;
  sourceLine: number;
  activeFunction: string;
  callStack: CallStackFrame[];
  blocks: MemoryBlockData[];
  pointerConnections: PointerConnection[];
  registers: RegisterEntry[];
  registersAvailable: boolean;
  assemblyForLine: AssemblyInstruction[];
  assemblySourceMode: 'real-compiler' | 'illustrative';
  beginnerExplanation: string;
  advancedExplanation: string;
  consoleOutput: string;
  error?: ExecutionError;
}

export interface ExecutionTrace {
  engine: EngineMode;
  language: LanguageMode;
  targetArch: TargetArchInfo;
  steps: ExecutionStep[];
  lineAssemblyMap: Record<number, AssemblyInstruction[]>;
  fullAssemblyText: string;
  assemblySourceMode: 'real-compiler' | 'illustrative';
  compileError?: ExecutionError;
  diagnostics: { line: number; message: string; severity: 'error' | 'warning' }[];
  textSegmentSummary: {
    name: string;
    address: string;
    sizeNote: string;
    description: string;
  }[];
}
