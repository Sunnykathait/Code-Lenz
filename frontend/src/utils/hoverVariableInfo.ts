import { Stmt, TypeSpec } from '../engine/ast';
import { formatTypeName } from '../engine/memoryModel';
import { parseProgram } from '../engine/parser';
import {
  ExecutionStep,
  LearningMode,
  MemoryBlockData,
  StorageClass,
} from '../types/execution';
import { buildFriendlyContext, formatFriendlyAddress } from './friendlyMemory';

export interface HoveredVariableInfo {
  name: string;
  typeLabel: string;
  howToSay: string;
  mutabilityRule?: string;
  storageClass: StorageClass | 'global';
  storageLabel: string;
  storageEffect: string;
  isConst: boolean;
  constEffect?: string;
  initialized: boolean;
  currentValue: string;
  locationLabel?: string;
  sizeBytes?: number;
  importantNotes: string[];
  isLive: boolean;
}

export interface AstDeclMeta {
  name: string;
  type: TypeSpec;
  hasInit: boolean;
  isGlobal: boolean;
  line: number;
  scopeFunction?: string;
}

function collectAstDecls(code: string): AstDeclMeta[] {
  const decls: AstDeclMeta[] = [];
  try {
    const ast = parseProgram(code);
    const visitStmt = (s: Stmt) => {
      if (s.kind === 'BlockStmt') {
        s.statements.forEach(visitStmt);
      } else if (s.kind === 'VarDeclStmt') {
        decls.push({
          name: s.name,
          type: s.type,
          hasInit: Boolean(s.init || (s.constructorArgs && s.constructorArgs.length > 0)),
          isGlobal: Boolean(s.isGlobal),
          line: s.loc.line,
        });
      } else if (s.kind === 'IfStmt') {
        visitStmt(s.thenBranch);
        if (s.elseBranch) visitStmt(s.elseBranch);
      } else if (s.kind === 'WhileStmt' || s.kind === 'DoWhileStmt') {
        visitStmt(s.body);
      } else if (s.kind === 'ForStmt') {
        if (s.init && s.init.kind === 'VarDeclStmt') {
          decls.push({
            name: s.init.name,
            type: s.init.type,
            hasInit: Boolean(s.init.init),
            isGlobal: false,
            line: s.init.loc.line,
          });
        }
        visitStmt(s.body);
      }
    };

    for (const d of ast.decls) {
      if (d.kind === 'VarDeclStmt') {
        decls.push({
          name: d.name,
          type: d.type,
          hasInit: Boolean(d.init),
          isGlobal: true,
          line: d.loc.line,
        });
      } else if (d.kind === 'FunctionDecl') {
        for (const p of d.params) {
          decls.push({
            name: p.name,
            type: p.type,
            hasInit: true,
            isGlobal: false,
            line: p.loc.line,
          });
        }
        visitStmt(d.body);
      }
    }
  } catch {
    // Ignore parse errors while typing; live step blocks still work if present
  }
  return decls;
}

function friendlyBaseName(type: TypeSpec): string {
  const prefix = type.isUnsigned ? 'unsigned ' : '';
  const kind = type.isStruct ? 'struct ' : type.isClass ? 'class ' : '';
  return `${prefix}${kind}${type.base}`;
}

