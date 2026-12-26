import { describe, expect, it } from 'vitest';
import { simulateProgram } from '../interpreter';
import { EXAMPLES } from '../../data/examples';
import { getVariablesForHoveredLine } from '../../utils/hoverVariableInfo';
import {
  lookupHoverTokenAtPosition,
  syncCodeToHoverDatabase,
} from '../../db/hoverDatabase';
import { buildCubicPath } from '../../components/PointerArrowsOverlay';
import { explainSelectedStatement } from '../../services/selectionAiService';
import {
  DATA_STRUCTURE_SECTIONS,
  DETECT_LOOP_SOLUTION,
  FIND_MIDDLE_SOLUTION,
  MERGE_LISTS_RECURSIVE_SOLUTION,
  MERGE_LISTS_SOLUTION,
  MERGE_SORT_SOLUTION,
  MERGE_SORT_STARTER,
  STACK_CREATE_SOLUTION,
  STACK_CREATE_STARTER,
  STACK_TEST_CASES,
  buildLinkedListProgram,
  computeExpectedStackState,
  parseStackOpsInput,
  runLinkedListFunctionOnly,
  runStackProgramOnly,
} from '../../data/dsQuestions';
import {
  buildMergeSortTree,
  detectExecutionPhase,
  extractLinkedListVisualSnapshot,
  findNextMilestoneStep,
} from '../../utils/pointerTracker';
import { extractStackVisualSnapshot } from '../../utils/stackTracker';

