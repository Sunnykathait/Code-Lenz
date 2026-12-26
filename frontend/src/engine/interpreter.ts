import {
  Expr,
  FunctionDecl,
  ProgramAST,
  Stmt,
  StructDecl,
  TypeSpec,
  VarDeclStmt,
} from './ast';
import { buildIllustrativeLineAssemblyMap } from './assemblyModel';
import {
  formatAddress,
  formatScalarValue,
  formatTypeName,
  getScalarSize,
  getTypeSize,
  LiveArrayElement,
  LiveVariable,
  SIMULATED_X86_64_ARCH,
  toMemoryBlockData,
} from './memoryModel';
import { ParseError, parseProgram } from './parser';
import {
  CallStackFrame,
  ExecutionError,
  ExecutionStep,
  ExecutionTrace,
  LanguageMode,
  PointerConnection,
  PointerStatus,
} from '../types/execution';

const MAX_STEPS = 900;

class SimRuntimeError extends Error {
  line: number;
  hint: string;
  constructor(message: string, line: number, hint: string) {
    super(message);
    this.name = 'SimRuntimeError';
    this.line = line;
    this.hint = hint;
  }
}

class ReturnSignal {
  value?: RuntimeVal;
  constructor(value?: RuntimeVal) {
    this.value = value;
  }
}
class BreakSignal {}
class ContinueSignal {}

interface RuntimeVal {
  value: number;
  type: TypeSpec;
  pointerStatus?: PointerStatus;
  pointsToId?: string;
  stringLiteral?: string;
}

interface FrameState {
  frameId: string;
  functionName: string;
  line: number;
  rbpAddress: number;
  returnAddress: number;
  locals: Map<string, LiveVariable>;
  parameters: { name: string; type: string; value: string; passingMode?: 'value' | 'reference' | 'pointer' }[];
  returnValue?: string;
  status: 'active' | 'returning' | 'popped';
  destructors: { structDecl: StructDecl; varRef: LiveVariable }[];
}

interface LValue {
  read: () => RuntimeVal;
  write: (newVal: number, srcType?: TypeSpec, srcPtrStatus?: PointerStatus, srcTargetId?: string) => void;
  targetName: string;
  address: number;
  variable?: LiveVariable;
  element?: LiveArrayElement;
}

/**
 * Locate the 1-based line number of the closing brace `}` matching the function starting at `startLine`.
 */
function findFunctionClosingLine(source: string, startLine: number): number {
  const lines = source.split(/\r?\n/);
  let depth = 0;
  let seenOpen = false;
  let inBlockComment = false;

  for (let idx = Math.max(0, startLine - 1); idx < lines.length; idx++) {
    const lineText = lines[idx];
    let inString: string | null = null;
    for (let i = 0; i < lineText.length; i++) {
      const ch = lineText[i];
      const next = lineText[i + 1];

      if (inBlockComment) {
        if (ch === '*' && next === '/') {
          inBlockComment = false;
          i++;
        }
        continue;
      }
      if (inString) {
        if (ch === '\\') {
          i++;
          continue;
        }
        if (ch === inString) {
          inString = null;
        }
        continue;
      }
      if (ch === '/' && next === '/') {
        break;
      }
      if (ch === '/' && next === '*') {
        inBlockComment = true;
        i++;
        continue;
      }
      if (ch === '"' || ch === "'") {
        inString = ch;
        continue;
      }
      if (ch === '{') {
        depth++;
        seenOpen = true;
      } else if (ch === '}') {
        depth--;
        if (seenOpen && depth <= 0) {
          return idx + 1;
        }
      }
    }
  }
  return startLine;
}

