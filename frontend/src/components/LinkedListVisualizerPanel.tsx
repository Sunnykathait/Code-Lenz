import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  AlertOctagon,
  ArrowDown,
  ArrowRight,
  Layers,
  Scissors,
  Terminal,
} from 'lucide-react';
import { ExecutionStep, ExecutionTrace } from '../types/execution';
import { DsQuestionMode, DsTestCase } from '../data/dsQuestions';
import {
  buildMergeSortTree,
  extractLinkedListVisualSnapshot,
  LinkedListNodeItem,
  MergeTreeNode,
  TrackedPointerItem,
} from '../utils/pointerTracker';

interface LinkedListVisualizerPanelProps {
  trace: ExecutionTrace | null;
  currentStepIndex: number;
  isPlaying?: boolean;
  testCase: DsTestCase;
  customValues: number[] | null;
  secondValues?: number[];
  expectedMiddle: number;
  expectedMode?: DsQuestionMode;
  expectedSortedValues?: number[];
  expectedMergedValues?: number[];
  sourceCode?: string;
  onSelectStep?: (stepIndex: number) => void;
}

function getPointerPillStyle(ptr: TrackedPointerItem): {
  box: string;
  tag: string | null;
  tagCls: string;
} {
  if (ptr.changeKind === 'released') {
    return {
      box: 'border-red-500/80 bg-red-500/15 text-red-200',
      tag: 'FREED',
      tagCls: 'bg-red-500/30 text-red-200',
    };
  }
  if (ptr.pointsToPointer) {
    return {
      box: 'border-purple-400 bg-purple-500/15 text-purple-100 ring-1 ring-purple-400/40',
      tag:
        ptr.changeKind === 'created'
          ? 'NEW PTR → PTR'
          : ptr.changeKind === 'updated'
            ? 'UPDATED → PTR'
            : 'PTR → PTR',
      tagCls: 'bg-purple-500/30 text-purple-200',
    };
  }
  if (ptr.changeKind === 'created') {
    return {
      box: 'border-emerald-400 bg-emerald-500/15 text-emerald-100 ring-1 ring-emerald-400/40',
      tag: 'NEW',
      tagCls: 'bg-emerald-500/30 text-emerald-200',
    };
  }
  if (ptr.changeKind === 'updated') {
    return {
      box: 'border-amber-400 bg-amber-500/15 text-amber-100 ring-1 ring-amber-400/40',
      tag: 'UPDATED',
      tagCls: 'bg-amber-500/30 text-amber-200',
    };
  }
  return {
    box: 'border-white/25 bg-[#101010] text-white',
    tag: null,
    tagCls: '',
  };
}

function getCircleStyle(node: LinkedListNodeItem): string {
  if (node.status === 'released') {
    return 'border-red-500 bg-red-950/50 text-red-200 opacity-70';
  }
  if (node.status === 'allocated') {
    return 'border-emerald-400 bg-emerald-500/15 text-white ring-4 ring-emerald-500/20 shadow-[0_0_20px_rgba(16,185,129,0.28)]';
  }
  if (node.status === 'modified') {
    return 'border-amber-400 bg-amber-500/15 text-white ring-4 ring-amber-500/20 shadow-[0_0_20px_rgba(245,158,11,0.25)]';
  }
  if (node.incomingPointers.length > 0) {
    return 'border-white bg-[#141414] text-white ring-2 ring-white/20';
  }
  return 'border-white/35 bg-[#0c0c0c] text-white/90';
}

interface LollipopLayoutNode {
  node: LinkedListNodeItem;
  index: number;
  x: number;
  y: number;
}

interface LollipopEdge {
  key: string;
  d: string;
  isCycleReturn: boolean;
  isUpdated: boolean;
}

