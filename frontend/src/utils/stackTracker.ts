import { ExecutionStep, MemoryBlockData } from '../types/execution';

export type StackSlotChangeKind = 'pushed' | 'updated' | 'popped' | 'normal';

export interface StackSlotItem {
  index: number;
  address: string;
  value: string;
  initialized: boolean;
  isActive: boolean;
  isTop: boolean;
  changeKind: StackSlotChangeKind;
  previousValue?: string;
}

export interface StackOperationTimelineItem {
  id: string;
  fnName: 'createStack' | 'push' | 'pop' | string;
  label: string;
  paramValue?: string;
  startStepIndex: number;
  endStepIndex: number;
  status: 'completed' | 'active' | 'pending';
  outcomeNote?: string;
}

export interface PoppedStackElement {
  index: number;
  value: string;
  address: string;
}

export interface StackVisualSnapshot {
  hasStack: boolean;
  stackAddress: string;
  dataAddress: string;
  capacity: number;
  topIndex: number;
  prevTopIndex: number;
  topInitialized: boolean;
  topChanged: boolean;
  slots: StackSlotItem[];
  activeFunction: string;
  activeOperation: 'createStack' | 'push' | 'pop' | 'idle';
  activeOpParam: string | null;
  justPopped: PoppedStackElement | null;
  pendingPopValue: string | null;
  poppedHistory: { value: string; isUnderflow: boolean }[];
  isOverflow: boolean;
  isUnderflow: boolean;
  operationTimeline: StackOperationTimelineItem[];
}

interface RawStackState {
  hasStack: boolean;
  stackAddress: string;
  dataAddress: string;
  capacity: number;
  topIndex: number;
  topInitialized: boolean;
  dataElements: {
    index: number;
    address: string;
    value: string;
    initialized: boolean;
    modified: boolean;
  }[];
}

function isUninitializedValue(raw: string | undefined): boolean {
  if (!raw) return true;
  const trimmed = raw.trim();
  return !trimmed || trimmed === '?' || trimmed.startsWith('?');
}

function parseNumericValue(raw: string | undefined): number | null {
  if (isUninitializedValue(raw)) return null;
  const n = Number(raw!.trim());
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

function findStackStructBlock(step: ExecutionStep): MemoryBlockData | undefined {
  const sPtr = step.blocks.find(
    (b) => b.isPointer && b.name === 's' && b.pointsToId
  );
  if (sPtr?.pointsToId) {
    const target = step.blocks.find((b) => b.id === sPtr.pointsToId);
    if (target && target.isStruct) return target;
  }
  return step.blocks.find(
    (b) =>
      b.region === 'heap' &&
      b.isStruct &&
      (b.type.includes('Stack') || b.name.includes('Stack'))
  );
}

function readRawStackState(
  step: ExecutionStep | null,
  fallbackCapacity: number
): RawStackState {
  if (!step) {
    return {
      hasStack: false,
      stackAddress: '—',
      dataAddress: '—',
      capacity: fallbackCapacity,
      topIndex: -1,
      topInitialized: false,
      dataElements: [],
    };
  }

  const stackBlock = findStackStructBlock(step);
  if (!stackBlock) {
    return {
      hasStack: false,
      stackAddress: '—',
      dataAddress: '—',
      capacity: fallbackCapacity,
      topIndex: -1,
      topInitialized: false,
      dataElements: [],
    };
  }

  const dataField = stackBlock.elements?.find((e) => e.label === 'data');
  const topField = stackBlock.elements?.find((e) => e.label === 'top');
  const capField = stackBlock.elements?.find((e) => e.label === 'capacity');

  const parsedTop = parseNumericValue(topField?.value);
  const topInitialized = parsedTop !== null;
  const topIndex = parsedTop ?? -1;

  const dataBlock = dataField?.pointsToId
    ? step.blocks.find((b) => b.id === dataField.pointsToId)
    : undefined;

  const parsedCap = parseNumericValue(capField?.value);
  const capacity =
    parsedCap && parsedCap > 0
      ? parsedCap
      : dataBlock?.elements?.length ?? fallbackCapacity;

  const dataElements = (dataBlock?.elements ?? []).map((el, idx) => {
    const rawVal = el.value?.trim() ?? '';
    const uninit = isUninitializedValue(rawVal);
    return {
      index: typeof el.index === 'number' ? el.index : idx,
      address: el.address,
      value: uninit ? '?' : rawVal,
      initialized: !uninit,
      modified: el.status === 'modified',
    };
  });

  return {
    hasStack: true,
    stackAddress: stackBlock.address,
    dataAddress: dataBlock?.address ?? dataField?.pointsToAddress ?? '—',
    capacity: Math.max(1, capacity),
    topIndex,
    topInitialized,
    dataElements,
  };
}

function getActiveCallFrame(step: ExecutionStep | null) {
  if (!step || step.callStack.length === 0) return undefined;
  return step.callStack[step.callStack.length - 1];
}

function buildOperationTimeline(
  steps: ExecutionStep[],
  currentStepIndex: number
): StackOperationTimelineItem[] {
  const items: StackOperationTimelineItem[] = [];
  let currentGroup: {
    frameId: string;
    fnName: string;
    paramValue?: string;
    startStepIndex: number;
    endStepIndex: number;
    outcomeNote?: string;
  } | null = null;

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    const topFrame = getActiveCallFrame(step);
    const frameId = topFrame?.frameId ?? `step-${i}`;
    const fnName = topFrame?.functionName ?? step.activeFunction;

    const paramEntry =
      fnName === 'push'
        ? topFrame?.parameters.find((p) => p.name === 'value') ??
          topFrame?.parameters[1]
        : fnName === 'createStack'
          ? topFrame?.parameters.find((p) => p.name === 'capacity') ??
            topFrame?.parameters[0]
          : undefined;
    const paramValue = paramEntry?.value;

    if (!currentGroup || currentGroup.frameId !== frameId) {
      if (currentGroup) {
        items.push(finalizeTimelineItem(currentGroup, items.length, currentStepIndex));
      }
      currentGroup = {
        frameId,
        fnName,
        paramValue,
        startStepIndex: i,
        endStepIndex: i,
      };
    } else {
      currentGroup.endStepIndex = i;
    }

    if (fnName === 'pop' && topFrame?.returnValue && topFrame.returnValue !== 'void') {
      currentGroup.outcomeNote =
        topFrame.returnValue === '-1' ? 'underflow (-1)' : `→ ${topFrame.returnValue}`;
    } else if (fnName === 'push') {
      const prevOut = i > 0 ? steps[i - 1].consoleOutput : '';
      const delta = step.consoleOutput.slice(prevOut.length);
      if (/overflow/i.test(delta)) {
        currentGroup.outcomeNote = 'overflow';
      }
    }
  }

  if (currentGroup) {
    items.push(finalizeTimelineItem(currentGroup, items.length, currentStepIndex));
  }

  return items;
}

