import { TypeSpec } from './ast';
import {
  ArrayElementCell,
  BlockStatus,
  MemoryBlockData,
  MemoryRegion,
  PointerStatus,
  TargetArchInfo,
} from '../types/execution';

export const SIMULATED_X86_64_ARCH: TargetArchInfo = {
  name: 'x86-64 Educational Model (LP64, Little-Endian)',
  endianness: 'little',
  pointerSize: 8,
  typeSizes: {
    char: 1,
    bool: 1,
    short: 2,
    int: 4,
    float: 4,
    long: 8,
    'long long': 8,
    double: 8,
    pointer: 8,
  },
  isSimulated: true,
  abiNote:
    'Simulated conceptual addresses on a 64-bit little-endian model. Actual compilers may place variables in CPU registers or reorder stack slots depending on optimization and ABI.',
};

export function formatTypeName(type: TypeSpec): string {
  const levels = type.pointerLevels && type.pointerLevels.length === type.pointerDepth
    ? type.pointerLevels
    : Array.from({ length: type.pointerDepth }, () => ({ isConst: false }));
  const ptrStr = levels.map((lvl) => (lvl.isConst ? '* const' : '*')).join(' ');
  const dims = type.arrayDims.map((d) => (d >= 0 ? `[${d}]` : '[]')).join('');
  const storagePrefix = type.storageClass ? `${type.storageClass} ` : '';
  const constPrefix = type.isConst ? 'const ' : '';
  const prefix = type.isUnsigned ? 'unsigned ' : '';
  const structPrefix = type.isStruct ? 'struct ' : type.isClass ? 'class ' : '';
  const refSuffix = type.isReference ? ' &' : '';
  return `${storagePrefix}${constPrefix}${prefix}${structPrefix}${type.base}${ptrStr ? ' ' + ptrStr : ''}${refSuffix}${dims}`;
}

export function getScalarSize(type: TypeSpec, structSizes: Map<string, number>): number {
  if (type.pointerDepth > 0) return SIMULATED_X86_64_ARCH.pointerSize;
  const known = SIMULATED_X86_64_ARCH.typeSizes[type.base];
  if (known !== undefined) return known;
  const structSz = structSizes.get(type.base);
  if (structSz !== undefined) return structSz;
  return 4;
}

export function getTypeSize(type: TypeSpec, structSizes: Map<string, number>): number {
  const scalar = getScalarSize(
    { ...type, arrayDims: [] },
    structSizes
  );
  if (type.arrayDims.length === 0) return scalar;
  const totalCount = type.arrayDims.reduce((acc, d) => acc * Math.max(d, 1), 1);
  return scalar * totalCount;
}

export function encodeValueToBytes(value: number, type: TypeSpec): number[] {
  const size = type.pointerDepth > 0 ? 8 : (SIMULATED_X86_64_ARCH.typeSizes[type.base] ?? 4);
  const buf = new ArrayBuffer(Math.max(size, 8));
  const view = new DataView(buf);

  if (type.pointerDepth > 0 || type.base === 'long' || type.base === 'long long') {
    const big = BigInt(Math.trunc(Number.isFinite(value) ? value : 0));
    view.setBigUint64(0, BigInt.asUintN(64, big), true);
    return Array.from(new Uint8Array(buf, 0, 8));
  }
  if (type.base === 'float') {
    view.setFloat32(0, value, true);
    return Array.from(new Uint8Array(buf, 0, 4));
  }
  if (type.base === 'double') {
    view.setFloat64(0, value, true);
    return Array.from(new Uint8Array(buf, 0, 8));
  }
  if (type.base === 'char' || type.base === 'bool') {
    view.setUint8(0, Math.trunc(value) & 0xff);
    return [view.getUint8(0)];
  }
  if (type.base === 'short') {
    view.setInt16(0, Math.trunc(value), true);
    return Array.from(new Uint8Array(buf, 0, 2));
  }
  // int (32-bit signed/unsigned)
  if (type.isUnsigned) {
    view.setUint32(0, Math.trunc(value) >>> 0, true);
  } else {
    view.setInt32(0, Math.trunc(value) | 0, true);
  }
  return Array.from(new Uint8Array(buf, 0, 4));
}

export function formatAddress(addr: number): string {
  return '0x' + addr.toString(16).padStart(8, '0');
}

export function formatScalarValue(
  val: number,
  type: TypeSpec,
  pointerStatus?: PointerStatus
): string {
  if (type.pointerDepth > 0) {
    if (pointerStatus === 'uninitialized') return 'uninitialized (?)';
    if (val === 0 || pointerStatus === 'null') return 'NULL (0x0)';
    return formatAddress(val);
  }
  if (type.base === 'char') {
    const code = ((Math.trunc(val) % 256) + 256) % 256;
    if (code === 0) return "'\\0' (0)";
    if (code === 10) return "'\\n' (10)";
    if (code >= 32 && code <= 126) return `'${String.fromCharCode(code)}' (${code})`;
    return `${code}`;
  }
  if (type.base === 'bool') {
    return val ? 'true (1)' : 'false (0)';
  }
  if (type.base === 'float' || type.base === 'double') {
    if (!Number.isFinite(val)) return String(val);
    const rounded = Number(val.toFixed(6));
    return Number.isInteger(rounded) ? rounded.toFixed(1) : String(rounded);
  }
  return String(Math.trunc(val));
}

