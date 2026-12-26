import {
  ArrayElementCell,
  ExecutionStep,
  MemoryBlockData,
  PointerStatus,
} from '../types/execution';
import type { DsQuestionMode } from '../data/dsQuestions';

export type PointerChangeKind = 'created' | 'updated' | 'released' | 'unchanged';

export interface TrackedPointerItem {
  id: string;
  name: string;
  scopeLabel: string;
  frameId?: string;
  type: string;
  address: string;
  pointerStatus: PointerStatus;
  targetId?: string;
  targetAddress?: string;
  targetKind: 'node' | 'pointer' | 'other' | 'null' | 'uninitialized' | 'dangling';
  targetLabel: string;
  pointsToPointer: boolean;
  targetPointerId?: string;
  targetPointerName?: string;
  changeKind: PointerChangeKind;
  previousTargetLabel?: string;
  isNodeField: boolean;
}

export interface PointerEventItem {
  id: string;
  kind: 'created' | 'ptr-to-ptr' | 'updated' | 'released';
  pointerName: string;
  title: string;
  detail: string;
}

export interface LinkedListNodeItem {
  id: string;
  index: number;
  label: string;
  address: string;
  dataValue: string;
  previousDataValue?: string;
  dataChanged: boolean;
  dataInitialized: boolean;
  nextFieldId?: string;
  nextTargetId?: string;
  nextTargetLabel: string;
  nextStatus: PointerStatus;
  nextUpdated: boolean;
  pendingRecursionCallee?: string;
  pendingRecursionPointer?: string;
  status: MemoryBlockData['status'];
  incomingPointers: TrackedPointerItem[];
}

export interface PendingRecursionNext {
  pointerName: string;
  nodeId: string;
  nodeValue: string;
  calleeName: string;
}

export interface RecursionFrameInfo {
  frameId: string;
  functionName: string;
  line: number;
  isActive: boolean;
  returnValue?: string;
  sublistSummary: string;
  pendingNext?: PendingRecursionNext;
}

export interface LinkedListChainGroup {
  id: string;
  roleLabel: string;
  nodes: LinkedListNodeItem[];
}

export interface LinkedListVisualSnapshot {
  nodes: LinkedListNodeItem[];
  chainNodes: LinkedListNodeItem[];
  subChains: LinkedListChainGroup[];
  pendingNodes: LinkedListNodeItem[];
  variablePointers: TrackedPointerItem[];
  pointerToPointers: TrackedPointerItem[];
  events: PointerEventItem[];
  recursionFrames: RecursionFrameInfo[];
  activeFunction: string;
  activeFrameId?: string;
}

export type AlgorithmPhaseKind = 'dividing' | 'merging' | 'neutral';

export type AlgorithmSubAction =
  | 'find-middle'
  | 'split-link'
  | 'recurse-left'
  | 'recurse-right'
  | 'base-case'
  | 'merge-init'
  | 'merge-compare'
  | 'merge-link'
  | 'merge-tail'
  | 'merge-return'
  | 'other';

export interface ExecutionPhaseInfo {
  phase: AlgorithmPhaseKind;
  badge: string;
  title: string;
  detail: string;
  subAction: AlgorithmSubAction;
}

function getPointerNodeDataValue(
  step: ExecutionStep,
  frameId: string | undefined,
  pointerName: string
): string | null {
  const ptr =
    step.blocks.find(
      (b) => b.isPointer && b.name === pointerName && (!frameId || b.frameId === frameId)
    ) ?? step.blocks.find((b) => b.isPointer && b.name === pointerName);
  if (!ptr || !ptr.pointsToId) return null;
  const target = step.blocks.find((b) => b.id === ptr.pointsToId);
  if (!target) return null;
  const dataEl =
    target.elements?.find((el) => el.label === 'data' || el.label === 'val' || el.label === 'value') ??
    target.elements?.[0];
  return dataEl?.value?.trim() || target.value?.trim() || null;
}

function getSublistLengthForPointer(
  step: ExecutionStep,
  frameId: string | undefined,
  pointerName: string
): number {
  const ptr =
    step.blocks.find(
      (b) => b.isPointer && b.name === pointerName && (!frameId || b.frameId === frameId)
    ) ?? step.blocks.find((b) => b.isPointer && b.name === pointerName);
  if (!ptr || !ptr.pointsToId) return 0;

  const blockById = new Map<string, MemoryBlockData>(step.blocks.map((b) => [b.id, b]));
  const seen = new Set<string>();
  let curId: string | undefined = ptr.pointsToId;
  while (curId && blockById.has(curId) && !seen.has(curId) && seen.size < 16) {
    seen.add(curId);
    const blk: MemoryBlockData = blockById.get(curId)!;
    const nxt: ArrayElementCell | undefined = findNextField(blk);
    curId = nxt?.pointsToId;
  }
  return seen.size;
}

/**
 * Detect whether the current execution step is running the Dividing part or Merging part
 * (for Merge Sort and Merge Lists), returning student-friendly phase metadata.
 */
