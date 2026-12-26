import React from 'react';
import { Sparkles, X, Cpu, Database, Layers } from 'lucide-react';
import { AssemblyInstruction } from '../types/execution';
import { SelectionAiResult } from '../services/selectionAiService';

interface SelectionAiTooltipProps {
  result: SelectionAiResult;
  position: { top: number; left: number };
  selectedInstructionId?: string;
  isEnhancing?: boolean;
  onSelectInstruction: (instr: AssemblyInstruction) => void;
  onClose: () => void;
}

export const SelectionAiTooltip: React.FC<SelectionAiTooltipProps> = ({
  result,
  position,
  selectedInstructionId,
  isEnhancing,
  onSelectInstruction,
  onClose,
}) => {
  const lineLabel =
    result.startLine === result.endLine
      ? `Line ${result.startLine}`
      : `Lines ${result.startLine}-${result.endLine}`;

  return (
    <div
      style={{
        top: Math.max(12, position.top),
        left: Math.max(14, position.left),
      }}
      className="absolute z-40 max-h-[76vh] w-[400px] max-w-[94%] overflow-y-auto rounded-xl border border-white/30 bg-[#080808]/95 p-3 text-white shadow-[0_14px_34px_rgba(0,0,0,0.95),0_4px_20px_rgba(255,255,255,0.14)] backdrop-blur-md"
    >
      {/* Header */}
      <div className="mb-2 flex items-center justify-between gap-2 border-b border-white/15 pb-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-white" />
          <span className="text-xs font-bold tracking-tight text-white">
            AI Help
          </span>
          <span className="rounded-full bg-white/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-white/90">
            {result.source === 'ai-llm'
              ? result.provider || 'LLM'
              : 'Program Context'}
          </span>
          <span className="font-mono text-[10px] text-white/50">{lineLabel}</span>
        </div>

        <button
          type="button"
          onClick={onClose}
          title="Close AI Help (Esc)"
          className="rounded-full p-1 text-white/55 transition hover:bg-white/15 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Selected Statement Snippet */}
      <div className="mb-2.5 rounded-lg border border-white/15 bg-black p-2">
        <div className="mb-1 flex items-center justify-between gap-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-white/55">
            Selected Statement
          </span>
          <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
            {result.statementKind}
          </span>
        </div>
        <pre className="max-h-20 overflow-auto font-mono text-[11px] leading-snug text-emerald-300 whitespace-pre-wrap break-words">
          {result.selectedText}
        </pre>
        {result.summary && (
          <p className="mt-1.5 text-[11px] leading-relaxed text-white/85">
            {result.summary}
          </p>
        )}
      </div>

      {/* Conclusion From Full Program Context */}
      <div className="mb-2.5 rounded-lg border border-white/15 bg-[#121212] p-2.5 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-white/65">
            <Layers className="h-3 w-3" />
            Program Context Conclusion
          </span>
          {isEnhancing && (
            <span className="font-mono text-[10px] text-white/50">
              refining...
            </span>
          )}
        </div>
        <p className="text-xs leading-relaxed text-white">
          {result.programConclusion}
        </p>
        {result.memoryImpact && (
          <p className="rounded bg-black/70 px-2 py-1 text-[11px] text-sky-200">
            <strong>Memory:</strong> {result.memoryImpact}
          </p>
        )}
      </div>

      {/* Referenced Symbols in Program */}
      {result.contextSymbols.length > 0 && (
        <div className="mb-2.5 space-y-1">
          <div className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-white/50">
            <Database className="h-3 w-3" />
            <span>Context Symbols</span>
          </div>
          <div className="space-y-1">
            {result.contextSymbols.slice(0, 5).map((sym, idx) => (
              <div
                key={idx}
                className="flex flex-wrap items-center justify-between gap-1.5 rounded border border-white/10 bg-black px-2 py-1 font-mono text-[11px]"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-bold text-white">{sym.name}</span>
                  <span className="truncate text-[10px] text-white/60">
                    {sym.roleSummary}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 text-[10px]">
                  {sym.valueLabel && (
                    <span className="text-emerald-300 font-semibold">
                      {sym.valueLabel}
                    </span>
                  )}
                  {sym.locationLabel && (
                    <span className="rounded bg-white/10 px-1.5 py-0.5 text-white/75">
                      {sym.locationLabel}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Assembly for Selected Lines */}
      {result.instructions.length > 0 && (
        <div>
          <div className="mb-1 inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-white/50">
            <Cpu className="h-3 w-3" />
            <span>Assembly for Selection</span>
          </div>
          <div className="space-y-1">
            {result.instructions.slice(0, 4).map((instr) => {
              const isSelected = instr.id === selectedInstructionId;
              return (
                <button
                  key={instr.id}
                  onClick={() => onSelectInstruction(instr)}
                  className={`flex w-full items-center justify-between rounded-md px-2 py-1 text-left font-mono text-[11px] transition ${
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
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