export function simulateProgram(source: string, language: LanguageMode): ExecutionTrace {
  let ast: ProgramAST;
  try {
    ast = parseProgram(source);
  } catch (e) {
    const err = e as ParseError;
    const line = err.line ?? 1;
    const compileError: ExecutionError = {
      type: 'compile',
      line,
      column: err.column ?? 1,
      message: err.message || 'Syntax error',
      beginnerHint:
        'Check for missing semicolons (;), unmatched braces { }, or syntax not yet supported by the Educational Simulator. Switch to Real Compiler Mode if using advanced C/C++ features.',
    };
    return {
      engine: 'simulator',
      language,
      targetArch: SIMULATED_X86_64_ARCH,
      steps: [],
      lineAssemblyMap: {},
      fullAssemblyText: '; Compilation failed due to syntax error.',
      assemblySourceMode: 'illustrative',
      compileError,
      diagnostics: [{ line, message: compileError.message, severity: 'error' }],
      textSegmentSummary: [],
    };
  }

  const functions = new Map<string, FunctionDecl>();
  const structs = new Map<string, StructDecl>();
  const structSizes = new Map<string, number>();
  const globalDecls: VarDeclStmt[] = [];

  for (const decl of ast.decls) {
    if (decl.kind === 'FunctionDecl') {
      functions.set(decl.name, decl);
    } else if (decl.kind === 'StructDecl') {
      structs.set(decl.name, decl);
    } else if (decl.kind === 'VarDeclStmt') {
      globalDecls.push(decl);
    }
  }

  // Compute struct sizes
  for (const [sName, sDecl] of structs.entries()) {
    let sz = 0;
    for (const f of sDecl.fields) {
      sz += getTypeSize(f.type, structSizes);
    }
    structSizes.set(sName, Math.max(sz, 1));
  }

  const mainFn = functions.get('main');
  if (!mainFn) {
    const compileError: ExecutionError = {
      type: 'compile',
      line: 1,
      message: 'No main() function found.',
      beginnerHint: 'Every C and C++ program needs a starting function named int main() { ... }.',
    };
    return {
      engine: 'simulator',
      language,
      targetArch: SIMULATED_X86_64_ARCH,
      steps: [],
      lineAssemblyMap: {},
      fullAssemblyText: '',
      assemblySourceMode: 'illustrative',
      compileError,
      diagnostics: [{ line: 1, message: compileError.message, severity: 'error' }],
      textSegmentSummary: [],
    };
  }

  const { lineMap, fullText } = buildIllustrativeLineAssemblyMap(ast);

  // Simulated memory cursors
  let nextDataAddr = 0x00601000;
  let nextBssAddr = 0x00602000;
  let nextHeapAddr = 0x01000010;
  let stackCursor = 0x7fff0000;
  let frameCounter = 0;
  let heapCounter = 0;

  const globals = new Map<string, LiveVariable>();
  const staticLocals = new Map<string, LiveVariable>();
  const heapBlocks = new Map<string, LiveVariable>();
  const freedHeapAddrs = new Set<number>();
  const frames: FrameState[] = [];
  let consoleOutput = '';
  const steps: ExecutionStep[] = [];
  let transientReleased: LiveVariable[] = [];

  const fnStartAddresses = new Map<string, number>();
  const fnOrderIndex = new Map<string, number>();
  const textSegmentSummary = Array.from(functions.values()).map((fn, idx) => {
    const addrNum = 0x00401000 + idx * 0x40;
    fnStartAddresses.set(fn.name, addrNum);
    fnOrderIndex.set(fn.name, idx + 1);
    return {
      name: `${fn.name}()`,
      address: formatAddress(addrNum),
      sizeNote: 'Machine instructions',
      description: `Compiled instructions for function ${fn.name}()`,
    };
  });

  const findTargetByAddress = (addr: number): { id: string; varRef: LiveVariable; isReleased: boolean } | undefined => {
    if (addr === 0) return undefined;
    for (const g of globals.values()) {
      if (g.addressNum === addr) return { id: g.id, varRef: g, isReleased: g.status === 'released' };
      if (g.elements) {
        const el = g.elements.find((e) => e.addressNum === addr);
        if (el) return { id: el.id, varRef: g, isReleased: g.status === 'released' };
      }
    }
    for (const f of frames) {
      for (const l of f.locals.values()) {
        if (l.addressNum === addr) return { id: l.id, varRef: l, isReleased: l.status === 'released' };
        if (l.elements) {
          const el = l.elements.find((e) => e.addressNum === addr);
          if (el) return { id: el.id, varRef: l, isReleased: l.status === 'released' };
        }
      }
    }
    for (const h of heapBlocks.values()) {
      if (h.addressNum === addr) return { id: h.id, varRef: h, isReleased: h.status === 'released' };
      if (h.elements) {
        const el = h.elements.find((e) => e.addressNum === addr);
        if (el) return { id: el.id, varRef: h, isReleased: h.status === 'released' };
      }
    }
    return undefined;
  };

  const promoteHeapBlockToStruct = (heapVar: LiveVariable, structName: string) => {
    const sDecl = structs.get(structName);
    if (!sDecl || heapVar.region !== 'heap' || heapVar.isStruct) return;
    let offset = 0;
    heapVar.isArray = false;
    heapVar.isStruct = true;
    heapVar.type = { base: sDecl.name, pointerDepth: 0, arrayDims: [], isStruct: true };
    heapVar.name = `${heapVar.name.split(' ')[0]} (struct ${sDecl.name})`;
    heapVar.elements = sDecl.fields.map((f) => {
      const fSz = getTypeSize(f.type, structSizes);
      const el: LiveArrayElement = {
        id: `${heapVar.id}:field:${f.name}`,
        index: f.name,
        label: f.name,
        type: f.type,
        addressNum: heapVar.addressNum + offset,
        size: fSz,
        status: 'allocated',
        scalarValue: 0,
        initialized: false,
        pointerStatus: f.type.pointerDepth > 0 ? 'uninitialized' : undefined,
      };
      offset += fSz;
      return el;
    });
  };

  const resetTransientStatuses = () => {
    // Remove blocks that were marked released in the previous snapshot
    transientReleased = [];
    for (const [id, h] of heapBlocks.entries()) {
      if (h.status === 'released') {
        heapBlocks.delete(id);
      } else {
        h.status = 'normal';
        h.elements?.forEach((el) => (el.status = 'normal'));
      }
    }
    for (const g of globals.values()) {
      g.status = 'normal';
      g.elements?.forEach((el) => (el.status = 'normal'));
    }
    for (const f of frames) {
      for (const l of f.locals.values()) {
        if (l.status !== 'released') {
          l.status = 'normal';
          l.elements?.forEach((el) => (el.status = 'normal'));
        }
      }
    }
  };

  const recordStep = (
    line: number,
    beginnerExplanation: string,
    advancedExplanation: string,
    error?: ExecutionError
  ) => {
    if (steps.length >= MAX_STEPS) {
      throw new SimRuntimeError(
        `Execution paused after ${MAX_STEPS} steps (infinite loop protection).`,
        line,
        'Your loop or recursion exceeded the 400-step safety limit. Check your loop termination condition or recursion base case.'
      );
    }

    const allVars: LiveVariable[] = [
      ...Array.from(globals.values()),
      ...Array.from(heapBlocks.values()),
      ...frames.flatMap((f) => Array.from(f.locals.values())),
      ...transientReleased,
    ];

    // Refresh pointer relationships dynamically
    const pointerConnections: PointerConnection[] = [];
    let connCounter = 0;

    const resolvePtr = (
      fromId: string,
      fromAddr: number,
      ptrVal: number,
      pStatus: PointerStatus | undefined,
      label: string,
      isPulse: boolean
    ) => {
      if (pStatus === 'uninitialized') return;
      if (ptrVal === 0 || pStatus === 'null') {
        return;
      }
      if (freedHeapAddrs.has(ptrVal)) {
        pointerConnections.push({
          id: `conn-${connCounter++}`,
          fromId,
          fromAddress: formatAddress(fromAddr),
          toAddress: formatAddress(ptrVal),
          status: 'dangling',
          label: `${label} (dangling!)`,
          isActivePulse: isPulse,
        });
        return;
      }
      const target = findTargetByAddress(ptrVal);
      if (target) {
        pointerConnections.push({
          id: `conn-${connCounter++}`,
          fromId,
          toId: target.id,
          fromAddress: formatAddress(fromAddr),
          toAddress: formatAddress(ptrVal),
          status: target.isReleased ? 'dangling' : 'valid',
          label,
          isActivePulse: isPulse,
        });
      }
    };

    for (const v of allVars) {
      if (v.type.isReference && v.referenceTargetId) {
        const tgt = findTargetByAddress(v.scalarValue);
        pointerConnections.push({
          id: `conn-${connCounter++}`,
          fromId: v.id,
          toId: v.referenceTargetId,
          fromAddress: formatAddress(v.addressNum),
          toAddress: formatAddress(v.scalarValue),
          status: tgt && !tgt.isReleased ? 'valid' : 'dangling',
          label: `&${v.name}`,
          isActivePulse: v.status === 'modified' || v.status === 'allocated',
        });
      } else if (v.type.pointerDepth > 0 && !v.isArray && v.initialized) {
        if (freedHeapAddrs.has(v.scalarValue)) {
          v.pointerStatus = 'dangling';
          v.pointsToId = undefined;
        } else if (v.scalarValue === 0) {
          v.pointerStatus = 'null';
          v.pointsToId = undefined;
        } else {
          const tgt = findTargetByAddress(v.scalarValue);
          v.pointsToId = tgt?.id;
          v.pointerStatus = tgt ? (tgt.isReleased ? 'dangling' : 'valid') : 'invalid';
        }
        resolvePtr(
          v.id,
          v.addressNum,
          v.scalarValue,
          v.pointerStatus,
          v.name,
          v.status === 'modified' || v.status === 'allocated'
        );
      }
      if (v.elements) {
        for (const el of v.elements) {
          if (el.type.pointerDepth > 0 && el.initialized) {
            if (freedHeapAddrs.has(el.scalarValue)) {
              el.pointerStatus = 'dangling';
              el.pointsToId = undefined;
            } else if (el.scalarValue === 0) {
              el.pointerStatus = 'null';
              el.pointsToId = undefined;
            } else {
              const tgt = findTargetByAddress(el.scalarValue);
              el.pointsToId = tgt?.id;
              el.pointerStatus = tgt ? (tgt.isReleased ? 'dangling' : 'valid') : 'invalid';
            }
            resolvePtr(
              el.id,
              el.addressNum,
              el.scalarValue,
              el.pointerStatus,
              `${v.name}.${el.label}`,
              el.status === 'modified' || el.status === 'allocated'
            );
          }
        }
      }
    }

    const activeFrame = frames[frames.length - 1];
    const callStack: CallStackFrame[] = frames.map((f, idx) => ({
      frameId: f.frameId,
      functionName: f.functionName,
      line: f.line,
      isActive: idx === frames.length - 1,
      returnAddress: formatAddress(f.returnAddress),
      rbpAddress: formatAddress(f.rbpAddress),
      parameters: f.parameters,
      returnValue: f.returnValue,
      status: f.status,
    }));

    steps.push({
      stepIndex: steps.length,
      sourceLine: line,
      activeFunction: activeFrame?.functionName ?? 'global',
      callStack,
      blocks: allVars.map(toMemoryBlockData),
      pointerConnections,
      registers: [],
      registersAvailable: false,
      assemblyForLine: lineMap[line] ?? [],
      assemblySourceMode: 'illustrative',
      beginnerExplanation,
      advancedExplanation,
      consoleOutput,
      error,
    });
  };

  const lookupVariable = (name: string): LiveVariable | undefined => {
    const currentFrame = frames[frames.length - 1];
    if (currentFrame?.locals.has(name)) {
      return currentFrame.locals.get(name);
    }
    if (currentFrame) {
      const staticKey = `${currentFrame.functionName}::${name}`;
      if (staticLocals.has(staticKey)) {
        return staticLocals.get(staticKey);
      }
    }
    return globals.get(name);
  };

  const allocateVariable = (
    name: string,
    type: TypeSpec,
    region: 'data' | 'bss' | 'stack',
    frameId?: string,
    initNode?: Expr,
    constructorArgs?: Expr[],
    line = 1
  ): LiveVariable => {
    const isArray = type.arrayDims.length > 0;
    const isStruct = structs.has(type.base) && type.pointerDepth === 0 && !isArray;

    // Determine array dimensions (including unsized char str[] = "Hi" or int a[] = {1,2,3})
    const resolvedDims = [...type.arrayDims];
    if (isArray && resolvedDims[0] === -1) {
      if (initNode?.kind === 'StringLiteral') {
        resolvedDims[0] = initNode.value.length + 1;
      } else if (initNode?.kind === 'InitList') {
        resolvedDims[0] = initNode.elements.length;
      } else {
        resolvedDims[0] = 1;
      }
    }
    const finalType: TypeSpec = { ...type, arrayDims: resolvedDims };
    const totalSize = getTypeSize(finalType, structSizes);

    let baseAddr: number;
    if (region === 'data') {
      baseAddr = nextDataAddr;
      nextDataAddr += Math.max(totalSize, 4);
    } else if (region === 'bss') {
      baseAddr = nextBssAddr;
      nextBssAddr += Math.max(totalSize, 4);
    } else {
      stackCursor -= Math.max(totalSize, 4);
      baseAddr = stackCursor;
    }

    const id = `${region}:${frameId ?? 'global'}:${name}:${baseAddr.toString(16)}`;

    if (isArray) {
      const scalarType: TypeSpec = { ...finalType, arrayDims: [] };
      const elemSize = getScalarSize(scalarType, structSizes);
      const elements: LiveArrayElement[] = [];

      if (resolvedDims.length === 1) {
        const len = resolvedDims[0];
        let initValues: RuntimeVal[] = [];
        if (initNode?.kind === 'StringLiteral') {
          for (let i = 0; i < initNode.value.length; i++) {
            initValues.push({ value: initNode.value.charCodeAt(i), type: scalarType });
          }
          initValues.push({ value: 0, type: scalarType }); // null terminator
        } else if (initNode?.kind === 'InitList') {
          initValues = initNode.elements.map((el) => evalExpr(el));
        }

        for (let i = 0; i < len; i++) {
          const val = initValues[i];
          const hasInit = initNode !== undefined;
          elements.push({
            id: `${id}:el:${i}`,
            index: i,
            label: `[${i}]`,
            type: scalarType,
            addressNum: baseAddr + i * elemSize,
            size: elemSize,
            status: 'allocated',
            scalarValue: val ? val.value : 0,
            initialized: hasInit || region !== 'stack',
            pointerStatus: scalarType.pointerDepth > 0 ? (val ? val.pointerStatus : 'null') : undefined,
            pointsToId: val?.pointsToId,
          });
        }
      } else {
        // 2D array
        const rows = resolvedDims[0];
        const cols = resolvedDims[1] ?? 1;
        const initRows = initNode?.kind === 'InitList' ? initNode.elements : [];
        let flatIdx = 0;
        for (let r = 0; r < rows; r++) {
          const rowNode = initRows[r];
          const rowVals =
            rowNode?.kind === 'InitList' ? rowNode.elements.map((e) => evalExpr(e)) : [];
          for (let c = 0; c < cols; c++) {
            const val = rowVals[c];
            elements.push({
              id: `${id}:el:${r}_${c}`,
              index: `[${r}][${c}]`,
              label: `[${r}][${c}]`,
              type: scalarType,
              addressNum: baseAddr + flatIdx * elemSize,
              size: elemSize,
              status: 'allocated',
              scalarValue: val ? val.value : 0,
              initialized: initNode !== undefined || region !== 'stack',
            });
            flatIdx++;
          }
        }
      }

      return {
        id,
        name,
        type: finalType,
        region,
        frameId,
        addressNum: baseAddr,
        size: totalSize,
        status: 'allocated',
        initialized: true,
        declLine: line,
        scalarValue: baseAddr,
        isArray: true,
        elements,
      };
    }

    if (isStruct) {
      const sDecl = structs.get(finalType.base)!;
      const elements: LiveArrayElement[] = [];
      let offset = 0;
      const initVals = initNode?.kind === 'InitList' ? initNode.elements.map((e) => evalExpr(e)) : [];
      for (let i = 0; i < sDecl.fields.length; i++) {
        const f = sDecl.fields[i];
        const fSz = getTypeSize(f.type, structSizes);
        const val = initVals[i];
        elements.push({
          id: `${id}:field:${f.name}`,
          index: f.name,
          label: f.name,
          type: f.type,
          addressNum: baseAddr + offset,
          size: fSz,
          status: 'allocated',
          scalarValue: val ? val.value : 0,
          initialized: val !== undefined || region !== 'stack',
          pointerStatus:
            f.type.pointerDepth > 0 ? (val ? val.pointerStatus : 'uninitialized') : undefined,
          pointsToId: val?.pointsToId,
        });
        offset += fSz;
      }

      const liveObj: LiveVariable = {
        id,
        name,
        type: finalType,
        region,
        frameId,
        addressNum: baseAddr,
        size: totalSize,
        status: 'allocated',
        initialized: true,
        declLine: line,
        scalarValue: baseAddr,
        isStruct: true,
        elements,
      };

      // If C++ class has constructor, run it!
      const ctor = sDecl.methods.find((m) => m.isConstructor);
      if (ctor && region === 'stack') {
        const currentFrame = frames[frames.length - 1];
        if (currentFrame) {
          currentFrame.locals.set(name, liveObj);
          const argVals = (constructorArgs ?? []).map((a) => evalExpr(a));
          runMethod(sDecl, ctor, liveObj, argVals, line);
          const dtor = sDecl.methods.find((m) => m.isDestructor);
          if (dtor) {
            currentFrame.destructors.push({ structDecl: sDecl, varRef: liveObj });
          }
        }
      } else {
        const dtor = sDecl.methods.find((m) => m.isDestructor);
        const currentFrame = frames[frames.length - 1];
        if (dtor && currentFrame) {
          currentFrame.destructors.push({ structDecl: sDecl, varRef: liveObj });
        }
      }

      return liveObj;
    }

    // C++ reference local variable: int &r = x;
    if (finalType.isReference) {
      if (!initNode) {
        throw new SimRuntimeError(
          `Reference variable '${name}' must be initialized when declared.`,
          line,
          'In C++, a reference (&) must always be bound to an existing variable immediately (e.g., int &r = a;).'
        );
      }
      const targetLv = resolveLValue(initNode);
      const targetId = targetLv.element?.id ?? targetLv.variable?.id;
      const targetName = targetLv.targetName;
      return {
        id,
        name,
        type: finalType,
        region,
        frameId,
        addressNum: baseAddr,
        size: 8,
        status: 'allocated',
        initialized: true,
        declLine: line,
        scalarValue: targetLv.address,
        referenceTargetId: targetId,
        referenceTargetName: targetName,
        pointsToId: targetId,
        pointerStatus: 'valid',
        getRefTarget: () => {
          const rv = targetLv.read();
          return {
            value: rv.value,
            address: targetLv.address,
            initialized: true,
            displayValue: `${formatScalarValue(rv.value, rv.type, rv.pointerStatus)} (alias → ${targetName})`,
          };
        },
        writeRefTarget: (val: number) => {
          targetLv.write(val);
        },
      };
    }

    // Scalar or pointer
    let scalarVal = 0;
    let initialized = region !== 'stack';
    let ptrStatus: PointerStatus | undefined =
      finalType.pointerDepth > 0 ? (region !== 'stack' ? 'null' : 'uninitialized') : undefined;
    let pointsToId: string | undefined;

    if (initNode) {
      const evaluated = evalExpr(initNode);
      scalarVal = evaluated.value;
      initialized = true;
      if (finalType.pointerDepth > 0) {
        if (scalarVal === 0) {
          ptrStatus = 'null';
        } else {
          const target = findTargetByAddress(scalarVal);
          if (target && finalType.pointerDepth === 1 && structs.has(finalType.base)) {
            promoteHeapBlockToStruct(target.varRef, finalType.base);
          }
          ptrStatus = target ? 'valid' : 'invalid';
          pointsToId = target?.id;
        }
      }
    }

    return {
      id,
      name,
      type: finalType,
      region,
      frameId,
      addressNum: baseAddr,
      size: totalSize,
      status: 'allocated',
      initialized,
      declLine: line,
      scalarValue: scalarVal,
      pointerStatus: ptrStatus,
      pointsToId,
    };
  };

  const resolveLValue = (expr: Expr): LValue => {
    if (expr.kind === 'Ident') {
      const v = lookupVariable(expr.name);
      if (!v) {
        throw new SimRuntimeError(
          `Undefined variable '${expr.name}'`,
          expr.loc.line,
          `Make sure '${expr.name}' is declared before you use it.`
        );
      }
      if (v.type.isReference && v.getRefTarget && v.writeRefTarget) {
        const snap = v.getRefTarget();
        return {
          targetName: v.referenceTargetName ?? v.name,
          address: snap.address,
          variable: v,
          read: () => ({
            value: v.getRefTarget!().value,
            type: { ...v.type, isReference: false },
          }),
          write: (val) => {
            if (v.type.isConst) {
              throw new SimRuntimeError(
                `assignment of read-only reference '${v.name}'`,
                expr.loc.line,
                `'${v.name}' is a const reference (const &), so you can read it but cannot modify '${v.referenceTargetName ?? v.name}' through it.`
              );
            }
            v.writeRefTarget!(val);
            v.status = 'modified';
          },
        };
      }
      return {
        targetName: v.name,
        address: v.addressNum,
        variable: v,
        read: () => ({
          value: v.scalarValue,
          type: v.type,
          pointerStatus: v.pointerStatus,
          pointsToId: v.pointsToId,
        }),
        write: (val, _st, ptrStatus, targetId) => {
          const isOuterConst =
            v.type.pointerDepth > 0
              ? Boolean(v.type.pointerLevels?.[v.type.pointerDepth - 1]?.isConst)
              : Boolean(v.type.isConst);
          if (isOuterConst) {
            throw new SimRuntimeError(
              `assignment of read-only variable '${v.name}'`,
              expr.loc.line,
              v.type.pointerDepth > 0
                ? `'${v.name}' is a constant pointer (* const), so it cannot be reassigned to point elsewhere.`
                : `'${v.name}' was declared with const, so its value cannot be modified after initialization.`
            );
          }
          v.scalarValue = val;
          v.initialized = true;
          v.status = 'modified';
          if (v.type.pointerDepth > 0) {
            if (val !== 0 && v.type.pointerDepth === 1 && structs.has(v.type.base)) {
              const target = findTargetByAddress(val);
              if (target) promoteHeapBlockToStruct(target.varRef, v.type.base);
            }
            v.pointerStatus = val === 0 ? 'null' : ptrStatus ?? 'valid';
            v.pointsToId = targetId;
          }
        },
      };
    }

    if (expr.kind === 'Subscript') {
      // Handle 2D arr[r][c]
      if (expr.object.kind === 'Subscript') {
        const inner = expr.object;
        if (inner.object.kind === 'Ident') {
          const arrVar = lookupVariable(inner.object.name);
          if (!arrVar || !arrVar.isArray || !arrVar.elements) {
            throw new SimRuntimeError(
              `'${inner.object.name}' is not a 2D array.`,
              expr.loc.line,
              'Ensure the variable is declared as a 2D array.'
            );
          }
          const r = Math.trunc(evalExpr(inner.index).value);
          const c = Math.trunc(evalExpr(expr.index).value);
          const cols = arrVar.type.arrayDims[1] ?? 1;
          const idx = r * cols + c;
          const el = arrVar.elements[idx];
          if (!el) {
            throw new SimRuntimeError(
              `Array index [${r}][${c}] is out of bounds for '${arrVar.name}'.`,
              expr.loc.line,
              'Valid indices start at 0 and must be smaller than the array dimensions.'
            );
          }
          return {
            targetName: `${arrVar.name}[${r}][${c}]`,
            address: el.addressNum,
            variable: arrVar,
            element: el,
            read: () => ({ value: el.scalarValue, type: el.type }),
            write: (val) => {
              el.scalarValue = val;
              el.initialized = true;
              el.status = 'modified';
              arrVar.status = 'modified';
            },
          };
        }
      }

      const idxVal = Math.trunc(evalExpr(expr.index).value);
      // Array variable or pointer subscript
      if (expr.object.kind === 'Ident') {
        const target = lookupVariable(expr.object.name);
        if (target && target.isArray && target.elements) {
          const el = target.elements[idxVal];
          if (!el) {
            throw new SimRuntimeError(
              `Array index [${idxVal}] out of bounds for '${target.name}' (length ${target.elements.length}).`,
              expr.loc.line,
              `Valid indices for '${target.name}' are 0 through ${target.elements.length - 1}.`
            );
          }
          return {
            targetName: `${target.name}[${idxVal}]`,
            address: el.addressNum,
            variable: target,
            element: el,
            read: () => ({
              value: el.scalarValue,
              type: el.type,
              pointerStatus: el.pointerStatus,
              pointsToId: el.pointsToId,
            }),
            write: (val, _st, ptrStatus, targetId) => {
              if (target.type.isConst) {
                throw new SimRuntimeError(
                  `assignment of read-only location '${target.name}[${idxVal}]'`,
                  expr.loc.line,
                  `'${target.name}' is const and cannot be modified.`
                );
              }
              el.scalarValue = val;
              el.initialized = true;
              el.status = 'modified';
              target.status = 'modified';
              if (el.type.pointerDepth > 0) {
                el.pointerStatus = val === 0 ? 'null' : ptrStatus ?? 'valid';
                el.pointsToId = targetId;
              }
            },
          };
        }
      }

      const basePtr = evalExpr(expr.object);
      if (basePtr.type.pointerDepth === 0 && basePtr.type.arrayDims.length === 0) {
        throw new SimRuntimeError(
          'Subscript [ ] requires an array or pointer.',
          expr.loc.line,
          'Only arrays and pointers can be indexed with [ ].'
        );
      }
      const elemType: TypeSpec = {
        ...basePtr.type,
        pointerDepth: Math.max(0, basePtr.type.pointerDepth - 1),
        arrayDims: [],
      };
      const stride = getScalarSize(elemType, structSizes);
      const targetAddr = basePtr.value + idxVal * stride;
      return dereferenceAddress(targetAddr, expr.loc.line, 'pointer subscript');
    }

    if (expr.kind === 'Unary' && expr.op === '*') {
      const ptrVal = evalExpr(expr.operand);
      if (ptrVal.pointerStatus === 'uninitialized') {
        throw new SimRuntimeError(
          'Attempted to dereference an uninitialized pointer!',
          expr.loc.line,
          'Always initialize a pointer (e.g., int *p = &x; or int *p = NULL;) before using *p.'
        );
      }
      if (ptrVal.value === 0 || ptrVal.pointerStatus === 'null') {
        throw new SimRuntimeError(
          'Null pointer dereference! Cannot read or write through NULL (0x0).',
          expr.loc.line,
          'Address 0x0 is reserved and inaccessible. Check if (p != NULL) before dereferencing *p.'
        );
      }
      if (freedHeapAddrs.has(ptrVal.value) || ptrVal.pointerStatus === 'dangling') {
        throw new SimRuntimeError(
          `Dangling pointer dereference at ${formatAddress(ptrVal.value)}!`,
          expr.loc.line,
          'This memory was already released with free() or delete, or went out of scope. Set pointers to NULL after freeing.'
        );
      }
      const innerLv = dereferenceAddress(ptrVal.value, expr.loc.line, 'dereference');
      const d = ptrVal.type.pointerDepth;
      const pointeeReadOnly =
        d === 1
          ? Boolean(ptrVal.type.isConst)
          : Boolean(ptrVal.type.pointerLevels?.[d - 2]?.isConst);
      return {
        ...innerLv,
        read: () => {
          const r = innerLv.read();
          if (d > 1) {
            return {
              ...r,
              type: {
                ...ptrVal.type,
                pointerDepth: d - 1,
                pointerLevels: ptrVal.type.pointerLevels?.slice(0, d - 1),
              },
            };
          }
          return r;
        },
        write: (val, st, ps, tid) => {
          if (pointeeReadOnly) {
            throw new SimRuntimeError(
              `assignment of read-only location through pointer`,
              expr.loc.line,
              'This pointer points to a const (read-only) target, so you cannot modify the value through *.'
            );
          }
          innerLv.write(val, st, ps, tid);
        },
      };
    }

    if (expr.kind === 'Member') {
      let structVar: LiveVariable | undefined;
      if (expr.isArrow) {
        const ptrVal = evalExpr(expr.object);
        if (ptrVal.value === 0 || ptrVal.pointerStatus === 'null') {
          throw new SimRuntimeError(
            `Null pointer dereference on ->${expr.member}`,
            expr.loc.line,
            'The pointer is NULL (0x0). Allocate or assign a valid object before using ->.'
          );
        }
        if (freedHeapAddrs.has(ptrVal.value)) {
          throw new SimRuntimeError(
            `Dangling pointer access on ->${expr.member}`,
            expr.loc.line,
            'The heap object has already been freed!'
          );
        }
        const found = findTargetByAddress(ptrVal.value);
        structVar = found?.varRef;
      } else if (expr.object.kind === 'Ident') {
        structVar = lookupVariable(expr.object.name);
      }

      if (!structVar || !structVar.elements) {
        throw new SimRuntimeError(
          `Cannot access member '${expr.member}'`,
          expr.loc.line,
          'Make sure the variable is a struct/class instance or valid pointer to one.'
        );
      }
      const field = structVar.elements.find((e) => e.label === expr.member);
      if (!field) {
        throw new SimRuntimeError(
          `No member named '${expr.member}' on '${structVar.name}'`,
          expr.loc.line,
          'Check the field name in your struct or class definition.'
        );
      }
      return {
        targetName: `${structVar.name}.${field.label}`,
        address: field.addressNum,
        variable: structVar,
        element: field,
        read: () => ({
          value: field.scalarValue,
          type: field.type,
          pointerStatus: field.pointerStatus,
          pointsToId: field.pointsToId,
        }),
        write: (val, _st, ptrStatus, targetId) => {
          field.scalarValue = val;
          field.initialized = true;
          field.status = 'modified';
          structVar!.status = 'modified';
          if (field.type.pointerDepth > 0) {
            field.pointerStatus = val === 0 ? 'null' : ptrStatus ?? 'valid';
            field.pointsToId = targetId;
          }
        },
      };
    }

    throw new SimRuntimeError(
      'Expression is not assignable (invalid lvalue).',
      expr.loc.line,
      'Only variables, dereferenced pointers (*p), array elements (arr[i]), or struct fields (s.x) can be assigned.'
    );
  };

  const dereferenceAddress = (addr: number, line: number, context: string): LValue => {
    if (addr === 0) {
      throw new SimRuntimeError(
        `Invalid NULL address access during ${context}.`,
        line,
        'Address 0x0 cannot be read or written.'
      );
    }
    if (freedHeapAddrs.has(addr)) {
      throw new SimRuntimeError(
        `Dangling memory access at ${formatAddress(addr)} (already freed)!`,
        line,
        'Memory at this address was freed and is no longer valid.'
      );
    }
    const found = findTargetByAddress(addr);
    if (!found) {
      throw new SimRuntimeError(
        `Segmentation fault / invalid memory access at ${formatAddress(addr)}`,
        line,
        'The pointer does not point to any active variable, array element, or heap block.'
      );
    }
    const { varRef } = found;
    if (varRef.elements && varRef.addressNum !== addr) {
      const el = varRef.elements.find((e) => e.addressNum === addr);
      if (el) {
        return {
          targetName: `*ptr (${varRef.name}${el.label})`,
          address: el.addressNum,
          variable: varRef,
          element: el,
          read: () => ({
            value: el.scalarValue,
            type: el.type,
            pointerStatus: el.pointerStatus,
            pointsToId: el.pointsToId,
          }),
          write: (val, _st, ptrStatus, targetId) => {
            el.scalarValue = val;
            el.initialized = true;
            el.status = 'modified';
            varRef.status = 'modified';
            if (el.type.pointerDepth > 0) {
              el.pointerStatus = val === 0 ? 'null' : ptrStatus ?? 'valid';
              el.pointsToId = targetId;
            }
          },
        };
      }
    }
    // If heap block with elements (e.g. heap array), index 0 is base address
    if (varRef.elements && varRef.elements.length > 0 && varRef.isArray) {
      const el0 = varRef.elements[0];
      return {
        targetName: `*ptr (${varRef.name}[0])`,
        address: el0.addressNum,
        variable: varRef,
        element: el0,
        read: () => ({
          value: el0.scalarValue,
          type: el0.type,
          pointerStatus: el0.pointerStatus,
          pointsToId: el0.pointsToId,
        }),
        write: (val, _st, ptrStatus, targetId) => {
          el0.scalarValue = val;
          el0.initialized = true;
          el0.status = 'modified';
          varRef.status = 'modified';
          if (el0.type.pointerDepth > 0) {
            el0.pointerStatus = val === 0 ? 'null' : ptrStatus ?? 'valid';
            el0.pointsToId = targetId;
          }
        },
      };
    }

    return {
      targetName: varRef.name,
      address: varRef.addressNum,
      variable: varRef,
      read: () => ({
        value: varRef.scalarValue,
        type: varRef.type,
        pointerStatus: varRef.pointerStatus,
        pointsToId: varRef.pointsToId,
      }),
      write: (val, _st, ptrStatus, targetId) => {
        varRef.scalarValue = val;
        varRef.initialized = true;
        varRef.status = 'modified';
        if (varRef.type.pointerDepth > 0) {
          varRef.pointerStatus = val === 0 ? 'null' : ptrStatus ?? 'valid';
          varRef.pointsToId = targetId;
        }
      },
    };
  };

  const formatPrintf = (fmt: string, args: RuntimeVal[]): string => {
    let argIdx = 0;
    let out = '';
    for (let i = 0; i < fmt.length; i++) {
      if (fmt[i] === '%' && i + 1 < fmt.length) {
        let j = i + 1;
        while (j < fmt.length && /[0-9.\-lhz]/.test(fmt[j])) j++;
        const spec = fmt[j] ?? '';
        if (spec === '%') {
          out += '%';
          i = j;
          continue;
        }
        const arg = args[argIdx++];
        if (!arg) {
          out += '%?';
          i = j;
          continue;
        }
        if (spec === 'd' || spec === 'i' || spec === 'u') {
          out += String(Math.trunc(arg.value));
        } else if (spec === 'f' || spec === 'g') {
          const precMatch = /\.([0-9]+)/.exec(fmt.slice(i + 1, j));
          const prec = precMatch ? parseInt(precMatch[1], 10) : 2;
          out += arg.value.toFixed(prec);
        } else if (spec === 'c') {
          out += String.fromCharCode(arg.value);
        } else if (spec === 'p') {
          out += arg.value === 0 ? '0x0' : formatAddress(arg.value);
        } else if (spec === 's') {
          if (arg.stringLiteral !== undefined) {
            out += arg.stringLiteral;
          } else {
            // Read char array from simulated memory
            const target = findTargetByAddress(arg.value);
            if (target?.varRef.elements) {
              let s = '';
              for (const el of target.varRef.elements) {
                if (el.scalarValue === 0) break;
                s += String.fromCharCode(el.scalarValue);
              }
              out += s;
            } else {
              out += formatAddress(arg.value);
            }
          }
        } else {
          out += String(arg.value);
        }
        i = j;
      } else {
        out += fmt[i];
      }
    }
    return out;
  };

  const evalExpr = (expr: Expr): RuntimeVal => {
    switch (expr.kind) {
      case 'NumberLiteral':
        return {
          value: expr.value,
          type: { base: expr.isFloat ? 'double' : 'int', pointerDepth: 0, arrayDims: [] },
        };
      case 'CharLiteral':
        return {
          value: expr.value,
          type: { base: 'char', pointerDepth: 0, arrayDims: [] },
        };
      case 'BoolLiteral':
        return {
          value: expr.value ? 1 : 0,
          type: { base: 'bool', pointerDepth: 0, arrayDims: [] },
        };
      case 'NullLiteral':
        return {
          value: 0,
          type: { base: 'void', pointerDepth: 1, arrayDims: [] },
          pointerStatus: 'null',
        };
      case 'StringLiteral':
        return {
          value: 0x00404000,
          type: { base: 'char', pointerDepth: 1, arrayDims: [] },
          stringLiteral: expr.value,
        };
      case 'Ident': {
        if (expr.name === 'this') {
          const thisVar = lookupVariable('this');
          if (thisVar) {
            return {
              value: thisVar.scalarValue,
              type: thisVar.type,
              pointerStatus: 'valid',
              pointsToId: thisVar.pointsToId,
            };
          }
        }
        const v = lookupVariable(expr.name);
        if (!v) {
          throw new SimRuntimeError(
            `Undefined identifier '${expr.name}'`,
            expr.loc.line,
            `Variable '${expr.name}' has not been declared in this scope.`
          );
        }
        if (v.type.isReference && v.getRefTarget) {
          return {
            value: v.getRefTarget().value,
            type: { ...v.type, isReference: false },
          };
        }
        // Array name decays to pointer to first element
        if (v.isArray) {
          return {
            value: v.addressNum,
            type: { ...v.type, pointerDepth: v.type.pointerDepth + 1, arrayDims: [] },
            pointerStatus: 'valid',
            pointsToId: v.elements?.[0]?.id ?? v.id,
          };
        }
        return {
          value: v.scalarValue,
          type: v.type,
          pointerStatus: v.pointerStatus,
          pointsToId: v.pointsToId,
        };
      }
      case 'Unary': {
        if (expr.op === '&') {
          const lv = resolveLValue(expr.operand);
          const baseT = lv.read().type;
          const prevLevels = baseT.pointerLevels ?? Array.from({ length: baseT.pointerDepth }, () => ({ isConst: false }));
          return {
            value: lv.address,
            type: {
              ...baseT,
              pointerDepth: baseT.pointerDepth + 1,
              pointerLevels: [...prevLevels, { isConst: false }],
              arrayDims: [],
            },
            pointerStatus: 'valid',
            pointsToId: lv.element?.id ?? lv.variable?.id,
          };
        }
        if (expr.op === '*') {
          return resolveLValue(expr).read();
        }
        if (expr.op === '++' || expr.op === '--') {
          const lv = resolveLValue(expr.operand);
          const cur = lv.read();
          const delta = expr.op === '++' ? 1 : -1;
          const stepSize =
            cur.type.pointerDepth > 0
              ? getScalarSize({ ...cur.type, pointerDepth: cur.type.pointerDepth - 1 }, structSizes)
              : 1;
          const nextVal = cur.value + delta * stepSize;
          lv.write(nextVal, cur.type);
          return { ...cur, value: expr.isPostfix ? cur.value : nextVal };
        }
        const val = evalExpr(expr.operand);
        if (expr.op === '-') return { ...val, value: -val.value };
        if (expr.op === '+') return val;
        if (expr.op === '!') return { value: val.value === 0 ? 1 : 0, type: { base: 'bool', pointerDepth: 0, arrayDims: [] } };
        return val;
      }
      case 'Binary': {
        if (expr.op === '&&') {
          const l = evalExpr(expr.left);
          if (!l.value) return { value: 0, type: { base: 'bool', pointerDepth: 0, arrayDims: [] } };
          const r = evalExpr(expr.right);
          return { value: r.value ? 1 : 0, type: { base: 'bool', pointerDepth: 0, arrayDims: [] } };
        }
        if (expr.op === '||') {
          const l = evalExpr(expr.left);
          if (l.value) return { value: 1, type: { base: 'bool', pointerDepth: 0, arrayDims: [] } };
          const r = evalExpr(expr.right);
          return { value: r.value ? 1 : 0, type: { base: 'bool', pointerDepth: 0, arrayDims: [] } };
        }
        const l = evalExpr(expr.left);
        const r = evalExpr(expr.right);

        // Pointer arithmetic: ptr + int or ptr - int
        if (l.type.pointerDepth > 0 && (expr.op === '+' || expr.op === '-')) {
          if (r.type.pointerDepth > 0 && expr.op === '-') {
            const elemSz = getScalarSize({ ...l.type, pointerDepth: l.type.pointerDepth - 1 }, structSizes);
            return { value: Math.trunc((l.value - r.value) / elemSz), type: { base: 'long', pointerDepth: 0, arrayDims: [] } };
          }
          const elemSz = getScalarSize({ ...l.type, pointerDepth: l.type.pointerDepth - 1 }, structSizes);
          const offset = Math.trunc(r.value) * elemSz;
          const newAddr = expr.op === '+' ? l.value + offset : l.value - offset;
          const tgt = findTargetByAddress(newAddr);
          return {
            value: newAddr,
            type: l.type,
            pointerStatus: tgt ? 'valid' : 'invalid',
            pointsToId: tgt?.id,
          };
        }

        const isFloatOp = l.type.base === 'float' || l.type.base === 'double' || r.type.base === 'float' || r.type.base === 'double';
        const resType: TypeSpec = isFloatOp
          ? { base: 'double', pointerDepth: 0, arrayDims: [] }
          : { base: 'int', pointerDepth: 0, arrayDims: [] };

        switch (expr.op) {
          case '+': return { value: l.value + r.value, type: resType };
          case '-': return { value: l.value - r.value, type: resType };
          case '*': return { value: l.value * r.value, type: resType };
          case '/': {
            if (r.value === 0) {
              throw new SimRuntimeError('Division by zero!', expr.loc.line, 'The divisor evaluated to 0.');
            }
            const res = isFloatOp ? l.value / r.value : Math.trunc(l.value / r.value);
            return { value: res, type: resType };
          }
          case '%': {
            if (Math.trunc(r.value) === 0) {
              throw new SimRuntimeError('Modulo by zero!', expr.loc.line, 'The divisor evaluated to 0.');
            }
            return { value: Math.trunc(l.value) % Math.trunc(r.value), type: resType };
          }
          case '==': return { value: l.value === r.value ? 1 : 0, type: { base: 'bool', pointerDepth: 0, arrayDims: [] } };
          case '!=': return { value: l.value !== r.value ? 1 : 0, type: { base: 'bool', pointerDepth: 0, arrayDims: [] } };
          case '<': return { value: l.value < r.value ? 1 : 0, type: { base: 'bool', pointerDepth: 0, arrayDims: [] } };
          case '>': return { value: l.value > r.value ? 1 : 0, type: { base: 'bool', pointerDepth: 0, arrayDims: [] } };
          case '<=': return { value: l.value <= r.value ? 1 : 0, type: { base: 'bool', pointerDepth: 0, arrayDims: [] } };
          case '>=': return { value: l.value >= r.value ? 1 : 0, type: { base: 'bool', pointerDepth: 0, arrayDims: [] } };
          case '<<': return { value: Math.trunc(l.value) << Math.trunc(r.value), type: resType };
          case '>>': return { value: Math.trunc(l.value) >> Math.trunc(r.value), type: resType };
          default: return { value: 0, type: resType };
        }
      }
      case 'Assign': {
        const lv = resolveLValue(expr.target);
        const rVal = evalExpr(expr.value);
        if (expr.op === '=') {
          lv.write(rVal.value, rVal.type, rVal.pointerStatus, rVal.pointsToId);
          return rVal;
        }
        const cur = lv.read();
        let next = cur.value;
        if (expr.op === '+=') next = cur.value + rVal.value;
        else if (expr.op === '-=') next = cur.value - rVal.value;
        else if (expr.op === '*=') next = cur.value * rVal.value;
        else if (expr.op === '/=') next = cur.value / (rVal.value || 1);
        else if (expr.op === '%=') next = Math.trunc(cur.value) % (Math.trunc(rVal.value) || 1);
        lv.write(next, cur.type);
        return { ...cur, value: next };
      }
      case 'Subscript':
      case 'Member':
        return resolveLValue(expr).read();
      case 'Cast': {
        const inner = evalExpr(expr.expr);
        if (expr.targetType.pointerDepth > 0 && structs.has(expr.targetType.base)) {
          const found = findTargetByAddress(inner.value);
          if (found) {
            promoteHeapBlockToStruct(found.varRef, expr.targetType.base);
          }
        }
        if (expr.targetType.pointerDepth > 0 && !structs.has(expr.targetType.base)) {
          const found = findTargetByAddress(inner.value);
          if (found && found.varRef.region === 'heap' && !found.varRef.isStruct) {
            const elemType: TypeSpec = {
              ...expr.targetType,
              pointerDepth: expr.targetType.pointerDepth - 1,
              arrayDims: [],
            };
            const elemSz = Math.max(1, getScalarSize(elemType, structSizes));
            if (found.varRef.size > elemSz && found.varRef.size % elemSz === 0) {
              const count = found.varRef.size / elemSz;
              found.varRef.isArray = true;
              found.varRef.type = { ...elemType, arrayDims: [count] };
              found.varRef.elements = Array.from({ length: count }, (_, idx) => ({
                id: `${found.varRef.id}:el:${idx}`,
                index: idx,
                label: `[${idx}]`,
                type: elemType,
                addressNum: found.varRef.addressNum + idx * elemSz,
                size: elemSz,
                status: 'allocated',
                scalarValue: 0,
                initialized: found.varRef.initialized,
              }));
            } else if (found.varRef.size === elemSz) {
              found.varRef.isArray = false;
              found.varRef.type = elemType;
              found.varRef.elements = undefined;
            }
          }
        }
        if (expr.targetType.base === 'int' && expr.targetType.pointerDepth === 0) {
          return { ...inner, value: Math.trunc(inner.value), type: expr.targetType };
        }
        return { ...inner, type: expr.targetType };
      }
      case 'Sizeof': {
        if (expr.targetType) {
          return {
            value: getTypeSize(expr.targetType, structSizes),
            type: { base: 'long', pointerDepth: 0, arrayDims: [] },
          };
        }
        if (expr.expr?.kind === 'Ident') {
          const v = lookupVariable(expr.expr.name);
          if (v) {
            return {
              value: v.size,
              type: { base: 'long', pointerDepth: 0, arrayDims: [] },
            };
          }
        }
        return { value: 4, type: { base: 'long', pointerDepth: 0, arrayDims: [] } };
      }
      case 'New': {
        const count = expr.arraySize ? Math.max(1, Math.trunc(evalExpr(expr.arraySize).value)) : 1;
        const tSpec: TypeSpec = expr.arraySize
          ? { ...expr.targetType, arrayDims: [count] }
          : expr.targetType;
        const sz = getTypeSize(tSpec, structSizes);
        const addr = nextHeapAddr;
        nextHeapAddr += Math.max(sz, 8);
        heapCounter++;
        const id = `heap:${heapCounter}:${addr.toString(16)}`;
        const isStruct = structs.has(expr.targetType.base);

        const elements: LiveArrayElement[] | undefined = expr.arraySize
          ? Array.from({ length: count }, (_, idx) => {
              const eSz = getScalarSize(expr.targetType, structSizes);
              return {
                id: `${id}:el:${idx}`,
                index: idx,
                label: `[${idx}]`,
                type: expr.targetType,
                addressNum: addr + idx * eSz,
                size: eSz,
                status: 'allocated',
                scalarValue: 0,
                initialized: false,
              };
            })
          : isStruct
            ? structs.get(expr.targetType.base)!.fields.map((f, fIdx) => ({
                id: `${id}:field:${f.name}`,
                index: f.name,
                label: f.name,
                type: f.type,
                addressNum: addr + fIdx * 4,
                size: getTypeSize(f.type, structSizes),
                status: 'allocated',
                scalarValue: 0,
                initialized: false,
              }))
            : undefined;

        const heapVar: LiveVariable = {
          id,
          name: `heap_${heapCounter} (${formatTypeName(tSpec)})`,
          type: tSpec,
          region: 'heap',
          addressNum: addr,
          size: sz,
          status: 'allocated',
          initialized: false,
          scalarValue: 0,
          isArray: Boolean(expr.arraySize),
          isStruct,
          elements,
        };
        if (!isStruct && !expr.arraySize && expr.constructorArgs && expr.constructorArgs.length > 0) {
          heapVar.scalarValue = evalExpr(expr.constructorArgs[0]).value;
          heapVar.initialized = true;
        }
        heapBlocks.set(id, heapVar);
        freedHeapAddrs.delete(addr);

        if (isStruct && !expr.arraySize) {
          const sDecl = structs.get(expr.targetType.base)!;
          const ctor = sDecl.methods.find((m) => m.isConstructor);
          if (ctor) {
            const argVals = (expr.constructorArgs ?? []).map((a) => evalExpr(a));
            runMethod(sDecl, ctor, heapVar, argVals, expr.loc.line);
          }
        }

        return {
          value: addr,
          type: { ...expr.targetType, pointerDepth: expr.targetType.pointerDepth + 1, arrayDims: [] },
          pointerStatus: 'valid',
          pointsToId: id,
        };
      }
      case 'Delete': {
        const ptrVal = evalExpr(expr.target);
        if (ptrVal.value === 0) return { value: 0, type: { base: 'void', pointerDepth: 0, arrayDims: [] } };
        if (freedHeapAddrs.has(ptrVal.value)) {
          throw new SimRuntimeError(
            `Double delete detected at ${formatAddress(ptrVal.value)}!`,
            expr.loc.line,
            'This heap block was already deleted. Never delete the same pointer twice.'
          );
        }
        const target = findTargetByAddress(ptrVal.value);
        if (!target || target.varRef.region !== 'heap') {
          throw new SimRuntimeError(
            `Invalid delete on non-heap address ${formatAddress(ptrVal.value)}`,
            expr.loc.line,
            'Only memory allocated with new / new[] can be released with delete / delete[].'
          );
        }
        target.varRef.status = 'released';
        target.varRef.elements?.forEach((e) => (e.status = 'released'));
        freedHeapAddrs.add(ptrVal.value);
        return { value: 0, type: { base: 'void', pointerDepth: 0, arrayDims: [] } };
      }
      case 'Call': {
        if (expr.callee.startsWith('__method__:')) {
          const [, kind, methodName] = expr.callee.split(':');
          const objExpr = expr.args[0];
          const methodArgs = expr.args.slice(1).map((a) => evalExpr(a));
          let objVar: LiveVariable | undefined;
          if (kind === 'arrow') {
            const ptrV = evalExpr(objExpr);
            objVar = findTargetByAddress(ptrV.value)?.varRef;
          } else if (objExpr.kind === 'Ident') {
            objVar = lookupVariable(objExpr.name);
          }
          if (!objVar) {
            throw new SimRuntimeError(`Cannot call method '${methodName}'`, expr.loc.line, 'Target object not found.');
          }
          const sDecl = structs.get(objVar.type.base);
          const method = sDecl?.methods.find((m) => m.name === methodName);
          if (!sDecl || !method) {
            throw new SimRuntimeError(`Method '${methodName}' not found.`, expr.loc.line, 'Check method name.');
          }
          const ret = runMethod(sDecl, method, objVar, methodArgs, expr.loc.line);
          return ret ?? { value: 0, type: method.returnType };
        }

        if (expr.callee === 'malloc' || expr.callee === 'calloc') {
          const arg0 = expr.args[0] ? Math.trunc(evalExpr(expr.args[0]).value) : 4;
          const arg1 = expr.callee === 'calloc' && expr.args[1] ? Math.trunc(evalExpr(expr.args[1]).value) : 1;
          const reqBytes = Math.max(1, arg0 * arg1);
          const inferredType: TypeSpec =
            reqBytes === 1
              ? { base: 'char', pointerDepth: 0, arrayDims: [] }
              : reqBytes === 8
                ? { base: 'double', pointerDepth: 0, arrayDims: [] }
                : reqBytes > 4 && reqBytes % 4 === 0
                  ? { base: 'int', pointerDepth: 0, arrayDims: [reqBytes / 4] }
                  : { base: 'int', pointerDepth: 0, arrayDims: [] };
          const addr = nextHeapAddr;
          nextHeapAddr += Math.max(reqBytes, 8);
          heapCounter++;
          const id = `heap:${heapCounter}:${addr.toString(16)}`;
          const isArr = inferredType.arrayDims.length > 0;
          const elements: LiveArrayElement[] | undefined = isArr
            ? Array.from({ length: inferredType.arrayDims[0] }, (_, idx) => ({
                id: `${id}:el:${idx}`,
                index: idx,
                label: `[${idx}]`,
                type: { base: 'int', pointerDepth: 0, arrayDims: [] },
                addressNum: addr + idx * 4,
                size: 4,
                status: 'allocated',
                scalarValue: 0,
                initialized: expr.callee === 'calloc',
              }))
            : undefined;

          const heapVar: LiveVariable = {
            id,
            name: `heap_${heapCounter} (${reqBytes}B)`,
            type: inferredType,
            region: 'heap',
            addressNum: addr,
            size: reqBytes,
            status: 'allocated',
            initialized: expr.callee === 'calloc',
            scalarValue: 0,
            isArray: isArr,
            elements,
            note: `Allocated by ${expr.callee}(${reqBytes})`,
          };
          heapBlocks.set(id, heapVar);
          freedHeapAddrs.delete(addr);
          return {
            value: addr,
            type: { base: 'void', pointerDepth: 1, arrayDims: [] },
            pointerStatus: 'valid',
            pointsToId: id,
          };
        }

        if (expr.callee === 'free') {
          const ptrVal = expr.args[0] ? evalExpr(expr.args[0]) : { value: 0, type: { base: 'void', pointerDepth: 1, arrayDims: [] } };
          if (ptrVal.value === 0) {
            return { value: 0, type: { base: 'void', pointerDepth: 0, arrayDims: [] } };
          }
          if (freedHeapAddrs.has(ptrVal.value)) {
            throw new SimRuntimeError(
              `Double free detected on ${formatAddress(ptrVal.value)}!`,
              expr.loc.line,
              'Calling free() twice on the same heap address corrupts the allocator.'
            );
          }
          const target = findTargetByAddress(ptrVal.value);
          if (!target || target.varRef.region !== 'heap') {
            throw new SimRuntimeError(
              `Invalid free() on ${formatAddress(ptrVal.value)}`,
              expr.loc.line,
              'free() can only be called on addresses returned by malloc() or calloc().'
            );
          }
          target.varRef.status = 'released';
          target.varRef.elements?.forEach((e) => (e.status = 'released'));
          freedHeapAddrs.add(ptrVal.value);
          return { value: 0, type: { base: 'void', pointerDepth: 0, arrayDims: [] } };
        }

        if (expr.callee === 'realloc') {
          const ptrVal = expr.args[0] ? evalExpr(expr.args[0]) : { value: 0, type: { base: 'void', pointerDepth: 1, arrayDims: [] } };
          const newBytes = expr.args[1] ? Math.max(1, Math.trunc(evalExpr(expr.args[1]).value)) : 4;
          const oldTarget = ptrVal.value !== 0 ? findTargetByAddress(ptrVal.value) : undefined;
          const newAddr = nextHeapAddr;
          nextHeapAddr += Math.max(newBytes, 8);
          heapCounter++;
          const newId = `heap:${heapCounter}:${newAddr.toString(16)}`;

          const elemSz = 4;
          const isArr = newBytes >= 8 && newBytes % elemSz === 0;
          const count = isArr ? newBytes / elemSz : 1;
          const oldElements = oldTarget?.varRef.elements ?? [];
          const elements: LiveArrayElement[] | undefined = isArr
            ? Array.from({ length: count }, (_, idx) => {
                const prev = oldElements[idx];
                const prevScalar = idx === 0 && !oldTarget?.varRef.isArray && oldTarget?.varRef.initialized
                  ? oldTarget.varRef.scalarValue
                  : prev?.scalarValue ?? 0;
                const prevInit = idx === 0 && !oldTarget?.varRef.isArray
                  ? Boolean(oldTarget?.varRef.initialized)
                  : Boolean(prev?.initialized);
                return {
                  id: `${newId}:el:${idx}`,
                  index: idx,
                  label: `[${idx}]`,
                  type: { base: 'int', pointerDepth: 0, arrayDims: [] },
                  addressNum: newAddr + idx * elemSz,
                  size: elemSz,
                  status: 'allocated',
                  scalarValue: prevScalar,
                  initialized: prevInit,
                };
              })
            : undefined;

          const newHeap: LiveVariable = {
            id: newId,
            name: `heap_${heapCounter} (${newBytes}B)`,
            type: isArr
              ? { base: 'int', pointerDepth: 0, arrayDims: [count] }
              : { base: 'int', pointerDepth: 0, arrayDims: [] },
            region: 'heap',
            addressNum: newAddr,
            size: newBytes,
            status: 'allocated',
            initialized: Boolean(oldTarget?.varRef.initialized),
            scalarValue: oldTarget?.varRef.scalarValue ?? 0,
            isArray: isArr,
            elements,
            note: `Reallocated to ${newBytes}B`,
          };
          heapBlocks.set(newId, newHeap);
          if (oldTarget && oldTarget.varRef.region === 'heap') {
            oldTarget.varRef.status = 'released';
            oldTarget.varRef.elements?.forEach((e) => (e.status = 'released'));
            freedHeapAddrs.add(ptrVal.value);
          }
          return {
            value: newAddr,
            type: { base: 'void', pointerDepth: 1, arrayDims: [] },
            pointerStatus: 'valid',
            pointsToId: newId,
          };
        }

        if (expr.callee === 'printf') {
          const fmtNode = expr.args[0];
          const fmt = fmtNode?.kind === 'StringLiteral' ? fmtNode.value : '';
          const rest = expr.args.slice(1).map((a) => evalExpr(a));
          consoleOutput += formatPrintf(fmt, rest);
          return { value: 0, type: { base: 'int', pointerDepth: 0, arrayDims: [] } };
        }

        if (expr.callee === 'puts') {
          const arg = expr.args[0];
          if (arg?.kind === 'StringLiteral') {
            consoleOutput += arg.value + '\n';
          }
          return { value: 0, type: { base: 'int', pointerDepth: 0, arrayDims: [] } };
        }

        const fn = functions.get(expr.callee);
        if (!fn) {
          throw new SimRuntimeError(
            `Unknown function '${expr.callee}()'`,
            expr.loc.line,
            `Function '${expr.callee}' is not defined in this file or built-in subset. Try Real Compiler Mode (GCC/GDB) for full standard library support.`
          );
        }

        const argVals = expr.args.map((a) => evalExpr(a));
        const argLValues: (LValue | undefined)[] = expr.args.map((a) => {
          try {
            if (a.kind === 'Ident' || a.kind === 'Subscript' || a.kind === 'Member' || (a.kind === 'Unary' && a.op === '*')) {
              return resolveLValue(a);
            }
          } catch {
            // ignore non-lvalues
          }
          return undefined;
        });
        const ret = runFunction(fn, argVals, expr.loc.line, argLValues);
        return ret ?? { value: 0, type: fn.returnType };
      }
      case 'CoutChain': {
        for (const item of expr.items) {
          if (item.kind === 'Ident' && (item.name === 'endl' || item.name === 'std::endl')) {
            consoleOutput += '\n';
          } else if (item.kind === 'StringLiteral') {
            consoleOutput += item.value;
          } else {
            const v = evalExpr(item);
            if (v.type.base === 'char' && v.type.pointerDepth === 0) {
              consoleOutput += String.fromCharCode(v.value);
            } else if (v.type.pointerDepth > 0) {
              consoleOutput += v.value === 0 ? '0' : formatAddress(v.value);
            } else {
              consoleOutput += String(v.value);
            }
          }
        }
        return { value: 0, type: { base: 'void', pointerDepth: 0, arrayDims: [] } };
      }
      default:
        throw new SimRuntimeError(
          `Unsupported expression '${expr.kind}' in simulator`,
          expr.loc.line,
          'Switch to Real Compiler Mode (GCC/GDB) if you need full C/C++ expressions.'
        );
    }
  };

  const describeAssign = (expr: Expr): { beginner: string; advanced: string } => {
    if (expr.kind === 'Assign') {
      if (expr.target.kind === 'Unary' && expr.target.op === '*' && expr.target.operand.kind === 'Ident') {
        const pName = expr.target.operand.name;
        return {
          beginner: `Follows pointer '${pName}' to the memory address it holds, and writes the new value directly into that target location.`,
          advanced: `Indirect store through pointer '${pName}': loads address from '${pName}' into a register, then writes to [rax].`,
        };
      }
      if (expr.target.kind === 'Subscript' && expr.target.object.kind === 'Ident') {
        return {
          beginner: `Updates a single element inside array '${expr.target.object.name}' using its contiguous byte offset (base + index × element_size).`,
          advanced: `Indexed array store into '${expr.target.object.name}' via scaled base-index addressing.`,
        };
      }
      if (expr.target.kind === 'Ident') {
        const targetVar = lookupVariable(expr.target.name);
        if (targetVar?.type.isReference && targetVar.referenceTargetName) {
          return {
            beginner: `Updates reference '${expr.target.name}', which directly changes '${targetVar.referenceTargetName}' in the caller's memory!`,
            advanced: `Writes through reference alias '${expr.target.name}' directly to '${targetVar.referenceTargetName}' at ${formatAddress(targetVar.scalarValue)}.`,
          };
        }
        return {
          beginner: `Reads the right-hand side result and updates the value stored in '${expr.target.name}'.`,
          advanced: `Evaluates RHS expression and writes the result back to '${expr.target.name}' in memory.`,
        };
      }
    }
    if (expr.kind === 'Call') {
      if (expr.callee === 'free') {
        return {
          beginner: `Calls free() to release the Heap memory block back to the system. Any pointer still holding this old address becomes a dangling pointer!`,
          advanced: `Invokes free() via RDI; heap chunk is deallocated and flagged as released.`,
        };
      }
      if (expr.callee === 'printf' || expr.callee === 'puts') {
        return {
          beginner: `Prints formatted text to the Console output.`,
          advanced: `Invokes standard library output (${expr.callee}) to append bytes to stdout.`,
        };
      }
    }
    if (expr.kind === 'CoutChain') {
      return {
        beginner: `Sends values to std::cout to display them in the Console.`,
        advanced: `Streams formatted values to stdout via C++ std::ostream::operator<<.`,
      };
    }
    if (expr.kind === 'Delete') {
      return {
        beginner: `Calls delete to release the heap-allocated C++ object.`,
        advanced: `Invokes C++ operator delete to free heap memory.`,
      };
    }
    return {
      beginner: `Executes the statement and updates program state.`,
      advanced: `Evaluates expression statement at line ${expr.loc.line}.`,
    };
  };

  const execStmt = (stmt: Stmt): void => {
    const currentFrame = frames[frames.length - 1];
    if (currentFrame) currentFrame.line = stmt.loc.line;

    switch (stmt.kind) {
      case 'EmptyStmt':
        return;
      case 'BlockStmt': {
        for (const s of stmt.statements) {
          execStmt(s);
        }
        return;
      }
      case 'VarDeclStmt': {
        resetTransientStatuses();
        if (stmt.type.storageClass === 'static' && currentFrame) {
          const staticKey = `${currentFrame.functionName}::${stmt.name}`;
          const existing = staticLocals.get(staticKey);
          if (existing) {
            recordStep(
              stmt.loc.line,
              `Static variable '${stmt.name}' was already created on an earlier call and keeps its saved value (${formatScalarValue(existing.scalarValue, existing.type)}).`,
              `Static local '${stmt.name}' retains persistent storage at ${formatAddress(existing.addressNum)} across calls.`
            );
            return;
          }
          const region = stmt.init ? 'data' : 'bss';
          const sv = allocateVariable(
            stmt.name,
            stmt.type,
            region,
            undefined,
            stmt.init,
            stmt.constructorArgs,
            stmt.loc.line
          );
          staticLocals.set(staticKey, sv);
          globals.set(`static:${staticKey}`, sv);
          const typeStr = formatTypeName(sv.type);
          recordStep(
            stmt.loc.line,
            `Creates static variable '${sv.name}' (${typeStr}) in permanent Global/Static storage with value ${formatScalarValue(sv.scalarValue, sv.type)}. It will survive even after ${currentFrame.functionName}() returns!`,
            `Static local allocation for '${sv.name}' in ${region === 'data' ? '.data' : '.bss'} at ${formatAddress(sv.addressNum)}.`
          );
          return;
        }

        const v = allocateVariable(
          stmt.name,
          stmt.type,
          'stack',
          currentFrame?.frameId,
          stmt.init,
          stmt.constructorArgs,
          stmt.loc.line
        );
        currentFrame?.locals.set(stmt.name, v);
        const typeStr = formatTypeName(v.type);
        const bText = v.isArray
          ? `Reserves ${v.elements?.length ?? 1} side-by-side slots on the Stack for array '${v.name}' (${v.size} bytes total).`
          : v.type.pointerDepth > 0
            ? v.initialized
              ? v.scalarValue === 0
                ? `Creates pointer '${v.name}' on the Stack and sets it to NULL (not pointing anywhere).`
                : freedHeapAddrs.has(v.scalarValue)
                  ? `Creates pointer '${v.name}' on the Stack pointing to a freed block.`
                  : (() => {
                      const tgt = findTargetByAddress(v.scalarValue);
                      return tgt
                        ? `Creates pointer '${v.name}' on the Stack and stores the location of '${tgt.varRef.name}' (${tgt.varRef.region}).`
                        : `Creates pointer '${v.name}' on the Stack.`;
                    })()
              : `Creates pointer '${v.name}' on the Stack without assigning a target yet.`
            : `Creates '${v.name}' (${typeStr}, ${v.size} byte${v.size > 1 ? 's' : ''}) on the Stack${v.initialized ? ` and stores ${formatScalarValue(v.scalarValue, v.type)} inside it.` : ' (waiting for a value).'}`;
        const aText = `Stack allocation for '${v.name}' (${typeStr}, ${v.size}B) at simulated ${formatAddress(v.addressNum)}.`;
        recordStep(stmt.loc.line, bText, aText);
        return;
      }
      case 'ExprStmt': {
        resetTransientStatuses();
        evalExpr(stmt.expr);
        const desc = describeAssign(stmt.expr);
        recordStep(stmt.loc.line, desc.beginner, desc.advanced);
        return;
      }
      case 'IfStmt': {
        resetTransientStatuses();
        const cond = evalExpr(stmt.condition);
        const truthy = cond.value !== 0;
        recordStep(
          stmt.loc.line,
          `Evaluates the if-condition: it is ${truthy ? 'TRUE (non-zero), so execution enters the if-block' : 'FALSE (0), so the if-block is skipped'}.`,
          `Condition evaluated to ${cond.value}; branch ${truthy ? 'taken' : 'not taken'}.`
        );
        if (truthy) {
          execStmt(stmt.thenBranch);
        } else if (stmt.elseBranch) {
          execStmt(stmt.elseBranch);
        }
        return;
      }
      case 'WhileStmt': {
        while (true) {
          resetTransientStatuses();
          const cond = evalExpr(stmt.condition);
          const truthy = cond.value !== 0;
          recordStep(
            stmt.loc.line,
            `Checks while-loop condition: ${truthy ? 'TRUE — entering loop iteration.' : 'FALSE — exiting loop.'}`,
            `While condition = ${cond.value} (${truthy ? 'continue' : 'exit'}).`
          );
          if (!truthy) break;
          try {
            execStmt(stmt.body);
          } catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) continue;
            throw sig;
          }
        }
        return;
      }
      case 'DoWhileStmt': {
        do {
          try {
            execStmt(stmt.body);
          } catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) {
              // proceed to condition
            } else {
              throw sig;
            }
          }
          resetTransientStatuses();
          const cond = evalExpr(stmt.condition);
          const truthy = cond.value !== 0;
          recordStep(
            stmt.loc.line,
            `Checks do-while condition: ${truthy ? 'TRUE — repeating loop.' : 'FALSE — exiting loop.'}`,
            `Do-while condition = ${cond.value}.`
          );
          if (!truthy) break;
        } while (true);
        return;
      }
      case 'ForStmt': {
        if (stmt.init) execStmt(stmt.init);
        while (true) {
          if (stmt.condition) {
            resetTransientStatuses();
            const cond = evalExpr(stmt.condition);
            const truthy = cond.value !== 0;
            recordStep(
              stmt.loc.line,
              `Checks for-loop condition: ${truthy ? 'TRUE — running loop body.' : 'FALSE — loop finished.'}`,
              `For condition evaluated to ${cond.value}.`
            );
            if (!truthy) break;
          }
          try {
            execStmt(stmt.body);
          } catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (!(sig instanceof ContinueSignal)) throw sig;
          }
          if (stmt.update) {
            resetTransientStatuses();
            evalExpr(stmt.update);
            recordStep(
              stmt.loc.line,
              `Executes the for-loop update expression before the next check.`,
              `For-loop update expression executed.`
            );
          }
        }
        return;
      }
      case 'ReturnStmt': {
        resetTransientStatuses();
        const retVal = stmt.value ? evalExpr(stmt.value) : undefined;
        if (currentFrame) {
          currentFrame.returnValue = retVal
            ? formatScalarValue(retVal.value, retVal.type, retVal.pointerStatus)
            : 'void';
          currentFrame.status = 'returning';
          // Mark frame locals as released (red) for this return snapshot!
          for (const l of currentFrame.locals.values()) {
            l.status = 'released';
            l.elements?.forEach((e) => (e.status = 'released'));
          }
        }
        recordStep(
          stmt.loc.line,
          `Returns ${retVal ? formatScalarValue(retVal.value, retVal.type) + ' ' : ''}from ${currentFrame?.functionName ?? ''}(). Its stack frame and local variables go out of scope and are released.`,
          `Epilogue of ${currentFrame?.functionName ?? ''}(): return value placed in RAX/EAX; stack frame popped.`
        );
        throw new ReturnSignal(retVal);
      }
      case 'BreakStmt':
        throw new BreakSignal();
      case 'ContinueStmt':
        throw new ContinueSignal();
    }
  };

  const runMethod = (
    sDecl: StructDecl,
    method: StructDecl['methods'][0],
    objVar: LiveVariable,
    argVals: RuntimeVal[],
    callLine: number
  ): RuntimeVal | undefined => {
    const savedStack = stackCursor;
    frameCounter++;
    const frameId = `frame-${frameCounter}-${sDecl.name}::${method.name}`;
    const rbp = stackCursor;
    stackCursor -= 16;

    const frame: FrameState = {
      frameId,
      functionName: `${sDecl.name}::${method.name}`,
      line: method.loc.line,
      rbpAddress: rbp,
      returnAddress: 0x00401000 + callLine * 4,
      locals: new Map(),
      parameters: [],
      status: 'active',
      destructors: [],
    };

    // Provide `this` pointer & direct field proxies inside method scope
    const thisPtr: LiveVariable = {
      id: `${frameId}:this`,
      name: 'this',
      type: { base: sDecl.name, pointerDepth: 1, arrayDims: [], isClass: true },
      region: 'stack',
      frameId,
      addressNum: stackCursor - 8,
      size: 8,
      status: 'allocated',
      initialized: true,
      scalarValue: objVar.addressNum,
      pointerStatus: 'valid',
      pointsToId: objVar.id,
    };
    stackCursor -= 8;
    frame.locals.set('this', thisPtr);

    // Expose object fields directly as references during method execution
    for (const fEl of objVar.elements ?? []) {
      const proxy: LiveVariable = {
        id: fEl.id,
        name: fEl.label,
        type: fEl.type,
        region: objVar.region,
        frameId,
        addressNum: fEl.addressNum,
        size: fEl.size,
        status: 'normal',
        initialized: fEl.initialized,
        scalarValue: fEl.scalarValue,
        pointerStatus: fEl.pointerStatus,
        pointsToId: fEl.pointsToId,
      };
      // Sync helper when proxy mutates
      frame.locals.set(fEl.label, proxy);
    }

    method.params.forEach((p, idx) => {
      const arg = argVals[idx];
      const pVar = allocateVariable(p.name, p.type, 'stack', frameId, undefined, undefined, method.loc.line);
      if (arg) {
        pVar.scalarValue = arg.value;
        pVar.initialized = true;
      }
      frame.locals.set(p.name, pVar);
      frame.parameters.push({
        name: p.name,
        type: formatTypeName(p.type),
        value: formatScalarValue(pVar.scalarValue, pVar.type),
      });
    });

    frames.push(frame);
    resetTransientStatuses();
    recordStep(
      method.loc.line,
      `Calls C++ ${method.isConstructor ? 'constructor' : method.isDestructor ? 'destructor' : 'method'} ${sDecl.name}::${method.name}() on object '${objVar.name}'.`,
      `Entering ${sDecl.name}::${method.name}() with 'this' = ${formatAddress(objVar.addressNum)}.`
    );

    let result: RuntimeVal | undefined;
    try {
      execStmt(method.body);
    } catch (sig) {
      if (sig instanceof ReturnSignal) {
        result = sig.value;
      } else {
        frames.pop();
        stackCursor = savedStack;
        throw sig;
      }
    }

    // Sync any field proxies back into objVar.elements
    for (const fEl of objVar.elements ?? []) {
      const proxy = frame.locals.get(fEl.label);
      if (proxy) {
        fEl.scalarValue = proxy.scalarValue;
        fEl.initialized = proxy.initialized;
        if (proxy.status === 'modified') {
          fEl.status = 'modified';
          objVar.status = 'modified';
        }
      }
    }

    frames.pop();
    stackCursor = savedStack;
    return result;
  };

  const runFunction = (
    fn: FunctionDecl,
    argVals: RuntimeVal[],
    callLine: number,
    argLValues: (LValue | undefined)[] = []
  ): RuntimeVal | undefined => {
    const fnTextAddr = fnStartAddresses.get(fn.name) ?? 0x00401000;
    const fnCodeNum = fnOrderIndex.get(fn.name) ?? 1;

    // Describe parameter passing modes for caller handoff
    const paramModeHints = fn.params.map((p, idx) => {
      if (p.type.isReference) {
        const targetName = argLValues[idx]?.targetName ?? 'argument';
        return `${p.name} by reference (alias → ${targetName})`;
      }
      if (p.type.pointerDepth > 0) {
        return `${p.name} by pointer (passes memory address)`;
      }
      return `${p.name} by value (passes a copy)`;
    });

    // Show the call handoff on the caller's line before jumping to the callee's starting address
    if (frames.length > 0) {
      const caller = frames[frames.length - 1];
      caller.line = callLine;
      resetTransientStatuses();
      const paramSummary =
        paramModeHints.length > 0 ? ` Passing ${paramModeHints.join(', ')}.` : '';
      recordStep(
        callLine,
        `${caller.functionName}() calls ${fn.name}().${paramSummary} Execution will now jump to ${fn.name}()'s starting location (Code #${fnCodeNum}).`,
        `CALL ${fn.name}() at line ${callLine}: saves return address ${formatAddress(0x00401000 + callLine * 4)} and jumps RIP to ${fn.name}() entry (${formatAddress(fnTextAddr)}).`
      );
    }

    const savedStack = stackCursor;
    frameCounter++;
    const frameId = `frame-${frameCounter}-${fn.name}`;
    const rbp = stackCursor;
    stackCursor -= 16;

    const frame: FrameState = {
      frameId,
      functionName: fn.name,
      line: fn.loc.line,
      rbpAddress: rbp,
      returnAddress: 0x00401000 + callLine * 4,
      locals: new Map(),
      parameters: [],
      status: 'active',
      destructors: [],
    };

    const entryModeNotes: string[] = [];
    fn.params.forEach((p, idx) => {
      const arg = argVals[idx];
      const argLv = argLValues[idx];

      if (p.type.isReference) {
        stackCursor -= 8;
        const addr = stackCursor;
        const targetId = argLv?.element?.id ?? argLv?.variable?.id;
        const targetName = argLv?.targetName ?? 'temp';
        const refAddr = argLv?.address ?? 0;
        const refVar: LiveVariable = {
          id: `stack:${frameId}:${p.name}:${addr.toString(16)}`,
          name: p.name,
          type: p.type,
          region: 'stack',
          frameId,
          addressNum: addr,
          size: 8,
          status: 'allocated',
          initialized: true,
          declLine: fn.loc.line,
          scalarValue: refAddr,
          passingMode: 'reference',
          referenceTargetId: targetId,
          referenceTargetName: targetName,
          pointsToId: targetId,
          pointerStatus: 'valid',
          getRefTarget: () => {
            if (argLv) {
              const rv = argLv.read();
              return {
                value: rv.value,
                address: argLv.address,
                initialized: true,
                displayValue: `${formatScalarValue(rv.value, rv.type, rv.pointerStatus)} (alias → ${targetName})`,
              };
            }
            const fallbackVal = arg?.value ?? 0;
            return {
              value: fallbackVal,
              address: addr,
              initialized: true,
              displayValue: String(fallbackVal),
            };
          },
          writeRefTarget: (val: number) => {
            if (argLv) {
              argLv.write(val);
            }
          },
        };
        frame.locals.set(p.name, refVar);
        const disp = refVar.getRefTarget!().displayValue;
        frame.parameters.push({
          name: p.name,
          type: formatTypeName(p.type),
          value: disp,
          passingMode: 'reference',
        });
        entryModeNotes.push(
          `${p.name} (&) is bound directly to '${targetName}' (changes to ${p.name} modify '${targetName}')`
        );
        return;
      }

      const pVar = allocateVariable(p.name, p.type, 'stack', frameId, undefined, undefined, fn.loc.line);
      const mode: 'value' | 'pointer' = p.type.pointerDepth > 0 ? 'pointer' : 'value';
      pVar.passingMode = mode;
      if (arg) {
        pVar.scalarValue = arg.value;
        pVar.initialized = true;
        if (p.type.pointerDepth > 0) {
          pVar.pointerStatus = arg.value === 0 ? 'null' : arg.pointerStatus ?? 'valid';
          pVar.pointsToId = arg.pointsToId;
        }
      }
      frame.locals.set(p.name, pVar);
      frame.parameters.push({
        name: p.name,
        type: formatTypeName(p.type),
        value: formatScalarValue(pVar.scalarValue, pVar.type, pVar.pointerStatus),
        passingMode: mode,
      });
      if (mode === 'pointer') {
        entryModeNotes.push(
          `${p.name} (*) received an address from the caller (modifying *${p.name} changes the caller's variable)`
        );
      } else {
        entryModeNotes.push(
          `${p.name} is a pass-by-value copy (modifying ${p.name} does NOT affect the caller)`
        );
      }
    });

    frames.push(frame);
    resetTransientStatuses();
    recordStep(
      fn.loc.line,
      `Entered ${fn.name}() with a new Stack frame.${entryModeNotes.length > 0 ? ' ' + entryModeNotes.join('; ') + '.' : ''}`,
      `Prologue of ${fn.name}() at ${formatAddress(fnTextAddr)}: sets up Stack frame (RBP=${formatAddress(rbp)}).`
    );

    let result: RuntimeVal | undefined;
    try {
      execStmt(fn.body);
      // Run destructors in reverse order
      for (let i = frame.destructors.length - 1; i >= 0; i--) {
        const d = frame.destructors[i];
        const dtor = d.structDecl.methods.find((m) => m.isDestructor);
        if (dtor) runMethod(d.structDecl, dtor, d.varRef, [], fn.loc.line);
      }
      // Implicit return at end of function
      resetTransientStatuses();
      for (const l of frame.locals.values()) {
        l.status = 'released';
        l.elements?.forEach((e) => (e.status = 'released'));
      }
      frame.status = 'returning';
      recordStep(
        fn.loc.line,
        `Function ${fn.name}() finishes and its stack frame is removed.`,
        `Implicit return from ${fn.name}(); stack frame popped.`
      );
    } catch (sig) {
      if (sig instanceof ReturnSignal) {
        // Run destructors before popping
        for (let i = frame.destructors.length - 1; i >= 0; i--) {
          const d = frame.destructors[i];
          const dtor = d.structDecl.methods.find((m) => m.isDestructor);
          if (dtor) runMethod(d.structDecl, dtor, d.varRef, [], fn.loc.line);
        }
        result = sig.value;
      } else {
        frames.pop();
        stackCursor = savedStack;
        throw sig;
      }
    }

    // Keep released locals for 1 more step if caller assigns return value, otherwise clean up
    transientReleased = Array.from(frame.locals.values()).map((l) => ({ ...l, status: 'released' }));
    frames.pop();
    stackCursor = savedStack;
    return result;
  };

  try {
    // 1. Initialize global variables (.data / .bss)
    for (const gDecl of globalDecls) {
      resetTransientStatuses();
      const region = gDecl.init ? 'data' : 'bss';
      const gVar = allocateVariable(gDecl.name, gDecl.type, region, undefined, gDecl.init, gDecl.constructorArgs, gDecl.loc.line);
      globals.set(gDecl.name, gVar);
      recordStep(
        gDecl.loc.line,
        `Allocates global variable '${gVar.name}' in the ${region === 'data' ? 'Initialized Data (.data)' : 'Uninitialized Data (.bss)'} segment before main() starts.`,
        `Static storage duration in ${region === 'data' ? '.data' : '.bss'} at ${formatAddress(gVar.addressNum)}.`
      );
    }

    // 2. Execute main()
    runFunction(mainFn, [], mainFn.loc.line);

    // 3. Post-return step: clear main()'s released stack frame so the entire Stack is empty
    resetTransientStatuses();
    const mainClosingLine = findFunctionClosingLine(source, mainFn.loc.line);
    recordStep(
      mainClosingLine,
      'main() has finished returning. Its entire Stack frame is cleared and the Call Stack is now empty.',
      'Stack frame tear-down complete: RSP restored past main(), 0 active Stack frames remaining.'
    );
  } catch (e) {
    if (e instanceof SimRuntimeError) {
      const runtimeErr: ExecutionError = {
        type: 'runtime',
        line: e.line,
        message: e.message,
        beginnerHint: e.hint,
      };
      recordStep(e.line, `Runtime Error: ${e.message}`, e.hint, runtimeErr);
    } else {
      const msg = e instanceof Error ? e.message : String(e);
      const runtimeErr: ExecutionError = {
        type: 'unsupported',
        line: 1,
        message: msg,
        beginnerHint: 'Try switching to Real Compiler Mode (GCC/GDB backend) for full language support.',
      };
      recordStep(1, msg, runtimeErr.beginnerHint, runtimeErr);
    }
  }

  return {
    engine: 'simulator',
    language,
    targetArch: SIMULATED_X86_64_ARCH,
    steps,
    lineAssemblyMap: lineMap,
    fullAssemblyText: fullText,
    assemblySourceMode: 'illustrative',
    diagnostics: [],
    textSegmentSummary,
  };
}