export function detectExecutionPhase(
  prevStep: ExecutionStep | null,
  currStep: ExecutionStep | null,
  sourceCode = '',
  mode: DsQuestionMode = 'sort'
): ExecutionPhaseInfo {
  if (!currStep || mode === 'middle' || mode === 'cycle') {
    return {
      phase: 'neutral',
      badge: 'TRACING',
      title: 'Step-by-Step Execution',
      detail: currStep?.beginnerExplanation ?? 'Step through the function to inspect pointers.',
      subAction: 'other',
    };
  }

  const fn = currStep.activeFunction;
  const activeFrame = currStep.callStack.find((f) => f.isActive);
  const frameId = activeFrame?.frameId;
  const lines = sourceCode ? sourceCode.replace(/\r\n/g, '\n').split('\n') : [];
  const lineText = (lines[currStep.sourceLine - 1] ?? '').trim();
  const prevFn = prevStep?.activeFunction;

  const isMergeFn =
    fn === 'mergeLists' ||
    /merge(?!sort)/i.test(fn);

  if (isMergeFn || mode === 'merge') {
    const leftVal = getPointerNodeDataValue(currStep, frameId, 'left');
    const rightVal = getPointerNodeDataValue(currStep, frameId, 'right');
    const pairHint =
      leftVal && rightVal ? ` (left: ${leftVal} vs right: ${rightVal})` : '';

    if (/\breturn\b/.test(lineText) && !/left\s*==\s*NULL|right\s*==\s*NULL/.test(lineText)) {
      return {
        phase: 'merging',
        badge: 'MERGING',
        title: 'Merging Phase — Returning Sorted List',
        detail: 'All nodes from left and right are now stitched in sorted order. Returning merged head.',
        subAction: 'merge-return',
      };
    }
    if (/left->data|right->data/.test(lineText)) {
      return {
        phase: 'merging',
        badge: 'MERGING',
        title: 'Merging Phase — Comparing Nodes',
        detail: `Comparing left->data and right->data${pairHint} to pick the smaller node next.`,
        subAction: 'merge-compare',
      };
    }
    if (/tail->next\s*=/.test(lineText) && /if\s*\(/.test(lineText)) {
      return {
        phase: 'merging',
        badge: 'MERGING',
        title: 'Merging Phase — Attaching Remaining Tail',
        detail: 'One sub-list reached NULL; attaching the remaining already-sorted nodes to tail->next.',
        subAction: 'merge-tail',
      };
    }
    if (/tail->next\s*=|\bmerged\s*=/.test(lineText)) {
      return {
        phase: 'merging',
        badge: 'MERGING',
        title: 'Merging Phase — Linking Smaller Node',
        detail: `Attaching the smaller node${pairHint} onto the merged sorted chain.`,
        subAction: 'merge-link',
      };
    }
    if (/if\s*\(\s*(left|right)\s*!=\s*NULL\s*\)/.test(lineText)) {
      return {
        phase: 'merging',
        badge: 'MERGING',
        title: 'Merging Phase — Checking Remaining Nodes',
        detail: 'Checking whether left or right still has leftover nodes to attach.',
        subAction: 'merge-tail',
      };
    }
    if (/^(struct\s+Node|Node)\s*\*?\s*merge/.test(lineText) || prevFn !== fn) {
      return {
        phase: 'merging',
        badge: 'MERGING',
        title: 'Merging Phase — Starting Merge',
        detail: `Entered ${fn}(left, right)${pairHint} to combine two sorted sub-lists.`,
        subAction: 'merge-init',
      };
    }
    return {
      phase: 'merging',
      badge: 'MERGING',
      title: 'Merging Phase — Advancing Pointers',
      detail: `Advancing left, right, or tail pointer${pairHint} to continue merging.`,
      subAction: 'merge-link',
    };
  }

  const isSplitHelper =
    fn === 'getMiddle' || fn === 'findMiddle' || /mid|split/i.test(fn);

  if (isSplitHelper) {
    if (/\breturn\b/.test(lineText)) {
      return {
        phase: 'dividing',
        badge: 'DIVIDING',
        title: 'Dividing Phase — Midpoint Found',
        detail: 'Found the middle node (slow). Returning it so mergeSort() can split the list in half.',
        subAction: 'find-middle',
      };
    }
    return {
      phase: 'dividing',
      badge: 'DIVIDING',
      title: 'Dividing Phase — Finding Middle Node',
      detail: 'Moving slow (+1) and fast (+2) pointers to find where to divide the sub-list.',
      subAction: 'find-middle',
    };
  }

  // Inside mergeSort()
  const hasLeftVar = currStep.blocks.some(
    (b) => b.frameId === frameId && b.name === 'left'
  );
  const hasRightVar = currStep.blocks.some(
    (b) => b.frameId === frameId && b.name === 'right'
  );
  const returningFromMerge =
    prevFn === 'mergeLists' ||
    (/mergeLists\s*\(/.test(lineText) && hasLeftVar && hasRightVar) ||
    (hasLeftVar && hasRightVar && /\breturn\b/.test(lineText));

  if (returningFromMerge) {
    return {
      phase: 'merging',
      badge: 'MERGING',
      title:
        prevFn === 'mergeLists'
          ? 'Merging Phase — Sub-Lists Merged'
          : 'Merging Phase — Combining Sorted Halves',
      detail:
        prevFn === 'mergeLists'
          ? 'mergeLists(left, right) returned the sorted combined sub-list.'
          : 'Both left and right halves are sorted — calling mergeLists(left, right).',
      subAction: prevFn === 'mergeLists' ? 'merge-return' : 'merge-init',
    };
  }

  const headLen = getSublistLengthForPointer(currStep, frameId, 'head');
  if (
    headLen <= 1 &&
    (/\breturn\s+head\b/.test(lineText) || /head->next\s*==\s*NULL/.test(lineText))
  ) {
    return {
      phase: 'dividing',
      badge: 'DIVIDING · BASE CASE',
      title: 'Dividing Phase — Base Case Reached',
      detail:
        headLen === 1
          ? 'Sub-list has only 1 node — cannot divide further. Returning it ready for merging.'
          : 'Sub-list is empty (NULL) — returning immediately.',
      subAction: 'base-case',
    };
  }

  if (/->next\s*=\s*NULL/.test(lineText)) {
    return {
      phase: 'dividing',
      badge: 'DIVIDING · SPLIT',
      title: 'Dividing Phase — Cutting Link (mid->next = NULL)',
      detail: 'Setting mid->next = NULL splits one list into two independent halves: head (left) and rightHalf.',
      subAction: 'split-link',
    };
  }

  if (/rightHalf\s*=/.test(lineText)) {
    return {
      phase: 'dividing',
      badge: 'DIVIDING',
      title: 'Dividing Phase — Marking Right Half',
      detail: 'Saving mid->next as rightHalf before breaking the link between the two halves.',
      subAction: 'split-link',
    };
  }

  if (/getMiddle\s*\(/.test(lineText)) {
    return {
      phase: 'dividing',
      badge: 'DIVIDING',
      title: 'Dividing Phase — Locating Split Point',
      detail: 'Calling getMiddle(head) to find the midpoint for splitting.',
      subAction: 'find-middle',
    };
  }

  if (/mergeSort\s*\(\s*rightHalf/.test(lineText)) {
    return {
      phase: 'dividing',
      badge: 'DIVIDING',
      title: 'Dividing Phase — Recursing Right Half',
      detail: 'Left half is sorted; now recursively dividing rightHalf.',
      subAction: 'recurse-right',
    };
  }

  if (/mergeSort\s*\(\s*head/.test(lineText)) {
    return {
      phase: 'dividing',
      badge: 'DIVIDING',
      title: 'Dividing Phase — Recursing Left Half',
      detail: 'Recursively dividing the left half (head) until single-node base cases.',
      subAction: 'recurse-left',
    };
  }

  return {
    phase: 'dividing',
    badge: 'DIVIDING',
    title: 'Dividing Phase — Splitting Sub-List',
    detail:
      headLen > 1
        ? `Dividing sub-list of ${headLen} nodes into smaller halves before merging.`
        : 'Checking whether the current sub-list can be divided further.',
    subAction: 'other',
  };
}

function getStructDataValue(block: MemoryBlockData): { value: string; initialized: boolean } {
  const dataEl =
    block.elements?.find((el) => el.label === 'data' || el.label === 'val' || el.label === 'value') ??
    block.elements?.[0];
  if (!dataEl) {
    return { value: block.value, initialized: block.initialized ?? true };
  }
  const trimmed = dataEl.value.trim();
  const isUninit = !trimmed || trimmed === '?' || trimmed.toLowerCase().includes('uninit');
  return {
    value: isUninit ? '?' : trimmed,
    initialized: !isUninit,
  };
}

function findNextField(block: MemoryBlockData): ArrayElementCell | undefined {
  return (
    block.elements?.find((el) => el.label === 'next') ??
    block.elements?.find((el) => el.isPointer)
  );
}

function describeBlockTarget(
  targetBlock: MemoryBlockData | undefined,
  status: PointerStatus | undefined,
  address: string | undefined
): {
  kind: TrackedPointerItem['targetKind'];
  label: string;
  pointsToPointer: boolean;
  targetPointerId?: string;
  targetPointerName?: string;
} {
  if (status === 'uninitialized') {
    return { kind: 'uninitialized', label: 'Uninitialized (?)', pointsToPointer: false };
  }
  if (status === 'null') {
    return { kind: 'null', label: 'NULL (0x0)', pointsToPointer: false };
  }
  if (status === 'dangling') {
    return {
      kind: 'dangling',
      label: address ? `Freed (${address})` : 'Freed memory!',
      pointsToPointer: false,
    };
  }
  if (!targetBlock) {
    return {
      kind: 'other',
      label: address ?? 'Unknown address',
      pointsToPointer: false,
    };
  }
  if (targetBlock.isPointer) {
    return {
      kind: 'pointer',
      label: `Pointer ${targetBlock.name}`,
      pointsToPointer: true,
      targetPointerId: targetBlock.id,
      targetPointerName: targetBlock.name,
    };
  }
  if (targetBlock.region === 'heap' && targetBlock.isStruct) {
    const d = getStructDataValue(targetBlock);
    return {
      kind: 'node',
      label: d.initialized ? `Node [${d.value}]` : `Node [?] (${targetBlock.address})`,
      pointsToPointer: false,
    };
  }
  return {
    kind: 'other',
    label: `${targetBlock.name} (${targetBlock.value})`,
    pointsToPointer: false,
  };
}

interface RawPointerSnap {
  id: string;
  name: string;
  scopeLabel: string;
  frameId?: string;
  type: string;
  address: string;
  pointerStatus: PointerStatus;
  targetId?: string;
  targetAddress?: string;
  targetKind: TrackedPointerItem['targetKind'];
  targetLabel: string;
  pointsToPointer: boolean;
  targetPointerId?: string;
  targetPointerName?: string;
  status: MemoryBlockData['status'];
  isNodeField: boolean;
}

function collectRawPointers(step: ExecutionStep | null): Map<string, RawPointerSnap> {
  const result = new Map<string, RawPointerSnap>();
  if (!step) return result;

  const blockById = new Map<string, MemoryBlockData>(step.blocks.map((b) => [b.id, b]));
  const frameNameById = new Map<string, string>(
    step.callStack.map((f) => [f.frameId, `${f.functionName}()`])
  );

  for (const b of step.blocks) {
    if (b.isPointer) {
      const pStatus: PointerStatus = b.pointerStatus ?? (b.pointsToId ? 'valid' : 'null');
      const targetBlock = b.pointsToId ? blockById.get(b.pointsToId) : undefined;
      const desc = describeBlockTarget(targetBlock, pStatus, b.pointsToAddress ?? b.value);
      const scopeLabel =
        b.frameId && frameNameById.has(b.frameId)
          ? frameNameById.get(b.frameId)!
          : b.region === 'stack'
            ? `${step.activeFunction}()`
            : b.region.toUpperCase();

      result.set(b.id, {
        id: b.id,
        name: b.name,
        scopeLabel,
        frameId: b.frameId,
        type: b.type,
        address: b.address,
        pointerStatus: pStatus,
        targetId: b.pointsToId,
        targetAddress: b.pointsToAddress,
        targetKind: desc.kind,
        targetLabel: desc.label,
        pointsToPointer: desc.pointsToPointer,
        targetPointerId: desc.targetPointerId,
        targetPointerName: desc.targetPointerName,
        status: b.status,
        isNodeField: false,
      });
    }

    if (b.region === 'heap' && b.isStruct && b.elements) {
      const nodeVal = getStructDataValue(b);
      const nodeTitle = nodeVal.initialized ? `Node[${nodeVal.value}]` : b.name.split(' ')[0];
      for (const el of b.elements) {
        if (!el.isPointer) continue;
        const pStatus: PointerStatus = el.pointerStatus ?? (el.pointsToId ? 'valid' : 'null');
        const targetBlock = el.pointsToId ? blockById.get(el.pointsToId) : undefined;
        const desc = describeBlockTarget(targetBlock, pStatus, el.pointsToAddress ?? el.value);
        result.set(el.id, {
          id: el.id,
          name: `${nodeTitle}->${el.label}`,
          scopeLabel: 'Heap Node Link',
          type: el.type,
          address: el.address,
          pointerStatus: pStatus,
          targetId: el.pointsToId,
          targetAddress: el.pointsToAddress,
          targetKind: desc.kind,
          targetLabel: desc.label,
          pointsToPointer: desc.pointsToPointer,
          targetPointerId: desc.targetPointerId,
          targetPointerName: desc.targetPointerName,
          status: el.status,
          isNodeField: true,
        });
      }
    }
  }

  return result;
}

/**
 * Compute pointer creation, pointer-to-pointer links, pointer updates, and ordered Linked List nodes
 * by comparing the previous execution snapshot with the current snapshot.
 */
export function extractLinkedListVisualSnapshot(
  prevStep: ExecutionStep | null,
  currStep: ExecutionStep | null,
  sourceCode = ''
): LinkedListVisualSnapshot {
  if (!currStep) {
    return {
      nodes: [],
      chainNodes: [],
      subChains: [],
      pendingNodes: [],
      variablePointers: [],
      pointerToPointers: [],
      events: [],
      recursionFrames: [],
      activeFunction: 'main',
    };
  }

  const prevPtrs = collectRawPointers(prevStep);
  const currPtrs = collectRawPointers(currStep);

  const trackedMap = new Map<string, TrackedPointerItem>();
  const events: PointerEventItem[] = [];

  for (const [id, curr] of currPtrs.entries()) {
    const prev = prevPtrs.get(id);
    let changeKind: PointerChangeKind = 'unchanged';
    let previousTargetLabel: string | undefined;

    if (curr.status === 'released') {
      changeKind = 'released';
    } else if (!prev) {
      changeKind = 'created';
    } else if (
      prev.targetId !== curr.targetId ||
      prev.pointerStatus !== curr.pointerStatus ||
      (curr.status === 'modified' && prev.targetLabel !== curr.targetLabel)
    ) {
      changeKind = 'updated';
      previousTargetLabel = prev.targetLabel;
    } else if (curr.status === 'allocated') {
      changeKind = 'created';
    }

    const item: TrackedPointerItem = {
      id: curr.id,
      name: curr.name,
      scopeLabel: curr.scopeLabel,
      frameId: curr.frameId,
      type: curr.type,
      address: curr.address,
      pointerStatus: curr.pointerStatus,
      targetId: curr.targetId,
      targetAddress: curr.targetAddress,
      targetKind: curr.targetKind,
      targetLabel: curr.targetLabel,
      pointsToPointer: curr.pointsToPointer,
      targetPointerId: curr.targetPointerId,
      targetPointerName: curr.targetPointerName,
      changeKind,
      previousTargetLabel,
      isNodeField: curr.isNodeField,
    };

    trackedMap.set(id, item);

    if (changeKind === 'created') {
      if (curr.pointsToPointer && curr.targetPointerName) {
        events.push({
          id: `ev-p2p-${id}`,
          kind: 'ptr-to-ptr',
          pointerName: curr.name,
          title: `New pointer-to-pointer '${curr.name}' → '${curr.targetPointerName}'`,
          detail: `${curr.name} (${curr.type}) stores the address of pointer '${curr.targetPointerName}'.`,
        });
      } else {
        events.push({
          id: `ev-new-${id}`,
          kind: 'created',
          pointerName: curr.name,
          title: `New pointer '${curr.name}' created`,
          detail: `${curr.name} (${curr.type}) initialized to ${curr.targetLabel}.`,
        });
      }
    } else if (changeKind === 'updated') {
      if (curr.pointsToPointer && curr.targetPointerName) {
        events.push({
          id: `ev-upd-p2p-${id}`,
          kind: 'ptr-to-ptr',
          pointerName: curr.name,
          title: `Pointer-to-pointer '${curr.name}' updated`,
          detail: `${curr.name} now points to pointer '${curr.targetPointerName}' (was ${previousTargetLabel}).`,
        });
      } else {
        events.push({
          id: `ev-upd-${id}`,
          kind: 'updated',
          pointerName: curr.name,
          title: `Pointer '${curr.name}' updated`,
          detail: `${curr.name} moved: ${previousTargetLabel ?? '?'} → ${curr.targetLabel}.`,
        });
      }
    } else if (changeKind === 'released') {
      events.push({
        id: `ev-rel-${id}`,
        kind: 'released',
        pointerName: curr.name,
        title: `Pointer '${curr.name}' released`,
        detail: `${curr.name} went out of scope.`,
      });
    }
  }

  // Detect any pointers from previous step that disappeared in current step
  for (const [id, prev] of prevPtrs.entries()) {
    if (!currPtrs.has(id) && prev.status !== 'released') {
      events.push({
        id: `ev-gone-${id}`,
        kind: 'released',
        pointerName: prev.name,
        title: `Pointer '${prev.name}' removed`,
        detail: `${prev.name} (${prev.scopeLabel}) left memory when its frame finished.`,
      });
    }
  }

  // Separate variable pointers from Node.next links
  const variablePointers = Array.from(trackedMap.values()).filter((p) => !p.isNodeField);
  const pointerToPointers = variablePointers.filter((p) => p.pointsToPointer);

  // Separate main chain & split/merge sub-chains vs newly created unlinked nodes below
  const rawHeapNodes = currStep.blocks.filter(
    (b) => b.region === 'heap' && b.isStruct && b.elements && b.elements.length > 0
  );
  const nodeById = new Map<string, MemoryBlockData>(rawHeapNodes.map((n) => [n.id, n]));

  // Detect any stack frames paused on `<ptr>->next = <fn>(...)` waiting for a recursive call result
  const sourceLines = sourceCode ? sourceCode.replace(/\r\n/g, '\n').split('\n') : [];
  const pendingNextByFrameId = new Map<string, PendingRecursionNext>();
  const pendingNextByNodeId = new Map<string, PendingRecursionNext>();
  const isCallHandoffStep = currStep.beginnerExplanation.includes(' calls ');

  currStep.callStack.forEach((frame, fIdx) => {
    const isWaitingCaller = fIdx < currStep.callStack.length - 1;
    const isActiveCallHandoff = fIdx === currStep.callStack.length - 1 && isCallHandoffStep;
    if (!isWaitingCaller && !isActiveCallHandoff) return;

    const lineText = (sourceLines[frame.line - 1] ?? '').trim();
    const match = /([A-Za-z_]\w*)->next\s*=\s*([A-Za-z_]\w*)\s*\(/.exec(lineText);
    if (!match) return;

    const ptrName = match[1];
    const calleeName = match[2];
    const ptrBlock = currStep.blocks.find(
      (b) => b.frameId === frame.frameId && b.isPointer && b.name === ptrName
    );
    const targetBlk = ptrBlock?.pointsToId ? nodeById.get(ptrBlock.pointsToId) : undefined;
    if (!targetBlk) return;

    const info: PendingRecursionNext = {
      pointerName: ptrName,
      nodeId: targetBlk.id,
      nodeValue: getStructDataValue(targetBlk).value,
      calleeName,
    };
    pendingNextByFrameId.set(frame.frameId, info);
    pendingNextByNodeId.set(targetBlk.id, info);
  });

  const SPLIT_MERGE_ROOTS = new Set([
    'merged',
    'head',
    'first',
    'left',
    'right',
    'rightHalf',
    'n1',
    'sorted',
  ]);
  const ROOT_PRIORITY = [
    'merged',
    'sorted',
    'left',
    'right',
    'rightHalf',
    'head',
    'first',
    'n1',
  ];

  // Compute in-degree for each heap node from other heap nodes' next links so true list heads come first
  const inDegree = new Map<string, number>();
  for (const n of rawHeapNodes) {
    inDegree.set(n.id, 0);
  }
  for (const n of rawHeapNodes) {
    const nxtId = findNextField(n)?.pointsToId;
    if (nxtId && inDegree.has(nxtId) && nxtId !== n.id) {
      inDegree.set(nxtId, (inDegree.get(nxtId) ?? 0) + 1);
    }
  }

  // Focus root pointers on the active frame first, falling back to outer frames if needed
  const activeFrame = currStep.callStack.find((f) => f.isActive);
  const activeFrameId = activeFrame?.frameId;
  const activeFrameScope = activeFrame ? `${activeFrame.functionName}()` : `${currStep.activeFunction}()`;
  const activePtrsFirst = [
    ...variablePointers.filter((p) =>
      activeFrameId ? p.frameId === activeFrameId : p.scopeLabel === activeFrameScope
    ),
    ...variablePointers.filter((p) =>
      activeFrameId ? p.frameId !== activeFrameId : p.scopeLabel !== activeFrameScope
    ),
  ];

  const prioritizedPtrs = [
    ...ROOT_PRIORITY.flatMap((pname) =>
      activePtrsFirst.filter((p) => p.name === pname)
    ),
    ...activePtrsFirst.filter((p) => !ROOT_PRIORITY.includes(p.name)),
  ];

  // Prefer pointers pointing to true list heads (inDegree === 0) so sorted/merged chains stay in one section
  const orderedCandidatePtrs = [
    ...prioritizedPtrs.filter(
      (p) => p.targetId && (inDegree.get(p.targetId) ?? 0) === 0
    ),
    ...prioritizedPtrs.filter(
      (p) => !p.targetId || (inDegree.get(p.targetId) ?? 0) !== 0
    ),
  ];

  const visited = new Set<string>();
  const rawSubChains: { id: string; roleLabel: string; blocks: MemoryBlockData[] }[] = [];

  const collectChain = (startId: string): MemoryBlockData[] => {
    const out: MemoryBlockData[] = [];
    let curId: string | undefined = startId;
    while (curId && nodeById.has(curId) && !visited.has(curId)) {
      visited.add(curId);
      const blk = nodeById.get(curId)!;
      out.push(blk);
      const nxt = findNextField(blk);
      curId = nxt?.pointsToId;
    }
    return out;
  };

  for (const ptr of orderedCandidatePtrs) {
    if (!ptr.targetId || !nodeById.has(ptr.targetId) || visited.has(ptr.targetId)) {
      continue;
    }
    const isPrimaryOrSplitRoot =
      rawSubChains.length === 0 || SPLIT_MERGE_ROOTS.has(ptr.name);
    if (!isPrimaryOrSplitRoot) {
      // Peek length: only promote non-split pointers into a chain if >= 2 nodes are already linked
      let probeId: string | undefined = ptr.targetId;
      let count = 0;
      const seenProbe = new Set<string>();
      while (probeId && nodeById.has(probeId) && !visited.has(probeId) && !seenProbe.has(probeId)) {
        seenProbe.add(probeId);
        count++;
        const nxt = findNextField(nodeById.get(probeId)!);
        probeId = nxt?.pointsToId;
      }
      if (count < 2) continue;
    }

    const blocks = collectChain(ptr.targetId);
    if (blocks.length > 0) {
      rawSubChains.push({
        id: `chain-${ptr.id}`,
        roleLabel: ptr.name,
        blocks,
      });
    }
  }

  const pendingBlocks: MemoryBlockData[] = [];
  for (const blk of rawHeapNodes) {
    if (!visited.has(blk.id)) {
      visited.add(blk.id);
      pendingBlocks.push(blk);
    }
  }

  const prevHeapById = new Map<string, MemoryBlockData>(
    (prevStep?.blocks ?? [])
      .filter((b) => b.region === 'heap' && b.isStruct)
      .map((b) => [b.id, b])
  );

  const toNodeItem = (blk: MemoryBlockData, idx: number): LinkedListNodeItem => {
    const d = getStructDataValue(blk);
    const prevBlk = prevHeapById.get(blk.id);
    const prevData = prevBlk ? getStructDataValue(prevBlk) : undefined;
    const dataChanged =
      prevData !== undefined && prevData.value !== d.value;

    const nextField = findNextField(blk);
    const nextTracked = nextField ? trackedMap.get(nextField.id) : undefined;
    const nextUpdated =
      nextTracked?.changeKind === 'updated' ||
      (prevBlk !== undefined && nextTracked?.changeKind === 'created');

    const nextStatus: PointerStatus = nextField?.pointerStatus ?? 'uninitialized';
    const nextTargetBlock = nextField?.pointsToId ? nodeById.get(nextField.pointsToId) : undefined;
    const nextTargetDesc = describeBlockTarget(
      nextTargetBlock,
      nextStatus,
      nextField?.pointsToAddress ?? nextField?.value
    );
    const incoming = variablePointers.filter((p) => p.targetId === blk.id);

    const pendingRec = pendingNextByNodeId.get(blk.id);

    return {
      id: blk.id,
      index: idx,
      label: `Node ${idx + 1}`,
      address: blk.address,
      dataValue: d.value,
      previousDataValue: dataChanged ? prevData?.value : undefined,
      dataChanged,
      dataInitialized: d.initialized,
      nextFieldId: nextField?.id,
      nextTargetId: nextField?.pointsToId,
      nextTargetLabel: nextTargetDesc.label,
      nextStatus,
      nextUpdated,
      pendingRecursionCallee: pendingRec?.calleeName,
      pendingRecursionPointer: pendingRec?.pointerName,
      status: blk.status,
      incomingPointers: incoming,
    };
  };

  let runningIdx = 0;
  const subChains: LinkedListChainGroup[] = rawSubChains.map((group) => ({
    id: group.id,
    roleLabel: group.roleLabel,
    nodes: group.blocks.map((blk) => toNodeItem(blk, runningIdx++)),
  }));
  const chainNodes = subChains[0]?.nodes ?? [];
  const pendingNodes = pendingBlocks.map((blk) => toNodeItem(blk, runningIdx++));
  const nodes = [...subChains.flatMap((c) => c.nodes), ...pendingNodes];

  // Build Recursion Call Stack summaries showing sub-list values owned by each frame
  const walkListValues = (startNodeId: string | undefined): string => {
    if (!startNodeId || !nodeById.has(startNodeId)) return 'NULL';
    const vals: string[] = [];
    const seen = new Set<string>();
    let cur: string | undefined = startNodeId;
    while (cur && nodeById.has(cur) && !seen.has(cur) && vals.length < 8) {
      seen.add(cur);
      const blk: MemoryBlockData | undefined = nodeById.get(cur);
      if (!blk) break;
      vals.push(getStructDataValue(blk).value);
      cur = findNextField(blk)?.pointsToId;
    }
    return `[${vals.join(' → ')}]`;
  };

  const recursionFrames: RecursionFrameInfo[] = currStep.callStack.map((frame) => {
    const frameParamPtrs = currStep.blocks.filter(
      (b) =>
        b.frameId === frame.frameId &&
        b.isPointer &&
        frame.parameters.some((fp) => fp.name === b.name)
    );
    const paramParts = frameParamPtrs.map(
      (p) => `${p.name}: ${walkListValues(p.pointsToId)}`
    );
    return {
      frameId: frame.frameId,
      functionName: frame.functionName,
      line: frame.line,
      isActive: frame.isActive,
      returnValue: frame.returnValue,
      sublistSummary: paramParts.join(' · '),
      pendingNext: pendingNextByFrameId.get(frame.frameId),
    };
  });

  return {
    nodes,
    chainNodes,
    subChains,
    pendingNodes,
    variablePointers,
    pointerToPointers,
    events,
    recursionFrames,
    activeFunction: currStep.activeFunction,
    activeFrameId: activeFrame?.frameId,
  };
}

export type MergeTreeNodeStatus =
  | 'dividing'
  | 'divided'
  | 'base'
  | 'merging'
  | 'merged';

export interface MergeTreeNodeItem {
  id: string;
  value: string;
}

export interface MergeCompareInfo {
  leftVal: string;
  rightVal: string;
  winner: 'left' | 'right';
}

export interface MergeTreeNode {
  id: string;
  parentId: string | null;
  side: 'root' | 'left' | 'right';
  depth: number;
  startStepIndex: number;
  mergeStartStepIndex?: number;
  splitAfterNodeId?: string;
  compareInfo?: MergeCompareInfo;
  initialValues: string[];
  initialItems: MergeTreeNodeItem[];
  liveValues: string[];
  liveItems: MergeTreeNodeItem[];
  mergedSoFar: string[];
  mergedItemsSoFar: MergeTreeNodeItem[];
  status: MergeTreeNodeStatus;
  isActive: boolean;
  activeDetail?: string;
  children: MergeTreeNode[];
}

export interface MergeSortTreeSnapshot {
  root: MergeTreeNode | null;
  activeNodeId: string | null;
}

function readChainItemsFromNodeId(
  step: ExecutionStep,
  startNodeId: string | undefined,
  stopAtNodeId?: string
): MergeTreeNodeItem[] {
  if (!startNodeId) return [];
  const blockById = new Map<string, MemoryBlockData>(step.blocks.map((b) => [b.id, b]));
  const items: MergeTreeNodeItem[] = [];
  const seen = new Set<string>();
  let cur: string | undefined = startNodeId;
  while (cur && blockById.has(cur) && !seen.has(cur) && items.length < 16) {
    seen.add(cur);
    const blk = blockById.get(cur)!;
    items.push({ id: blk.id, value: getStructDataValue(blk).value });
    if (stopAtNodeId && cur === stopAtNodeId) break;
    const nxt = findNextField(blk);
    cur = nxt?.pointsToId;
  }
  return items;
}

function findFramePointerTargetId(
  step: ExecutionStep,
  frameId: string,
  ptrName: string
): string | undefined {
  const ptr = step.blocks.find(
    (b) => b.isPointer && b.frameId === frameId && b.name === ptrName
  );
  return ptr?.pointsToId;
}

/**
 * Reconstruct the Divide (top-down) and Merge (bottom-up) recursion tree
 * up to `upToStepIndex` from a Merge Sort execution trace.
 */
export function buildMergeSortTree(
  steps: ExecutionStep[],
  upToStepIndex: number
): MergeSortTreeSnapshot {
  if (steps.length === 0 || upToStepIndex < 0) {
    return { root: null, activeNodeId: null };
  }

  const limit = Math.min(upToStepIndex, steps.length - 1);
  const nodesById = new Map<string, MergeTreeNode>();
  const pendingLeftByParent = new Map<string, MergeTreeNode>();
  const pendingRightByParent = new Map<string, MergeTreeNode>();
  let root: MergeTreeNode | null = null;
  let activeNodeId: string | null = null;

  for (let i = 0; i <= limit; i++) {
    const step = steps[i];
    const msFrames = step.callStack.filter((f) => f.functionName === 'mergeSort');

    for (let fIdx = 0; fIdx < msFrames.length; fIdx++) {
      const frame = msFrames[fIdx];
      if (!nodesById.has(frame.frameId)) {
        const headTargetId = findFramePointerTargetId(step, frame.frameId, 'head');
        const initialItems = readChainItemsFromNodeId(step, headTargetId);
        const initialVals = initialItems.map((x) => x.value);
        const parentFrame = fIdx > 0 ? msFrames[fIdx - 1] : null;
        const parentNode = parentFrame ? nodesById.get(parentFrame.frameId) ?? null : null;

        const existingPendingLeft = parentNode
          ? pendingLeftByParent.get(parentNode.id)
          : undefined;
        const existingPendingRight =
          parentNode && !existingPendingLeft
            ? pendingRightByParent.get(parentNode.id)
            : undefined;

        const side: MergeTreeNode['side'] = !parentNode
          ? 'root'
          : existingPendingLeft || parentNode.children.length === 0
            ? 'left'
            : 'right';

        const node: MergeTreeNode = {
          id: frame.frameId,
          parentId: parentNode?.id ?? null,
          side,
          depth: fIdx,
          startStepIndex: i,
          initialValues: initialVals,
          initialItems: [...initialItems],
          liveValues: [...initialVals],
          liveItems: [...initialItems],
          mergedSoFar: [],
          mergedItemsSoFar: [],
          status: initialVals.length <= 1 ? 'base' : 'dividing',
          isActive: false,
          children: [],
        };
        nodesById.set(node.id, node);
        if (!root && !parentNode) {
          root = node;
        }
        if (parentNode) {
          if (existingPendingLeft) {
            const pIdx = parentNode.children.findIndex(
              (c) => c.id === existingPendingLeft.id
            );
            if (pIdx >= 0) {
              parentNode.children[pIdx] = node;
            } else {
              parentNode.children.unshift(node);
            }
            pendingLeftByParent.delete(parentNode.id);
          } else if (existingPendingRight) {
            const pIdx = parentNode.children.findIndex(
              (c) => c.id === existingPendingRight.id
            );
            if (pIdx >= 0) {
              parentNode.children[pIdx] = node;
            } else {
              parentNode.children.push(node);
            }
            pendingRightByParent.delete(parentNode.id);
          } else if (!parentNode.children.some((c) => c.id === node.id)) {
            parentNode.children.push(node);
          }
        }
      }

      // Track split midpoint `mid` and show both left & waiting right children once split
      const ownerNode = nodesById.get(frame.frameId);
      if (ownerNode) {
        const midId = findFramePointerTargetId(step, frame.frameId, 'mid');
        if (midId && !ownerNode.splitAfterNodeId) {
          ownerNode.splitAfterNodeId = midId;
        }
      }
      if (ownerNode && ownerNode.children.length === 0) {
        const rightHalfId = findFramePointerTargetId(step, frame.frameId, 'rightHalf');
        const headId = findFramePointerTargetId(step, frame.frameId, 'head');
        if (rightHalfId && headId) {
          const leftItems = readChainItemsFromNodeId(step, headId);
          const rightItems = readChainItemsFromNodeId(step, rightHalfId);
          const leftVals = leftItems.map((x) => x.value);
          const rightVals = rightItems.map((x) => x.value);
          if (
            rightVals.length > 0 &&
            leftVals.length > 0 &&
            leftVals.length + rightVals.length <= ownerNode.initialValues.length
          ) {
            const leftPlaceholder: MergeTreeNode = {
              id: `${frame.frameId}__pending_left`,
              parentId: ownerNode.id,
              side: 'left',
              depth: ownerNode.depth + 1,
              startStepIndex: i,
              initialValues: leftVals,
              initialItems: leftItems,
              liveValues: leftVals,
              liveItems: leftItems,
              mergedSoFar: [],
              mergedItemsSoFar: [],
              status: leftVals.length <= 1 ? 'base' : 'dividing',
              isActive: false,
              children: [],
            };
            const rightPlaceholder: MergeTreeNode = {
              id: `${frame.frameId}__pending_right`,
              parentId: ownerNode.id,
              side: 'right',
              depth: ownerNode.depth + 1,
              startStepIndex: i,
              initialValues: rightVals,
              initialItems: rightItems,
              liveValues: rightVals,
              liveItems: rightItems,
              mergedSoFar: [],
              mergedItemsSoFar: [],
              status: rightVals.length <= 1 ? 'base' : 'divided',
              isActive: false,
              children: [],
            };
            ownerNode.children.push(leftPlaceholder, rightPlaceholder);
            pendingLeftByParent.set(ownerNode.id, leftPlaceholder);
            pendingRightByParent.set(ownerNode.id, rightPlaceholder);
          }
        }
      }
    }

    const topFrame = step.callStack[step.callStack.length - 1];
    if (!topFrame) continue;

    if (topFrame.functionName === 'mergeSort') {
      const node = nodesById.get(topFrame.frameId);
      if (node) {
        activeNodeId = node.id;
        if (node.initialValues.length <= 1) {
          node.status = 'base';
          node.activeDetail = 'Base case (1 node)';
        } else if (node.status === 'merging') {
          // Returned from mergeLists(left, right) back into mergeSort
          if (topFrame.returnValue) {
            const retBlock = step.blocks.find(
              (b) => b.region === 'heap' && b.address === topFrame.returnValue
            );
            const retItems = readChainItemsFromNodeId(step, retBlock?.id);
            const retVals = retItems.map((x) => x.value);
            if (retVals.length > 0) {
              node.liveItems = retItems;
              node.liveValues = retVals;
              node.mergedItemsSoFar = retItems;
              node.mergedSoFar = retVals;
            }
          } else if (node.mergedSoFar.length > 0) {
            node.liveItems = [...node.mergedItemsSoFar];
            node.liveValues = [...node.mergedSoFar];
          }
          node.status = 'merged';
          node.compareInfo = undefined;
          node.activeDetail = 'Merged';
        } else if (node.children.length > 0) {
          node.status = 'divided';
          node.activeDetail = 'Dividing';
        } else {
          node.status = 'dividing';
          node.activeDetail = 'Dividing';
        }
      }
    } else if (topFrame.functionName === 'getMiddle') {
      const parentMs = [...step.callStack]
        .reverse()
        .find((f) => f.functionName === 'mergeSort');
      if (parentMs) {
        const node = nodesById.get(parentMs.frameId);
        if (node) {
          activeNodeId = node.id;
          node.status = 'dividing';
          node.activeDetail = 'Finding middle';
        }
      }
    } else if (topFrame.functionName === 'mergeLists') {
      const parentMs = [...step.callStack]
        .reverse()
        .find((f) => f.functionName === 'mergeSort');
      if (parentMs) {
        const node = nodesById.get(parentMs.frameId);
        if (node) {
          activeNodeId = node.id;
          node.status = 'merging';
          node.activeDetail = 'Merging up';
          if (node.mergeStartStepIndex === undefined) {
            node.mergeStartStepIndex = i;
          }

          const mergedId = findFramePointerTargetId(step, topFrame.frameId, 'merged');
          const tailId = findFramePointerTargetId(step, topFrame.frameId, 'tail');
          const leftId = findFramePointerTargetId(step, topFrame.frameId, 'left');
          const rightId = findFramePointerTargetId(step, topFrame.frameId, 'right');

          if (leftId && rightId) {
            const leftBlk = step.blocks.find((b) => b.id === leftId);
            const rightBlk = step.blocks.find((b) => b.id === rightId);
            if (leftBlk && rightBlk) {
              const leftVal = getStructDataValue(leftBlk).value;
              const rightVal = getStructDataValue(rightBlk).value;
              const lNum = Number(leftVal);
              const rNum = Number(rightVal);
              const winner: 'left' | 'right' =
                !Number.isNaN(lNum) && !Number.isNaN(rNum)
                  ? lNum <= rNum
                    ? 'left'
                    : 'right'
                  : leftVal <= rightVal
                    ? 'left'
                    : 'right';
              node.compareInfo = { leftVal, rightVal, winner };
            }
          } else {
            node.compareInfo = undefined;
          }

          if (mergedId) {
            // If both left and right are still non-null, stop at tail so we only show nodes stitched so far;
            // once either list is exhausted or returning, walk the full merged chain.
            const stopId = leftId && rightId && tailId ? tailId : undefined;
            const partialItems = readChainItemsFromNodeId(step, mergedId, stopId);
            if (partialItems.length > 0) {
              node.mergedItemsSoFar = partialItems;
              node.mergedSoFar = partialItems.map((x) => x.value);
            }
          }
        }
      }
    }
  }

  for (const node of nodesById.values()) {
    node.isActive = node.id === activeNodeId;
  }

  return { root, activeNodeId };
}

const MILESTONE_ACTIONS = new Set<AlgorithmSubAction>([
  'split-link',
  'base-case',
  'merge-init',
  'merge-compare',
  'merge-tail',
  'merge-return',
]);

/**
 * Find the next key educational milestone step (split, base case, or merge comparison/completion),
 * skipping repetitive pointer increments inside getMiddle().
 */
export function findNextMilestoneStep(
  steps: ExecutionStep[],
  currentStepIndex: number,
  sourceCode = '',
  mode: DsQuestionMode = 'sort'
): number {
  if (steps.length === 0) return 0;
  const lastIdx = steps.length - 1;
  if (currentStepIndex >= lastIdx) return lastIdx;

  const currPhase = detectExecutionPhase(
    currentStepIndex > 0 ? steps[currentStepIndex - 1] : null,
    steps[currentStepIndex],
    sourceCode,
    mode
  );

  for (let i = currentStepIndex + 1; i <= lastIdx; i++) {
    const p = detectExecutionPhase(steps[i - 1], steps[i], sourceCode, mode);
    if (p.phase !== currPhase.phase || MILESTONE_ACTIONS.has(p.subAction)) {
      return i;
    }
  }
  return lastIdx;
}