function finalizeTimelineItem(
  group: {
    frameId: string;
    fnName: string;
    paramValue?: string;
    startStepIndex: number;
    endStepIndex: number;
    outcomeNote?: string;
  },
  idx: number,
  currentStepIndex: number
): StackOperationTimelineItem {
  const label =
    group.fnName === 'push'
      ? `push(${group.paramValue ?? '?'})`
      : group.fnName === 'pop'
        ? 'pop()'
        : group.fnName === 'createStack'
          ? `createStack(${group.paramValue ?? '?'})`
          : `${group.fnName}()`;

  const status: StackOperationTimelineItem['status'] =
    currentStepIndex < group.startStepIndex
      ? 'pending'
      : currentStepIndex > group.endStepIndex
        ? 'completed'
        : 'active';

  return {
    id: `${group.frameId}-${idx}`,
    fnName: group.fnName,
    label,
    paramValue: group.paramValue,
    startStepIndex: group.startStepIndex,
    endStepIndex: group.endStepIndex,
    status,
    outcomeNote: group.outcomeNote,
  };
}

/**
 * Extract the live Stack visual snapshot (capacity, top pointer, active elements,
 * newly pushed/popped animations, and operation timeline) for `currentStepIndex`.
 */
export function extractStackVisualSnapshot(
  steps: ExecutionStep[],
  currentStepIndex: number,
  fallbackCapacity = 5
): StackVisualSnapshot {
  const currStep = steps[currentStepIndex] ?? null;
  const prevStep = currentStepIndex > 0 ? steps[currentStepIndex - 1] ?? null : null;

  const currRaw = readRawStackState(currStep, fallbackCapacity);
  const prevRaw = readRawStackState(prevStep, fallbackCapacity);

  const activeFrame = getActiveCallFrame(currStep);
  const activeFunction = currStep?.activeFunction ?? 'idle';
  const activeOperation: StackVisualSnapshot['activeOperation'] =
    activeFunction === 'createStack' ||
    activeFunction === 'push' ||
    activeFunction === 'pop'
      ? activeFunction
      : 'idle';

  const activeOpParam =
    activeOperation === 'push'
      ? (activeFrame?.parameters.find((p) => p.name === 'value')?.value ??
          activeFrame?.parameters[1]?.value ??
          null)
      : activeOperation === 'createStack'
        ? (activeFrame?.parameters.find((p) => p.name === 'capacity')?.value ??
            activeFrame?.parameters[0]?.value ??
            null)
        : null;

  const capacity = currRaw.capacity;
  const slots: StackSlotItem[] = [];
  let justPopped: PoppedStackElement | null = null;

  for (let i = 0; i < capacity; i++) {
    const currEl = currRaw.dataElements[i];
    const prevEl = prevRaw.dataElements[i];

    const value = currEl?.value ?? '?';
    const initialized = currEl?.initialized ?? false;
    const prevValue = prevEl?.value ?? '?';
    const prevInitialized = prevEl?.initialized ?? false;

    const isActive = currRaw.topInitialized && currRaw.topIndex >= 0 && i <= currRaw.topIndex;
    const prevWasActive =
      prevRaw.topInitialized && prevRaw.topIndex >= 0 && i <= prevRaw.topIndex;
    const isTop = currRaw.topInitialized && i === currRaw.topIndex;

    let changeKind: StackSlotChangeKind = 'normal';
    if (prevWasActive && !isActive) {
      changeKind = 'popped';
      justPopped = {
        index: i,
        value: prevInitialized ? prevValue : value,
        address: currEl?.address ?? prevEl?.address ?? '—',
      };
    } else if (isActive && initialized) {
      if (!prevWasActive || !prevInitialized) {
        changeKind = 'pushed';
      } else if (currEl?.modified || value !== prevValue) {
        changeKind = prevValue === '?' ? 'pushed' : 'updated';
      }
    }

    slots.push({
      index: i,
      address: currEl?.address ?? '—',
      value,
      initialized,
      isActive,
      isTop,
      changeKind,
      previousValue: prevInitialized && prevValue !== value ? prevValue : undefined,
    });
  }

  // Capture local variable holding popped value before top decrements, if present
  let pendingPopValue: string | null = null;
  if (activeOperation === 'pop' && currStep) {
    const popLocal = currStep.blocks.find(
      (b) =>
        b.region === 'stack' &&
        (!activeFrame || b.frameId === activeFrame.frameId) &&
        !b.isPointer &&
        b.name !== 's' &&
        b.value !== '?' &&
        (b.name.toLowerCase().includes('pop') ||
          b.name.toLowerCase().includes('val') ||
          b.name.toLowerCase().includes('item') ||
          b.name.toLowerCase().includes('res'))
    );
    if (popLocal) {
      pendingPopValue = popLocal.value;
    } else if (activeFrame?.returnValue && activeFrame.returnValue !== 'void') {
      pendingPopValue = activeFrame.returnValue;
    }
  }

  const prevOut = prevStep?.consoleOutput ?? '';
  const currOutDelta = currStep ? currStep.consoleOutput.slice(prevOut.length) : '';
  const isOverflow =
    activeOperation === 'push' &&
    (/overflow/i.test(currOutDelta) ||
      (currRaw.topInitialized &&
        currRaw.topIndex >= capacity - 1 &&
        /TRUE|Overflow/i.test(currStep?.beginnerExplanation ?? '')));
  const isUnderflow =
    activeOperation === 'pop' &&
    (/underflow/i.test(currOutDelta) ||
      (currRaw.topInitialized &&
        currRaw.topIndex === -1 &&
        /TRUE|Underflow/i.test(currStep?.beginnerExplanation ?? '')) ||
      (activeFrame?.returnValue === '-1' && currRaw.topIndex === -1));

  // Collect completed popped values up to currentStepIndex
  const poppedHistory: { value: string; isUnderflow: boolean }[] = [];
  for (let i = 0; i <= currentStepIndex && i < steps.length; i++) {
    const s = steps[i];
    const frame = getActiveCallFrame(s);
    if (
      frame?.functionName === 'pop' &&
      frame.status === 'returning' &&
      frame.returnValue &&
      frame.returnValue !== 'void'
    ) {
      const rawStateAtPop = readRawStackState(s, fallbackCapacity);
      const underflow = frame.returnValue === '-1' && rawStateAtPop.topIndex === -1;
      poppedHistory.push({ value: frame.returnValue, isUnderflow: underflow });
    }
  }

  const operationTimeline = buildOperationTimeline(steps, currentStepIndex);

  return {
    hasStack: currRaw.hasStack,
    stackAddress: currRaw.stackAddress,
    dataAddress: currRaw.dataAddress,
    capacity,
    topIndex: currRaw.topIndex,
    prevTopIndex: prevRaw.topIndex,
    topInitialized: currRaw.topInitialized,
    topChanged:
      currRaw.topInitialized !== prevRaw.topInitialized ||
      currRaw.topIndex !== prevRaw.topIndex,
    slots,
    activeFunction,
    activeOperation,
    activeOpParam,
    justPopped,
    pendingPopValue,
    poppedHistory,
    isOverflow,
    isUnderflow,
    operationTimeline,
  };
}
