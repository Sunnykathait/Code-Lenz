import React from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, AlertTriangle, Box } from 'lucide-react';
import { LearningMode, MemoryBlockData } from '../types/execution';
import { FriendlyContext, formatFriendlyAddress } from '../utils/friendlyMemory';

interface MemoryBlockProps {
  block: MemoryBlockData;
  learningMode: LearningMode;
  isHighlightedByAsm: boolean;
  targetName?: string;
  friendlyCtx?: FriendlyContext;
  onInspectBlock: (block: MemoryBlockData) => void;
}

const REGION_BORDER: Record<string, string> = {
  stack: 'border-l-sky-500',
  heap: 'border-l-orange-500',
  data: 'border-l-indigo-500',
  bss: 'border-l-teal-500',
  text: 'border-l-slate-500',
};

const STATUS_STYLE: Record<string, string> = {
  allocated:
    'border-emerald-500/70 bg-emerald-500/10 ring-1 ring-emerald-500/30 dark:bg-emerald-950/35',
  modified:
    'border-amber-500/70 bg-amber-500/10 ring-1 ring-amber-500/30 dark:bg-amber-950/35',
  released:
    'border-red-500/70 bg-red-500/10 ring-1 ring-red-500/30 opacity-80 dark:bg-red-950/40',
  error: 'border-red-600 bg-red-500/20 ring-1 ring-red-500/40',
  normal:
    'border-neutral-200 bg-white hover:border-neutral-400 dark:border-white/20 dark:bg-[#0a0a0a] dark:hover:border-white/40',
};

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  allocated: { label: 'New', cls: 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300' },
  modified: { label: 'Updated', cls: 'bg-amber-500/20 text-amber-700 dark:text-amber-300' },
  released: { label: 'Freed', cls: 'bg-red-500/20 text-red-700 dark:text-red-300' },
  error: { label: 'Error', cls: 'bg-red-600 text-white' },
};

