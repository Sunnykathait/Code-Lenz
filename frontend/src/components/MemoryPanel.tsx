import React, { useRef, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import {
  HardDrive,
  AlertOctagon,
  Cpu,
  Layers,
  LayoutGrid,
  ChevronDown,
  ChevronRight,
  Database,
  Code2,
} from 'lucide-react';
import {
  AssemblyInstruction,
  ExecutionStep,
  ExecutionTrace,
  LearningMode,
  MemoryBlockData,
} from '../types/execution';
import { MemoryBlock } from './MemoryBlock';
import { PointerArrowsOverlay } from './PointerArrowsOverlay';
import { CallStackPanel } from './CallStackPanel';
import { CpuRegisterPanel } from './CpuRegisterPanel';
import { MemoryLayoutDiagram } from './MemoryLayoutDiagram';
import { buildFriendlyContext } from '../utils/friendlyMemory';

type MemoryViewTab = 'visual' | 'layout';

interface MemoryPanelProps {
  trace: ExecutionTrace | null;
  step: ExecutionStep | null;
  learningMode: LearningMode;
  selectedInstruction: AssemblyInstruction | null;
  onInspectBlock: (block: MemoryBlockData) => void;
}

export const MemoryPanel: React.FC<MemoryPanelProps> = ({
  trace,
  step,
  learningMode,
  selectedInstruction,
  onInspectBlock,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [viewMode, setViewMode] = useState<MemoryViewTab>('visual');
  const [showRegisters, setShowRegisters] = useState(false);
  const [segmentsOverride, setSegmentsOverride] = useState<boolean | null>(null);

  const blocks = step?.blocks ?? [];
  const friendlyCtx = buildFriendlyContext(blocks);
  const stackBlocks = blocks.filter((b) => b.region === 'stack');
  const heapBlocks = blocks.filter((b) => b.region === 'heap');
  const dataBlocks = blocks.filter((b) => b.region === 'data');
  const bssBlocks = blocks.filter((b) => b.region === 'bss');
  const textItems = trace?.textSegmentSummary ?? [];
  const hasGlobalOrStatic = dataBlocks.length > 0 || bssBlocks.length > 0;
  const segmentsExpanded =
    segmentsOverride ?? (hasGlobalOrStatic || learningMode === 'advanced');
  const blockById = new Map(blocks.map((b) => [b.id, b]));

  const highlightedNames = new Set(selectedInstruction?.targetMemoryIds ?? []);
  const callStack = step?.callStack ?? [];
  const frameIdsInOrder = callStack.map((f) => f.frameId);
  const orphanStack = stackBlocks.filter(
    (b) => !b.frameId || !frameIdsInOrder.includes(b.frameId)
  );
  const isSimulated = trace ? trace.targetArch.isSimulated : true;

  const showVisual = viewMode === 'visual';
  const showLayout = viewMode === 'layout';

  return (
    <div className="flex h-full flex-col bg-white text-black dark:bg-black dark:text-white">
      {/* Slim Memory Header (padded on right on md+ so top-right corner dock never overlaps) */}
      <div className="flex min-h-11 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-neutral-200 bg-neutral-50 py-1.5 pr-3 pl-3 md:flex-nowrap md:py-0 md:pr-[290px] dark:border-white/15 dark:bg-[#080808]">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <HardDrive className="h-3.5 w-3.5 shrink-0 text-neutral-700 dark:text-white" />

          {/* Section Switcher: Visual Layout / Memory Layout */}
          <div className="inline-flex rounded-md border border-neutral-300 bg-neutral-200/70 p-0.5 dark:border-white/20 dark:bg-[#111111]">
            <button
              onClick={() => setViewMode('visual')}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-semibold transition ${
                viewMode === 'visual'
                  ? 'bg-black text-white shadow-xs dark:bg-white dark:text-black'
                  : 'text-neutral-600 hover:text-black dark:text-white/65 dark:hover:text-white'
              }`}
            >
              <LayoutGrid className="h-3 w-3" />
              <span>Visual Layout</span>
            </button>
            <button
              onClick={() => setViewMode('layout')}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-semibold transition ${
                viewMode === 'layout'
                  ? 'bg-black text-white shadow-xs dark:bg-white dark:text-black'
                  : 'text-neutral-600 hover:text-black dark:text-white/65 dark:hover:text-white'
              }`}
            >
              <Layers className="h-3 w-3" />
              <span>Memory Layout</span>
            </button>
          </div>

          <span
            className={`hidden rounded px-1.5 py-0.5 text-[10px] font-medium lg:inline ${
              isSimulated
                ? 'bg-neutral-200 text-neutral-700 dark:bg-white/10 dark:text-white/80'
                : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
            }`}
            title={trace?.targetArch.abiNote}
          >
            {isSimulated ? 'Simulated' : 'Real GCC/GDB'}
          </span>

          {learningMode === 'advanced' && (
            <button
              onClick={() => setShowRegisters((v) => !v)}
              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium transition ${
                showRegisters
                  ? 'bg-purple-500/15 text-purple-700 dark:text-purple-300'
                  : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
              }`}
            >
              <Cpu className="h-3 w-3" />
              <span>CPU</span>
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Memory Workspace */}
      <div
        ref={scrollContainerRef}
        className="relative flex-1 overflow-auto p-3.5 space-y-3"
      >
        {step?.error && (
          <div className="flex items-start gap-2 rounded-lg border border-red-500/50 bg-red-500/10 p-2.5 text-xs text-red-700 dark:text-red-200">
            <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
            <div>
              <p className="font-bold">Runtime Error: {step.error.message}</p>
              <p className="mt-0.5 opacity-90">{step.error.beginnerHint}</p>
            </div>
          </div>
        )}

        {/* Friendly 1-line explanation */}
        {step && (
          <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-800 shadow-xs dark:border-white/15 dark:bg-[#080808] dark:text-white/85">
            <span className="mr-2 font-mono text-[11px] font-bold text-black dark:text-white">
              Line {step.sourceLine}
            </span>
            <span>
              {learningMode === 'beginner'
                ? step.beginnerExplanation
                : step.advancedExplanation}
            </span>
          </div>
        )}

        {!step && (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-neutral-300 bg-neutral-50 px-6 py-12 text-center dark:border-white/20 dark:bg-[#080808]">
            <HardDrive className="mb-2.5 h-8 w-8 text-neutral-400 dark:text-white/50" />
            <p className="text-xs text-neutral-500 dark:text-white/60">
              Click <strong>Run</strong> or <strong>Next</strong> to watch variables, pointers, Stack, and Heap work step by step.
            </p>
          </div>
        )}

        {/* TWO SECTIONS: VISUAL LAYOUT / MEMORY LAYOUT */}
        {step && (
          <div className="grid grid-cols-1 gap-3.5">
            {/* SECTION 1: VISUAL LAYOUT */}
            {showVisual && (
              <div className="space-y-3">
                <div className="rounded-xl border border-neutral-200 bg-white p-3 shadow-xs dark:border-white/15 dark:bg-[#080808]">
                  <div className="mb-2.5 flex items-center justify-between border-b border-neutral-200 pb-2 dark:border-white/10">
                    <div className="flex items-center gap-1.5">
                      <LayoutGrid className="h-3.5 w-3.5 text-black dark:text-white" />
                      <h3 className="text-xs font-bold uppercase tracking-wider text-black dark:text-white">
                        Visual Layout
                      </h3>
                    </div>
                    <span className="text-[10px] text-neutral-400 dark:text-white/45">
                      Click any box to inspect bytes
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {/* STACK */}
                    <section className="rounded-lg border border-neutral-200 bg-neutral-50 p-2.5 dark:border-white/15 dark:bg-[#0d0d0d]">
                      <div className="mb-2 flex items-center justify-between">
                        <div>
                          <span className="text-[11px] font-bold uppercase tracking-wider text-black dark:text-white">
                            Stack
                          </span>
                          <p className="text-[10px] text-neutral-500 dark:text-white/55">
                            {learningMode === 'beginner'
                              ? 'Temporary workspace: created when a function starts, cleaned up when it finishes.'
                              : 'Function variables (auto-cleaned)'}
                          </p>
                        </div>
                      </div>

                      <div className="space-y-2">
                        {[...callStack].reverse().map((frame) => {
                          const frameVars = stackBlocks.filter(
                            (b) => b.frameId === frame.frameId
                          );
                          return (
                            <div
                              key={frame.frameId}
                              className={`rounded-lg border p-2 ${
                                frame.isActive
                                  ? 'border-neutral-300 bg-white dark:border-white/25 dark:bg-black'
                                  : 'border-neutral-200 bg-neutral-100 dark:border-white/10 dark:bg-[#050505]'
                              }`}
                            >
                              <div className="mb-1.5 flex items-center justify-between text-[11px]">
                                <span className="font-mono font-bold text-black dark:text-white">
                                  {frame.functionName}()
                                </span>
                                <span className="font-mono text-[10px] text-neutral-400 dark:text-white/45">
                                  line {frame.line}
                                </span>
                              </div>

                              {frameVars.length === 0 ? (
                                <p className="text-[11px] italic text-slate-400">Empty frame</p>
                              ) : (
                                <div className="space-y-2">
                                  <AnimatePresence>
                                    {frameVars.map((b) => (
                                      <MemoryBlock
                                        key={b.id}
                                        block={b}
                                        learningMode={learningMode}
                                        isHighlightedByAsm={highlightedNames.has(b.name)}
                                        targetName={b.pointsToId ? blockById.get(b.pointsToId)?.name : undefined}
                                        friendlyCtx={friendlyCtx}
                                        onInspectBlock={onInspectBlock}
                                      />
                                    ))}
                                  </AnimatePresence>
                                </div>
                              )}
                            </div>
                          );
                        })}

                        {orphanStack.length > 0 && (
                          <div className="space-y-2">
                            <AnimatePresence>
                              {orphanStack.map((b) => (
                                <MemoryBlock
                                  key={b.id}
                                  block={b}
                                  learningMode={learningMode}
                                  isHighlightedByAsm={highlightedNames.has(b.name)}
                                  targetName={b.pointsToId ? blockById.get(b.pointsToId)?.name : undefined}
                                  friendlyCtx={friendlyCtx}
                                  onInspectBlock={onInspectBlock}
                                />
                              ))}
                            </AnimatePresence>
                          </div>
                        )}
                      </div>
                    </section>

                    {/* HEAP */}
                    <section className="rounded-lg border border-orange-500/25 bg-orange-500/5 p-2.5">
                      <div className="mb-2 flex items-center justify-between">
                        <div>
                          <span className="text-[11px] font-bold uppercase tracking-wider text-orange-700 dark:text-orange-300">
                            Heap
                          </span>
                          <p className="text-[10px] text-neutral-500 dark:text-white/55">
                            {learningMode === 'beginner'
                              ? 'Long-term storage requested with malloc/new. Stays alive until you free it.'
                              : 'Dynamic blocks (malloc / new)'}
                          </p>
                        </div>
                      </div>

                      {heapBlocks.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-slate-200 bg-white/50 p-4 text-center text-xs text-slate-400 dark:border-slate-800 dark:bg-slate-950/40">
                          No dynamic allocations yet
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <AnimatePresence>
                            {heapBlocks.map((b) => (
                              <MemoryBlock
                                key={b.id}
                                block={b}
                                learningMode={learningMode}
                                isHighlightedByAsm={highlightedNames.has(b.name)}
                                targetName={b.pointsToId ? blockById.get(b.pointsToId)?.name : undefined}
                                friendlyCtx={friendlyCtx}
                                onInspectBlock={onInspectBlock}
                              />
                            ))}
                          </AnimatePresence>
                        </div>
                      )}
                    </section>
                  </div>

                  {/* Collapsible Global Data (.data), Zero-Initialized (.bss), and Program Code (.text) */}
                  <div className="mt-3 rounded-lg border border-neutral-200 bg-neutral-50 dark:border-white/15 dark:bg-[#0d0d0d]">
                    <button
                      onClick={() => setSegmentsOverride(!segmentsExpanded)}
                      className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-semibold text-neutral-700 hover:text-black dark:text-white/80 dark:hover:text-white"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Database className="h-3.5 w-3.5 text-indigo-500" />
                        <span>
                          Global Data (.data), Zero-Init (.bss) &amp; Program Code (.text)
                        </span>
                        {hasGlobalOrStatic && (
                          <span className="rounded-full bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[10px] text-indigo-600 dark:text-indigo-300">
                            {dataBlocks.length + bssBlocks.length} global
                          </span>
                        )}
                      </span>
                      {segmentsExpanded ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" />
                      )}
                    </button>

                    {segmentsExpanded && (
                      <div className="grid grid-cols-1 gap-3 border-t border-neutral-200 p-2.5 md:grid-cols-3 dark:border-white/10">
                        {/* Initialized Global / Static (.data) */}
                        <section className="rounded-lg border border-indigo-500/25 bg-indigo-500/5 p-2.5">
                          <div className="mb-1.5">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                              Global / Static (.data)
                            </span>
                            <p className="text-[10px] text-neutral-500 dark:text-white/55">
                              {learningMode === 'beginner'
                                ? 'Initialized globals & static variables. Created once and alive for the whole program.'
                                : 'Initialized static-duration storage'}
                            </p>
                          </div>
                          {dataBlocks.length === 0 ? (
                            <p className="rounded border border-dashed border-neutral-200 p-2 text-[11px] italic text-slate-400 dark:border-white/10">
                              No initialized globals/statics
                            </p>
                          ) : (
                            <div className="space-y-2">
                              <AnimatePresence>
                                {dataBlocks.map((b) => (
                                  <MemoryBlock
                                    key={b.id}
                                    block={b}
                                    learningMode={learningMode}
                                    isHighlightedByAsm={highlightedNames.has(b.name)}
                                    targetName={
                                      b.pointsToId ? blockById.get(b.pointsToId)?.name : undefined
                                    }
                                    friendlyCtx={friendlyCtx}
                                    onInspectBlock={onInspectBlock}
                                  />
                                ))}
                              </AnimatePresence>
                            </div>
                          )}
                        </section>

                        {/* Uninitialized / Zero-Initialized (.bss) */}
                        <section className="rounded-lg border border-teal-500/25 bg-teal-500/5 p-2.5">
                          <div className="mb-1.5">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-300">
                              Zero-Init Data (.bss)
                            </span>
                            <p className="text-[10px] text-neutral-500 dark:text-white/55">
                              {learningMode === 'beginner'
                                ? 'Globals & static variables without an initial value — C/C++ sets them to 0 before main().'
                                : 'Uninitialized / zeroed static storage'}
                            </p>
                          </div>
                          {bssBlocks.length === 0 ? (
                            <p className="rounded border border-dashed border-neutral-200 p-2 text-[11px] italic text-slate-400 dark:border-white/10">
                              No uninitialized globals/statics
                            </p>
                          ) : (
                            <div className="space-y-2">
                              <AnimatePresence>
                                {bssBlocks.map((b) => (
                                  <MemoryBlock
                                    key={b.id}
                                    block={b}
                                    learningMode={learningMode}
                                    isHighlightedByAsm={highlightedNames.has(b.name)}
                                    targetName={
                                      b.pointsToId ? blockById.get(b.pointsToId)?.name : undefined
                                    }
                                    friendlyCtx={friendlyCtx}
                                    onInspectBlock={onInspectBlock}
                                  />
                                ))}
                              </AnimatePresence>
                            </div>
                          )}
                        </section>

                        {/* Compiled Code / Text (.text) */}
                        <section className="rounded-lg border border-neutral-300 bg-neutral-100/70 p-2.5 dark:border-white/15 dark:bg-black/60">
                          <div className="mb-1.5">
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-black dark:text-white">
                              <Code2 className="h-3 w-3" />
                              Code / Text (.text)
                            </span>
                            <p className="text-[10px] text-neutral-500 dark:text-white/55">
                              {learningMode === 'beginner'
                                ? 'Read-only compiled machine instructions for your functions so the CPU knows what to run.'
                                : 'Read-only executable instructions'}
                            </p>
                          </div>
                          {textItems.length === 0 ? (
                            <p className="rounded border border-dashed border-neutral-200 p-2 text-[11px] italic text-slate-400 dark:border-white/10">
                              No compiled functions loaded
                            </p>
                          ) : (
                            <div className="space-y-1.5">
                              {textItems.map((fn, idx) => (
                                <div
                                  key={idx}
                                  className="rounded-md border border-neutral-200 bg-white px-2.5 py-1.5 dark:border-white/15 dark:bg-[#0a0a0a]"
                                >
                                  <div className="flex items-center justify-between gap-2 font-mono text-xs">
                                    <span className="font-bold text-black dark:text-white">
                                      {fn.name}
                                    </span>
                                    <span className="rounded bg-neutral-200 px-1.5 py-0.5 text-[10px] text-neutral-700 dark:bg-white/10 dark:text-white/75">
                                      {learningMode === 'advanced'
                                        ? fn.address
                                        : `Code #${idx + 1}`}
                                    </span>
                                  </div>
                                  <p className="mt-0.5 text-[10px] text-neutral-500 dark:text-white/55">
                                    {fn.description}
                                  </p>
                                </div>
                              ))}
                            </div>
                          )}
                        </section>
                      </div>
                    )}
                  </div>
                </div>

                {(callStack.length > 1 || learningMode === 'advanced') && (
                  <CallStackPanel frames={callStack} />
                )}
              </div>
            )}

            {/* SECTION 2: MEMORY LAYOUT */}
            {showLayout && (
              <div>
                <MemoryLayoutDiagram
                  trace={trace}
                  step={step}
                  learningMode={learningMode}
                  selectedInstructionVarNames={highlightedNames}
                  onInspectBlock={onInspectBlock}
                />
              </div>
            )}
          </div>
        )}

        {/* CPU Registers only shown in Advanced mode when toggled */}
        {step && learningMode === 'advanced' && showRegisters && (
          <CpuRegisterPanel
            key={`${learningMode}-${showRegisters}`}
            registers={step.registers}
            registersAvailable={step.registersAvailable}
            selectedInstruction={selectedInstruction}
            defaultOpen={true}
          />
        )}

        {showVisual && (
          <PointerArrowsOverlay
            containerRef={scrollContainerRef}
            connections={step?.pointerConnections ?? []}
            renderTrigger={`${step?.stepIndex ?? -1}-${blocks.length}-${viewMode}-${learningMode}-${segmentsExpanded}-${showRegisters}-${callStack.length}`}
          />
        )}
      </div>
    </div>
  );
};
