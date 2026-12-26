import {
  AssignExpr,
  Expr,
  FunctionDecl,
  ProgramAST,
  Stmt,
  VarDeclStmt,
} from './ast';
import { AssemblyInstruction } from '../types/execution';

function exprSummary(expr?: Expr): string {
  if (!expr) return '';
  switch (expr.kind) {
    case 'NumberLiteral':
      return String(expr.value);
    case 'CharLiteral':
      return String(expr.value);
    case 'BoolLiteral':
      return expr.value ? '1' : '0';
    case 'NullLiteral':
      return '0';
    case 'Ident':
      return expr.name;
    default:
      return 'expr';
  }
}

export function buildIllustrativeLineAssemblyMap(
  ast: ProgramAST
): {
  lineMap: Record<number, AssemblyInstruction[]>;
  fullText: string;
} {
  const lineMap: Record<number, AssemblyInstruction[]> = {};
  const linesOut: string[] = [
    '; Illustrative x86-64 Intel-syntax Assembly (Educational Model)',
    '; Note: Generated from your program structure for learning.',
    '; Switch to Real Compiler Mode (GCC/GDB backend) for actual compiler output.',
    '',
  ];

  let instrCounter = 1;
  const pushInstr = (
    line: number,
    mnemonic: string,
    operands: string,
    explanation: string,
    readsRegisters: string[],
    writesRegisters: string[],
    targetMemoryIds: string[] = []
  ) => {
    const id = `sim-asm-${instrCounter++}`;
    const fullText = operands ? `${mnemonic.padEnd(6, ' ')} ${operands}` : mnemonic;
    const item: AssemblyInstruction = {
      id,
      mnemonic,
      operands,
      fullText,
      explanation,
      readsRegisters,
      writesRegisters,
      targetMemoryIds,
      sourceLine: line,
      isIllustrative: true,
    };
    if (!lineMap[line]) lineMap[line] = [];
    lineMap[line].push(item);
    linesOut.push(`  ${fullText}    ; line ${line}`);
  };

  // Track conceptual stack offsets per function for educational clarity
  const visitFunction = (fn: FunctionDecl) => {
    linesOut.push(`${fn.name}:`);
    let stackOffset = 0;
    const offsets = new Map<string, number>();

    const allocSlot = (name: string, size = 4) => {
      stackOffset += size;
      offsets.set(name, stackOffset);
      return `[rbp-${stackOffset}]`;
    };

    const slotOf = (name: string) => {
      const off = offsets.get(name);
      return off ? `[rbp-${off}]` : `[rbp-?]`;
    };

    pushInstr(
      fn.loc.line,
      'push',
      'rbp',
      `Saves the caller's base pointer (RBP) onto the stack before setting up ${fn.name}()'s stack frame.`,
      ['RBP', 'RSP'],
      ['RSP']
    );
    pushInstr(
      fn.loc.line,
      'mov',
      'rbp, rsp',
      `Sets RBP to the current stack pointer (RSP) to mark the base of ${fn.name}()'s stack frame.`,
      ['RSP'],
      ['RBP']
    );

    for (let idx = 0; idx < fn.params.length; idx++) {
      const p = fn.params[idx];
      const slot = allocSlot(p.name, p.type.pointerDepth > 0 ? 8 : 4);
      const reg = ['EDI', 'ESI', 'EDX', 'ECX'][idx] ?? 'R8D';
      const ptrWord = p.type.pointerDepth > 0 ? 'QWORD PTR' : 'DWORD PTR';
      const fullReg = p.type.pointerDepth > 0 ? (['RDI', 'RSI', 'RDX', 'RCX'][idx] ?? 'R8') : reg;
      pushInstr(
        p.loc.line,
        'mov',
        `${ptrWord} ${slot}, ${fullReg}`,
        `Copies parameter '${p.name}' from argument register ${fullReg} into stack slot ${slot}. (Actual placement depends on the target ABI calling convention.)`,
        [fullReg.startsWith('E') ? 'R' + fullReg.slice(1, 2) + 'X' : fullReg, 'RBP'],
        [],
        [p.name]
      );
    }

    const visitStmt = (stmt: Stmt) => {
      switch (stmt.kind) {
        case 'BlockStmt':
          stmt.statements.forEach(visitStmt);
          break;
        case 'VarDeclStmt':
          visitVarDecl(stmt);
          break;
        case 'ExprStmt':
          visitExprStmt(stmt.expr, stmt.loc.line);
          break;
        case 'IfStmt':
          pushInstr(
            stmt.loc.line,
            'cmp',
            'eax, 0',
            'Evaluates the if-condition and updates CPU status flags (ZF) to decide which branch to take.',
            ['RAX'],
            ['EFLAGS']
          );
          pushInstr(
            stmt.loc.line,
            'je',
            '.L_else',
            'Jumps past the if-body if the condition is false (zero flag set).',
            ['EFLAGS'],
            ['RIP']
          );
          visitStmt(stmt.thenBranch);
          if (stmt.elseBranch) visitStmt(stmt.elseBranch);
          break;
        case 'WhileStmt':
          pushInstr(
            stmt.loc.line,
            'cmp',
            'eax, 0',
            'Tests the while-loop condition at the start of each iteration.',
            ['RAX'],
            ['EFLAGS']
          );
          pushInstr(
            stmt.loc.line,
            'jne',
            '.L_loop_body',
            'Branches back into the loop body while the condition remains true (non-zero).',
            ['EFLAGS'],
            ['RIP']
          );
          visitStmt(stmt.body);
          break;
        case 'DoWhileStmt':
          visitStmt(stmt.body);
          pushInstr(
            stmt.loc.line,
            'cmp',
            'eax, 0',
            'Checks the do-while condition after executing the loop body.',
            ['RAX'],
            ['EFLAGS']
          );
          break;
        case 'ForStmt':
          if (stmt.init) visitStmt(stmt.init);
          pushInstr(
            stmt.loc.line,
            'cmp',
            'eax, 0',
            'Checks the for-loop continuation condition before each iteration.',
            ['RAX'],
            ['EFLAGS']
          );
          visitStmt(stmt.body);
          break;
        case 'ReturnStmt':
          if (stmt.value) {
            if (stmt.value.kind === 'Ident') {
              pushInstr(
                stmt.loc.line,
                'mov',
                `eax, DWORD PTR ${slotOf(stmt.value.name)}`,
                `Loads '${stmt.value.name}' into EAX/RAX, which holds the function's return value in x86-64 calling conventions.`,
                ['RBP'],
                ['RAX'],
                [stmt.value.name]
              );
            } else {
              pushInstr(
                stmt.loc.line,
                'mov',
                `eax, ${exprSummary(stmt.value)}`,
                `Places the return value into register EAX/RAX before returning to the caller.`,
                [],
                ['RAX']
              );
            }
          }
          pushInstr(
            stmt.loc.line,
            'pop',
            'rbp',
            `Restores the caller's RBP and deallocates ${fn.name}()'s stack frame.`,
            ['RSP'],
            ['RBP', 'RSP']
          );
          pushInstr(
            stmt.loc.line,
            'ret',
            '',
            `Pops the return address from the stack into RIP and jumps back to the caller.`,
            ['RSP'],
            ['RIP', 'RSP']
          );
          break;
        default:
          break;
      }
    };

    const visitVarDecl = (decl: VarDeclStmt) => {
      const sz =
        decl.type.pointerDepth > 0
          ? 8
          : decl.type.arrayDims.length > 0
            ? 4 * Math.max(decl.type.arrayDims[0], 1)
            : 4;
      const slot = allocSlot(decl.name, sz);
      const line = decl.loc.line;
      const ptrWord = decl.type.pointerDepth > 0 ? 'QWORD PTR' : 'DWORD PTR';

      if (!decl.init) {
        pushInstr(
          line,
          'sub',
          `rsp, ${sz}`,
          `Reserves ${sz} bytes on the stack at ${slot} for uninitialized variable '${decl.name}'.`,
          ['RSP'],
          ['RSP'],
          [decl.name]
        );
        return;
      }

      if (decl.init.kind === 'Binary' && (decl.init.op === '+' || decl.init.op === '-')) {
        const leftName = decl.init.left.kind === 'Ident' ? decl.init.left.name : '';
        const rightName = decl.init.right.kind === 'Ident' ? decl.init.right.name : '';
        const leftSrc = leftName ? `DWORD PTR ${slotOf(leftName)}` : exprSummary(decl.init.left);
        const rightSrc = rightName ? `DWORD PTR ${slotOf(rightName)}` : exprSummary(decl.init.right);
        pushInstr(
          line,
          'mov',
          `eax, ${leftSrc}`,
          `MOV copies the first operand (${leftName || exprSummary(decl.init.left)}) from memory into CPU register EAX.`,
          ['RBP'],
          ['RAX'],
          leftName ? [leftName] : []
        );
        pushInstr(
          line,
          decl.init.op === '+' ? 'add' : 'sub',
          `eax, ${rightSrc}`,
          `${decl.init.op === '+' ? 'ADD' : 'SUB'} ${decl.init.op === '+' ? 'adds' : 'subtracts'} ${rightName || exprSummary(decl.init.right)} into register EAX.`,
          ['RAX', 'RBP'],
          ['RAX', 'EFLAGS'],
          rightName ? [rightName] : []
        );
        pushInstr(
          line,
          'mov',
          `DWORD PTR ${slot}, eax`,
          `MOV writes the computed result from EAX back into stack memory at ${slot} ('${decl.name}').`,
          ['RAX', 'RBP'],
          [],
          [decl.name]
        );
      } else if (decl.init.kind === 'Unary' && decl.init.op === '&' && decl.init.operand.kind === 'Ident') {
        const targetVar = decl.init.operand.name;
        pushInstr(
          line,
          'lea',
          `rax, ${slotOf(targetVar)}`,
          `LEA (Load Effective Address) computes the memory address of '${targetVar}' and places that address in RAX.`,
          ['RBP'],
          ['RAX'],
          [targetVar]
        );
        pushInstr(
          line,
          'mov',
          `QWORD PTR ${slot}, rax`,
          `MOV stores the 64-bit address from RAX into pointer variable '${decl.name}' at ${slot}.`,
          ['RAX', 'RBP'],
          [],
          [decl.name]
        );
      } else if (decl.init.kind === 'Call') {
        if (decl.init.callee === 'malloc') {
          pushInstr(
            line,
            'mov',
            'edi, 4',
            'Passes the requested byte count into register EDI before calling malloc().',
            [],
            ['RDI']
          );
          pushInstr(
            line,
            'call',
            'malloc',
            'Calls the allocator to reserve memory on the Heap; returns the starting address in RAX.',
            ['RDI', 'RSP'],
            ['RAX', 'RSP']
          );
          pushInstr(
            line,
            'mov',
            `QWORD PTR ${slot}, rax`,
            `Stores the returned heap address from RAX into pointer '${decl.name}'.`,
            ['RAX', 'RBP'],
            [],
            [decl.name]
          );
        } else {
          pushInstr(
            line,
            'call',
            decl.init.callee,
            `Calls ${decl.init.callee}() and pushes the return address onto the stack.`,
            ['RSP'],
            ['RAX', 'RSP'],
            [decl.name]
          );
          pushInstr(
            line,
            'mov',
            `${ptrWord} ${slot}, ${decl.type.pointerDepth > 0 ? 'rax' : 'eax'}`,
            `Stores the return value from ${decl.type.pointerDepth > 0 ? 'RAX' : 'EAX'} into '${decl.name}'.`,
            ['RAX', 'RBP'],
            [],
            [decl.name]
          );
        }
      } else {
        const imm = exprSummary(decl.init);
        pushInstr(
          line,
          'mov',
          `${ptrWord} ${slot}, ${imm}`,
          `MOV stores the initial value (${imm}) directly into memory location ${slot} for variable '${decl.name}'.`,
          ['RBP'],
          [],
          [decl.name]
        );
      }
    };

    const visitExprStmt = (expr: Expr, line: number) => {
      if (expr.kind === 'Assign') {
        const a: AssignExpr = expr;
        if (a.target.kind === 'Unary' && a.target.op === '*' && a.target.operand.kind === 'Ident') {
          const ptrName = a.target.operand.name;
          pushInstr(
            line,
            'mov',
            `rax, QWORD PTR ${slotOf(ptrName)}`,
            `Loads the address stored inside pointer '${ptrName}' into register RAX.`,
            ['RBP'],
            ['RAX'],
            [ptrName]
          );
          pushInstr(
            line,
            'mov',
            `DWORD PTR [rax], ${exprSummary(a.value)}`,
            `Dereferences RAX ([rax]) and writes the new value directly to the target memory address.`,
            ['RAX'],
            [],
            [ptrName]
          );
          return;
        }
        if (a.target.kind === 'Subscript' && a.target.object.kind === 'Ident') {
          const arrName = a.target.object.name;
          pushInstr(
            line,
            'mov',
            `DWORD PTR ${slotOf(arrName)}[idx*4], ${exprSummary(a.value)}`,
            `Computes base address + index * element_size and writes the value into '${arrName}[...]'.`,
            ['RBP'],
            [],
            [arrName]
          );
          return;
        }
        if (a.target.kind === 'Ident') {
          const vName = a.target.name;
          if (a.value.kind === 'Binary' && (a.value.op === '+' || a.value.op === '-')) {
            pushInstr(
              line,
              'mov',
              `eax, DWORD PTR ${slotOf(vName)}`,
              `Loads current value of '${vName}' into register EAX.`,
              ['RBP'],
              ['RAX'],
              [vName]
            );
            pushInstr(
              line,
              a.value.op === '+' ? 'add' : 'sub',
              `eax, ${exprSummary(a.value.right)}`,
              `Performs arithmetic on EAX.`,
              ['RAX'],
              ['RAX', 'EFLAGS']
            );
            pushInstr(
              line,
              'mov',
              `DWORD PTR ${slotOf(vName)}, eax`,
              `Writes updated value from EAX back to '${vName}' in memory.`,
              ['RAX', 'RBP'],
              [],
              [vName]
            );
          } else {
            pushInstr(
              line,
              'mov',
              `DWORD PTR ${slotOf(vName)}, ${exprSummary(a.value)}`,
              `Updates memory slot for '${vName}' with the new value.`,
              ['RBP'],
              [],
              [vName]
            );
          }
          return;
        }
      }

      if (expr.kind === 'Call') {
        if (expr.callee === 'free') {
          const argName = expr.args[0]?.kind === 'Ident' ? expr.args[0].name : 'ptr';
          pushInstr(
            line,
            'mov',
            `rdi, QWORD PTR ${slotOf(argName)}`,
            `Copies heap address from '${argName}' into RDI as the argument to free().`,
            ['RBP'],
            ['RDI'],
            [argName]
          );
          pushInstr(
            line,
            'call',
            'free',
            `Releases the heap memory block pointed to by RDI back to the allocator.`,
            ['RDI', 'RSP'],
            ['RSP'],
            [argName]
          );
        } else {
          pushInstr(
            line,
            'call',
            expr.callee,
            `Calls ${expr.callee}() with arguments passed per the x86-64 ABI.`,
            ['RDI', 'RSI', 'RSP'],
            ['RAX', 'RSP']
          );
        }
      } else if (expr.kind === 'Unary' && (expr.op === '++' || expr.op === '--')) {
        const targetName = expr.operand.kind === 'Ident' ? expr.operand.name : 'var';
        pushInstr(
          line,
          expr.op === '++' ? 'add' : 'sub',
          `DWORD PTR ${slotOf(targetName)}, 1`,
          `${expr.op === '++' ? 'Increments' : 'Decrements'} '${targetName}' in memory by 1.`,
          ['RBP'],
          ['EFLAGS'],
          [targetName]
        );
      } else if (expr.kind === 'Delete') {
        pushInstr(
          line,
          'call',
          'operator delete',
          `Calls C++ operator delete to release the heap allocation.`,
          ['RDI', 'RSP'],
          ['RSP']
        );
      } else if (expr.kind === 'CoutChain') {
        pushInstr(
          line,
          'call',
          'std::ostream::operator<<',
          `Sends formatted output values to the standard output stream (stdout).`,
          ['RDI', 'RSI', 'RSP'],
          ['RAX', 'RSP']
        );
      }
    };

    visitStmt(fn.body);
    linesOut.push('');
  };

  for (const decl of ast.decls) {
    if (decl.kind === 'FunctionDecl') {
      visitFunction(decl);
    } else if (decl.kind === 'VarDeclStmt') {
      pushInstr(
        decl.loc.line,
        '.data / .bss',
        `${decl.name}`,
        `Static storage allocation for global variable '${decl.name}' (${decl.init ? 'initialized in .data' : 'zero-initialized in .bss'}).`,
        [],
        [],
        [decl.name]
      );
    }
  }

  return { lineMap, fullText: linesOut.join('\n') };
}