export interface LiveVariable {
  id: string;
  name: string;
  type: TypeSpec;
  region: MemoryRegion;
  frameId?: string;
  addressNum: number;
  size: number;
  status: BlockStatus;
  initialized: boolean;
  declLine?: number;
  // For scalars/pointers
  scalarValue: number;
  pointerStatus?: PointerStatus;
  pointsToId?: string;
  // For arrays or structs
  isArray?: boolean;
  isStruct?: boolean;
  elements?: LiveArrayElement[];
  passingMode?: 'value' | 'reference' | 'pointer';
  referenceTargetId?: string;
  referenceTargetName?: string;
  getRefTarget?: () => { value: number; address: number; initialized: boolean; displayValue: string };
  writeRefTarget?: (val: number) => void;
  note?: string;
}

export interface LiveArrayElement {
  id: string;
  index: number | string;
  label: string;
  type: TypeSpec;
  addressNum: number;
  size: number;
  status: BlockStatus;
  scalarValue: number;
  initialized: boolean;
  pointerStatus?: PointerStatus;
  pointsToId?: string;
}

export function toMemoryBlockData(v: LiveVariable): MemoryBlockData {
  const bytes: number[] = [];
  if (v.elements && v.elements.length > 0) {
    for (const el of v.elements) {
      bytes.push(...encodeValueToBytes(el.scalarValue, el.type));
    }
  } else {
    bytes.push(...encodeValueToBytes(v.scalarValue, v.type));
  }

  let displayValue = '';
  if (v.isArray) {
    if (v.type.base === 'char' && v.type.pointerDepth === 0 && v.elements) {
      const chars: string[] = [];
      for (const el of v.elements) {
        if (el.scalarValue === 0) break;
        chars.push(String.fromCharCode(el.scalarValue));
      }
      displayValue = `"${chars.join('')}"`;
    } else if (v.elements) {
      displayValue = `[${v.elements.map((e) => formatScalarValue(e.scalarValue, e.type, e.pointerStatus)).join(', ')}]`;
    }
  } else if (v.isStruct && v.elements) {
    displayValue = `{ ${v.elements.map((e) => `${e.label}: ${formatScalarValue(e.scalarValue, e.type, e.pointerStatus)}`).join(', ')} }`;
  } else if (v.type.isReference && v.getRefTarget) {
    const snap = v.getRefTarget();
    displayValue = snap.displayValue;
  } else if (!v.initialized) {
    displayValue = v.type.pointerDepth > 0 ? 'uninitialized (?)' : '? (uninitialized)';
  } else {
    displayValue = formatScalarValue(v.scalarValue, v.type, v.pointerStatus);
  }

  const elements: ArrayElementCell[] | undefined = v.elements?.map((el) => ({
    id: el.id,
    index: el.index,
    label: el.label,
    type: formatTypeName(el.type),
    value: el.initialized
      ? formatScalarValue(el.scalarValue, el.type, el.pointerStatus)
      : '? (uninitialized)',
    address: formatAddress(el.addressNum),
    addressNum: el.addressNum,
    size: el.size,
    status: el.status,
    bytes: encodeValueToBytes(el.scalarValue, el.type),
    isPointer: el.type.pointerDepth > 0,
    pointsToId: el.pointsToId,
    pointsToAddress:
      el.type.pointerDepth > 0 && el.scalarValue > 0 ? formatAddress(el.scalarValue) : undefined,
    pointerStatus: el.pointerStatus,
  }));

  return {
    id: v.id,
    name: v.name,
    type: formatTypeName(v.type),
    value: displayValue,
    address: formatAddress(v.addressNum),
    addressNum: v.addressNum,
    size: v.size,
    region: v.region,
    frameId: v.frameId,
    status: v.status,
    isPointer: v.type.pointerDepth > 0 && !v.isArray,
    pointsToId: v.pointsToId,
    pointsToAddress:
      v.type.pointerDepth > 0 && !v.isArray && v.scalarValue > 0
        ? formatAddress(v.scalarValue)
        : undefined,
    pointerStatus: v.pointerStatus,
    bytes,
    elements,
    isArray: v.isArray,
    isStruct: v.isStruct,
    isSimulated: true,
    isConst: Boolean(v.type.isConst),
    isReference: Boolean(v.type.isReference),
    referenceTargetId: v.referenceTargetId,
    referenceTargetName: v.referenceTargetName,
    passingMode: v.passingMode,
    storageClass: v.type.storageClass ?? (v.region === 'data' || v.region === 'bss' ? 'static' : 'auto'),
    initialized: v.initialized,
    declLine: v.declLine,
    note: v.note,
  };
}