const buildLollipopCycleGeometry = (
  nodes: LinkedListNodeItem[],
  fromIdx: number,
  toIdx: number
) => {
  const NODE_R = 28;
  const stemCount = toIdx;
  const cycleCount = Math.max(1, fromIdx - toIdx + 1);
  const stemStep = 104;
  const ringR =
    cycleCount === 1
      ? 54
      : cycleCount === 2
        ? 76
        : cycleCount === 3
          ? 94
          : cycleCount === 4
            ? 108
            : Math.max(120, Math.round((cycleCount * 102) / (2 * Math.PI)));

  const padLeft = 58;
  const padRight = cycleCount === 1 ? 116 : 64;
  const padTop = 58;
  const padBottom = 86;

  const entryX = padLeft + stemCount * stemStep;
  const ringCx = entryX + ringR;
  const ringCy = padTop + ringR;

  const positioned: LollipopLayoutNode[] = nodes.map((node, idx) => {
    if (idx < toIdx) {
      return {
        node,
        index: idx,
        x: padLeft + idx * stemStep,
        y: ringCy,
      };
    }
    if (idx <= fromIdx) {
      const k = idx - toIdx;
      const theta = Math.PI + (2 * Math.PI * k) / cycleCount;
      return {
        node,
        index: idx,
        x: ringCx + ringR * Math.cos(theta),
        y: ringCy + ringR * Math.sin(theta),
      };
    }
    return {
      node,
      index: idx,
      x: ringCx + ringR + (idx - fromIdx) * stemStep,
      y: ringCy,
    };
  });

  const makeLineEdge = (
    a: LollipopLayoutNode,
    b: LollipopLayoutNode,
    bowSign = 0,
    isCycleReturn = false
  ): LollipopEdge => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.max(1, Math.hypot(dx, dy));
    const ux = dx / dist;
    const uy = dy / dist;
    const startOffset = NODE_R + 5;
    const endOffset = NODE_R + 9;
    const sx = a.x + ux * startOffset;
    const sy = a.y + uy * startOffset;
    const ex = b.x - ux * endOffset;
    const ey = b.y - uy * endOffset;

    let d: string;
    if (bowSign !== 0) {
      const mx = (sx + ex) / 2 - uy * 30 * bowSign;
      const my = (sy + ey) / 2 + ux * 30 * bowSign;
      d = `M ${sx} ${sy} Q ${mx} ${my} ${ex} ${ey}`;
    } else {
      d = `M ${sx} ${sy} L ${ex} ${ey}`;
    }

    return {
      key: `${a.node.id}->${b.node.id}`,
      d,
      isCycleReturn,
      isUpdated: a.node.nextUpdated,
    };
  };

  const edges: LollipopEdge[] = [];
  for (let i = 0; i < positioned.length - 1; i++) {
    const a = positioned[i];
    const b = positioned[i + 1];
    if (a.node.nextTargetId === b.node.id) {
      const isTwoNodeRingForward = cycleCount === 2 && i === toIdx;
      edges.push(makeLineEdge(a, b, isTwoNodeRingForward ? 1 : 0, false));
    }
  }

  // Closing loop edge (fromIdx -> toIdx)
  const fromNode = positioned[fromIdx];
  const toNode = positioned[toIdx];
  if (fromNode && toNode) {
    if (fromIdx === toIdx) {
      // Self-loop to the right of the single node
      const sx = fromNode.x + NODE_R + 3;
      const sy = fromNode.y - 10;
      const ex = toNode.x + NODE_R + 6;
      const ey = toNode.y + 12;
      edges.push({
        key: `${fromNode.node.id}->self`,
        d: `M ${sx} ${sy} C ${fromNode.x + 88} ${fromNode.y - 44}, ${fromNode.x + 88} ${fromNode.y + 44}, ${ex} ${ey}`,
        isCycleReturn: true,
        isUpdated: fromNode.node.nextUpdated,
      });
    } else {
      edges.push(makeLineEdge(fromNode, toNode, cycleCount === 2 ? 1 : 0, true));
    }
  }

  return {
    positioned,
    edges,
    width: Math.ceil(ringCx + ringR + padRight),
    height: Math.ceil(ringCy + ringR + padBottom),
  };
};