export function buildHowToSay(
  name: string,
  type: TypeSpec,
  isGlobal: boolean
): { howToSay: string; mutabilityRule?: string } {
  const storageWord =
    type.storageClass === 'static'
      ? 'static '
      : type.storageClass === 'register'
        ? 'register '
        : type.storageClass === 'extern'
          ? 'extern '
          : isGlobal
            ? 'global '
            : '';

  const levels =
    type.pointerLevels && type.pointerLevels.length === type.pointerDepth
      ? type.pointerLevels
      : Array.from({ length: type.pointerDepth }, () => ({ isConst: false }));

  const baseDesc = friendlyBaseName(type);
  const targetDesc =
    type.base === 'void' && type.pointerDepth > 0
      ? 'void (any untyped memory address)'
      : type.isConst
        ? `constant ${baseDesc}`
        : baseDesc;

  if (type.arrayDims.length > 0) {
    const dimsText = type.arrayDims
      .map((d) => (d > 0 ? `array of ${d}` : 'array of'))
      .join(' ');
    if (levels.length === 0) {
      return {
        howToSay: `${name} is a ${storageWord}${dimsText} ${targetDesc} elements.`,
        mutabilityRule: type.isConst
          ? `Elements inside ${name} are read-only and cannot be modified.`
          : undefined,
      };
    }
    const ptrPhrase = [...levels]
      .reverse()
      .map((l) => (l.isConst ? 'constant pointer (* const) to' : 'pointer (*) to'))
      .join(' ');
    return {
      howToSay: `${name} is a ${storageWord}${dimsText} ${ptrPhrase} ${targetDesc}.`,
    };
  }

  if (levels.length === 0) {
    if (type.isReference) {
      const refKind = type.isConst ? 'constant reference (const &)' : 'reference (&)';
      const article = /^[aeiou]/i.test(baseDesc) ? 'an ' : 'a ';
      return {
        howToSay: `${name} is a ${storageWord}${refKind} alias to ${type.isConst ? `a constant ${baseDesc}` : `${article}${baseDesc}`}.`,
        mutabilityRule: type.isConst
          ? `Read-only alias: ${name} shares the caller's variable without copying it, and cannot modify it.`
          : `Direct alias: ${name} is another name for the caller's original variable—modifying ${name} directly changes the original.`,
      };
    }
    const constWord = type.isConst ? 'constant (read-only) ' : '';
    return {
      howToSay: `${name} is a ${storageWord}${constWord}variable of type ${baseDesc}.`,
      mutabilityRule: type.isConst
        ? `${name} is read-only after initialization.`
        : undefined,
    };
  }

  const ptrPhrase = [...levels]
    .reverse()
    .map((lvl) =>
      lvl.isConst ? 'a constant pointer (* const) to' : 'a pointer (*) to'
    )
    .join(' ');

  const targetArticle =
    type.base === 'void'
      ? ''
      : type.isConst
        ? 'a '
        : /^[aeiou]/i.test(baseDesc)
          ? 'an '
          : 'a ';

  const howToSay = `${name} is ${storageWord ? `a ${storageWord.trim()} ` : ''}${ptrPhrase} ${targetArticle}${targetDesc}.`.replace(
    /is a (static|register|extern|global) a /g,
    'is a $1 '
  );

  const outerPtrConst = levels[levels.length - 1].isConst;
  const innerTargetConst =
    levels.length === 1 ? Boolean(type.isConst) : levels[levels.length - 2].isConst;

  let mutabilityRule: string;
  if (outerPtrConst && innerTargetConst) {
    mutabilityRule = `Locked both ways: you cannot point ${name} elsewhere AND you cannot change *${name}.`;
  } else if (outerPtrConst) {
    mutabilityRule = `Pointer is fixed: you can change the value at *${name}, but ${name} cannot point to another address.`;
  } else if (innerTargetConst) {
    mutabilityRule = `Target is read-only: you can point ${name} to another address, but you cannot modify *${name}.`;
  } else {
    mutabilityRule = `Mutable both ways: you can reassign ${name} to another address and modify *${name}.`;
  }

  return { howToSay, mutabilityRule };
}

function describeStorageClass(
  sc: StorageClass | 'global',
  isGlobal: boolean
): { label: string; effect: string } {
  if (sc === 'static' || (isGlobal && sc !== 'extern')) {
    return {
      label: isGlobal ? 'Static / Global' : 'static',
      effect:
        'Lives for the entire program in Static Data (.data/.bss), not on the Stack. Keeps its value across function calls and defaults to 0 if uninitialized.',
    };
  }
  if (sc === 'register') {
    return {
      label: 'register',
      effect:
        'Hints the compiler to keep this local variable in a fast CPU register instead of RAM (in C, you cannot take its & address).',
    };
  }
  if (sc === 'extern') {
    return {
      label: 'extern',
      effect:
        'Refers to a global variable whose memory is allocated elsewhere without creating a new copy.',
    };
  }
  return {
    label: 'auto (local)',
    effect:
      'Automatic Stack storage: created when this function/block runs and automatically destroyed when it returns. Not auto-zeroed if uninitialized.',
  };
}

