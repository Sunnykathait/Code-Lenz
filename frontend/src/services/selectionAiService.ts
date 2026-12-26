import {
  syncCodeToHoverDatabase,
  UserFieldEntry,
  UserFunctionEntry,
  UserSymbolIndex,
} from '../db/hoverDatabase';
import { TypeSpec } from '../engine/ast';
import { formatTypeName } from '../engine/memoryModel';
import {
  AssemblyInstruction,
  ExecutionStep,
  ExecutionTrace,
  LanguageMode,
  LearningMode,
  MemoryBlockData,
} from '../types/execution';
import { buildFriendlyContext, formatFriendlyAddress } from '../utils/friendlyMemory';
import { AstDeclMeta, buildHowToSay } from '../utils/hoverVariableInfo';
import { buildApiUrl } from './apiConfig';

export interface CodeSelectionRange {
  text: string;
  startLine: number;
  startColumn: number;
  endLine: number;
  endColumn: number;
}

export interface SelectionContextSymbol {
  name: string;
  kind: 'variable' | 'function' | 'struct' | 'macro';
  roleSummary: string;
  locationLabel?: string;
  valueLabel?: string;
}

export interface SelectionAiResult {
  selectedText: string;
  startLine: number;
  endLine: number;
  statementKind: string;
  summary: string;
  programConclusion: string;
  memoryImpact: string;
  contextSymbols: SelectionContextSymbol[];
  instructions: AssemblyInstruction[];
  source: 'ai-llm' | 'context-analyzer';
  provider?: string;
}

const C_RESERVED = new Set([
  'int', 'char', 'float', 'double', 'bool', 'short', 'long', 'unsigned', 'signed',
  'void', 'size_t', 'const', 'static', 'auto', 'register', 'extern', 'volatile',
  'constexpr', 'inline', 'struct', 'class', 'union', 'enum', 'typedef', 'if', 'else',
  'for', 'while', 'do', 'switch', 'case', 'default', 'break', 'continue', 'return',
  'sizeof', 'new', 'delete', 'public', 'private', 'protected', 'using', 'namespace',
  'std', 'NULL', 'nullptr', 'true', 'false', 'printf', 'scanf', 'puts', 'malloc',
  'calloc', 'realloc', 'free', 'cout', 'cin', 'endl', 'include', 'define', 'ifdef',
  'ifndef', 'endif', 'main',
]);

function stripCommentsAndStrings(src: string): string {
  return src
    .replace(/\/\/.*$/gm, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/"(?:\\.|[^"\\])*"/g, ' ')
    .replace(/'(?:\\.|[^'\\])*'/g, ' ');
}

function extractIdentifiers(text: string): string[] {
  const cleaned = stripCommentsAndStrings(text);
  const matches = cleaned.match(/\b[A-Za-z_]\w*\b/g) ?? [];
  const unique: string[] = [];
  for (const m of matches) {
    if (!C_RESERVED.has(m) && !unique.includes(m)) {
      unique.push(m);
    }
  }
  return unique;
}

function pickContextStep(
  trace: ExecutionTrace | null,
  activeStep: ExecutionStep | null,
  startLine: number,
  endLine: number
): ExecutionStep | null {
  if (
    activeStep &&
    activeStep.sourceLine >= startLine &&
    activeStep.sourceLine <= endLine
  ) {
    return activeStep;
  }
  if (trace && trace.steps.length > 0) {
    const matching = trace.steps.filter(
      (s) => s.sourceLine >= startLine && s.sourceLine <= endLine
    );
    if (matching.length > 0) {
      return matching[matching.length - 1];
    }
  }
  return activeStep ?? trace?.steps[trace.steps.length - 1] ?? null;
}

