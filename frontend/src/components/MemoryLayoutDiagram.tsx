import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowDown, ArrowUp, ArrowRight, Layers, ChevronDown, ChevronRight } from 'lucide-react';
import { ExecutionStep, ExecutionTrace, LearningMode, MemoryBlockData } from '../types/execution';
import { buildFriendlyContext, formatFriendlyAddress } from '../utils/friendlyMemory';

interface MemoryLayoutDiagramProps {
  trace: ExecutionTrace | null;
  step: ExecutionStep | null;
  learningMode: LearningMode;
  selectedInstructionVarNames: Set<string>;
  onInspectBlock: (block: MemoryBlockData) => void;
}

const STATUS_ROW_CLS: Record<string, string> = {
  allocated: 'border-emerald-500/60 bg-emerald-500/10',
  modified: 'border-amber-500/60 bg-amber-500/10',
  released: 'border-red-500/60 bg-red-500/10 opacity-75',
  error: 'border-red-600 bg-red-500/20',
  normal: 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950/70',
};

// friendly address helper replaces shortAddr

export const MemoryLayoutDiagram: React.FC<MemoryLayoutDiagramProps> = ({
  trace,
  step,
  learningMode,
  selectedInstructionVarNames,
  onInspectBlock,
}) => {
  const [segmentsOverride, setSegmentsOverride] = useState<boolean | null>(null);
  const isAdvanced = learningMode === 'advanced';
  const blocks = step?.blocks ?? [];
  const friendlyCtx = buildFriendlyContext(blocks);

  const stackVars = blocks
    .filter((b) => b.region === 'stack')
    .sort((a, b) => b.addressNum - a.addressNum);

  const heapVars = blocks
    .filter((b) => b.region === 'heap')
    .sort((a, b) => b.addressNum - a.addressNum);

  const bssVars = blocks
    .filter((b) => b.region === 'bss')
    .sort((a, b) => a.addressNum - b.addressNum);

  const dataVars = blocks
    .filter((b) => b.region === 'data')
    .sort((a, b) => a.addressNum - b.addressNum);

  const hasGlobals = bssVars.length > 0 || dataVars.length > 0;
  const textItems = trace?.textSegmentSummary ?? [];
  const segmentsExpanded = segmentsOverride ?? (hasGlobals || isAdvanced);

  const activeStackBytes = stackVars
    .filter((b) => b.status !== 'released')
    .reduce((acc, b) => acc + b.size, 0);
  const activeHeapBytes = heapVars
    .filter((b) => b.status !== 'released')
    .reduce((acc, b) => acc + b.size, 0);

  const stackFillPct = Math.min(100, Math.round((activeStackBytes / 64) * 100));
  const heapFillPct = Math.min(100, Math.round((activeHeapBytes / 64) * 100));

  const blockById = new Map(blocks.map((b) => [b.id, b]));

  const renderSlot = (b: MemoryBlockData, accentText: string) => {
    const isAsmHit = selectedInstructionVarNames.has(b.name);
    const rowCls = STATUS_ROW_CLS[b.status] ?? STATUS_ROW_CLS.normal;
    const targetBlock = b.pointsToId ? blockById.get(b.pointsToId) : undefined;

    const addrLabel = formatFriendlyAddress(
      b.addressNum,
      b.address,
      b.region,
      learningMode,
      friendlyCtx
    );

    const valueDisplay = b.isPointer
      ? b.pointerStatus === 'null'
        ? 'NULL'
        : b.pointerStatus === 'dangling'
          ? 'Freed!'
          : targetBlock
            ? `→ ${targetBlock.name}`
            : addrLabel
      : b.value;

    return (
      <motion.button
        key={b.id}
        layout
        initial={{ opacity: 0, x: -4 }}
        animate={{ opacity: 1, x: 0 }}
        onClick={() => onInspectBlock(b)}
        className={`flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left transition hover:border-sky-400 ${rowCls} ${
          isAsmHit ? 'ring-2 ring-purple-500' : ''
        }`}
        title={`Click for byte inspector (${b.address})`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-white/10 dark:text-white/75">
            {addrLabel}
          </span>
          <span className={`truncate font-mono text-xs font-bold ${accentText}`}>
            {b.name}
          </span>
          {b.isPointer && targetBlock && (
            <span className="hidden items-center gap-0.5 font-mono text-[10px] text-purple-500 sm:inline-flex">
              <ArrowRight className="h-3 w-3" /> {targetBlock.region}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0 font-mono">
          <span
            className={`text-xs font-bold ${
              b.isPointer
                ? b.pointerStatus === 'dangling'
                  ? 'text-red-500'
                  : 'text-purple-600 dark:text-purple-300'
                : 'text-slate-900 dark:text-white'
            }`}
          >
            {valueDisplay}
          </span>
          <span className="text-[10px] text-slate-400">{b.size}B</span>
        </div>
      </motion.button>
    );
  };

  return (
    <div className="flex flex-col rounded-xl border border-neutral-200 bg-white p-3 shadow-xs dark:border-white/15 dark:bg-[#080808]">
      {/* Header */}
      <div className="mb-2.5 flex items-center justify-between border-b border-neutral-200 pb-2 dark:border-white/10">
        <div className="flex items-center gap-1.5">
          <Layers className="h-3.5 w-3.5 text-black dark:text-white" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-black dark:text-white">
            Memory Map
          </h3>
        </div>
        <span className="text-[10px] text-neutral-400 dark:text-white/45">
          {isAdvanced ? 'High → Low Addresses' : 'Where everything lives'}
        </span>
      </div>

      {/* Simple Stack vs Heap Growth Bars */}
      <div className="mb-3 grid grid-cols-2 gap-2.5 rounded-lg bg-neutral-100 p-2 dark:border dark:border-white/15 dark:bg-black">
        <div>
          <div className="flex items-center justify-between text-[10px]">
            <span className="font-bold text-sky-600 dark:text-sky-400">STACK</span>
            <span className="font-mono text-slate-600 dark:text-slate-300">
              {activeStackBytes} B used
            </span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <motion.div
              animate={{ width: `${stackFillPct}%` }}
              transition={{ duration: 0.25 }}
              className="h-full rounded-full bg-sky-500"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between text-[10px]">
            <span className="font-bold text-orange-600 dark:text-orange-400">HEAP</span>
            <span className="font-mono text-slate-600 dark:text-slate-300">
              {activeHeapBytes} B used
            </span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <motion.div
              animate={{ width: `${heapFillPct}%` }}
              transition={{ duration: 0.25 }}
              className="h-full rounded-full bg-orange-500"
            />
          </div>
        </div>
      </div>

      <div className="space-y-2">
        {/* 1. STACK */}
        <div className="rounded-lg border border-l-4 border-sky-500/25 border-l-sky-500 bg-sky-500/5 p-2.5">
          <div className="mb-1 flex items-center justify-between">
            <span className="text-xs font-bold text-sky-700 dark:text-sky-300">
              Stack (Functions &amp; Locals)
            </span>
            <span className="inline-flex items-center gap-0.5 text-[10px] text-sky-600 dark:text-sky-400">
              <ArrowDown className="h-3 w-3" /> grows down · shrinks on return
            </span>
          </div>
          {!isAdvanced && (
            <p className="mb-2 text-[11px] text-neutral-500 dark:text-white/60">
              Every function gets a temporary workspace here. Variables are created in order and removed automatically when the function returns.
            </p>
          )}
          {stackVars.length === 0 ? (
            <p className="text-[11px] italic text-slate-400">No local variables yet</p>
          ) : (
            <div className="space-y-1.5">
              {stackVars.map((b) => renderSlot(b, 'text-sky-700 dark:text-sky-300'))}
            </div>
          )}
        </div>

        {/* FREE SPACE GAP */}
        <div className="flex items-center justify-center gap-2 py-0.5 text-[10px] text-slate-400">
          <span className="h-px flex-1 border-t border-dashed border-slate-300 dark:border-white/20" />
          <span>Empty space — Stack moves down &amp; Heap moves up as needed</span>
          <span className="h-px flex-1 border-t border-dashed border-slate-300 dark:border-white/20" />
        </div>

        {/* 2. HEAP */}
        <div className="rounded-lg border border-l-4 border-orange-500/25 border-l-orange-500 bg-orange-500/5 p-2.5">
          <div className="mb-1 flex items-center justify-between">
            <span className="text-xs font-bold text-orange-700 dark:text-orange-300">
              Heap (Dynamic Memory)
            </span>
            <span className="inline-flex items-center gap-0.5 text-[10px] text-orange-600 dark:text-orange-400">
              <ArrowUp className="h-3 w-3" /> grows up (malloc / new)
            </span>
          </div>
          {!isAdvanced && (
            <p className="mb-2 text-[11px] text-neutral-500 dark:text-white/60">
              Long-term storage your program asks for manually. A Stack pointer usually holds its location until you free it.
            </p>
          )}
          {heapVars.length === 0 ? (
            <p className="text-[11px] italic text-slate-400">
              Empty — call malloc() or new to allocate here
            </p>
          ) : (
            <div className="space-y-1.5">
              {heapVars.map((b) => renderSlot(b, 'text-orange-700 dark:text-orange-300'))}
            </div>
          )}
        </div>

        {/* 3. GLOBALS (.bss, .data) & PROGRAM CODE (.text) */}
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 dark:border-white/15 dark:bg-[#050505]">
          <button
            onClick={() => setSegmentsOverride(!segmentsExpanded)}
            className="flex w-full items-center justify-between px-2.5 py-1.5 text-left text-[11px] font-semibold text-slate-600 hover:text-slate-900 dark:text-white/80 dark:hover:text-white"
          >
            <span>
              Global Data (.data), Zero-Init (.bss) &amp; Code (.text)
              {hasGlobals ? ` (${dataVars.length + bssVars.length} global)` : ''}
            </span>
            {segmentsExpanded ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
          </button>

          {segmentsExpanded && (
            <div className="space-y-2.5 border-t border-slate-200 p-2.5 dark:border-white/10">
              {/* Uninitialized Globals (.bss) */}
              <div className="rounded-md border border-l-4 border-teal-500/25 border-l-teal-500 bg-teal-500/5 p-2 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-teal-700 dark:text-teal-300">
                    Uninitialized Globals &amp; Statics (.bss)
                  </span>
                  <span className="text-[10px] text-teal-600 dark:text-teal-400">
                    Auto zero-initialized
                  </span>
                </div>
                {!isAdvanced && (
                  <p className="text-[10px] text-neutral-500 dark:text-white/55">
                    Globals &amp; static variables declared without a starting value are set to 0 before main() runs.
                  </p>
                )}
                {bssVars.length === 0 ? (
                  <p className="text-[11px] italic text-slate-400">
                    No uninitialized globals/statics in this program
                  </p>
                ) : (
                  <div className="space-y-1 pt-0.5">
                    {bssVars.map((b) => renderSlot(b, 'text-teal-700 dark:text-teal-300'))}
                  </div>
                )}
              </div>

              {/* Initialized Globals (.data) */}
              <div className="rounded-md border border-l-4 border-indigo-500/25 border-l-indigo-500 bg-indigo-500/5 p-2 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                    Initialized Globals &amp; Statics (.data)
                  </span>
                  <span className="text-[10px] text-indigo-600 dark:text-indigo-400">
                    Fixed lifetime
                  </span>
                </div>
                {!isAdvanced && (
                  <p className="text-[10px] text-neutral-500 dark:text-white/55">
                    Globals &amp; static variables given an initial value stay in memory until the program exits.
                  </p>
                )}
                {dataVars.length === 0 ? (
                  <p className="text-[11px] italic text-slate-400">
                    No initialized globals/statics in this program
                  </p>
                ) : (
                  <div className="space-y-1 pt-0.5">
                    {dataVars.map((b) => renderSlot(b, 'text-indigo-700 dark:text-indigo-300'))}
                  </div>
                )}
              </div>

              {/* Compiled Functions (.text) */}
              <div className="rounded-md border border-l-4 border-slate-400/40 border-l-slate-500 bg-slate-500/5 p-2 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-700 dark:text-white">
                    Compiled Program Code (.text)
                  </span>
                  <span className="text-[10px] text-slate-500 dark:text-white/55">
                    Read-only instructions
                  </span>
                </div>
                {!isAdvanced && (
                  <p className="text-[10px] text-neutral-500 dark:text-white/55">
                    Holds compiled machine instructions for each function (read-only so code cannot overwrite itself).
                  </p>
                )}
                {textItems.length === 0 ? (
                  <p className="text-[11px] italic text-slate-400">
                    No compiled functions loaded
                  </p>
                ) : (
                  <div className="space-y-1">
                    {textItems.map((fn, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] dark:border-white/15 dark:bg-black"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600 dark:bg-white/10 dark:text-white/75">
                            {isAdvanced ? fn.address : `Code #${idx + 1}`}
                          </span>
                          <span className="truncate font-bold text-slate-800 dark:text-white">
                            {fn.name}
                          </span>
                        </div>
                        <span className="shrink-0 text-[10px] text-slate-400">
                          {fn.sizeNote}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