describe('CodeLenzs Educational Simulator', () => {
  it('simulates int, char, and float with accurate little-endian bytes', () => {
    const code = `#include <stdio.h>
int main() {
    int a = 258;
    char b = 'A';
    float c = 5.5;
    return 0;
}`;
    const trace = simulateProgram(code, 'c');
    expect(trace.compileError).toBeUndefined();
    expect(trace.steps.length).toBeGreaterThanOrEqual(4);

    // After float c = 5.5 (step index 3)
    const step = trace.steps[3];
    const varA = step.blocks.find((b) => b.name === 'a');
    const varB = step.blocks.find((b) => b.name === 'b');
    const varC = step.blocks.find((b) => b.name === 'c');

    expect(varA).toBeDefined();
    expect(varA?.size).toBe(4);
    expect(varA?.bytes).toEqual([0x02, 0x01, 0x00, 0x00]); // 258 in little-endian
    expect(varA?.isSimulated).toBe(true);

    expect(varB?.size).toBe(1);
    expect(varB?.bytes).toEqual([65]); // 'A'

    expect(varC?.size).toBe(4);
    expect(varC?.status).toBe('allocated');
  });

  it('tracks pointers, dereferencing, and pointer arrows', () => {
    const code = `int main() {
    int a = 10;
    int *p = &a;
    *p = 50;
    return 0;
}`;
    const trace = simulateProgram(code, 'c');
    expect(trace.compileError).toBeUndefined();

    const derefStep = trace.steps[3]; // *p = 50
    const varA = derefStep.blocks.find((b) => b.name === 'a');
    const varP = derefStep.blocks.find((b) => b.name === 'p');

    expect(varA?.value).toBe('50');
    expect(varA?.status).toBe('modified');
    expect(varP?.isPointer).toBe(true);
    expect(varP?.pointsToId).toBe(varA?.id);
    expect(derefStep.pointerConnections.length).toBe(1);
    expect(derefStep.pointerConnections[0].status).toBe('valid');
  });

  it('detects null and dangling pointer dereference errors instead of silently succeeding', () => {
    const nullCode = `#include <stdlib.h>
int main() {
    int *p = NULL;
    *p = 10;
    return 0;
}`;
    const nullTrace = simulateProgram(nullCode, 'c');
    const lastNull = nullTrace.steps[nullTrace.steps.length - 1];
    expect(lastNull.error?.type).toBe('runtime');
    expect(lastNull.error?.message).toMatch(/Null pointer/i);

    const danglingCode = `#include <stdlib.h>
int main() {
    int *p = (int *)malloc(sizeof(int));
    *p = 10;
    free(p);
    *p = 20;
    return 0;
}`;
    const danglingTrace = simulateProgram(danglingCode, 'c');
    const lastDangling = danglingTrace.steps[danglingTrace.steps.length - 1];
    expect(lastDangling.error?.type).toBe('runtime');
    expect(lastDangling.error?.message).toMatch(/Dangling/i);
  });

  it('allocates contiguous array cells and highlights only modified element', () => {
    const code = `int main() {
    int arr[4] = {10, 20, 30, 40};
    arr[2] = 99;
    return 0;
}`;
    const trace = simulateProgram(code, 'c');
    const modStep = trace.steps[2];
    const arr = modStep.blocks.find((b) => b.name === 'arr');

    expect(arr?.isArray).toBe(true);
    expect(arr?.elements?.length).toBe(4);
    expect(arr?.elements?.[0].status).toBe('normal');
    expect(arr?.elements?.[2].status).toBe('modified');
    expect(arr?.elements?.[2].value).toBe('99');

    // Contiguous addresses spaced by 4 bytes
    const a0 = arr!.elements![0].addressNum;
    const a1 = arr!.elements![1].addressNum;
    const a2 = arr!.elements![2].addressNum;
    expect(a1 - a0).toBe(4);
    expect(a2 - a1).toBe(4);
  });

  it('handles recursion with multiple isolated stack frames', () => {
    const code = `int fact(int n) {
    if (n <= 1) return 1;
    return n * fact(n - 1);
}
int main() {
    int r = fact(3);
    return 0;
}`;
    const trace = simulateProgram(code, 'c');
    expect(trace.compileError).toBeUndefined();
    const maxStackDepth = Math.max(...trace.steps.map((s) => s.callStack.length));
    expect(maxStackDepth).toBe(4); // main -> fact(3) -> fact(2) -> fact(1)
  });

  it('distinguishes pass by value, pass by reference (&), and pass by pointer (*)', () => {
    const code = `void byVal(int x) { x = 999; }
void byRef(int &x) { x = x + 10; }
void byPtr(int *p) { *p = *p + 5; }
int main() {
    int a = 10;
    byVal(a);
    byRef(a);
    byPtr(&a);
    return 0;
}`;
    const trace = simulateProgram(code, 'cpp');
    expect(trace.compileError).toBeUndefined();
    const beforeExit = trace.steps[trace.steps.length - 2];
    expect(beforeExit.error).toBeUndefined();
    const varA = beforeExit.blocks.find((b) => b.name === 'a');
    expect(varA?.value).toBe('25'); // 10 -> unchanged byVal -> +10 byRef -> +5 byPtr = 25

    // Verify reference parameter creates an arrow connection to caller's `a`
    const insideByRef = trace.steps.find(
      (s) => s.activeFunction === 'byRef' && s.blocks.some((b) => b.name === 'x' && b.isReference)
    );
    expect(insideByRef).toBeDefined();
    expect(insideByRef!.pointerConnections.some((c) => c.label === '&x')).toBe(true);

    // const reference parameter rejects writes
    const errConstRef = simulateProgram(
      'void f(const int &r) { r = 5; } int main() { int a = 1; f(a); return 0; }',
      'cpp'
    );
    expect(errConstRef.steps[errConstRef.steps.length - 1].error?.message).toMatch(/read-only/i);

    // Hover reading for reference param
    expect(getVariablesForHoveredLine(code, 2, insideByRef!, 'beginner')[0].howToSay).toContain(
      'reference (&) alias'
    );
  });

  it('handles every const + pointer combination and generates plain-English declaration readings', () => {
    const code = `int main() {
    int a = 10;
    int b = 20;
    const int *p1 = &a;
    p1 = &b;
    int * const p2 = &a;
    *p2 = 30;
    const int * const p3 = &a;
    int * const *pp = &p2;
    void *vp = &a;
    return 0;
}`;
    const trace = simulateProgram(code, 'c');
    expect(trace.compileError).toBeUndefined();
    const beforeExit = trace.steps[trace.steps.length - 2];
    expect(beforeExit.error).toBeUndefined();

    // Mutating *p1 when p1 is `const int *` must error
    const errP1 = simulateProgram('int main() { int a = 1; const int *p = &a; *p = 2; return 0; }', 'c');
    expect(errP1.steps[errP1.steps.length - 1].error?.message).toMatch(/read-only/i);

    // Reassigning p2 when p2 is `int * const` must error
    const errP2 = simulateProgram('int main() { int a = 1, b = 2; int * const p = &a; p = &b; return 0; }', 'c');
    expect(errP2.steps[errP2.steps.length - 1].error?.message).toMatch(/read-only/i);

    // Mutating *p3 or p3 when `const int * const` must error
    const errP3 = simulateProgram('int main() { int a = 1; const int * const p = &a; *p = 2; return 0; }', 'c');
    expect(errP3.steps[errP3.steps.length - 1].error?.message).toMatch(/read-only/i);

    // Verify "How to Read It" phrases on hovered lines
    expect(getVariablesForHoveredLine(code, 2, beforeExit, 'beginner')[0].howToSay).toBe(
      'a is a variable of type int.'
    );
    expect(getVariablesForHoveredLine(code, 4, beforeExit, 'beginner')[0].howToSay).toBe(
      'p1 is a pointer (*) to a constant int.'
    );
    expect(getVariablesForHoveredLine(code, 6, beforeExit, 'beginner')[0].howToSay).toBe(
      'p2 is a constant pointer (* const) to an int.'
    );
    expect(getVariablesForHoveredLine(code, 8, beforeExit, 'beginner')[0].howToSay).toBe(
      'p3 is a constant pointer (* const) to a constant int.'
    );
    expect(getVariablesForHoveredLine(code, 9, beforeExit, 'beginner')[0].howToSay).toBe(
      'pp is a pointer (*) to a constant pointer (* const) to an int.'
    );
    expect(getVariablesForHoveredLine(code, 10, beforeExit, 'beginner')[0].howToSay).toContain(
      'pointer (*) to void'
    );
  });

  it('persists static local variables across calls and provides hover storage/const info', () => {
    const code = `int bump() {
    static int calls = 0;
    calls = calls + 1;
    return calls;
}
int main() {
    const int limit = 2;
    int uninit;
    int a = bump();
    int b = bump();
    return 0;
}`;
    const trace = simulateProgram(code, 'c');
    expect(trace.compileError).toBeUndefined();

    // After second bump() call, static variable `calls` should equal 2 in .data
    const last = trace.steps[trace.steps.length - 1];
    const callsBlock = last.blocks.find((b) => b.name === 'calls');
    expect(callsBlock).toBeDefined();
    expect(callsBlock?.storageClass).toBe('static');
    expect(callsBlock?.region).toBe('data');
    expect(callsBlock?.value).toBe('2');

    // Hover info for const, uninitialized auto, and static lines
    const constHover = getVariablesForHoveredLine(code, 7, last, 'beginner');
    expect(constHover[0].isConst).toBe(true);
    expect(constHover[0].constEffect).toMatch(/Read-only/i);

    const uninitHover = getVariablesForHoveredLine(code, 8, last, 'beginner');
    expect(uninitHover[0].initialized).toBe(false);
    expect(uninitHover[0].storageClass).toBe('auto');
    expect(uninitHover[0].importantNotes.some((n) => /uninitialized/i.test(n))).toBe(true);

    const staticHover = getVariablesForHoveredLine(code, 2, last, 'beginner');
    expect(staticHover[0].storageClass).toBe('static');
    expect(staticHover[0].storageEffect).toMatch(/Keeps its value/i);
  });

  it('records a call-handoff step on the caller line before entering the callee', () => {
    const code = `int add(int a, int b) {
    return a + b;
}
int main() {
    int x = add(3, 4);
    return 0;
}`;
    const trace = simulateProgram(code, 'c');
    expect(trace.compileError).toBeUndefined();
    const callIdx = trace.steps.findIndex(
      (s) => s.activeFunction === 'main' && s.sourceLine === 5 && /calls add\(\)/i.test(s.beginnerExplanation)
    );
    expect(callIdx).toBeGreaterThanOrEqual(0);
    expect(trace.steps[callIdx + 1].activeFunction).toBe('add');
    expect(trace.steps[callIdx + 1].sourceLine).toBe(1);
  });

  it('rejects modification of const variables', () => {
    const trace = simulateProgram('int main() { const int a = 10; a = 20; return 0; }', 'c');
    const last = trace.steps[trace.steps.length - 1];
    expect(last.error).toBeDefined();
    expect(last.error?.message).toMatch(/read-only variable 'a'/i);
  });

  it('never fabricates CPU register values in browser simulator mode', () => {
    const trace = simulateProgram('int main() { int x = 5; return 0; }', 'c');
    expect(trace.steps[0].registersAvailable).toBe(false);
    expect(trace.steps[0].registers).toEqual([]);
    expect(trace.assemblySourceMode).toBe('illustrative');
  });

  it('supports realloc, C++ new(val), and stack shrinkage on function return', () => {
    const cCode = `#include <stdlib.h>
int *helper(int v) {
    int temp = v * 2;
    int *h = (int *)malloc(sizeof(int));
    *h = temp;
    return h;
}
int main() {
    int a = 5;
    int *p = helper(a);
    p = (int *)realloc(p, 2 * sizeof(int));
    p[1] = 88;
    free(p);
    return 0;
}`;
    const trace = simulateProgram(cCode, 'c');
    expect(trace.compileError).toBeUndefined();

    // Find max active stack count inside helper(), then verify active stack shrinks after helper() returns
    const maxStackCount = Math.max(
      ...trace.steps.map((s) => s.blocks.filter((b) => b.region === 'stack' && b.status !== 'released').length)
    );
    const afterReturnStep = trace.steps.find(
      (s) => s.activeFunction === 'main' && s.blocks.some((b) => b.name === 'p' && b.pointsToId)
    );
    expect(afterReturnStep).toBeDefined();
    const afterStackCount = afterReturnStep!.blocks.filter(
      (b) => b.region === 'stack' && b.status !== 'released'
    ).length;
    expect(afterStackCount).toBeLessThan(maxStackCount);

    // Check realloc copied p[0]=10 and wrote p[1]=88
    const p1Step = trace.steps.find((s) =>
      s.blocks.some((b) => b.region === 'heap' && b.isArray && b.elements?.[1]?.value === '88')
    );
    expect(p1Step).toBeDefined();

    // C++ new int(42)
    const cppTrace = simulateProgram('int main() { int *p = new int(42); delete p; return 0; }', 'cpp');
    expect(cppTrace.compileError).toBeUndefined();
    expect(cppTrace.steps[1].blocks.some((b) => b.region === 'heap' && b.value === '42')).toBe(true);
  });

  it('executes all built-in non-error examples cleanly', () => {
    for (const ex of EXAMPLES) {
      const trace = simulateProgram(ex.code, ex.language);
      expect(trace.compileError, `Example ${ex.id} failed to parse`).toBeUndefined();
      expect(trace.steps.length, `Example ${ex.id} produced no steps`).toBeGreaterThan(0);
      if (ex.id !== 'dangling-pointer-error') {
        const last = trace.steps[trace.steps.length - 1];
        expect(last.error, `Example ${ex.id} had unexpected runtime error`).toBeUndefined();
      }
    }
  });

  it('indexes symbols on edit and hovers only the exact token under the cursor', () => {
    const code = `#include <stdio.h>
#define MAX_LEN 16
struct Node { int val; };
int add(int x, int y) { return x + y; }
int main() {
    const int a = 10;
    int b = 20;
    int c = a + b;
    struct Node n;
    n.val = MAX_LEN;
    return 0;
}`;
    syncCodeToHoverDatabase(code, 'c');
    const trace = simulateProgram(code, 'c');
    const last = trace.steps[trace.steps.length - 1];

    // Line 8: `    int c = a + b;`
    // Hovering over `a` (column 13) returns ONLY `a`, not `b` or `c`
    const hoverA = lookupHoverTokenAtPosition(
      code,
      'c',
      8,
      13,
      last,
      'beginner',
      trace.lineAssemblyMap
    );
    expect(hoverA?.kind).toBe('variable');
    if (hoverA?.kind === 'variable') {
      expect(hoverA.variable.name).toBe('a');
      expect(hoverA.variable.isConst).toBe(true);
    }

    // Hovering over `int` keyword on line 8 (column 6) returns ONLY syntax entry for `int`
    const hoverInt = lookupHoverTokenAtPosition(
      code,
      'c',
      8,
      6,
      last,
      'beginner',
      trace.lineAssemblyMap
    );
    expect(hoverInt?.kind).toBe('syntax');
    if (hoverInt?.kind === 'syntax') {
      expect(hoverInt.syntaxEntry.key).toBe('int');
    }

    // Hovering over `add` function on line 4 returns function details
    const hoverFn = lookupHoverTokenAtPosition(
      code,
      'c',
      4,
      6,
      last,
      'beginner',
      trace.lineAssemblyMap
    );
    expect(hoverFn?.kind).toBe('function');
    if (hoverFn?.kind === 'function') {
      expect(hoverFn.fn.name).toBe('add');
    }

    // Hovering over `n.val` member `.val` on line 10 returns field details
    const hoverField = lookupHoverTokenAtPosition(
      code,
      'c',
      10,
      8,
      last,
      'beginner',
      trace.lineAssemblyMap
    );
    expect(hoverField?.kind).toBe('field');
    if (hoverField?.kind === 'field') {
      expect(hoverField.field.fieldName).toBe('val');
      expect(hoverField.field.structName).toBe('Node');
    }

    // Hovering over `#define` macro MAX_LEN on line 10 returns macro details
    const hoverMacro = lookupHoverTokenAtPosition(
      code,
      'c',
      10,
      16,
      last,
      'beginner',
      trace.lineAssemblyMap
    );
    expect(hoverMacro?.kind).toBe('macro');
    if (hoverMacro?.kind === 'macro') {
      expect(hoverMacro.macro.value).toBe('16');
    }

    // Hovering over `<stdio.h>` on line 1 returns header entry
    const hoverHeader = lookupHoverTokenAtPosition(
      code,
      'c',
      1,
      12,
      last,
      'beginner',
      trace.lineAssemblyMap
    );
    expect(hoverHeader?.kind).toBe('syntax');
    if (hoverHeader?.kind === 'syntax') {
      expect(hoverHeader.syntaxEntry.category).toBe('Header');
    }

    // Partial incomplete code mid-typing still indexes immediately via fallback scanner
    const partial = `int main() {\n    const int typingNow = 42`;
    syncCodeToHoverDatabase(partial, 'c');
    const hoverPartial = lookupHoverTokenAtPosition(partial, 'c', 2, 16, null, 'beginner', {});
    expect(hoverPartial?.kind).toBe('variable');
    if (hoverPartial?.kind === 'variable') {
      expect(hoverPartial.variable.name).toBe('typingNow');
      expect(hoverPartial.variable.isConst).toBe(true);
    }
  });

  it('routes pointer arrows dynamically across columns and narrow widths', () => {
    // 2-column layout: Stack card on left (20..220) -> Heap card on right (280..480)
    const twoCol = buildCubicPath(20, 220, 120, 280, 480, 140, 520, 0);
    expect(twoCol.x1).toBe(218); // starts at right edge of source
    expect(twoCol.pathD).toContain('283 135'); // lands cleanly on left edge of target

    // 1-column narrow layout: both cards stacked vertically (20..260), narrow container (270px)
    const narrowSameCol = buildCubicPath(20, 260, 120, 20, 260, 280, 270, 0);
    // Must stay inside container bounds rather than bulging past 270px
    const ctrlMatch = narrowSameCol.pathD.match(/C ([\d.]+)/);
    expect(ctrlMatch).not.toBeNull();
    expect(Number(ctrlMatch![1])).toBeLessThanOrEqual(270);
  });

  it('explains only the selected statement using full program context', () => {
    const code = `void adjust(int copyVal, int &refVal) {
    copyVal = copyVal + 1;
    refVal = refVal + 10;
}
int main() {
    int a = 10;
    int unrelated = 99;
    int *p = &a;
    *p = 50;
    adjust(a, a);
    return 0;
}`;
    const trace = simulateProgram(code, 'cpp');
    const stepOnPtrWrite =
      trace.steps.find((s) => s.sourceLine === 9) ?? trace.steps[trace.steps.length - 1];

    // Select ONLY `*p = 50;` on line 9: must identify `a` via program context and exclude `unrelated`
    const ptrRes = explainSelectedStatement(
      code,
      'cpp',
      { text: '*p = 50;', startLine: 9, startColumn: 5, endLine: 9, endColumn: 13 },
      trace,
      stepOnPtrWrite,
      'beginner'
    );
    expect(ptrRes.statementKind).toBe('Pointer Dereference Write');
    expect(ptrRes.programConclusion).toMatch(/points to `a`/i);
    expect(ptrRes.contextSymbols.some((s) => s.name === 'unrelated')).toBe(false);

    // Select ONLY `adjust(a, a);` on line 10: concludes by-value vs by-reference effects from adjust()
    const callRes = explainSelectedStatement(
      code,
      'cpp',
      { text: 'adjust(a, a);', startLine: 10, startColumn: 5, endLine: 10, endColumn: 18 },
      trace,
      trace.steps[trace.steps.length - 1],
      'beginner'
    );
    expect(callRes.statementKind).toBe('Function Call');
    expect(callRes.programConclusion).toMatch(/copyVal/i);
    expect(callRes.programConclusion).toMatch(/refVal/i);
    expect(callRes.programConclusion).toMatch(/reference/i);
  });

  it('explains Node* next as a pointer to type Node on selection and hover', () => {
    const code = `struct Node {
    int data;
    struct Node* next;
};`;
    syncCodeToHoverDatabase(code, 'c');

    const selRes = explainSelectedStatement(
      code,
      'c',
      { text: 'Node* next', startLine: 3, startColumn: 12, endLine: 3, endColumn: 22 },
      null,
      null,
      'beginner'
    );
    expect(selRes.statementKind).toBe('Pointer Member Field');
    expect(selRes.summary).toMatch(/next is a pointer.*Node/i);
    expect(selRes.programConclusion).toMatch(/pointer to type `Node`/i);

    // Ctrl+Hover on `next` on line 3 (`    struct Node* next;`)
    const hoverNext = lookupHoverTokenAtPosition(code, 'c', 3, 19, null, 'beginner', {});
    expect(hoverNext?.kind).toBe('field');
    if (hoverNext?.kind === 'field') {
      expect(hoverNext.field.howToSay).toMatch(/next is a pointer.*Node/i);
    }
  });

  it('shows parameter types, return type, and 2-3 line summary when hovering over any function', () => {
    const code = `#include <stdlib.h>
int add(int a, int b) {
    int sum = a + b;
    return sum;
}
int main() {
    int *p = (int *)malloc(sizeof(int));
    int r = add(2, 3);
    free(p);
    return 0;
}`;
    syncCodeToHoverDatabase(code, 'c');

    // User-defined function `add` on call line 8
    const hoverAdd = lookupHoverTokenAtPosition(code, 'c', 8, 14, null, 'beginner', {});
    expect(hoverAdd?.kind).toBe('function');
    if (hoverAdd?.kind === 'function') {
      expect(hoverAdd.fn.returnType).toBe('int');
      expect(hoverAdd.fn.params.map((p) => p.type)).toEqual(['int', 'int']);
      expect(hoverAdd.fn.summaryLines.length).toBe(3);
    }

    // Built-in function `malloc` on line 7
    const hoverMalloc = lookupHoverTokenAtPosition(code, 'c', 7, 23, null, 'beginner', {});
    expect(hoverMalloc?.kind).toBe('syntax');
    if (hoverMalloc?.kind === 'syntax') {
      expect(hoverMalloc.syntaxEntry.category).toBe('Function');
      expect(hoverMalloc.syntaxEntry.returnType).toBe('void *');
      expect(hoverMalloc.syntaxEntry.paramTypes).toBe('size_t bytes');
      expect(hoverMalloc.syntaxEntry.summaryLines?.length).toBe(3);
    }
  });

  it('advances execution past return 0 onto closing brace and empties the entire stack', () => {
    const code = `int g = 42;
int main() {
    int a = 10;
    int b = 20;
    return 0;
}`;
    const trace = simulateProgram(code, 'c');
    expect(trace.compileError).toBeUndefined();

    const returnStep = trace.steps[trace.steps.length - 2];
    const finalStep = trace.steps[trace.steps.length - 1];

    expect(returnStep.sourceLine).toBe(5);
    expect(returnStep.callStack.length).toBe(1);
    expect(returnStep.blocks.some((b) => b.region === 'stack' && b.status === 'released')).toBe(true);

    // Final step moves past `return 0;` to `}` on line 6 and empties the entire Stack
    expect(finalStep.sourceLine).toBe(6);
    expect(finalStep.callStack).toEqual([]);
    expect(finalStep.blocks.filter((b) => b.region === 'stack')).toEqual([]);
    // Globals in .data remain intact
    expect(finalStep.blocks.some((b) => b.name === 'g' && b.region === 'data')).toBe(true);
  });

  it('solves findMiddle linked list test cases in C and C++ including uncast malloc', () => {
    const cOdd = buildLinkedListProgram('c', FIND_MIDDLE_SOLUTION.c, [10, 20, 30, 40, 50]);
    const traceOdd = simulateProgram(cOdd, 'c');
    expect(traceOdd.compileError).toBeUndefined();
    expect(traceOdd.steps[traceOdd.steps.length - 1].error).toBeUndefined();
    expect(traceOdd.steps[traceOdd.steps.length - 1].consoleOutput).toContain('Middle element: 30');

    const cppEven = buildLinkedListProgram('cpp', FIND_MIDDLE_SOLUTION.cpp, [10, 20, 30, 40]);
    const traceEven = simulateProgram(cppEven, 'cpp');
    expect(traceEven.compileError).toBeUndefined();
    expect(traceEven.steps[traceEven.steps.length - 1].error).toBeUndefined();
    expect(traceEven.steps[traceEven.steps.length - 1].consoleOutput).toContain('Middle element: 30');

    // Uncast C malloc(sizeof(struct Node))
    const uncastC = `#include <stdio.h>
#include <stdlib.h>
struct Node { int data; struct Node *next; };
int main() {
    struct Node *n1 = malloc(sizeof(struct Node));
    n1->data = 99;
    n1->next = NULL;
    printf("val=%d\\n", n1->data);
    free(n1);
    return 0;
}`;
    const traceUncast = simulateProgram(uncastC, 'c');
    expect(traceUncast.compileError).toBeUndefined();
    expect(traceUncast.steps[traceUncast.steps.length - 1].consoleOutput).toContain('val=99');

    // Function-only execution hides main(), starts directly at findMiddle line 1, and remaps line numbers
    const fnOnlyTrace = runLinkedListFunctionOnly('c', FIND_MIDDLE_SOLUTION.c, [10, 20, 30, 40, 50], 'findMiddle');
    expect(fnOnlyTrace.compileError).toBeUndefined();
    expect(fnOnlyTrace.steps.length).toBeGreaterThan(2);
    expect(fnOnlyTrace.steps[0].activeFunction).toBe('findMiddle');
    expect(fnOnlyTrace.steps[0].sourceLine).toBe(1);
    expect(fnOnlyTrace.steps.every((s) => s.callStack.every((f) => f.functionName !== 'main'))).toBe(true);
    expect(fnOnlyTrace.steps[0].blocks.some((b) => b.name === 'n2')).toBe(false);
    expect(fnOnlyTrace.steps[fnOnlyTrace.steps.length - 1].consoleOutput).toContain('Middle element: 30');
  });

  it('tracks pointer creation, pointer-to-pointer links, and pointer updates visually for linked lists', () => {
    const code = `#include <stdio.h>
#include <stdlib.h>
struct Node {
    int data;
    struct Node *next;
};
int main() {
    struct Node *n1 = (struct Node *)malloc(sizeof(struct Node));
    n1->data = 10;
    struct Node *n2 = (struct Node *)malloc(sizeof(struct Node));
    n2->data = 20;
    n1->next = n2;
    n2->next = NULL;
    struct Node *slow = n1;
    struct Node **pp = &slow;
    slow = slow->next;
    free(n2);
    free(n1);
    return 0;
}`;
    const trace = simulateProgram(code, 'c');
    expect(trace.compileError).toBeUndefined();

    // Right after n2->data = 20 (line 11), n2 is a new unlinked node below main chain [10]
    const n2DataIdx = trace.steps.findIndex((s) => s.sourceLine === 11);
    const n1LinkIdx = trace.steps.findIndex((s) => s.sourceLine === 12);
    const snapBeforeLink = extractLinkedListVisualSnapshot(
      trace.steps[n2DataIdx - 1],
      trace.steps[n2DataIdx]
    );
    expect(snapBeforeLink.chainNodes.map((n) => n.dataValue)).toEqual(['10']);
    expect(snapBeforeLink.pendingNodes.map((n) => n.dataValue)).toEqual(['20']);
    expect(snapBeforeLink.pendingNodes[0].dataChanged).toBe(true);
    expect(snapBeforeLink.pendingNodes[0].previousDataValue).toBe('?');

    const snapAfterLink = extractLinkedListVisualSnapshot(
      trace.steps[n1LinkIdx - 1],
      trace.steps[n1LinkIdx]
    );
    expect(snapAfterLink.chainNodes.map((n) => n.dataValue)).toEqual(['10', '20']);
    expect(snapAfterLink.chainNodes[0].nextUpdated).toBe(true);
    expect(snapAfterLink.pendingNodes).toEqual([]);

    // Find step where slow is created (line 14), pp is created (line 15), and slow is updated (line 16)
    const slowCreateIdx = trace.steps.findIndex((s) => s.sourceLine === 14);
    const ppCreateIdx = trace.steps.findIndex((s) => s.sourceLine === 15);
    const slowUpdateIdx = trace.steps.findIndex((s) => s.sourceLine === 16);

    expect(slowCreateIdx).toBeGreaterThan(0);
    expect(ppCreateIdx).toBeGreaterThan(slowCreateIdx);
    expect(slowUpdateIdx).toBeGreaterThan(ppCreateIdx);

    const snapCreateSlow = extractLinkedListVisualSnapshot(
      trace.steps[slowCreateIdx - 1],
      trace.steps[slowCreateIdx]
    );
    expect(snapCreateSlow.events.some((e) => e.kind === 'created' && e.pointerName === 'slow')).toBe(true);
    expect(snapCreateSlow.nodes.map((n) => n.dataValue)).toEqual(['10', '20']);

    const snapCreatePp = extractLinkedListVisualSnapshot(
      trace.steps[ppCreateIdx - 1],
      trace.steps[ppCreateIdx]
    );
    const ppPtr = snapCreatePp.variablePointers.find((p) => p.name === 'pp');
    expect(ppPtr?.pointsToPointer).toBe(true);
    expect(ppPtr?.targetPointerName).toBe('slow');
    expect(snapCreatePp.events.some((e) => e.kind === 'ptr-to-ptr' && e.pointerName === 'pp')).toBe(true);

    const snapUpdateSlow = extractLinkedListVisualSnapshot(
      trace.steps[slowUpdateIdx - 1],
      trace.steps[slowUpdateIdx]
    );
    const slowAfter = snapUpdateSlow.variablePointers.find((p) => p.name === 'slow');
    expect(slowAfter?.changeKind).toBe('updated');
    expect(slowAfter?.previousTargetLabel).toContain('10');
    expect(slowAfter?.targetLabel).toContain('20');
    expect(snapUpdateSlow.events.some((e) => e.kind === 'updated' && e.pointerName === 'slow')).toBe(true);
  });

  it('executes recursive Merge Sort on Linked List (C and C++) and visualizes recursion frames and merge sub-chains', () => {
    const cSortTrace = runLinkedListFunctionOnly(
      'c',
      MERGE_SORT_SOLUTION.c,
      [40, 10, 30, 20],
      'mergeSort',
      'sort'
    );
    expect(cSortTrace.compileError).toBeUndefined();
    const err = cSortTrace.steps.find((s) => s.error);
    expect(err).toBeUndefined();
    expect(cSortTrace.steps[cSortTrace.steps.length - 1].consoleOutput).toContain(
      'Sorted list: 10 20 30 40'
    );

    const cppSortTrace = runLinkedListFunctionOnly(
      'cpp',
      MERGE_SORT_SOLUTION.cpp,
      [50, 10, 40, 20, 30],
      'mergeSort',
      'sort'
    );
    expect(cppSortTrace.compileError).toBeUndefined();
    expect(cppSortTrace.steps.find((s) => s.error)).toBeUndefined();
    expect(cppSortTrace.steps[cppSortTrace.steps.length - 1].consoleOutput).toContain(
      'Sorted list: 10 20 30 40 50'
    );

    // Verify recursion depth (>1 nested mergeSort/mergeLists frames) and split/merge sub-chains
    const mergeStepIdx = cSortTrace.steps.findIndex((s) => s.activeFunction === 'mergeLists');
    expect(mergeStepIdx).toBeGreaterThan(0);

    const deepSnap = extractLinkedListVisualSnapshot(
      cSortTrace.steps[mergeStepIdx - 1],
      cSortTrace.steps[mergeStepIdx]
    );
    expect(deepSnap.recursionFrames.length).toBeGreaterThanOrEqual(2);
    expect(deepSnap.subChains.length).toBeGreaterThanOrEqual(2);

    // Verify Dividing vs Merging phase detection across Merge Sort execution
    const phases = cSortTrace.steps.map((s, idx) =>
      detectExecutionPhase(
        idx > 0 ? cSortTrace.steps[idx - 1] : null,
        s,
        MERGE_SORT_SOLUTION.c,
        'sort'
      )
    );
    expect(phases.some((p) => p.phase === 'dividing' && p.subAction === 'find-middle')).toBe(true);
    expect(phases.some((p) => p.phase === 'dividing' && p.subAction === 'split-link')).toBe(true);
    expect(phases.some((p) => p.phase === 'dividing' && p.subAction === 'base-case')).toBe(true);
    expect(phases.some((p) => p.phase === 'merging' && p.subAction === 'merge-compare')).toBe(true);
    expect(phases.some((p) => p.phase === 'merging' && p.subAction === 'merge-link')).toBe(true);

    // Default MERGE_SORT_STARTER program is also complete and sorts out of the box
    const starterSortTrace = runLinkedListFunctionOnly(
      'c',
      MERGE_SORT_STARTER.c,
      [30, 20, 10],
      'mergeSort',
      'sort'
    );
    expect(starterSortTrace.compileError).toBeUndefined();
    expect(starterSortTrace.steps[starterSortTrace.steps.length - 1].consoleOutput).toContain(
      'Sorted list: 10 20 30'
    );

    // Once [40, 10] is sorted into 10 -> 40, it stays in a single sub-chain [10, 40] (not split into [40] and [10])
    const sortedLeftStepIdx = cSortTrace.steps.findIndex((s) => {
      if (s.activeFunction !== 'mergeSort' || s.callStack.length !== 1) return false;
      const snap = extractLinkedListVisualSnapshot(null, s);
      return snap.subChains.some(
        (c) => c.nodes.map((n) => n.dataValue).join(',') === '10,40'
      );
    });
    expect(sortedLeftStepIdx).toBeGreaterThan(0);
    const finalSortSnap = extractLinkedListVisualSnapshot(
      cSortTrace.steps[cSortTrace.steps.length - 2],
      cSortTrace.steps[cSortTrace.steps.length - 1]
    );
    expect(finalSortSnap.subChains.length).toBe(1);
    expect(finalSortSnap.subChains[0].nodes.map((n) => n.dataValue)).toEqual([
      '10',
      '20',
      '30',
      '40',
    ]);

    // Verify Merge Sort Divide (top-down) & Merge (bottom-up) tree reconstruction
    const entryTree = buildMergeSortTree(cSortTrace.steps, 0);
    expect(entryTree.root?.initialValues).toEqual(['40', '10', '30', '20']);
    expect(entryTree.root?.status).toBe('dividing');

    const mergeTreeSnap = buildMergeSortTree(cSortTrace.steps, mergeStepIdx + 2);
    expect(mergeTreeSnap.root?.children.length).toBe(2);
    expect(mergeTreeSnap.root?.splitAfterNodeId).toBeDefined();
    expect(mergeTreeSnap.root?.children[0].initialValues).toEqual(['40', '10']);
    expect(mergeTreeSnap.root?.children[0].status).toBe('merging');
    expect(mergeTreeSnap.root?.children[0].startStepIndex).toBeGreaterThan(0);
    expect(mergeTreeSnap.root?.children[0].mergeStartStepIndex).toBe(mergeStepIdx);
    expect(mergeTreeSnap.root?.children[0].compareInfo).toEqual({
      leftVal: '40',
      rightVal: '10',
      winner: 'right',
    });

    const firstMilestone = findNextMilestoneStep(
      cSortTrace.steps,
      0,
      MERGE_SORT_SOLUTION.c,
      'sort'
    );
    expect(firstMilestone).toBeGreaterThan(0);
    expect(firstMilestone).toBeLessThan(cSortTrace.steps.length - 1);

    const finalTree = buildMergeSortTree(cSortTrace.steps, cSortTrace.steps.length - 1);
    expect(finalTree.root?.status).toBe('merged');
    expect(finalTree.root?.initialItems.map((x) => x.value)).toEqual(['40', '10', '30', '20']);
    expect(finalTree.root?.liveValues).toEqual(['10', '20', '30', '40']);
  });

  it('executes Merge Two Sorted Linked Lists (C and C++) and detects merging phase steps', () => {
    const cMergeTrace = runLinkedListFunctionOnly(
      'c',
      MERGE_LISTS_SOLUTION.c,
      [10, 30, 50],
      'mergeLists',
      'merge',
      [20, 40, 60]
    );
    expect(cMergeTrace.compileError).toBeUndefined();
    expect(cMergeTrace.steps.find((s) => s.error)).toBeUndefined();
    expect(cMergeTrace.steps[0].activeFunction).toBe('mergeLists');
    expect(cMergeTrace.steps[cMergeTrace.steps.length - 1].consoleOutput).toContain(
      'Merged list: 10 20 30 40 50 60'
    );

    const cppMergeTrace = runLinkedListFunctionOnly(
      'cpp',
      MERGE_LISTS_SOLUTION.cpp,
      [5, 35],
      'mergeLists',
      'merge',
      [10, 20, 40, 50]
    );
    expect(cppMergeTrace.compileError).toBeUndefined();
    expect(cppMergeTrace.steps.find((s) => s.error)).toBeUndefined();
    expect(cppMergeTrace.steps[cppMergeTrace.steps.length - 1].consoleOutput).toContain(
      'Merged list: 5 10 20 35 40 50'
    );

    // Entry step shows both left and right sub-chains, and every step detects merging phase
    const entrySnap = extractLinkedListVisualSnapshot(null, cMergeTrace.steps[0]);
    expect(entrySnap.subChains.length).toBe(2);
    expect(entrySnap.subChains.map((c) => c.roleLabel)).toEqual(['left', 'right']);

    const mergePhases = cMergeTrace.steps.map((s, idx) =>
      detectExecutionPhase(
        idx > 0 ? cMergeTrace.steps[idx - 1] : null,
        s,
        MERGE_LISTS_SOLUTION.c,
        'merge'
      )
    );
    expect(mergePhases.every((p) => p.phase === 'merging')).toBe(true);
    expect(mergePhases.some((p) => p.subAction === 'merge-compare')).toBe(true);
    expect(mergePhases.some((p) => p.subAction === 'merge-link')).toBe(true);
  });

  it('tracks stack frames and pending ->next empty box during recursive mergeLists (C and C++)', () => {
    const recTrace = runLinkedListFunctionOnly(
      'c',
      MERGE_LISTS_RECURSIVE_SOLUTION.c,
      [10, 30, 50],
      'mergeLists',
      'merge',
      [20, 40, 60]
    );
    expect(recTrace.compileError).toBeUndefined();
    expect(recTrace.steps.find((s) => s.error)).toBeUndefined();
    expect(recTrace.steps[recTrace.steps.length - 1].consoleOutput).toContain(
      'Merged list: 10 20 30 40 50 60'
    );

    const cppRecTrace = runLinkedListFunctionOnly(
      'cpp',
      MERGE_LISTS_RECURSIVE_SOLUTION.cpp,
      [5, 35],
      'mergeLists',
      'merge',
      [10, 20, 40, 50]
    );
    expect(cppRecTrace.compileError).toBeUndefined();
    expect(cppRecTrace.steps[cppRecTrace.steps.length - 1].consoleOutput).toContain(
      'Merged list: 5 10 20 35 40 50'
    );

    // At depth 3, waiting frames #1 and #2 have pendingNext pointing to node 10 and node 20
    const deepIdx = recTrace.steps.findIndex((s) => s.callStack.length >= 3);
    expect(deepIdx).toBeGreaterThan(0);

    const deepSnap = extractLinkedListVisualSnapshot(
      recTrace.steps[deepIdx - 1],
      recTrace.steps[deepIdx],
      MERGE_LISTS_RECURSIVE_SOLUTION.c
    );
    expect(deepSnap.recursionFrames.length).toBeGreaterThanOrEqual(3);
    expect(deepSnap.recursionFrames[0].pendingNext).toEqual(
      expect.objectContaining({
        pointerName: 'left',
        nodeValue: '10',
        calleeName: 'mergeLists',
      })
    );
    expect(deepSnap.recursionFrames[1].pendingNext).toEqual(
      expect.objectContaining({
        pointerName: 'right',
        nodeValue: '20',
        calleeName: 'mergeLists',
      })
    );
    // The two lists stay intact (not split into boxes) while active pointers move to the next node
    expect(deepSnap.subChains.length).toBe(2);
    expect(deepSnap.subChains[0].nodes.map((n) => n.dataValue)).toEqual(['10', '30', '50']);
    expect(deepSnap.subChains[1].nodes.map((n) => n.dataValue)).toEqual(['20', '40', '60']);

    const activeLeftPtr = deepSnap.variablePointers.find(
      (p) => p.frameId === deepSnap.activeFrameId && p.name === 'left'
    );
    const activeRightPtr = deepSnap.variablePointers.find(
      (p) => p.frameId === deepSnap.activeFrameId && p.name === 'right'
    );
    expect(activeLeftPtr?.targetLabel).toContain('30');
    expect(activeRightPtr?.targetLabel).toContain('40');
  });

  it('detects loop in linked list (cycle and non-cycle) and preserves single chain + pointers', () => {
    const cycleTrace = runLinkedListFunctionOnly(
      'c',
      DETECT_LOOP_SOLUTION.c,
      [10, 20, 30, 40, 50],
      'detectLoop',
      'cycle',
      [],
      1
    );
    expect(cycleTrace.compileError).toBeUndefined();
    expect(cycleTrace.steps.some((s) => Boolean(s.error))).toBe(false);
    expect(cycleTrace.steps[cycleTrace.steps.length - 1].consoleOutput).toContain(
      'Loop detected: true'
    );

    const lastIdx = cycleTrace.steps.length - 1;
    const cycleSnap = extractLinkedListVisualSnapshot(
      cycleTrace.steps[Math.max(0, lastIdx - 1)],
      cycleTrace.steps[lastIdx],
      DETECT_LOOP_SOLUTION.c
    );
    expect(cycleSnap.subChains.length).toBe(1);
    const nodes = cycleSnap.subChains[0].nodes;
    expect(nodes.map((n) => n.dataValue)).toEqual(['10', '20', '30', '40', '50']);
    // Tail node (50) points back to node 20 (index 1)
    expect(nodes[4].nextTargetId).toBe(nodes[1].id);
    // slow and fast meet inside the cycle
    const slowPtr = cycleSnap.variablePointers.find((p) => p.name === 'slow');
    const fastPtr = cycleSnap.variablePointers.find((p) => p.name === 'fast');
    expect(slowPtr?.targetId).toBeDefined();
    expect(slowPtr?.targetId).toBe(fastPtr?.targetId);

    // Cycle back to head (index 0) still starts cleanly from head in one chain
    const headCycleTrace = runLinkedListFunctionOnly(
      'cpp',
      DETECT_LOOP_SOLUTION.cpp,
      [1, 2, 3, 4],
      'detectLoop',
      'cycle',
      [],
      0
    );
    expect(headCycleTrace.compileError).toBeUndefined();
    expect(headCycleTrace.steps.some((s) => Boolean(s.error))).toBe(false);
    expect(
      headCycleTrace.steps[headCycleTrace.steps.length - 1].consoleOutput
    ).toContain('Loop detected: true');

    const headCycleSnap = extractLinkedListVisualSnapshot(
      headCycleTrace.steps[0],
      headCycleTrace.steps[1],
      DETECT_LOOP_SOLUTION.cpp
    );
    expect(headCycleSnap.subChains.length).toBe(1);
    expect(headCycleSnap.subChains[0].nodes.map((n) => n.dataValue)).toEqual([
      '1',
      '2',
      '3',
      '4',
    ]);
    expect(headCycleSnap.subChains[0].nodes[3].nextTargetId).toBe(
      headCycleSnap.subChains[0].nodes[0].id
    );

    // Non-cyclic list returns false
    const noCycleTrace = runLinkedListFunctionOnly(
      'cpp',
      DETECT_LOOP_SOLUTION.cpp,
      [10, 20, 30, 40],
      'detectLoop',
      'cycle',
      [],
      -1
    );
    expect(noCycleTrace.compileError).toBeUndefined();
    expect(noCycleTrace.steps.some((s) => Boolean(s.error))).toBe(false);
    expect(
      noCycleTrace.steps[noCycleTrace.steps.length - 1].consoleOutput
    ).toContain('Loop detected: false');
  });

  it('creates a Stack, pushes and pops elements in C and C++, and tracks visual push/pop states', () => {
    const stackSection = DATA_STRUCTURE_SECTIONS.find((s) => s.id === 'stack-queue');
    expect(stackSection?.available).toBe(true);
    expect(stackSection?.questions.length).toBeGreaterThanOrEqual(1);

    // Starter code creates an empty stack cleanly with no errors
    const starterTrace = runStackProgramOnly(
      'c',
      STACK_CREATE_STARTER.c,
      STACK_TEST_CASES[0].stackOps!,
      STACK_TEST_CASES[0].stackCapacity
    );
    expect(starterTrace.compileError).toBeUndefined();
    expect(starterTrace.steps.some((s) => Boolean(s.error))).toBe(false);

    // Solution runs all preset test cases accurately in both C and C++
    for (const lang of ['c', 'cpp'] as const) {
      for (const tc of STACK_TEST_CASES) {
        const trace = runStackProgramOnly(
          lang,
          STACK_CREATE_SOLUTION[lang],
          tc.stackOps!,
          tc.stackCapacity
        );
        expect(trace.compileError).toBeUndefined();
        expect(trace.steps.some((s) => Boolean(s.error))).toBe(false);

        const out = trace.steps[trace.steps.length - 1].consoleOutput;
        const stackMatch = /^Stack:[ \t]*([^\r\n]*)$/m.exec(out);
        const poppedMatch = /^Popped:[ \t]*([^\r\n]*)$/m.exec(out);
        const actualStack = (stackMatch?.[1] ?? '')
          .trim()
          .split(/\s+/)
          .filter(Boolean)
          .map((n) => parseInt(n, 10));
        const actualPopped = (poppedMatch?.[1] ?? '')
          .trim()
          .split(/\s+/)
          .filter(Boolean)
          .map((n) => parseInt(n, 10));

        expect(actualStack).toEqual(tc.expectedStack);
        expect(actualPopped).toEqual(tc.expectedPopped);
      }
    }

    // Visual snapshot verification across push & pop on Test Case 1
    const tc1Trace = runStackProgramOnly(
      'c',
      STACK_CREATE_SOLUTION.c,
      STACK_TEST_CASES[0].stackOps!,
      STACK_TEST_CASES[0].stackCapacity
    );

    // First push(10) write step marks slot 0 as pushed & active with topIndex = 0
    const firstPushWriteIdx = tc1Trace.steps.findIndex((_, idx) => {
      const snap = extractStackVisualSnapshot(tc1Trace.steps, idx, 5);
      return snap.slots[0]?.changeKind === 'pushed' && snap.slots[0].value === '10';
    });
    expect(firstPushWriteIdx).toBeGreaterThan(0);
    const firstPushSnap = extractStackVisualSnapshot(tc1Trace.steps, firstPushWriteIdx, 5);
    expect(firstPushSnap.topIndex).toBe(0);
    expect(firstPushSnap.slots[0].isTop).toBe(true);
    expect(firstPushSnap.slots[0].isActive).toBe(true);

    // First pop() step removes 30 from index 2 and surfaces justPopped
    const firstPopIdx = tc1Trace.steps.findIndex((_, idx) => {
      const snap = extractStackVisualSnapshot(tc1Trace.steps, idx, 5);
      return snap.justPopped?.value === '30';
    });
    expect(firstPopIdx).toBeGreaterThan(firstPushWriteIdx);
    const popSnap = extractStackVisualSnapshot(tc1Trace.steps, firstPopIdx, 5);
    expect(popSnap.justPopped?.index).toBe(2);
    expect(popSnap.topIndex).toBe(1);
    expect(popSnap.slots[2].isActive).toBe(false);

    // Final snapshot matches [10, 20, 50] with popped history [30, 40]
    const finalSnap = extractStackVisualSnapshot(
      tc1Trace.steps,
      tc1Trace.steps.length - 1,
      5
    );
    expect(
      finalSnap.slots.filter((s) => s.isActive).map((s) => s.value)
    ).toEqual(['10', '20', '50']);
    expect(finalSnap.topIndex).toBe(2);
    expect(finalSnap.poppedHistory.map((p) => p.value)).toEqual(['30', '40']);

    // Custom ops parser + expected state helper
    const parsedOps = parseStackOpsInput('push 10, push 20, pop, 30');
    expect(parsedOps).toEqual([
      { op: 'push', value: 10 },
      { op: 'push', value: 20 },
      { op: 'pop' },
      { op: 'push', value: 30 },
    ]);
    expect(computeExpectedStackState(parsedOps, 4)).toEqual({
      stack: [10, 30],
      popped: [20],
    });
  });

  it('supports #include directives without space before <...> or "..."', () => {
    const code = `#include <stdio.h>
#include<stdlib.h>

int main() {
    int *ptr = (int*)malloc(sizeof(int)*5);
    return 0;
}`;
    const trace = simulateProgram(code, 'c');
    expect(trace.compileError).toBeUndefined();
    const lastStep = trace.steps[trace.steps.length - 1];
    expect(lastStep.error).toBeUndefined();
  });
});