function pickDecl(
  index: UserSymbolIndex,
  name: string,
  line: number
): AstDeclMeta | undefined {
  const list = index.varsByName.get(name);
  if (!list || list.length === 0) return undefined;
  const exact = list.find((d) => d.line === line);
  if (exact) return exact;
  const enclosingFn = index.functionRanges.find(
    (r) => line >= r.startLine && line <= r.endLine
  )?.name;
  if (enclosingFn) {
    const inScope = list.find((d) => d.scopeFunction === enclosingFn);
    if (inScope) return inScope;
  }
  return list.filter((d) => d.line <= line).sort((a, b) => b.line - a.line)[0] ?? list[0];
}

function describeRegion(region?: string): string {
  switch (region) {
    case 'stack':
      return 'Stack';
    case 'heap':
      return 'Heap';
    case 'data':
      return '.data (Initialized Global/Static)';
    case 'bss':
      return '.bss (Zero-Init Global/Static)';
    case 'text':
      return '.text (Program Code)';
    default:
      return 'Stack';
  }
}

function findEnclosingFunction(
  index: UserSymbolIndex,
  line: number
): string | undefined {
  return index.functionRanges.find((r) => line >= r.startLine && line <= r.endLine)?.name;
}

export function explainSelectedStatement(
  code: string,
  language: LanguageMode,
  selection: CodeSelectionRange,
  trace: ExecutionTrace | null,
  activeStep: ExecutionStep | null,
  learningMode: LearningMode
): SelectionAiResult {
  const index = syncCodeToHoverDatabase(code, language);
  const sel = selection.text.trim();
  const { startLine, endLine } = selection;
  const contextStep = pickContextStep(trace, activeStep, startLine, endLine);
  const blocks = contextStep?.blocks ?? [];
  const blockById = new Map(blocks.map((b) => [b.id, b]));
  const friendlyCtx = buildFriendlyContext(blocks);
  const enclosingFn =
    findEnclosingFunction(index, startLine) ?? contextStep?.activeFunction;

  const lineInstructions: AssemblyInstruction[] = [];
  if (trace?.lineAssemblyMap) {
    for (let ln = startLine; ln <= endLine; ln++) {
      const ins = trace.lineAssemblyMap[ln];
      if (ins) lineInstructions.push(...ins);
    }
  }

  const idents = extractIdentifiers(sel);
  const contextSymbols: SelectionContextSymbol[] = [];
  const varDetails = new Map<
    string,
    { decl?: AstDeclMeta; block?: MemoryBlockData; addr?: string; val?: string }
  >();
  const fnDetails: UserFunctionEntry[] = [];
  const fieldDetails: UserFieldEntry[] = [];

  for (const name of idents) {
    const matchingFields = index.fieldsByName.get(name);
    const declField = matchingFields?.find(
      (f) => f.line >= startLine && f.line <= endLine
    );
    if (declField) {
      fieldDetails.push(declField);
      contextSymbols.push({
        name: `${declField.structName}.${declField.fieldName}`,
        kind: 'variable',
        roleSummary: `${declField.fieldType} (member of ${declField.isClass ? 'class' : 'struct'} ${declField.structName})`,
      });
      continue;
    }

    const fn = index.funcsByName.get(name);
    if (fn) {
      fnDetails.push(fn);
      contextSymbols.push({
        name: `${fn.name}()`,
        kind: 'function',
        roleSummary: `returns ${fn.returnType} · ${fn.params.length} param(s)`,
        locationLabel:
          learningMode === 'advanced' ? `.text @ ${fn.textAddress}` : 'Code (.text)',
      });
      continue;
    }

    const st = index.structsByName.get(name);
    if (st) {
      contextSymbols.push({
        name: st.name,
        kind: 'struct',
        roleSummary: `${st.isClass ? 'class' : 'struct'} (${st.fields.length} fields)`,
      });
      continue;
    }

    const mac = index.macrosByName.get(name);
    if (mac) {
      contextSymbols.push({
        name: mac.name,
        kind: 'macro',
        roleSummary: `#define -> ${mac.value}`,
      });
      continue;
    }

    const decl = pickDecl(index, name, startLine);
    const block =
      blocks.find((b) => b.name === name && b.declLine === startLine) ??
      blocks.find(
        (b) => b.name === name && enclosingFn && b.frameId?.includes(enclosingFn)
      ) ??
      blocks.find((b) => b.name === name);

    if (decl || block) {
      const addr = block
        ? formatFriendlyAddress(
            block.addressNum,
            block.address,
            block.region,
            learningMode,
            friendlyCtx
          )
        : undefined;
      const targetName =
        block?.pointsToId && blockById.has(block.pointsToId)
          ? blockById.get(block.pointsToId)!.name
          : undefined;
      const val = block
        ? block.isPointer && targetName
          ? `→ ${targetName}`
          : block.value
        : undefined;

      varDetails.set(name, { decl, block, addr, val });
      const typeLabel = block
        ? block.type
        : decl
          ? formatTypeName(decl.type)
          : 'var';
      const regionStr = block
        ? describeRegion(block.region)
        : decl?.isGlobal || decl?.type.storageClass === 'static'
          ? decl?.hasInit
            ? '.data'
            : '.bss'
          : 'Stack';
      contextSymbols.push({
        name,
        kind: 'variable',
        roleSummary: `${typeLabel} in ${regionStr}${block?.isConst || decl?.type.isConst ? ' (const)' : ''}`,
        locationLabel: addr,
        valueLabel: val,
      });
    }
  }

  const lines = code.split('\n');
  const laterLines = lines.slice(endLine).join('\n');

  let statementKind = 'Selected Code';
  let summary = '';
  let programConclusion = '';
  let memoryImpact = '';

  // 1. Dynamic Heap allocation
  const heapAllocMatch = sel.match(/\b(malloc|calloc|realloc|new)\b/);
  if (heapAllocMatch) {
    statementKind = 'Dynamic Heap Allocation';
    const op = heapAllocMatch[1];
    const targetVar = idents.find((n) => varDetails.has(n));
    const tInfo = targetVar ? varDetails.get(targetVar) : undefined;
    const hasFreeLater =
      targetVar &&
      new RegExp(`\\b(free\\s*\\(\\s*${targetVar}\\b|delete(?:\\[\\])?\\s+${targetVar}\\b)`).test(
        laterLines
      );

    summary = `Requests dynamic memory on the Heap using \`${op}\`.`;
    programConclusion = targetVar
      ? `In this program, the returned Heap address is stored inside pointer \`${targetVar}\`${
          tInfo?.addr ? ` (${tInfo.addr})` : ''
        } on the Stack. ${
          hasFreeLater
            ? `Later in the code, this program explicitly releases \`${targetVar}\` to avoid leaking Heap memory.`
            : `No matching \`free\`/\`delete\` for \`${targetVar}\` was found in the remaining lines, so this Heap block stays allocated until exit.`
        }`
      : `Allocates a Heap block whose lifetime persists across function calls until freed.`;
    memoryImpact = `Heap grows for the allocated block${
      targetVar ? `; Stack pointer \`${targetVar}\` points to it` : ''
    }.`;
  }
  // 2. Dynamic Heap deallocation
  else if (/\b(free|delete)\b/.test(sel)) {
    statementKind = 'Heap Memory Release';
    const ptrName = idents.find((n) => varDetails.has(n));
    const usedLater =
      ptrName &&
      new RegExp(`\\*\\s*${ptrName}\\b|\\b${ptrName}\\s*\\[|\\b${ptrName}\\s*->`).test(
        laterLines
      );
    const resetToNull =
      ptrName &&
      new RegExp(`\\b${ptrName}\\s*=\\s*(?:NULL|nullptr|0)\\s*;`).test(laterLines);

    summary = `Releases previously allocated Heap memory${ptrName ? ` pointed to by \`${ptrName}\`` : ''}.`;
    programConclusion = ptrName
      ? `In this program, \`${ptrName}\` remains on the Stack, while its Heap target is freed. ${
          usedLater && !resetToNull
            ? `Warning from program context: \`${ptrName}\` appears to be dereferenced later without being reassigned, creating a dangling pointer risk!`
            : resetToNull
              ? `The program safely sets \`${ptrName}\` to null afterward to prevent dangling access.`
              : `After this statement, \`${ptrName}\` should not be dereferenced unless reassigned.`
        }`
      : `Returns the Heap block to the allocator so future allocations can reuse it.`;
    memoryImpact = 'Targeted Heap block is marked freed / released.';
  }
  // 3. Function call found in program
  else if (fnDetails.length > 0 && /\(/.test(sel)) {
    const fn = fnDetails[0];
    const isDefHeader =
      fn.line >= startLine && fn.line <= endLine && /\{/.test(sel);
    statementKind = isDefHeader ? 'Function Definition' : 'Function Call';

    const refParams = fn.params.filter((p) => p.passingMode === 'reference');
    const ptrParams = fn.params.filter((p) => p.passingMode === 'pointer');
    const valParams = fn.params.filter((p) => p.passingMode === 'value');
    const passedArgs = idents.filter((n) => n !== fn.name && varDetails.has(n));

    if (isDefHeader) {
      summary = `Defines function \`${fn.name}()\` returning \`${fn.returnType}\`.`;
      programConclusion = `Compiled into the \`.text\` code segment. Each call pushes a fresh Stack frame for \`${fn.name}()\` with ${fn.params.length} parameter(s)${
        refParams.length || ptrParams.length
          ? ` (including ${refParams.length} reference and ${ptrParams.length} pointer parameter(s) that can edit caller variables)`
          : ' (all passed by value as isolated copies)'
      }.`;
    } else {
      summary = `Calls \`${fn.name}()\`${
        enclosingFn ? ` from \`${enclosingFn}()\`` : ''
      } and hands control to its \`.text\` starting address.`;
      const modeNotes: string[] = [];
      if (valParams.length > 0) {
        modeNotes.push(
          `${valParams.map((p) => `\`${p.name}\``).join(', ')} copied by value (caller unchanged)`
        );
      }
      if (refParams.length > 0) {
        modeNotes.push(
          `${refParams.map((p) => `\`${p.name}\``).join(', ')} aliased by \`&\` reference (edits caller directly)`
        );
      }
      if (ptrParams.length > 0) {
        modeNotes.push(
          `${ptrParams.map((p) => `\`${p.name}\``).join(', ')} passed by \`*\` address (allows modifying target memory)`
        );
      }
      programConclusion =
        modeNotes.length > 0
          ? `In this program: ${modeNotes.join('; ')}.${
              passedArgs.length > 0
                ? ` Arguments from \`${enclosingFn ?? 'caller'}\` involved: ${passedArgs
                    .map((a) => `\`${a}\` (${varDetails.get(a)?.val ?? 'live'})`)
                    .join(', ')}.`
                : ''
            }`
          : `Creates a temporary Stack frame for \`${fn.name}()\`, executes its body, and returns \`${fn.returnType}\`.`;
    }
    memoryImpact = `Pushes a Stack frame for \`${fn.name}()\` and pops it upon return.`;
  }
  // 4. Pointer dereference write (*p = ...)
  else if (/^\s*\*\s*[A-Za-z_]\w*\s*=/.test(sel)) {
    statementKind = 'Pointer Dereference Write';
    const ptrMatch = sel.match(/^\s*\*\s*([A-Za-z_]\w*)/);
    const ptrName = ptrMatch?.[1];
    const pInfo = ptrName ? varDetails.get(ptrName) : undefined;
    const targetName =
      pInfo?.block?.pointsToId && blockById.has(pInfo.block.pointsToId)
        ? blockById.get(pInfo.block.pointsToId)!.name
        : undefined;

    summary = `Follows pointer \`${ptrName ?? 'p'}\` (` + '`*`' + `) and writes a new value at the address it holds.`;
    if (pInfo?.block?.pointerStatus === 'dangling') {
      programConclusion = `In the current program state, \`${ptrName}\` is a dangling pointer (its memory was already freed), so writing \`*${ptrName}\` triggers a safety error.`;
    } else if (pInfo?.block?.pointerStatus === 'null') {
      programConclusion = `In the current program state, \`${ptrName}\` is NULL (0x0), so dereferencing it here causes a null-pointer runtime error.`;
    } else if (targetName) {
      programConclusion = `In this program, \`${ptrName}\` currently points to \`${targetName}\`, so this statement modifies \`${targetName}\` directly without changing \`${ptrName}\`'s own stored address.`;
    } else {
      programConclusion = `Modifies the memory location stored in \`${ptrName ?? 'the pointer'}\` within the active program context.`;
    }
    memoryImpact = targetName
      ? `Modifies target \`${targetName}\` in memory.`
      : 'Writes directly through a pointer address.';
  }
  // 5. Return statement
  else if (/^\s*return\b/.test(sel)) {
    statementKind = 'Return & Frame Cleanup';
    const retExpr = sel.replace(/^\s*return\s*/, '').replace(/;\s*$/, '').trim();
    const retVars = idents.filter((n) => varDetails.has(n));
    summary = `Exits \`${enclosingFn ?? 'the current function'}()\`${
      retExpr ? ` and passes back \`${retExpr}\`` : ''
    }.`;
    programConclusion =
      enclosingFn === 'main'
        ? `Completes \`main()\` in this program (exit status ${retExpr || '0'}) and tears down the remaining Stack frame.`
        : `Hands ${retExpr ? `\`${retExpr}\`` : 'control'} back to the caller of \`${enclosingFn ?? 'this function'}()\`.${
            retVars.length > 0
              ? ` Uses ${retVars
                  .map((v) => `\`${v}\`=${varDetails.get(v)?.val ?? '?'}`)
                  .join(', ')}.`
              : ''
          } All local \`auto\` variables in \`${enclosingFn ?? 'this frame'}()\` are destroyed immediately.`;
    memoryImpact = `Pops the \`${enclosingFn ?? 'current'}()\` Stack frame (static/heap data persists).`;
  }
  // 6. Declaration on selected line
  else if (
    idents.some((n) => varDetails.get(n)?.decl?.line === startLine) &&
    /=|;/.test(sel)
  ) {
    const declaredName = idents.find((n) => varDetails.get(n)?.decl?.line === startLine)!;
    const info = varDetails.get(declaredName)!;
    const decl = info.decl!;
    const { howToSay, mutabilityRule } = buildHowToSay(
      declaredName,
      decl.type,
      decl.isGlobal
    );
    const region = info.block
      ? describeRegion(info.block.region)
      : decl.isGlobal || decl.type.storageClass === 'static'
        ? decl.hasInit
          ? '.data'
          : '.bss'
        : 'Stack';

    statementKind = decl.type.pointerDepth > 0
      ? 'Pointer Declaration'
      : decl.type.arrayDims.length > 0
        ? 'Array Declaration'
        : 'Variable Declaration';
    summary = howToSay;
    const deps = idents.filter((n) => n !== declaredName && varDetails.has(n));
    programConclusion = `Placed in **${region}**${
      info.addr ? ` (${info.addr})` : ''
    }. ${mutabilityRule ? `${mutabilityRule} ` : ''}${
      !decl.hasInit && region === 'Stack'
        ? 'Declared without an initial value, so its Stack bytes start uninitialized until assigned later in the program.'
        : !decl.hasInit
          ? 'Because it has static/global storage, C/C++ automatically sets it to 0 before `main()` starts.'
          : info.val
            ? `In the current program state, its value is ${info.val}.`
            : ''
    }${
      deps.length > 0
        ? ` Depends on ${deps
            .map((d) => `\`${d}\` (${varDetails.get(d)?.val ?? varDetails.get(d)?.decl?.type.base ?? 'symbol'})`)
            .join(', ')} from the surrounding program.`
        : ''
    }`.trim();
    memoryImpact = `Reserves ${
      info.block ? `${info.block.size}B` : 'storage'
    } in ${region}.`;
  }
  // 7. Condition / Loop
  else if (/^\s*(if|else|for|while|do)\b/.test(sel)) {
    statementKind = 'Control Flow Statement';
    const condVars = idents.filter((n) => varDetails.has(n));
    summary = `Controls which execution path or loop iterations run based on the condition.`;
    programConclusion =
      condVars.length > 0
        ? `Evaluates using current program variable(s) ${condVars
            .map((v) => `\`${v}\` (${varDetails.get(v)?.val ?? 'live'})`)
            .join(', ')} inside \`${enclosingFn ?? 'main'}()\`.`
        : `Directs control flow within \`${enclosingFn ?? 'the program'}()\`.`;
    memoryImpact = 'Updates CPU instruction flow (RIP) without allocating heap/global blocks.';
  }
  // 8. I/O statement
  else if (/\b(printf|puts|cout|cin)\b/.test(sel)) {
    statementKind = 'Console Input / Output';
    const ioVars = idents.filter((n) => varDetails.has(n));
    summary = `Reads or writes formatted data between the program and the Terminal.`;
    programConclusion =
      ioVars.length > 0
        ? `In this program, outputs/uses ${ioVars
            .map((v) => `\`${v}\` (${varDetails.get(v)?.val ?? 'live'})`)
            .join(', ')} from ${ioVars
            .map((v) => describeRegion(varDetails.get(v)?.block?.region))
            .filter((x, i, a) => a.indexOf(x) === i)
            .join('/')}.`
        : `Streams text directly to the Terminal without mutating program variables.`;
    memoryImpact = 'Writes output to the Terminal buffer.';
  }
  // 8b. Struct/class member field or typed declaration fragment (e.g. `Node* next`, `struct Node* next;`, `int data;`)
  else if (
    fieldDetails.length > 0 ||
    /^(?:(?:const|static|auto|register|extern)\s+)*(?:(?:struct|class)\s+)?[A-Za-z_]\w*\s*(?:(?:\*\s*(?:const\s*)?)+|&\s*)\s*[A-Za-z_]\w*(?:\s*\[[^\]]*\])?\s*;?$/.test(
      sel
    ) ||
    /^(?:const\s+)?(?:(?:struct|class)\s+)?(?:int|char|float|double|bool|short|long|size_t)\s+[A-Za-z_]\w*(?:\s*\[[^\]]*\])?\s*;?$/.test(
      sel
    )
  ) {
    const matchedField = fieldDetails[0];
    let targetName = matchedField?.fieldName ?? '';
    let resolvedType: TypeSpec | undefined = matchedField?.typeSpec;

    if (!resolvedType) {
      const m = sel.match(
        /^(?:(const|static|auto|register|extern)\s+)*(?:(struct|class)\s+)?([A-Za-z_]\w*)\s*((?:\*\s*(?:const\s*)?)+|&\s*)?\s*([A-Za-z_]\w*)(?:\s*\[(\d*)\])?\s*;?$/
      );
      if (m) {
        const qual = m[1];
        const kindKw = m[2];
        const baseName = m[3];
        const ptrRaw = m[4] ?? '';
        targetName = m[5];
        const arrDim = m[6] ? Number(m[6]) : undefined;
        const ptrLevels = Array.from(ptrRaw.matchAll(/\*\s*(const)?/g)).map((pm) => ({
          isConst: Boolean(pm[1]),
        }));
        const knownStruct = index.structsByName.get(baseName);
        resolvedType = {
          base: baseName,
          pointerDepth: ptrLevels.length,
          pointerLevels: ptrLevels,
          isReference: ptrRaw.includes('&'),
          isConst: qual === 'const' || /^const\b/.test(sel),
          storageClass:
            qual && qual !== 'const' ? (qual as TypeSpec['storageClass']) : undefined,
          arrayDims: arrDim ? [arrDim] : [],
          isStruct: kindKw === 'struct' || Boolean(knownStruct && !knownStruct.isClass),
          isClass: kindKw === 'class' || Boolean(knownStruct?.isClass),
        };
      }
    }

    const parentStruct = matchedField
      ? index.structsByName.get(matchedField.structName)
      : resolvedType
        ? index.structsByName.get(resolvedType.base)
        : undefined;

    if (resolvedType && targetName) {
      const { howToSay, mutabilityRule } = buildHowToSay(targetName, resolvedType, false);
      const isPtr = resolvedType.pointerDepth > 0;
      const isSelfRef =
        Boolean(matchedField) &&
        isPtr &&
        resolvedType.base === matchedField.structName;

      statementKind = matchedField
        ? isPtr
          ? 'Pointer Member Field'
          : 'Struct / Class Field'
        : isPtr
          ? 'Pointer Declaration'
          : 'Typed Declaration';

      summary = matchedField?.howToSay ?? howToSay;

      const usingVars = Array.from(index.varsByName.values())
        .flat()
        .filter((v) => v.type.base === (matchedField?.structName ?? resolvedType!.base))
        .map((v) => v.name);

      const fieldListStr = parentStruct
        ? parentStruct.fields.map((f) => `${f.type} ${f.name}`).join(', ')
        : '';

      if (matchedField) {
        programConclusion = `Inside ${matchedField.isClass ? 'class' : 'struct'} \`${matchedField.structName}\`${
          fieldListStr ? ` (${fieldListStr})` : ''
        }, \`${targetName}\` is a member of type \`${matchedField.fieldType}\`. ${
          isSelfRef
            ? `Because it is a self-referential pointer to type \`${matchedField.structName}\`, each \`${matchedField.structName}\` can link directly to another \`${matchedField.structName}\` address in Stack or Heap memory.`
            : isPtr
              ? `Stores the memory address of a \`${resolvedType.base}\` object.`
              : `Stored directly inside every \`${matchedField.structName}\` object.`
        }${
          usingVars.length > 0
            ? ` Used in this program by: ${usingVars.map((u) => `\`${u}\``).join(', ')}.`
            : ''
        }${mutabilityRule ? ` ${mutabilityRule}` : ''}`;
      } else {
        programConclusion = `${howToSay}${
          mutabilityRule ? ` ${mutabilityRule}` : ''
        }${
          parentStruct
            ? ` Targets user-defined ${parentStruct.isClass ? 'class' : 'struct'} \`${parentStruct.name}\` defined in this program.`
            : ''
        }`;
      }

      memoryImpact = isPtr
        ? `Reserves 8 bytes (pointer) to store the address of a \`${resolvedType.base}\`${
            matchedField ? ` inside each \`${matchedField.structName}\`` : ''
          }.`
        : `Occupies storage for type \`${formatTypeName(resolvedType)}\`${
            matchedField ? ` inside each \`${matchedField.structName}\`` : ''
          }.`;
    }
  }
  // 9. Assignment / expression / sub-expression
  else {
    const isAssign = /(?<![=!<>])=(?!=)|\+\+|--|\+=|-=|\*=|\/=/.test(sel);
    statementKind = isAssign ? 'Assignment / Update' : 'Selected Expression';
    const lhsVar = isAssign ? idents.find((n) => varDetails.has(n)) : undefined;
    const rhsVars = idents.filter((n) => n !== lhsVar && varDetails.has(n));

    if (isAssign && lhsVar) {
      const lInfo = varDetails.get(lhsVar)!;
      summary = `Updates \`${lhsVar}\` using the evaluated value on this line.`;
      programConclusion = `Modifies \`${lhsVar}\` in ${describeRegion(lInfo.block?.region)}${
        lInfo.addr ? ` (${lInfo.addr})` : ''
      }${
        lInfo.block?.isConst || lInfo.decl?.type.isConst
          ? ' — note: this variable is marked `const`, so modifying it triggers a read-only error!'
          : ''
      }.${
        rhsVars.length > 0
          ? ` Reads ${rhsVars
              .map((r) => `\`${r}\` (${varDetails.get(r)?.val ?? 'live'})`)
              .join(', ')} from program state.`
          : ''
      }${lInfo.val ? ` Current observed value: ${lInfo.val}.` : ''}`;
      memoryImpact = `Writes new bytes into \`${lhsVar}\` (${describeRegion(lInfo.block?.region)}).`;
    } else if (idents.length > 0) {
      summary = `Inspecting only the selected expression \`${sel}\`.`;
      const parts = idents.map((n) => {
        const v = varDetails.get(n);
        if (v) {
          return `\`${n}\` (${v.block?.type ?? (v.decl ? formatTypeName(v.decl.type) : 'var')} in ${describeRegion(v.block?.region)}${v.val ? `, value ${v.val}` : ''})`;
        }
        const f = index.funcsByName.get(n);
        if (f) return `\`${f.name}()\` (function returning ${f.returnType})`;
        const m = index.macrosByName.get(n);
        if (m) return `\`${m.name}\` (#define ${m.value})`;
        return `\`${n}\``;
      });
      programConclusion = `Within the current program${
        enclosingFn ? ` inside \`${enclosingFn}()\`` : ''
      }, this selection references ${parts.join(', ')}.`;
      memoryImpact =
        varDetails.size > 0
          ? `Reads from ${Array.from(varDetails.values())
              .map((v) => describeRegion(v.block?.region))
              .filter((x, i, a) => a.indexOf(x) === i)
              .join(', ')}.`
          : 'Evaluates expression without modifying memory.';
    } else {
      summary = `Selected fragment: \`${sel}\`.`;
      programConclusion = `Located on line ${startLine}${
        enclosingFn ? ` inside \`${enclosingFn}()\`` : ''
      } of the current program.`;
      memoryImpact =
        lineInstructions.length > 0
          ? `Maps to ${lineInstructions.length} assembly instruction(s) on this line.`
          : 'Syntax or literal fragment with no separate variable allocation.';
    }
  }

  return {
    selectedText: sel,
    startLine,
    endLine,
    statementKind,
    summary,
    programConclusion,
    memoryImpact,
    contextSymbols,
    instructions: lineInstructions,
    source: 'context-analyzer',
  };
}

export async function fetchAiSelectionUpgrade(
  code: string,
  language: LanguageMode,
  selection: CodeSelectionRange,
  trace: ExecutionTrace | null,
  activeStep: ExecutionStep | null,
  localResult: SelectionAiResult
): Promise<SelectionAiResult | null> {
  try {
    const contextStep = pickContextStep(
      trace,
      activeStep,
      selection.startLine,
      selection.endLine
    );
    const blocks = contextStep?.blocks ?? [];
    const blockById = new Map(blocks.map((b) => [b.id, b]));

    const res = await fetch(buildApiUrl('/api/explain-selection'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code,
        language,
        selectedText: selection.text,
        startLine: selection.startLine,
        endLine: selection.endLine,
        activeFunction: contextStep?.activeFunction ?? null,
        liveBlocks: blocks.slice(0, 24).map((b) => ({
          name: b.name,
          type: b.type,
          value: b.value,
          region: b.region,
          size: b.size,
          isPointer: b.isPointer,
          pointerStatus: b.pointerStatus ?? null,
          pointsToName: b.pointsToId ? blockById.get(b.pointsToId)?.name ?? null : null,
          isConst: Boolean(b.isConst),
          storageClass: b.storageClass ?? null,
        })),
        lineAssembly: localResult.instructions.slice(0, 8).map((i) => ({
          mnemonic: i.mnemonic,
          operands: i.operands,
          explanation: i.explanation,
        })),
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      statementKind: string;
      summary: string;
      programConclusion: string;
      memoryImpact: string;
      source: 'ai-llm' | 'context-analyzer';
      provider?: string;
    };
    if (data.source !== 'ai-llm') {
      // Keep the richer local AST+trace conclusion when no external LLM key is configured
      return null;
    }
    return {
      ...localResult,
      statementKind: data.statementKind || localResult.statementKind,
      summary: data.summary || localResult.summary,
      programConclusion: data.programConclusion || localResult.programConclusion,
      memoryImpact: data.memoryImpact || localResult.memoryImpact,
      source: 'ai-llm',
      provider: data.provider,
    };
  } catch {
    return null;
  }
}