export const LinkedListVisualizerPanel: React.FC<LinkedListVisualizerPanelProps> = ({
  trace,
  currentStepIndex,
  isPlaying = false,
  expectedMode = 'middle',
  sourceCode = '',
  onSelectStep,
}) => {
  const prevStep: ExecutionStep | null =
    trace && currentStepIndex > 0 ? trace.steps[currentStepIndex - 1] ?? null : null;
  const currStep: ExecutionStep | null =
    trace && trace.steps.length > 0 ? trace.steps[currentStepIndex] ?? null : null;

  const snapshot = extractLinkedListVisualSnapshot(prevStep, currStep, sourceCode);

  const mergeTree = useMemo(
    () =>
      expectedMode === 'sort' && trace
        ? buildMergeSortTree(trace.steps, currentStepIndex)
        : { root: null, activeNodeId: null },
    [expectedMode, trace, currentStepIndex]
  );

  const activeScope = currStep?.activeFunction ? `${currStep.activeFunction}()` : null;
  const nonReleasedPointers = snapshot.variablePointers.filter(
    (p) => p.changeKind !== 'released'
  );
  const frameMatchedPointers = snapshot.activeFrameId
    ? nonReleasedPointers.filter(
        (p) =>
          p.frameId === snapshot.activeFrameId ||
          p.scopeLabel === 'DATA' ||
          p.scopeLabel === 'BSS'
      )
    : activeScope
      ? nonReleasedPointers.filter(
          (p) => p.scopeLabel === activeScope || p.scopeLabel === 'DATA' || p.scopeLabel === 'BSS'
        )
      : nonReleasedPointers;
  const activePointers =
    frameMatchedPointers.length > 0 ? frameMatchedPointers : nonReleasedPointers;
  const nullPointers = activePointers.filter(
    (p) => !p.pointsToPointer && p.pointerStatus === 'null'
  );

  const [forceShowConsole, setForceShowConsole] = useState<boolean>(false);

  const totalSteps = trace?.steps.length ?? 0;
  const isActivelyRunning =
    isPlaying || (totalSteps > 1 && currentStepIndex > 0 && currentStepIndex < totalSteps - 1);
  const hideBottomConsole = isActivelyRunning && !forceShowConsole;

  useEffect(() => {
    if (isPlaying) {
      setForceShowConsole(false);
    }
  }, [isPlaying]);

  const renderNodeCircle = (
    node: LinkedListNodeItem,
    isNewRow = false,
    chainRoleLabel?: string,
    isChainStart = false,
    compactSize = false
  ) => {
    const activeLineText =
      currStep && sourceCode
        ? (sourceCode.replace(/\r\n/g, '\n').split('\n')[currStep.sourceLine - 1] ?? '')
        : '';
    const slowMeetPtr = activePointers.find((p) => p.name === 'slow' && !p.pointsToPointer);
    const fastMeetPtr = activePointers.find((p) => p.name === 'fast' && !p.pointsToPointer);
    const isSlowFastMeeting =
      expectedMode === 'cycle' &&
      Boolean(slowMeetPtr && fastMeetPtr && slowMeetPtr.targetId === node.id && fastMeetPtr.targetId === node.id) &&
      (currStep?.callStack.some((f) => Boolean(f.returnValue)) ||
        /slow\s*==\s*fast|return\s+(1|true)/.test(activeLineText));
    const circleStyle = isSlowFastMeeting
      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100 shadow-[0_0_20px_rgba(16,185,129,0.28)]'
      : getCircleStyle(node);
    const nextChanged = node.nextUpdated;
    const nodePointers = activePointers.filter(
      (p) => !p.pointsToPointer && p.targetId === node.id
    );
    const p2pTargetingHere = activePointers.filter(
      (p) => p.pointsToPointer && nodePointers.some((np) => np.id === p.targetId)
    );
    const fallbackChainLabel =
      !isNewRow &&
      isChainStart &&
      chainRoleLabel &&
      !nodePointers.some((p) => p.name === chainRoleLabel)
        ? chainRoleLabel
        : null;

    return (
      <div className="flex flex-col items-center">
        <motion.div
          layout
          initial={{ opacity: 0, scale: 0.78, y: isNewRow ? 14 : 0 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.75 }}
          transition={{ duration: 0.25 }}
          data-ll-node-id={node.id}
          title={`next: ${node.nextTargetLabel}`}
          className={`flex items-center justify-center rounded-full border-2 font-mono font-bold transition ${
            compactSize ? 'h-14 w-14 text-sm' : 'h-16 w-16 text-base'
          } ${circleStyle}`}
        >
          {node.dataValue}
        </motion.div>

        {/* Pointer names written directly below the node circle they point to */}
        <div className="mt-2 flex min-h-[22px] max-w-[116px] flex-wrap items-center justify-center gap-1 text-[11px]">
          {fallbackChainLabel && (
            <span className="rounded-md border border-white/15 bg-white/5 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white/75">
              {fallbackChainLabel}
            </span>
          )}
          {nodePointers.map((ptr) => {
            const style = getPointerPillStyle(ptr);
            return (
              <motion.span
                key={ptr.name}
                layoutId={`ll-ptr-pill-${ptr.name}`}
                transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                data-ll-ptr-id={ptr.id}
                className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-bold ${style.box}`}
              >
                {ptr.name}
              </motion.span>
            );
          })}
          {p2pTargetingHere.map((ptr) => (
            <span
              key={ptr.id}
              data-ll-ptr-id={ptr.id}
              className="rounded-md border border-purple-400/70 bg-purple-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-purple-200"
            >
              {ptr.name} → {ptr.targetPointerName}
            </span>
          ))}
          {isNewRow && (
            <span className="rounded-full bg-emerald-500/20 px-2 py-0.2 text-[10px] font-semibold text-emerald-300">
              new node
            </span>
          )}
          {node.dataChanged && (
            <span className="rounded-full bg-amber-500/20 px-2 py-0.2 text-[10px] font-semibold text-amber-300">
              {node.previousDataValue ? `${node.previousDataValue} → ${node.dataValue}` : 'updated'}
            </span>
          )}
          {!node.dataChanged && !isNewRow && node.status === 'modified' && (
            <span className="rounded-full bg-amber-500/20 px-2 py-0.2 text-[10px] font-semibold text-amber-300">
              updated
            </span>
          )}
          {nextChanged && (
            <span className="rounded-full bg-amber-500/20 px-2 py-0.2 text-[10px] font-semibold text-amber-300">
              next linked
            </span>
          )}
        </div>
      </div>
    );
  };

  const renderTreeCirclesRow = (
    items: { id: string; value: string }[],
    cardPointers: TrackedPointerItem[],
    tone: 'dividing' | 'merging' | 'merged',
    showNullEnd: boolean,
    splitAfterNodeId?: string,
    dimmedIds?: Set<string>
  ) => (
    <div className="flex items-start gap-1.5">
      {items.map((item, idx) => {
        const circlePtrs = cardPointers.filter((p) => p.targetId === item.id);
        const hasPtr = circlePtrs.length > 0;
        const isDimmed = Boolean(dimmedIds?.has(item.id));
        const isSplitPoint =
          Boolean(splitAfterNodeId) &&
          item.id === splitAfterNodeId &&
          idx + 1 < items.length;

        return (
          <React.Fragment key={`${item.id}-${idx}`}>
            <div className="flex flex-col items-center">
              <div
                className={`flex h-11 w-11 items-center justify-center rounded-full border-2 font-mono text-sm font-bold transition ${
                  isDimmed
                    ? 'border-dashed border-white/20 bg-black/40 text-white/30 opacity-40'
                    : tone === 'merging'
                      ? 'border-purple-400 bg-purple-500/15 text-white'
                      : tone === 'merged'
                        ? 'border-emerald-400/70 bg-emerald-500/15 text-emerald-100'
                        : hasPtr
                          ? 'border-white bg-[#141414] text-white ring-2 ring-white/20'
                          : 'border-white/30 bg-[#0c0c0c] text-white/90'
                }`}
                title={isDimmed ? 'Already moved into merged list below' : undefined}
              >
                {item.value}
              </div>
              {circlePtrs.length > 0 && (
                <div className="mt-1.5 flex flex-wrap items-center justify-center gap-1">
                  {circlePtrs.map((ptr) => {
                    const style = getPointerPillStyle(ptr);
                    return (
                      <span
                        key={ptr.id}
                        className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-bold ${style.box}`}
                      >
                        {ptr.name}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>

            {idx + 1 < items.length ? (
              isSplitPoint ? (
                <div
                  className="mt-2.5 flex shrink-0 flex-col items-center px-0.5 text-amber-300"
                  title="mid->next = NULL splits here"
                >
                  <Scissors className="h-3.5 w-3.5" />
                  <span className="font-mono text-[8px] font-bold uppercase tracking-wider">
                    split
                  </span>
                </div>
              ) : (
                <div className="mt-3.5 flex shrink-0 items-center px-0.5">
                  <div className="h-[2px] w-4 bg-white/50" />
                  <ArrowRight className="-ml-1.5 h-3.5 w-3.5 text-white/65" />
                </div>
              )
            ) : showNullEnd ? (
              <div className="mt-3.5 flex shrink-0 items-center gap-0.5 pl-0.5 text-white/45">
                <div className="h-[2px] w-3 bg-white/25" />
                <ArrowRight className="-ml-1.5 h-3 w-3" />
                <span className="font-mono text-[10px]">NULL</span>
              </div>
            ) : (
              <span className="mt-3.5 pl-1 font-mono text-[10px] text-purple-300/75">
                …
              </span>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );

  const renderMergeTreeNode = (
    node: MergeTreeNode,
    parentIsActiveMerging = false,
    parentMergedIds?: Set<string>
  ): React.ReactNode => {
    const isMerging = node.status === 'merging';
    const isMerged = node.status === 'merged';
    const isBase = node.status === 'base';

    const isDividingActive = node.isActive && !isMerging;
    const isMergingActive = node.isActive && isMerging;
    const hasChildren = node.children.length > 0;
    const showBottomMerge = hasChildren && (isMerging || isMerged);

    // Top dividing card NEVER overwrites its original unsorted items
    const divideItems = node.initialItems;
    const divideCardStyle = isDividingActive
      ? 'border-white/25 bg-[#1a1a1d]'
      : parentIsActiveMerging && !hasChildren
        ? 'border-white/20 bg-[#131316]'
        : isBase
          ? 'border-white/20 bg-[#111114]'
          : 'border-white/10 bg-[#080808]/80 opacity-75';

    const divideCardPointers = activePointers.filter((p) => {
      if (p.pointsToPointer) return false;
      if (isDividingActive) return true;
      if (parentIsActiveMerging && !hasChildren) {
        return p.name === 'left' || p.name === 'right';
      }
      if (node.id.endsWith('__pending_right')) {
        return p.name === 'rightHalf';
      }
      return false;
    });

    // Bottom merged card (grows downward under children when merging)
    const mergeItems = isMerging ? node.mergedItemsSoFar : node.liveItems;
    const myMergedIds = new Set(node.mergedItemsSoFar.map((x) => x.id));
    const mergeCardStyle = isMergingActive
      ? 'border-purple-400/75 bg-[#1a1a1d] shadow-[0_0_18px_rgba(168,85,247,0.16)]'
      : parentIsActiveMerging
        ? 'border-white/20 bg-[#131316]'
        : 'border-emerald-400/40 bg-[#0d1411]';

    const mergeCardPointers = activePointers.filter((p) => {
      if (p.pointsToPointer) return false;
      if (isMergingActive) {
        return p.name === 'merged' || p.name === 'tail';
      }
      if (parentIsActiveMerging) {
        return p.name === 'left' || p.name === 'right';
      }
      return false;
    });

    const mergeLineBorderCls = isMergingActive
      ? 'border-purple-400/75'
      : 'border-emerald-400/50';
    const mergeLineBgCls = isMergingActive
      ? 'bg-purple-400/75'
      : 'bg-emerald-400/50';
    const mergeArrowCls = isMergingActive
      ? 'text-purple-300'
      : 'text-emerald-300';

    const canJumpDivide = Boolean(onSelectStep) && node.startStepIndex >= 0;
    const canJumpMerge = Boolean(onSelectStep) && node.mergeStartStepIndex !== undefined;

    return (
      <div className="flex flex-col items-center">
        {/* 1. Dividing Card (keeps original unsorted sub-list intact) */}
        <motion.div
          layout
          initial={{ opacity: 0, y: -6, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.18 }}
          onClick={() => canJumpDivide && onSelectStep?.(node.startStepIndex)}
          title={canJumpDivide ? `Click to jump to step ${node.startStepIndex + 1}` : undefined}
          className={`flex flex-col items-center rounded-xl border px-3.5 py-2.5 transition ${divideCardStyle} ${
            canJumpDivide ? 'cursor-pointer hover:border-white/40' : ''
          }`}
        >
          {renderTreeCirclesRow(
            divideItems,
            divideCardPointers,
            'dividing',
            true,
            node.splitAfterNodeId,
            parentIsActiveMerging && !hasChildren ? parentMergedIds : undefined
          )}

          {(isDividingActive || isBase) && (
            <div className="mt-1.5 flex items-center gap-1 font-mono text-[9px] font-semibold">
              {isDividingActive ? (
                <span className="text-sky-300">
                  {node.activeDetail === 'Finding middle'
                    ? '↓ finding mid'
                    : isBase
                      ? 'base (1 node)'
                      : '↓ dividing'}
                </span>
              ) : (
                <span className="text-white/40">1 node</span>
              )}
            </div>
          )}
        </motion.div>

        {/* 2. Downward Dividing Branches -> Children -> Downward Merging Branches -> Merged Card */}
        {hasChildren && (
          <div className="flex flex-col items-center">
            <div
              className={`h-3 w-[2px] ${
                isDividingActive ? 'bg-sky-400/75' : 'bg-white/25'
              }`}
            />
            <div className="flex items-stretch">
              {node.children.map((child, cIdx) => {
                const childDividing = child.isActive && child.status !== 'merging';
                const divLineCls = childDividing ? 'border-sky-400/75' : 'border-white/20';
                const divBgCls = childDividing ? 'bg-sky-400/75' : 'bg-white/20';
                const divArrowCls = childDividing ? 'text-sky-300' : 'text-white/30';

                return (
                  <div key={child.id} className="flex flex-col items-center px-2">
                    {/* Top dividing fork */}
                    {node.children.length === 2 && (
                      <div className="flex h-2 w-full">
                        <div
                          className={`h-full w-1/2 ${
                            cIdx === 1 ? `border-t-2 ${divLineCls}` : ''
                          }`}
                        />
                        <div
                          className={`h-full w-1/2 ${
                            cIdx === 0 ? `border-t-2 ${divLineCls}` : ''
                          }`}
                        />
                      </div>
                    )}
                    <div className="flex flex-col items-center py-0.5">
                      <div className={`h-3 w-[2px] ${divBgCls}`} />
                      <ArrowDown className={`-mt-1 h-3.5 w-3.5 ${divArrowCls}`} />
                    </div>

                    {/* Child subtree */}
                    {renderMergeTreeNode(
                      child,
                      isMergingActive,
                      isMergingActive ? myMergedIds : undefined
                    )}

                    {/* Bottom converging merge stem (only once parent starts merging) */}
                    {showBottomMerge && (
                      <div className="flex w-full flex-1 flex-col items-center">
                        <div className={`min-h-[14px] w-[2px] flex-1 ${mergeLineBgCls}`} />
                        {node.children.length === 2 && (
                          <div className="flex h-2 w-full">
                            <div
                              className={`h-full w-1/2 ${
                                cIdx === 1 ? `border-b-2 ${mergeLineBorderCls}` : ''
                              }`}
                            />
                            <div
                              className={`h-full w-1/2 ${
                                cIdx === 0 ? `border-b-2 ${mergeLineBorderCls}` : ''
                              }`}
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* 3. Downward Merge Arrow + Live Comparison Callout + New Merged Card Below Children */}
            {showBottomMerge && (
              <div className="flex flex-col items-center">
                {isMergingActive && node.compareInfo && (
                  <div className="mt-1 rounded-full border border-purple-400/60 bg-purple-500/20 px-2.5 py-0.5 font-mono text-[10px] font-bold text-purple-100">
                    {node.compareInfo.leftVal}{' '}
                    {node.compareInfo.winner === 'left' ? '≤' : '>'}{' '}
                    {node.compareInfo.rightVal} → pick{' '}
                    <span className="text-emerald-300">
                      {node.compareInfo.winner === 'left'
                        ? node.compareInfo.leftVal
                        : node.compareInfo.rightVal}
                    </span>
                  </div>
                )}

                <div className="flex flex-col items-center py-0.5">
                  <div className={`h-3 w-[2px] ${mergeLineBgCls}`} />
                  <ArrowDown className={`-mt-1 h-3.5 w-3.5 ${mergeArrowCls}`} />
                </div>

                <motion.div
                  layout
                  initial={{ opacity: 0, y: -6, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ duration: 0.18 }}
                  onClick={() =>
                    canJumpMerge &&
                    node.mergeStartStepIndex !== undefined &&
                    onSelectStep?.(node.mergeStartStepIndex)
                  }
                  title={
                    canJumpMerge && node.mergeStartStepIndex !== undefined
                      ? `Click to jump to merge step ${node.mergeStartStepIndex + 1}`
                      : undefined
                  }
                  className={`flex flex-col items-center rounded-xl border px-3.5 py-2.5 transition ${mergeCardStyle} ${
                    canJumpMerge ? 'cursor-pointer hover:border-purple-300/70' : ''
                  }`}
                >
                  {mergeItems.length > 0 ? (
                    renderTreeCirclesRow(
                      mergeItems,
                      mergeCardPointers,
                      isMerging ? 'merging' : 'merged',
                      !isMerging || mergeItems.length === node.initialValues.length
                    )
                  ) : (
                    <span className="px-2 py-1 font-mono text-[11px] text-purple-200/80">
                      comparing left &amp; right…
                    </span>
                  )}

                  <div className="mt-1.5 flex items-center gap-1 font-mono text-[9px] font-semibold">
                    {isMergingActive ? (
                      <span className="text-purple-300">↓ merging</span>
                    ) : (
                      <span className="text-emerald-300">✓ merged</span>
                    )}
                  </div>
                </motion.div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex h-full flex-col bg-[#050505] text-white">
      {/* Main Visual Canvas */}
      <div className="relative flex-1 overflow-auto px-5 py-5">
        {isActivelyRunning && (
          <div className="mb-3 flex justify-end">
            <button
              type="button"
              onClick={() => setForceShowConsole((v) => !v)}
              className="inline-flex items-center gap-1 rounded border border-white/20 bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-white/75 transition hover:border-white/40 hover:text-white"
              title={
                hideBottomConsole
                  ? 'Console is hidden while running so the visual area has more space'
                  : 'Hide Console to expand visual area'
              }
            >
              <Terminal className="h-3 w-3" />
              <span>{hideBottomConsole ? 'Show Console' : 'Hide Console'}</span>
            </button>
          </div>
        )}

        {currStep?.error && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-500/50 bg-red-500/10 p-3 text-xs text-red-200">
            <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <div>
              <p className="font-bold">Runtime Error: {currStep.error.message}</p>
              <p className="mt-0.5 text-red-200/80">{currStep.error.beginnerHint}</p>
            </div>
          </div>
        )}

        {/* Merge Sort: Unified Image-2 style Linked List Tree (update pointers + tree branches, no extra duplicate section) */}
        {expectedMode === 'sort' && mergeTree.root ? (
          <div className="space-y-3">
            <div className="overflow-x-auto py-2">
              <div className="inline-flex min-w-full justify-center">
                {renderMergeTreeNode(mergeTree.root)}
              </div>
            </div>
            {nullPointers.length > 0 && (
              <div className="flex flex-wrap items-center justify-center gap-2 text-[11px]">
                <span className="text-white/40">NULL pointers:</span>
                {nullPointers.map((ptr) => (
                  <span
                    key={ptr.id}
                    className="rounded-md border border-white/15 bg-white/5 px-2 py-0.5 font-mono text-[10px] text-white/65"
                  >
                    {ptr.name} = NULL
                  </span>
                ))}
              </div>
            )}
          </div>
        ) : (
          (() => {
            const showRecursionStack =
              snapshot.recursionFrames.length > 1 ||
              snapshot.recursionFrames.some((f) => f.pendingNext) ||
              snapshot.activeFunction === 'mergeLists' ||
              snapshot.activeFunction === 'getMiddle';

            return (
              <div
                className={
                  showRecursionStack
                    ? 'grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(250px,38%)_minmax(0,1fr)]'
                    : ''
                }
              >
                {/* LEFT: Call Stack in LIFO Stack Order (for recursion type questions) */}
                {showRecursionStack && (
                  <div className="rounded-xl border border-white/15 bg-[#080808] px-3 py-2.5">
                    <div className="mb-2 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-white/50">
                      <span className="inline-flex items-center gap-1.5">
                        <Layers className="h-3.5 w-3.5 text-sky-400" />
                        <span>Call Stack</span>
                      </span>
                      <span className="font-mono text-white/55">
                        Top → Bottom · {snapshot.recursionFrames.length}
                      </span>
                    </div>

                    <div className="flex flex-col gap-1.5 rounded-b-xl border-x-2 border-b-2 border-t border-t-dashed border-white/20 bg-black/50 p-2">
                      <AnimatePresence initial={false}>
                        {[...snapshot.recursionFrames].reverse().map((frame, revIdx) => {
                          const stackIndex = snapshot.recursionFrames.length - revIdx;
                          const isTop = revIdx === 0;
                          const isMerge = frame.functionName === 'mergeLists';
                          const isMid = frame.functionName === 'getMiddle';
                          const roleTag = isMerge ? 'MERGE' : isMid ? 'MID' : 'CALL';

                          return (
                            <motion.div
                              key={frame.frameId}
                              layout
                              initial={{ opacity: 0, y: -12 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -10 }}
                              transition={{ duration: 0.16 }}
                              className={`flex flex-col rounded-lg border px-2.5 py-1.5 font-mono text-[11px] transition ${
                                frame.isActive
                                  ? isMerge
                                    ? 'border-purple-400/70 bg-purple-500/15 text-purple-100'
                                    : 'border-sky-400/70 bg-sky-500/15 text-sky-100'
                                  : frame.pendingNext
                                    ? 'border-amber-400/40 bg-[#12100b] text-white/75'
                                    : 'border-white/10 bg-black/40 text-white/55'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex min-w-0 items-center gap-1.5">
                                  <span className="shrink-0 text-[10px] text-white/40">
                                    #{stackIndex}
                                  </span>
                                  {isTop && (
                                    <span className="shrink-0 rounded bg-white px-1 py-0.2 text-[8px] font-extrabold tracking-wider text-black">
                                      TOP
                                    </span>
                                  )}
                                  <span
                                    className={`shrink-0 rounded px-1.5 py-0.2 text-[9px] font-bold ${
                                      isMerge
                                        ? 'bg-purple-500/30 text-purple-200'
                                        : 'bg-sky-500/25 text-sky-200'
                                    }`}
                                  >
                                    {roleTag}
                                  </span>
                                  <span className="truncate font-bold">{frame.functionName}</span>
                                </div>

                                {frame.returnValue && (
                                  <span className="shrink-0 rounded bg-emerald-500/25 px-1.5 py-0.2 text-[9px] font-semibold text-emerald-200">
                                    returning
                                  </span>
                                )}
                              </div>

                              {frame.sublistSummary && (
                                <div className="mt-0.5 truncate text-[10px] opacity-75">
                                  {frame.sublistSummary}
                                </div>
                              )}

                              {frame.pendingNext && (
                                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-1.5">
                                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/50 bg-[#141414] text-xs font-bold text-white">
                                    {frame.pendingNext.nodeValue}
                                  </span>
                                  <span className="text-[10px] text-white/60">
                                    {frame.pendingNext.pointerName}→next
                                  </span>
                                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                                  <div
                                    className="flex h-7 min-w-[92px] items-center justify-center rounded-lg border-2 border-dashed border-amber-400/75 bg-amber-500/10 px-2 text-[10px] font-semibold text-amber-200"
                                    title={`Result returned from ${frame.pendingNext.calleeName}() will be linked here`}
                                  >
                                    next recursion
                                  </div>
                                </div>
                              )}
                            </motion.div>
                          );
                        })}
                      </AnimatePresence>
                    </div>
                  </div>
                )}

                {/* RIGHT: Linked List Circles Chain & Live Pointers */}
                <div className="relative z-10 min-w-0">
              {snapshot.nodes.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/15 bg-[#090909] px-5 py-7 text-center text-xs text-white/60">
                  Click <strong>Run Step-by-Step</strong> or <strong>Next</strong> to run your function and watch the linked list circles and pointers step by step.
                </div>
              ) : (
                <div className="space-y-4">
                  {snapshot.subChains.map((chain, cIdx) => {
                    const showSplitBadge = snapshot.subChains.length > 1;
                    const chainNodeIds = new Set(chain.nodes.map((n) => n.id));
                    const hasActivePointer = activePointers.some(
                      (p) => !p.pointsToPointer && p.targetId && chainNodeIds.has(p.targetId)
                    );
                    const hasNodeActivity = chain.nodes.some(
                      (n) =>
                        n.status === 'allocated' ||
                        n.status === 'modified' ||
                        n.dataChanged ||
                        n.nextUpdated
                    );
                    const isUnderExecution =
                      snapshot.subChains.length === 1 || hasActivePointer || hasNodeActivity;

                    return (
                      <div
                        key={chain.id}
                        className={`rounded-xl border px-3.5 py-3 transition ${
                          isUnderExecution
                            ? 'border-white/20 bg-[#1a1a1d]'
                            : 'border-white/10 bg-[#080808]/60 opacity-75'
                        }`}
                      >
                        {showSplitBadge && (
                          <div className="mb-2 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider">
                            <span className={isUnderExecution ? 'text-white/75' : 'text-white/40'}>
                              {chain.roleLabel === 'merged'
                                ? 'Merged List'
                                : chain.roleLabel === 'right' || chain.roleLabel === 'rightHalf'
                                  ? 'Right Sub-List'
                                  : chain.roleLabel === 'head'
                                    ? 'Active Sub-List'
                                    : 'Left Sub-List'}
                            </span>
                            {isUnderExecution && (
                              <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9px] text-white/75">
                                Running
                              </span>
                            )}
                          </div>
                        )}
                        {(() => {
                          const cycleBackIndices = chain.nodes
                            .map((n, idx) => {
                              const nxt = chain.nodes[idx + 1];
                              if (nxt && n.nextTargetId === nxt.id) return null;
                              const toIdx = n.nextTargetId
                                ? chain.nodes.findIndex((cand) => cand.id === n.nextTargetId)
                                : -1;
                              return toIdx >= 0 && toIdx <= idx ? { fromIdx: idx, toIdx } : null;
                            })
                            .find((edge): edge is { fromIdx: number; toIdx: number } => edge !== null);

                          if (cycleBackIndices) {
                            const layout = buildLollipopCycleGeometry(
                              chain.nodes,
                              cycleBackIndices.fromIdx,
                              cycleBackIndices.toIdx
                            );
                            return (
                              <div className="overflow-x-auto py-1" data-testid="cycle-lollipop-diagram">
                                <div
                                  className="relative mx-auto"
                                  style={{ width: layout.width, height: layout.height }}
                                >
                                  <svg
                                    width={layout.width}
                                    height={layout.height}
                                    className="pointer-events-none absolute inset-0"
                                    aria-hidden="true"
                                  >
                                    <defs>
                                      <marker
                                        id={`ll-arrow-${chain.id}`}
                                        viewBox="0 0 10 10"
                                        refX="7"
                                        refY="5"
                                        markerWidth="6.5"
                                        markerHeight="6.5"
                                        orient="auto"
                                      >
                                        <path d="M 1 1 L 9 5 L 1 9 z" fill="rgba(255,255,255,0.78)" />
                                      </marker>
                                      <marker
                                        id={`ll-arrow-loop-${chain.id}`}
                                        viewBox="0 0 10 10"
                                        refX="7"
                                        refY="5"
                                        markerWidth="6.5"
                                        markerHeight="6.5"
                                        orient="auto"
                                      >
                                        <path d="M 1 1 L 9 5 L 1 9 z" fill="#fbbf24" />
                                      </marker>
                                    </defs>
                                    {layout.edges.map((edge) => {
                                      const highlightAmber = edge.isCycleReturn || edge.isUpdated;
                                      return (
                                        <path
                                          key={edge.key}
                                          d={edge.d}
                                          fill="none"
                                          stroke={
                                            highlightAmber
                                              ? '#fbbf24'
                                              : 'rgba(255, 255, 255, 0.65)'
                                          }
                                          strokeWidth={highlightAmber ? 2.25 : 2}
                                          markerEnd={
                                            highlightAmber
                                              ? `url(#ll-arrow-loop-${chain.id})`
                                              : `url(#ll-arrow-${chain.id})`
                                          }
                                        />
                                      );
                                    })}
                                  </svg>

                                  {layout.positioned.map(({ node, index, x, y }) => (
                                    <div
                                      key={node.id}
                                      className="absolute z-10 flex w-[112px] -translate-x-1/2 flex-col items-center"
                                      style={{ left: x, top: y - 28 }}
                                    >
                                      {renderNodeCircle(
                                        node,
                                        false,
                                        chain.roleLabel || (cIdx === 0 ? 'head' : undefined),
                                        index === 0,
                                        true
                                      )}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            );
                          }

                          return (
                            <div className="flex flex-wrap items-center gap-y-6 gap-x-2">
                              <AnimatePresence>
                                {chain.nodes.map((node, i) => {
                                  const nextNode = chain.nodes[i + 1];
                                  const isLinkedToNext =
                                    nextNode && node.nextTargetId === nextNode.id;
                                  const linkUpdated = node.nextUpdated;

                                  return (
                                    <React.Fragment key={node.id}>
                                      {renderNodeCircle(
                                        node,
                                        false,
                                        chain.roleLabel || (cIdx === 0 ? 'head' : undefined),
                                        i === 0
                                      )}

                                      {isLinkedToNext ? (
                                        <div className="mb-4 flex shrink-0 items-center px-1">
                                          <div
                                            className={`h-[2px] w-7 transition ${
                                              linkUpdated ? 'bg-amber-400' : 'bg-white/55'
                                            }`}
                                          />
                                          <ArrowRight
                                            className={`-ml-1.5 h-4 w-4 ${
                                              linkUpdated ? 'text-amber-400' : 'text-white/70'
                                            }`}
                                          />
                                        </div>
                                      ) : node.nextStatus === 'null' ? (
                                        <div className="mb-4 flex shrink-0 items-center gap-1 px-1 text-white/45">
                                          <div className="h-[2px] w-4 bg-white/25" />
                                          <ArrowRight className="-ml-1.5 h-3.5 w-3.5" />
                                          <span className="font-mono text-[11px]">NULL</span>
                                        </div>
                                      ) : null}
                                    </React.Fragment>
                                  );
                                })}
                              </AnimatePresence>
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })}

                  {/* NULL Pointers in current frame (compact inline list, no arrows) */}
                  {nullPointers.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                      <span className="text-white/40">NULL pointers:</span>
                      {nullPointers.map((ptr) => (
                        <span
                          key={ptr.id}
                          className="rounded-md border border-white/15 bg-white/5 px-2 py-0.5 font-mono text-[10px] text-white/65"
                        >
                          {ptr.name} = NULL
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Newly Created / Unlinked Nodes Row BELOW Main Chain */}
                  {snapshot.pendingNodes.length > 0 && (
                    <div className="rounded-xl border border-dashed border-emerald-500/35 bg-emerald-500/5 px-4 py-4">
                      <div className="mb-3 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                        New Node Created Below (Not Linked Yet)
                      </div>
                      <div className="flex flex-wrap items-center gap-6">
                        <AnimatePresence>
                          {snapshot.pendingNodes.map((node) => (
                            <React.Fragment key={node.id}>
                              {renderNodeCircle(node, true)}
                            </React.Fragment>
                          ))}
                        </AnimatePresence>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
              </div>
            );
          })()
        )}
      </div>

      {/* Bottom Dock: Console (hidden while program is running so visual canvas gets full height) */}
      {!hideBottomConsole && (
        <div className="flex h-[135px] shrink-0 flex-col border-t border-white/15 bg-[#080808]">
          <div className="flex items-center justify-between border-b border-white/10 px-3 py-1.5">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-white/85">
              <Terminal className="h-3.5 w-3.5" />
              <span>Console</span>
            </span>

            {isActivelyRunning && (
              <button
                type="button"
                onClick={() => setForceShowConsole(false)}
                className="rounded px-2 py-0.5 text-[10px] text-white/55 transition hover:bg-white/10 hover:text-white"
              >
                Hide
              </button>
            )}
          </div>

          <div className="flex-1 overflow-auto p-3">
            <pre className="whitespace-pre-wrap font-mono text-xs text-emerald-300">
              {currStep?.consoleOutput?.trim()
                ? currStep.consoleOutput
                : '(No console output yet)'}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};