export const MemoryBlock: React.FC<MemoryBlockProps> = ({
  block,
  learningMode,
  isHighlightedByAsm,
  targetName,
  friendlyCtx,
  onInspectBlock,
}) => {
  const isAdvanced = learningMode === 'advanced';
  const statusStyle = STATUS_STYLE[block.status] ?? STATUS_STYLE.normal;
  const regionLeft = REGION_BORDER[block.region] ?? 'border-l-slate-500';
  const badge = STATUS_BADGE[block.status];
  const displayAddr = formatFriendlyAddress(
    block.addressNum,
    block.address,
    block.region,
    learningMode,
    friendlyCtx
  );

  const pointerRing =
    block.isPointer && block.status === 'normal'
      ? 'border-purple-400/50 dark:border-purple-500/40'
      : '';

  const asmRing = isHighlightedByAsm ? 'ring-2 ring-purple-500 shadow-md shadow-purple-500/20' : '';

  const pointerDisplay = block.isPointer
    ? block.pointerStatus === 'null'
      ? 'NULL (empty)'
      : block.pointerStatus === 'uninitialized'
        ? '? (not set yet)'
        : block.pointerStatus === 'dangling'
          ? 'Freed memory!'
          : targetName
            ? isAdvanced
              ? `${block.value} (${targetName})`
              : `Points to ${targetName}`
            : block.value
    : block.value;

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 6, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.2 }}
      data-block-id={block.id}
      onClick={() => onInspectBlock(block)}
      className={`group relative cursor-pointer rounded-lg border border-l-4 p-2.5 shadow-xs transition ${statusStyle} ${regionLeft} ${pointerRing} ${asmRing}`}
      title={`Click to inspect bytes (${block.address})`}
    >
      {/* Top Row: Name + Type + Status */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {block.isPointer && (
            <span className="rounded bg-purple-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-purple-600 dark:bg-purple-500/25 dark:text-purple-300">
              Pointer
            </span>
          )}
          {block.isReference && (
            <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-600 dark:bg-indigo-500/25 dark:text-indigo-300">
              Ref Alias
            </span>
          )}
          {block.passingMode && (
            <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-medium text-neutral-600 dark:text-white/70">
              {block.passingMode === 'reference'
                ? 'by ref'
                : block.passingMode === 'pointer'
                  ? 'by ptr'
                  : 'by value'}
            </span>
          )}
          <span className="truncate font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
            {block.name}
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
            {block.type}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {badge && (
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}>
              {badge.label}
            </span>
          )}
          <span className="text-[10px] font-medium text-slate-400">
            {block.size}B
          </span>
        </div>
      </div>

      {/* Scalar / Pointer Value */}
      {!block.isArray && !block.isStruct && (
        <div className="mt-2 flex items-center justify-between gap-2 rounded-md bg-neutral-100 px-2.5 py-1.5 dark:bg-black">
          <div className="flex items-center gap-1.5 min-w-0">
            {block.isPointer && (
              <ArrowRight
                className={`h-3.5 w-3.5 shrink-0 ${
                  block.pointerStatus === 'dangling'
                    ? 'text-red-500'
                    : block.pointerStatus === 'null'
                      ? 'text-slate-400'
                      : 'text-purple-500'
                }`}
              />
            )}
            <span
              className={`truncate font-mono text-sm font-semibold ${
                block.isPointer
                  ? block.pointerStatus === 'dangling'
                    ? 'text-red-500'
                    : 'text-purple-600 dark:text-purple-300'
                  : 'text-slate-900 dark:text-white'
              }`}
            >
              {pointerDisplay}
            </span>
          </div>

          {block.pointerStatus === 'dangling' && (
            <span className="inline-flex items-center gap-1 rounded bg-red-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-red-600 dark:text-red-300">
              <AlertTriangle className="h-3 w-3" />
              Unsafe
            </span>
          )}
        </div>
      )}

      {/* Array Contiguous Cells */}
      {block.isArray && block.elements && (
        <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {block.elements.map((el) => {
            const elHighlight =
              el.status === 'modified'
                ? 'border-amber-500 bg-amber-500/15'
                : el.status === 'allocated'
                  ? 'border-emerald-500/60 bg-emerald-500/10'
                  : el.status === 'released'
                    ? 'border-red-500/60 bg-red-500/10'
                    : 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950/70';
            return (
              <div
                key={el.id}
                data-block-id={el.id}
                className={`rounded border p-1.5 font-mono transition ${elHighlight}`}
              >
                <div className="text-[10px] text-slate-400">{el.label}</div>
                <div className="mt-0.5 truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                  {el.value}
                </div>
                {isAdvanced && (
                  <div className="mt-0.5 truncate text-[9px] text-slate-400">{el.address}</div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Struct / Class Fields */}
      {block.isStruct && block.elements && (
        <div className="mt-2 space-y-1">
          <div className="flex items-center gap-1 text-[10px] text-slate-400">
            <Box className="h-3 w-3" />
            <span>Fields</span>
          </div>
          <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
            {block.elements.map((el) => (
              <div
                key={el.id}
                data-block-id={el.id}
                className={`flex items-center justify-between rounded border px-2 py-1 font-mono text-xs ${
                  el.status === 'modified'
                    ? 'border-amber-500 bg-amber-500/15'
                    : 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950/60'
                }`}
              >
                <span className="text-slate-500 dark:text-slate-400">.{el.label}</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">{el.value}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Quiet Address Hint */}
      <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-slate-400">
        <span title={isAdvanced ? block.address : `Friendly slot (${block.address})`}>
          {isAdvanced ? `@${displayAddr}` : `Location: ${displayAddr}`}
        </span>
        <span className="opacity-0 transition group-hover:opacity-100">Inspect bytes →</span>
      </div>
      {!isAdvanced && block.isPointer && (
        <p className="mt-1 text-[10px] text-neutral-500 dark:text-white/50">
          {block.pointerStatus === 'dangling'
            ? 'This memory was freed — reading or writing here is unsafe.'
            : block.pointerStatus === 'null'
              ? 'Points nowhere safely right now (NULL).'
              : 'Holds the memory location of another block instead of a regular value.'}
        </p>
      )}
    </motion.div>
  );
};
