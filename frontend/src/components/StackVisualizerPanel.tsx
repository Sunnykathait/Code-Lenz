import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  AlertOctagon,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Layers,
  Terminal,
} from 'lucide-react';
import { ExecutionTrace } from '../types/execution';
import { DsTestCase } from '../data/dsQuestions';
import { extractStackVisualSnapshot } from '../utils/stackTracker';

interface StackVisualizerPanelProps {
  trace: ExecutionTrace | null;
  currentStepIndex: number;
  isPlaying?: boolean;
  testCase: DsTestCase;
  customCapacity?: number | null;
  onSelectStep?: (stepIndex: number) => void;
}

export const StackVisualizerPanel: React.FC<StackVisualizerPanelProps> = ({
  trace,
  currentStepIndex,
  isPlaying = false,
  testCase,
  customCapacity = null,
  onSelectStep,
}) => {
  const steps = trace?.steps ?? [];
  const currStep = steps[currentStepIndex] ?? null;
  const fallbackCap = customCapacity ?? testCase.stackCapacity ?? 5;

  const isActivelyRunning = Boolean(
    isPlaying || (steps.length > 0 && currentStepIndex < steps.length - 1)
  );
  const [forceShowConsole, setForceShowConsole] = useState(false);

  useEffect(() => {
    if (!isActivelyRunning) {
      setForceShowConsole(false);
    }
  }, [isActivelyRunning]);

  const hideBottomConsole = isActivelyRunning && !forceShowConsole && !currStep?.error;

  const snapshot = useMemo(
    () => extractStackVisualSnapshot(steps, currentStepIndex, fallbackCap),
    [steps, currentStepIndex, fallbackCap]
  );

  // Render slots top-to-bottom: index (capacity - 1) down to 0
  const slotsTopToBottom = useMemo(
    () => [...snapshot.slots].reverse(),
    [snapshot.slots]
  );

  const opBanner = useMemo(() => {
    if (snapshot.isOverflow) {
      return {
        badge: 'STACK OVERFLOW',
        badgeCls: 'border-red-400/70 bg-red-500/20 text-red-200',
        title: `Cannot push(${snapshot.activeOpParam ?? '?'}) — stack is full (top == capacity - 1)`,
      };
    }
    if (snapshot.isUnderflow) {
      return {
        badge: 'STACK UNDERFLOW',
        badgeCls: 'border-red-400/70 bg-red-500/20 text-red-200',
        title: 'Cannot pop() — stack is empty (top == -1), returning -1',
      };
    }
    if (snapshot.activeOperation === 'push') {
      return {
        badge: `PUSH ${snapshot.activeOpParam ?? ''}`.trim(),
        badgeCls: 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200',
        title: `Adding ${snapshot.activeOpParam ?? 'value'} onto the top of the stack`,
      };
    }
    if (snapshot.activeOperation === 'pop') {
      return {
        badge: snapshot.justPopped
          ? `POP → ${snapshot.justPopped.value}`
          : snapshot.pendingPopValue
            ? `POPPING ${snapshot.pendingPopValue}`
            : 'POP',
        badgeCls: 'border-amber-400/70 bg-amber-500/20 text-amber-200',
        title: snapshot.justPopped
          ? `Removed ${snapshot.justPopped.value} from top; top moved to ${snapshot.topIndex}`
          : 'Reading and removing the top element from the stack',
      };
    }
    if (snapshot.activeOperation === 'createStack') {
      return {
        badge: `CREATE STACK (${snapshot.activeOpParam ?? snapshot.capacity})`,
        badgeCls: 'border-sky-400/70 bg-sky-500/20 text-sky-200',
        title: `Allocating Stack struct and Heap array of capacity ${snapshot.activeOpParam ?? snapshot.capacity}`,
      };
    }
    return {
      badge: 'STACK READY',
      badgeCls: 'border-white/25 bg-white/10 text-white/80',
      title: 'Step through createStack, push, and pop to watch the stack update',
    };
  }, [snapshot]);

  const showIncomingPush =
    snapshot.activeOperation === 'push' &&
    !snapshot.isOverflow &&
    snapshot.activeOpParam !== null &&
    !snapshot.slots.some((s) => s.changeKind === 'pushed');

  return (
    <div className="flex h-full flex-col bg-[#050505] text-white">
      <div className="relative flex-1 overflow-auto px-3 py-3 sm:px-5 sm:py-4">
        {/* Top Live Action Banner + Optional Console Toggle */}
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2 rounded-xl border border-white/15 bg-[#0a0a0a] px-3.5 py-2.5">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold tracking-wide ${opBanner.badgeCls}`}
              >
                <Layers className="h-3 w-3" />
                <span>{opBanner.badge}</span>
              </span>
              <span className="text-xs font-semibold text-white">{opBanner.title}</span>
            </div>
            {currStep?.beginnerExplanation && (
              <p className="mt-1 text-[11px] leading-relaxed text-white/65">
                {currStep.beginnerExplanation}
              </p>
            )}
          </div>

          {isActivelyRunning && (
            <button
              type="button"
              onClick={() => setForceShowConsole((v) => !v)}
              className="inline-flex shrink-0 items-center gap-1 rounded border border-white/20 bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-white/75 transition hover:border-white/40 hover:text-white"
            >
              <Terminal className="h-3 w-3" />
              <span>{hideBottomConsole ? 'Show Console' : 'Hide Console'}</span>
            </button>
          )}
        </div>

        {/* Operation Timeline Strip */}
        {snapshot.operationTimeline.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-white/45">
              Operations:
            </span>
            {snapshot.operationTimeline.map((item) => {
              const isActive = item.status === 'active';
              const isDone = item.status === 'completed';
              const pillCls = isActive
                ? item.fnName === 'push'
                  ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100 ring-1 ring-emerald-400/40'
                  : item.fnName === 'pop'
                    ? 'border-amber-400 bg-amber-500/20 text-amber-100 ring-1 ring-amber-400/40'
                    : 'border-sky-400 bg-sky-500/20 text-sky-100 ring-1 ring-sky-400/40'
                : isDone
                  ? 'border-white/20 bg-white/5 text-white/75 hover:border-white/40'
                  : 'border-white/10 bg-black/50 text-white/40 hover:border-white/30 hover:text-white/70';

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectStep?.(item.startStepIndex)}
                  title={`Jump to ${item.label} (step ${item.startStepIndex + 1})`}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold transition ${pillCls}`}
                >
                  <span>{item.label}</span>
                  {item.outcomeNote && (
                    <span className="text-[9px] opacity-80">{item.outcomeNote}</span>
                  )}
                </button>
              );
            })}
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

        {!snapshot.hasStack ? (
          <div className="rounded-xl border border-dashed border-white/15 bg-[#090909] px-5 py-8 text-center text-xs text-white/60">
            Click <strong>Run Step-by-Step</strong> or <strong>Next</strong> to allocate the Stack and watch push &amp; pop animate.
          </div>
        ) : (
          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(280px,1.05fr)_minmax(240px,0.95fr)]">
            {/* LEFT: Vertical LIFO Stack Drawing */}
            <div className="flex flex-col items-center rounded-xl border border-white/15 bg-[#0a0a0c] px-4 py-4">
              <div className="mb-2 flex w-full items-center justify-between text-[10px] font-bold uppercase tracking-wider text-white/50">
                <span>LIFO Stack Visualization</span>
                <span className="font-mono text-white/65">
                  size: {snapshot.topInitialized ? Math.max(0, snapshot.topIndex + 1) : 0}/
                  {snapshot.capacity}
                </span>
              </div>

              {/* Floating Push/Pop Entry-Exit Stage Above the Stack Mouth */}
              <div className="flex min-h-[46px] w-full items-center justify-center">
                <AnimatePresence mode="wait">
                  {snapshot.isOverflow ? (
                    <motion.div
                      key="overflow-pill"
                      initial={{ opacity: 0, y: -8, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -6 }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-400/80 bg-red-500/20 px-3 py-1.5 font-mono text-xs font-bold text-red-200 shadow-[0_0_16px_rgba(239,68,68,0.28)]"
                    >
                      <AlertOctagon className="h-3.5 w-3.5 text-red-300" />
                      <span>Overflow! Cannot push {snapshot.activeOpParam}</span>
                    </motion.div>
                  ) : snapshot.justPopped ? (
                    <motion.div
                      key={`popped-${snapshot.justPopped.index}-${snapshot.justPopped.value}-${currentStepIndex}`}
                      initial={{ opacity: 0.95, y: 26, scale: 0.95 }}
                      animate={{ opacity: 1, y: -2, scale: 1 }}
                      exit={{ opacity: 0, y: -18 }}
                      transition={{ type: 'spring', stiffness: 320, damping: 24 }}
                      className="inline-flex items-center gap-2 rounded-lg border border-amber-400 bg-amber-500/20 px-3 py-1.5 font-mono text-xs font-bold text-amber-100 shadow-[0_0_18px_rgba(245,158,11,0.3)]"
                    >
                      <ArrowUp className="h-3.5 w-3.5 text-amber-300" />
                      <span>POPPED: {snapshot.justPopped.value}</span>
                    </motion.div>
                  ) : showIncomingPush ? (
                    <motion.div
                      key={`incoming-${snapshot.activeOpParam}`}
                      initial={{ opacity: 0, y: -12 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 12 }}
                      transition={{ duration: 0.18 }}
                      className="inline-flex items-center gap-2 rounded-lg border border-dashed border-emerald-400/80 bg-emerald-500/15 px-3 py-1.5 font-mono text-xs font-bold text-emerald-200"
                    >
                      <ArrowDown className="h-3.5 w-3.5 text-emerald-300" />
                      <span>Pushing {snapshot.activeOpParam}</span>
                    </motion.div>
                  ) : snapshot.isUnderflow ? (
                    <motion.div
                      key="underflow-pill"
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0 }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-400/80 bg-red-500/20 px-3 py-1.5 font-mono text-xs font-bold text-red-200"
                    >
                      <AlertOctagon className="h-3.5 w-3.5 text-red-300" />
                      <span>Underflow! Stack is empty</span>
                    </motion.div>
                  ) : (
                    <span className="font-mono text-[10px] uppercase tracking-widest text-white/30">
                      ↓ Open Top (LIFO) ↑
                    </span>
                  )}
                </AnimatePresence>
              </div>

              {/* Open-Top Stack Container + TOP Pointer Gutter */}
              <div className="mt-1 flex w-full max-w-[340px] items-stretch justify-center gap-2.5">
                {/* Stack Bucket */}
                <div className="flex flex-1 flex-col gap-1.5 rounded-b-2xl border-x-2 border-b-2 border-t border-t-dashed border-white/25 bg-[#050507] p-2.5 pt-3">
                  {slotsTopToBottom.map((slot) => {
                    const isBeingPopped =
                      snapshot.activeOperation === 'pop' &&
                      slot.isTop &&
                      !snapshot.justPopped &&
                      snapshot.pendingPopValue !== null;

                    const boxStyle = slot.isActive
                      ? slot.changeKind === 'pushed'
                        ? 'border-emerald-400 bg-emerald-500/20 text-white shadow-[0_0_20px_rgba(16,185,129,0.28)]'
                        : isBeingPopped
                          ? 'border-amber-400 bg-amber-500/20 text-amber-50 shadow-[0_0_18px_rgba(245,158,11,0.25)]'
                          : slot.isTop
                            ? 'border-sky-400/85 bg-sky-500/15 text-white'
                            : 'border-white/40 bg-[#141418] text-white'
                      : slot.changeKind === 'popped'
                        ? 'border-dashed border-amber-400/50 bg-amber-500/5 text-white/40'
                        : 'border-dashed border-white/15 bg-black/40 text-white/30';

                    return (
                      <div key={slot.index} className="relative flex items-center gap-2">
                        <motion.div
                          layout
                          initial={
                            slot.changeKind === 'pushed'
                              ? { opacity: 0, y: -26, scale: 0.92 }
                              : false
                          }
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          transition={{ type: 'spring', stiffness: 360, damping: 26 }}
                          className={`flex h-11 flex-1 items-center justify-between rounded-lg border px-3 font-mono transition-colors ${boxStyle}`}
                        >
                          <div className="flex items-center gap-2">
                            <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-white/70">
                              [{slot.index}]
                            </span>
                            {slot.isActive ? (
                              <span className="text-base font-extrabold tracking-tight">
                                {slot.initialized ? slot.value : '…'}
                              </span>
                            ) : (
                              <span className="text-[11px] italic text-white/30">
                                empty
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5">
                            {slot.changeKind === 'pushed' && (
                              <span className="rounded bg-emerald-500/30 px-1.5 py-0.5 text-[9px] font-bold text-emerald-200">
                                PUSHED
                              </span>
                            )}
                            {isBeingPopped && (
                              <span className="rounded bg-amber-500/30 px-1.5 py-0.5 text-[9px] font-bold text-amber-200">
                                READING
                              </span>
                            )}
                            {slot.isActive && slot.address !== '—' && (
                              <span className="text-[9px] text-white/45">
                                {slot.address}
                              </span>
                            )}
                          </div>
                        </motion.div>

                        {/* TOP pointer indicator aligned beside active top slot */}
                        <div className="flex w-16 shrink-0 items-center justify-start sm:w-20">
                          {slot.isTop && (
                            <motion.div
                              layoutId="stack-top-pointer"
                              transition={{ type: 'spring', stiffness: 380, damping: 28 }}
                              className="inline-flex items-center gap-1 rounded-md border border-sky-400/75 bg-sky-500/20 px-2 py-1 font-mono text-[10px] font-extrabold text-sky-200 shadow-[0_0_12px_rgba(56,189,248,0.22)]"
                            >
                              <ArrowLeft className="h-3 w-3" />
                              <span>TOP ({slot.index})</span>
                            </motion.div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Bottom indicator + Empty TOP = -1 indicator */}
              <div className="mt-2 flex w-full max-w-[340px] items-center justify-between pr-20 text-[10px] font-mono">
                <span className="text-white/40">BOTTOM (index 0)</span>
                {(!snapshot.topInitialized || snapshot.topIndex === -1) && (
                  <span className="rounded border border-sky-400/50 bg-sky-500/15 px-2 py-0.5 font-bold text-sky-200">
                    {snapshot.topInitialized ? 'TOP = -1 (EMPTY)' : 'TOP = ?'}
                  </span>
                )}
              </div>
            </div>

            {/* RIGHT: struct Stack Fields, Contiguous Heap Array & Popped History */}
            <div className="space-y-3.5">
              {/* struct Stack Live Memory Card */}
              <div className="rounded-xl border border-white/15 bg-[#0a0a0c] p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-white/50">
                    struct Stack (Heap)
                  </span>
                  <span className="font-mono text-[10px] text-white/45">
                    {snapshot.stackAddress}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 font-mono text-xs">
                  <div
                    className={`rounded-lg border px-2.5 py-2 transition ${
                      snapshot.topChanged
                        ? 'border-amber-400/80 bg-amber-500/15 text-amber-100'
                        : 'border-white/15 bg-black/60 text-white'
                    }`}
                  >
                    <div className="text-[10px] text-white/50">s-&gt;top</div>
                    <div className="mt-0.5 text-sm font-bold">
                      {snapshot.topInitialized ? snapshot.topIndex : '?'}
                    </div>
                  </div>

                  <div className="rounded-lg border border-white/15 bg-black/60 px-2.5 py-2 text-white">
                    <div className="text-[10px] text-white/50">s-&gt;capacity</div>
                    <div className="mt-0.5 text-sm font-bold">{snapshot.capacity}</div>
                  </div>

                  <div className="rounded-lg border border-white/15 bg-black/60 px-2.5 py-2 text-white">
                    <div className="text-[10px] text-white/50">s-&gt;data</div>
                    <div className="mt-0.5 truncate text-[11px] font-bold text-purple-200">
                      {snapshot.dataAddress}
                    </div>
                  </div>
                </div>
              </div>

              {/* Underlying Contiguous Array Representation */}
              <div className="rounded-xl border border-white/15 bg-[#0a0a0c] p-3.5">
                <div className="mb-2 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-white/50">
                  <span>Contiguous Heap Array (s-&gt;data)</span>
                  <span className="font-mono font-normal text-white/40">+4 bytes/cell</span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {snapshot.slots.map((slot) => {
                    const cls = slot.isActive
                      ? slot.changeKind === 'pushed'
                        ? 'border-emerald-400 bg-emerald-500/20 text-white'
                        : slot.isTop
                          ? 'border-sky-400 bg-sky-500/15 text-white'
                          : 'border-white/35 bg-[#151518] text-white'
                      : 'border-dashed border-white/15 bg-black/50 text-white/35';

                    return (
                      <div
                        key={slot.index}
                        className={`flex min-w-[54px] flex-col items-center rounded-lg border px-2 py-1.5 font-mono ${cls}`}
                      >
                        <span className="text-[9px] text-white/50">[{slot.index}]</span>
                        <span className="text-xs font-bold">
                          {slot.isActive && slot.initialized ? slot.value : '—'}
                        </span>
                        {slot.isTop && (
                          <span className="mt-0.5 rounded bg-sky-500/30 px-1 text-[8px] font-bold text-sky-200">
                            top
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Popped Values History */}
              <div className="rounded-xl border border-white/15 bg-[#0a0a0c] p-3.5">
                <div className="mb-2 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-white/50">
                  <span>Popped Output Sequence</span>
                  <span className="font-mono text-white/45">
                    {snapshot.poppedHistory.length} popped
                  </span>
                </div>
                {snapshot.poppedHistory.length === 0 ? (
                  <p className="font-mono text-[11px] text-white/40">
                    No elements popped yet.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {snapshot.poppedHistory.map((item, idx) => (
                      <span
                        key={idx}
                        className={`rounded-md border px-2 py-0.5 font-mono text-xs font-bold ${
                          item.isUnderflow
                            ? 'border-red-400/60 bg-red-500/15 text-red-200'
                            : 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                        }`}
                      >
                        {item.isUnderflow ? '-1 (underflow)' : item.value}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Dock: Console */}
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
