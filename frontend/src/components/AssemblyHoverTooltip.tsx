import React, { useState } from 'react';
import {
  Cpu,
  Info,
  Sparkles,
  Lock,
  Database,
  AlertTriangle,
  MessageSquareText,
  AlertOctagon,
  Code2,
  Box,
  Hash,
} from 'lucide-react';
import { AssemblyInstruction, LearningMode } from '../types/execution';
import { HoveredTargetInfo } from '../db/hoverDatabase';

export interface HoveredLineDiagnostic {
  message: string;
  severity: 'error' | 'warning';
  hint?: string;
}

interface AssemblyHoverTooltipProps {
  line: number;
  lineCode: string;
  target: HoveredTargetInfo | null;
  lineErrors: HoveredLineDiagnostic[];
  learningMode: LearningMode;
  showFullDetails: boolean;
  sourceMode: 'real-compiler' | 'illustrative';
  position: { top: number; left: number };
  selectedInstructionId?: string;
  onSelectInstruction: (instr: AssemblyInstruction) => void;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
}

export const AssemblyHoverTooltip: React.FC<AssemblyHoverTooltipProps> = ({
  line,
  lineCode,
  target,
  lineErrors,
  learningMode,
  showFullDetails,
  sourceMode,
  position,
  selectedInstructionId,
  onSelectInstruction,
  onMouseEnter,
  onMouseLeave,
}) => {
  const [hoveredInstr, setHoveredInstr] = useState<AssemblyInstruction | null>(null);
  const instructions = target?.instructions ?? [];
  const activeInstr = hoveredInstr ?? instructions[0] ?? null;
  const visibleErrors = lineErrors.filter((err) => err.severity !== 'warning');

  return (
    <div
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      style={{
        top: Math.max(12, position.top),
        left: Math.max(16, position.left),
      }}
      className="absolute z-40 max-h-[75vh] w-[380px] max-w-[94%] overflow-y-auto rounded-xl border border-white/25 bg-[#080808]/95 p-3 text-white shadow-2xl backdrop-blur-md"
    >
      {/* Header showing exact hovered target */}
      <div className="mb-2 flex items-center justify-between gap-2 border-b border-white/15 pb-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Cpu className="h-3.5 w-3.5 shrink-0 text-white" />
          <span className="font-mono text-xs font-semibold text-white">Line {line}</span>
          {target?.token ? (
            <span className="truncate rounded bg-white/15 px-1.5 py-0.5 font-mono text-[11px] font-bold text-white max-w-[175px]">
              {target.token}
            </span>
          ) : (
            <span className="truncate font-mono text-[11px] text-white/50 max-w-[160px]">
              {lineCode.trim() || '(empty)'}
            </span>
          )}
        </div>
        {instructions.length > 0 && (
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
              sourceMode === 'real-compiler'
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'bg-white/15 text-white/85'
            }`}
          >
            {sourceMode === 'real-compiler' ? 'Real GCC -O0' : 'Illustrative x86-64'}
          </span>
        )}
      </div>

      {/* Error Description Section (compiler warnings excluded) */}
      {visibleErrors.length > 0 && (
        <div className="mb-2.5 space-y-1.5">
          {visibleErrors.map((err, idx) => (
            <div
              key={idx}
              className="rounded-lg border border-red-500/50 bg-red-950/50 p-2.5 text-xs text-red-100"
            >
              <div className="mb-1 flex items-center gap-1.5 font-bold uppercase tracking-wide text-[10px]">
                <AlertOctagon className="h-3.5 w-3.5 text-red-400" />
                <span className="text-red-300">Error on Line {line}</span>
              </div>
              <p className="font-mono text-[11px] leading-snug">{err.message}</p>
              {err.hint && (
                <p className="mt-1.5 text-[11px] leading-relaxed text-white/80">
                  {err.hint}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {/* 1. Single Hovered Variable / Parameter / Pointer */}
      {showFullDetails && target?.kind === 'variable' && (
        <div className="mb-2.5 rounded-lg border border-white/15 bg-black p-2.5 text-xs space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-xs font-bold text-white">{target.variable.name}</span>
              <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-white/80">
                {target.variable.typeLabel}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1">
              <span className="inline-flex items-center gap-1 rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
                <Database className="h-2.5 w-2.5" />
                {target.variable.storageLabel}
              </span>
              {target.variable.isConst && (
                <span className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                  <Lock className="h-2.5 w-2.5" />
                  const
                </span>
              )}
            </div>
          </div>

          <div className="rounded-md border border-white/15 bg-[#121212] px-2.5 py-2">
            <div className="mb-0.5 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-white/60">
              <MessageSquareText className="h-3 w-3" />
              <span>How to Read It</span>
            </div>
            <p className="text-xs font-semibold leading-snug text-white">
              {target.variable.howToSay}
            </p>
            {target.variable.mutabilityRule && (
              <p className="mt-1 text-[11px] leading-snug text-amber-200/90">
                {target.variable.mutabilityRule}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded bg-[#0e0e0e] px-2 py-1 font-mono text-[11px]">
            <span
              className={
                target.variable.initialized ? 'text-emerald-300 font-semibold' : 'text-amber-300'
              }
            >
              Value: {target.variable.currentValue}
            </span>
            {(target.variable.locationLabel || target.variable.sizeBytes) && (
              <span className="text-[10px] text-white/55">
                {target.variable.locationLabel ?? ''}
                {target.variable.locationLabel && target.variable.sizeBytes ? ' · ' : ''}
                {target.variable.sizeBytes ? `${target.variable.sizeBytes}B` : ''}
              </span>
            )}
          </div>

          <p className="text-[11px] leading-relaxed text-white/75">
            <strong className="text-white">Storage ({target.variable.storageLabel}):</strong>{' '}
            {target.variable.storageEffect}
          </p>

          {target.variable.constEffect && (
            <p className="text-[11px] leading-relaxed text-amber-200/90">
              <strong>Constant:</strong> {target.variable.constEffect}
            </p>
          )}

          {target.variable.importantNotes.map((note, idx) => (
            <div
              key={idx}
              className="flex items-start gap-1.5 rounded bg-amber-500/10 px-2 py-1 text-[10px] text-amber-200"
            >
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-400" />
              <span>{note}</span>
            </div>
          ))}
        </div>
      )}

      {/* 2. Hovered User-Defined Function */}
      {showFullDetails && target?.kind === 'function' && (
        <div className="mb-2.5 rounded-lg border border-white/15 bg-black p-2.5 text-xs space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-white">
              <Code2 className="h-3.5 w-3.5 text-sky-400" />
              {target.fn.name}()
            </span>
            <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-white/80">
              {learningMode === 'advanced' ? `.text @ ${target.fn.textAddress}` : 'Code (.text)'}
            </span>
          </div>
          <div className="rounded bg-[#121212] px-2.5 py-1.5 font-mono text-[11px] text-emerald-300">
            {target.fn.returnType} {target.fn.name}(
            {target.fn.params.length > 0
              ? target.fn.params.map((p) => `${p.type} ${p.name}`).join(', ')
              : 'void'}
            )
          </div>

          <div className="grid grid-cols-2 gap-1.5 rounded bg-[#0e0e0e] p-2 font-mono text-[11px]">
            <div>
              <span className="block text-[9px] uppercase tracking-wider text-white/45">
                Return Type
              </span>
              <span className="font-bold text-amber-300">{target.fn.returnType}</span>
            </div>
            <div>
              <span className="block text-[9px] uppercase tracking-wider text-white/45">
                Parameter Types
              </span>
              <span className="font-semibold text-sky-300">
                {target.fn.params.length > 0
                  ? target.fn.params.map((p) => p.type).join(', ')
                  : 'None (void)'}
              </span>
            </div>
          </div>

          <div className="space-y-1 rounded-md border border-white/10 bg-[#121212] p-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-white/55">
              What It Does
            </div>
            {(target.fn.summaryLines && target.fn.summaryLines.length > 0
              ? target.fn.summaryLines
              : [target.fn.description]
            ).map((lineText, idx) => (
              <p key={idx} className="text-[11px] leading-snug text-white/85">
                {lineText}
              </p>
            ))}
          </div>

          {target.fn.params.length > 0 && (
            <div className="space-y-1 border-t border-white/10 pt-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-white/50">
                Parameters
              </div>
              {target.fn.params.map((p, idx) => (
                <div key={idx} className="flex items-center justify-between font-mono text-[11px]">
                  <span className="text-white/90">
                    {p.type} <strong>{p.name}</strong>
                  </span>
                  <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-sky-300">
                    {p.passingMode === 'reference'
                      ? 'pass by ref (&)'
                      : p.passingMode === 'pointer'
                        ? 'pass by ptr (*)'
                        : 'pass by value (copy)'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 3. Hovered User-Defined Struct / Class */}
      {showFullDetails && target?.kind === 'struct' && (
        <div className="mb-2.5 rounded-lg border border-white/15 bg-black p-2.5 text-xs space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-white">
              <Box className="h-3.5 w-3.5 text-indigo-400" />
              {target.structInfo.isClass ? 'class' : 'struct'} {target.structInfo.name}
            </span>
            <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-white/75">
              line {target.structInfo.line}
            </span>
          </div>
          <p className="text-[11px] text-white/75">
            User-defined {target.structInfo.isClass ? 'C++ class' : 'struct'} storing{' '}
            {target.structInfo.fields.length} field
            {target.structInfo.fields.length === 1 ? '' : 's'} sequentially inside each instance.
            {target.structInfo.hasConstructors ? ' Includes constructor.' : ''}
            {target.structInfo.hasDestructor ? ' Includes destructor (~).' : ''}
          </p>
          {target.structInfo.fields.length > 0 && (
            <div className="space-y-1 rounded bg-[#121212] p-2 font-mono text-[11px]">
              {target.structInfo.fields.map((f, idx) => (
                <div key={idx} className="flex items-center justify-between text-white/85">
                  <span>.{f.name}</span>
                  <span className="text-white/55">{f.type}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 4. Hovered Member Field */}
      {showFullDetails && target?.kind === 'field' && (
        <div className="mb-2.5 rounded-lg border border-white/15 bg-black p-2.5 text-xs space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs font-bold text-white">
              {target.field.structName}.{target.field.fieldName}
            </span>
            <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-white/80">
              {target.field.fieldType}
            </span>
          </div>
          {target.field.howToSay && (
            <div className="rounded-md border border-white/15 bg-[#121212] px-2.5 py-2">
              <div className="mb-0.5 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-white/60">
                <MessageSquareText className="h-3 w-3" />
                <span>How to Read It</span>
              </div>
              <p className="text-xs font-semibold leading-snug text-white">
                {target.field.howToSay}
              </p>
              {target.field.mutabilityRule && (
                <p className="mt-1 text-[11px] leading-snug text-amber-200/90">
                  {target.field.mutabilityRule}
                </p>
              )}
            </div>
          )}
          <p className="text-[11px] text-white/75">
            Member field inside {target.field.isClass ? 'class' : 'struct'}{' '}
            <strong>{target.field.structName}</strong> (stored at a fixed offset inside each{' '}
            {target.field.structName} block).
          </p>
        </div>
      )}

      {/* 5. Hovered #define Macro */}
      {showFullDetails && target?.kind === 'macro' && (
        <div className="mb-2.5 rounded-lg border border-white/15 bg-black p-2.5 text-xs space-y-1">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-white">
              <Hash className="h-3.5 w-3.5 text-amber-300" />
              {target.macro.name}
            </span>
            <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
              #define Macro
            </span>
          </div>
          <div className="rounded bg-[#121212] px-2 py-1 font-mono text-[11px] text-emerald-300">
            Expands to: {target.macro.value}
          </div>
          <p className="text-[11px] text-white/75">
            Replaced directly in source text before compilation — uses 0 bytes of RAM itself.
          </p>
        </div>
      )}

      {/* 6. Hovered C/C++ Language Syntax / Operator / Literal / Header / Stdlib */}
      {showFullDetails && target?.kind === 'syntax' && (
        <div className="mb-2.5 rounded-lg border border-white/15 bg-black p-2.5 text-xs space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-xs font-bold text-white">
              {target.syntaxEntry.title}
            </span>
            <span className="rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-semibold text-white/90">
              {target.syntaxEntry.category}
            </span>
          </div>
          <div className="rounded bg-[#121212] px-2.5 py-1.5 font-mono text-[11px] text-emerald-300">
            {target.syntaxEntry.syntax}
          </div>
          {(target.syntaxEntry.returnType || target.syntaxEntry.paramTypes) && (
            <div className="grid grid-cols-2 gap-1.5 rounded bg-[#0e0e0e] p-2 font-mono text-[11px]">
              <div>
                <span className="block text-[9px] uppercase tracking-wider text-white/45">
                  Return Type
                </span>
                <span className="font-bold text-amber-300">
                  {target.syntaxEntry.returnType ?? 'void'}
                </span>
              </div>
              <div>
                <span className="block text-[9px] uppercase tracking-wider text-white/45">
                  Parameter Types
                </span>
                <span className="font-semibold text-sky-300">
                  {target.syntaxEntry.paramTypes ?? 'None'}
                </span>
              </div>
            </div>
          )}
          {target.syntaxEntry.summaryLines && target.syntaxEntry.summaryLines.length > 0 ? (
            <div className="space-y-1 rounded-md border border-white/10 bg-[#121212] p-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-white/55">
                What It Does
              </div>
              {target.syntaxEntry.summaryLines.map((ln, idx) => (
                <p key={idx} className="text-[11px] leading-snug text-white/85">
                  {ln}
                </p>
              ))}
            </div>
          ) : (
            <p className="text-[11px] leading-relaxed text-white/85">
              {target.syntaxEntry.description}
            </p>
          )}
          {target.syntaxEntry.memoryNote && (
            <p className="rounded bg-sky-500/10 px-2 py-1 text-[11px] leading-relaxed text-sky-200">
              <strong>Memory:</strong> {target.syntaxEntry.memoryNote}
            </p>
          )}
        </div>
      )}

      {/* Assembly Instructions Section (shown only when relevant to the hovered target/statement) */}
      {showFullDetails && instructions.length > 0 && (
        <>
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-white/50">
            Behind the Code (Assembly)
          </div>
          <div className="space-y-1">
            {instructions.map((instr) => {
              const isSelected = instr.id === selectedInstructionId;
              return (
                <button
                  key={instr.id}
                  onMouseEnter={() => setHoveredInstr(instr)}
                  onMouseLeave={() => setHoveredInstr(null)}
                  onClick={() => onSelectInstruction(instr)}
                  className={`flex w-full items-center justify-between rounded-md px-2 py-1 text-left font-mono text-xs transition ${
                    isSelected
                      ? 'bg-white text-black font-semibold'
                      : 'bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  <span>
                    <span className="font-bold">{instr.mnemonic}</span>{' '}
                    <span className={isSelected ? 'text-black/80' : 'text-white/80'}>
                      {instr.operands}
                    </span>
                  </span>
                  {(instr.readsRegisters.length > 0 ||
                    instr.writesRegisters.length > 0 ||
                    instr.targetMemoryIds.length > 0) && (
                    <span
                      className={`ml-2 text-[10px] ${
                        isSelected ? 'text-black/70' : 'text-white/50'
                      }`}
                    >
                      click
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {activeInstr && (
            <div className="mt-2 rounded-lg border border-white/15 bg-black p-2 text-[11px] leading-relaxed text-white/80">
              <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-white/60">
                <Sparkles className="h-3 w-3" />
                <span>Instruction ({activeInstr.mnemonic.toUpperCase()})</span>
              </div>
              <p>{activeInstr.explanation}</p>
              {(activeInstr.readsRegisters.length > 0 || activeInstr.writesRegisters.length > 0) && (
                <div className="mt-1.5 flex flex-wrap gap-1.5 text-[10px]">
                  {activeInstr.readsRegisters.length > 0 && (
                    <span className="rounded bg-white/10 px-1.5 py-0.5 text-white/80">
                      Reads: {activeInstr.readsRegisters.join(', ')}
                    </span>
                  )}
                  {activeInstr.writesRegisters.length > 0 && (
                    <span className="rounded bg-white/15 px-1.5 py-0.5 text-white">
                      Writes: {activeInstr.writesRegisters.join(', ')}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {showFullDetails && !target && visibleErrors.length === 0 && (
        <div className="flex items-start gap-2 rounded-lg bg-white/5 p-2 text-xs text-white/70">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-white/50" />
          <p>Hover directly over a variable, function, keyword, operator, or statement.</p>
        </div>
      )}
    </div>
  );
};