export function buildSingleVariableHoverInfo(
  ident: string,
  astDecl: AstDeclMeta | undefined,
  liveBlock: MemoryBlockData | undefined,
  blocks: MemoryBlockData[],
  learningMode: LearningMode
): HoveredVariableInfo | null {
  if (!liveBlock && !astDecl) return null;

  const friendlyCtx = buildFriendlyContext(blocks);
  const blockById = new Map(blocks.map((b) => [b.id, b]));

  const isConst = liveBlock?.isConst ?? Boolean(astDecl?.type.isConst);
  const isGlobal = liveBlock
    ? liveBlock.region === 'data' || liveBlock.region === 'bss'
    : Boolean(astDecl?.isGlobal);
  const sc: StorageClass | 'global' =
    liveBlock?.storageClass ??
    astDecl?.type.storageClass ??
    (isGlobal ? 'global' : 'auto');

  const storageDesc = describeStorageClass(sc, isGlobal);
  const initialized = liveBlock
    ? liveBlock.initialized !== false
    : Boolean(astDecl?.hasInit || sc === 'static' || isGlobal);

  let currentValue = 'Not yet created (line not executed yet)';
  if (liveBlock) {
    if (!initialized) {
      currentValue = 'Uninitialized (indeterminate / garbage)';
    } else if (liveBlock.isPointer) {
      if (liveBlock.pointerStatus === 'null') currentValue = 'NULL (points nowhere)';
      else if (liveBlock.pointerStatus === 'dangling')
        currentValue = 'Dangling (points to freed memory!)';
      else if (liveBlock.pointsToId && blockById.has(liveBlock.pointsToId)) {
        const tgt = blockById.get(liveBlock.pointsToId)!;
        const tgtAddr = formatFriendlyAddress(
          tgt.addressNum,
          tgt.address,
          tgt.region,
          learningMode,
          friendlyCtx
        );
        currentValue =
          learningMode === 'beginner'
            ? `Points to ${tgt.name} (${tgtAddr})`
            : `${liveBlock.value} → ${tgt.name}`;
      } else {
        currentValue = liveBlock.value;
      }
    } else {
      currentValue = liveBlock.value;
    }
  } else if (astDecl && !astDecl.hasInit) {
    currentValue =
      sc === 'static' || isGlobal
        ? '0 (auto zero-initialized before execution)'
        : 'Uninitialized (will hold leftover garbage until assigned)';
  }

  const importantNotes: string[] = [];
  if (!initialized && sc === 'auto') {
    importantNotes.push(
      'Reading an uninitialized automatic (Stack) variable before assigning it is undefined behavior.'
    );
  } else if (!astDecl?.hasInit && (sc === 'static' || isGlobal)) {
    importantNotes.push(
      'Because it has static/global storage, C/C++ automatically initializes it to 0.'
    );
  }

  if (liveBlock?.isPointer) {
    if (liveBlock.pointerStatus === 'dangling') {
      importantNotes.push('Dangling pointer! The memory it pointed to was already freed.');
    } else if (liveBlock.pointerStatus === 'null') {
      importantNotes.push('Safe NULL pointer — check before dereferencing (*p).');
    } else if (liveBlock.pointsToId && blockById.get(liveBlock.pointsToId)?.region === 'heap') {
      importantNotes.push('Points to dynamic Heap memory that must be freed manually.');
    }
  }

  const typeSpecForReading: TypeSpec = astDecl?.type ?? {
    base: liveBlock?.type ?? 'int',
    pointerDepth: liveBlock?.isPointer ? 1 : 0,
    arrayDims: liveBlock?.isArray ? [liveBlock.elements?.length ?? 1] : [],
    isConst,
    storageClass: sc === 'global' ? undefined : sc,
  };

  const { howToSay, mutabilityRule } = buildHowToSay(ident, typeSpecForReading, isGlobal);
  const typeLabel = liveBlock
    ? liveBlock.type
    : astDecl
      ? formatTypeName(astDecl.type)
      : 'variable';

  const locationLabel = liveBlock
    ? formatFriendlyAddress(
        liveBlock.addressNum,
        liveBlock.address,
        liveBlock.region,
        learningMode,
        friendlyCtx
      )
    : undefined;

  const hasConstPtr = Boolean(typeSpecForReading.pointerLevels?.some((l) => l.isConst));

  return {
    name: ident,
    typeLabel,
    howToSay,
    mutabilityRule,
    storageClass: sc,
    storageLabel: storageDesc.label,
    storageEffect: storageDesc.effect,
    isConst: isConst || hasConstPtr,
    constEffect:
      isConst && !typeSpecForReading.pointerDepth
        ? 'Read-only (const): value is locked after initialization; reassigning triggers a compiler error.'
        : undefined,
    initialized,
    currentValue,
    locationLabel,
    sizeBytes: liveBlock?.size,
    importantNotes,
    isLive: Boolean(liveBlock),
  };
}

export function getVariablesForHoveredLine(
  code: string,
  line: number,
  step: ExecutionStep | null,
  learningMode: LearningMode
): HoveredVariableInfo[] {
  const lines = code.split('\n');
  const lineText = lines[line - 1] ?? '';
  if (!lineText.trim()) return [];

  const sanitized = lineText
    .replace(/\/\/.*$/, '')
    .replace(/"(?:\\.|[^"\\])*"/g, ' ')
    .replace(/'(?:\\.|[^'\\])*'/g, ' ');
  const identsOnLine = Array.from(new Set(sanitized.match(/\b[A-Za-z_]\w*\b/g) ?? []));

  const astDecls = collectAstDecls(code);
  const blocks = step?.blocks ?? [];

  const results: HoveredVariableInfo[] = [];
  const seen = new Set<string>();

  for (const ident of identsOnLine) {
    if (seen.has(ident)) continue;

    const liveBlock: MemoryBlockData | undefined =
      blocks.find((b) => b.name === ident && b.declLine === line) ??
      blocks.find((b) => b.name === ident);

    const astDecl =
      astDecls.find((d) => d.name === ident && d.line === line) ??
      astDecls.find((d) => d.name === ident);

    const info = buildSingleVariableHoverInfo(ident, astDecl, liveBlock, blocks, learningMode);
    if (!info) continue;
    seen.add(ident);
    results.push(info);
  }

  return results;
}
