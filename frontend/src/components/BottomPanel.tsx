import React, { useState } from 'react';
import { Terminal, Cpu, AlertTriangle, Info } from 'lucide-react';
import {
  AssemblyInstruction,
  ExecutionStep,
  ExecutionTrace,
  LearningMode,
} from '../types/execution';

type BottomTab = 'console' | 'assembly';

interface BottomPanelProps {
  trace: ExecutionTrace | null;
  step: ExecutionStep | null;
  hoveredLine: number | null;
  learningMode: LearningMode;
  selectedInstruction: AssemblyInstruction | null;
  onSelectInstruction: (instr: AssemblyInstruction) => void;
}

export const BottomPanel: React.FC<BottomPanelProps> = ({
  trace,
  step,
  hoveredLine,
  selectedInstruction,
  onSelectInstruction,
}) => {
  const [activeTab, setActiveTab] = useState<BottomTab>('console');
  const [showFullAsm, setShowFullAsm] = useState(false);

  const inspectLine = hoveredLine ?? step?.sourceLine ?? null;
  const lineInstructions =
    (inspectLine && trace?.lineAssemblyMap[inspectLine]) || step?.assemblyForLine || [];
  const sourceMode = trace?.assemblySourceMode ?? 'illustrative';

  return (
    <div className="flex h-full flex-col bg-black text-white">
      {/* Slim Terminal Bar */}
      <div className="flex h-8 shrink-0 items-center justify-between border-t border-b border-white/15 bg-[#080808] px-3">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setActiveTab('console')}
            className={`inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-[11px] font-semibold transition ${
              activeTab === 'console'
                ? 'bg-white text-black'
                : 'text-white/60 hover:text-white'
            }`}
          >
            <Terminal className="h-3 w-3" />
            <span>Terminal</span>
          </button>

          <button
            onClick={() => setActiveTab('assembly')}
            className={`inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-[11px] font-semibold transition ${
              activeTab === 'assembly'
                ? 'bg-white text-black'
                : 'text-white/60 hover:text-white'
            }`}
          >
            <Cpu className="h-3 w-3" />
            <span>Assembly</span>
            {lineInstructions.length > 0 && (
              <span className="rounded-full bg-white/15 px-1.5 text-[10px]">
                {lineInstructions.length}
              </span>
            )}
          </button>
        </div>

        <span className="font-mono text-[10px] text-white/45">
          {trace
            ? trace.engine === 'backend'
              ? 'gcc/gdb'
              : 'codelenzs-sim'
            : 'idle'}
          {inspectLine ? ` · line ${inspectLine}` : ''}
        </span>
      </div>

      {/* Terminal / Assembly Body */}
      <div className="flex-1 overflow-y-auto p-3 font-mono text-xs">
        {activeTab === 'console' && (
          <div className="space-y-2">
            {trace?.compileError && (
              <div className="rounded border border-red-500/40 bg-red-950/50 p-2 text-red-200">
                <div className="flex items-center gap-1.5 font-sans font-semibold text-red-300">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  <span>Compile Error (Line {trace.compileError.line ?? '?'})</span>
                </div>
                <p className="mt-1">{trace.compileError.message}</p>
                <p className="mt-1 font-sans text-[11px] text-red-300/80">
                  {trace.compileError.beginnerHint}
                </p>
              </div>
            )}

            {step?.error && (
              <div className="rounded border border-red-500/40 bg-red-950/50 p-2 text-red-200">
                <div className="flex items-center gap-1.5 font-sans font-semibold text-red-300">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  <span>Runtime Error</span>
                </div>
                <p className="mt-1">{step.error.message}</p>
                <p className="mt-1 font-sans text-[11px] text-red-300/80">
                  {step.error.beginnerHint}
                </p>
              </div>
            )}

            {step?.consoleOutput ? (
              <pre className="whitespace-pre-wrap leading-relaxed text-emerald-300">
                {step.consoleOutput}
              </pre>
            ) : (
              !trace?.compileError &&
              !step?.error && (
                <div className="text-slate-500">
                  <span className="text-emerald-500">$</span> ./program — stdout output will appear here.
                </div>
              )
            )}
          </div>
        )}

        {activeTab === 'assembly' && (
          <div className="space-y-2 font-sans">
            <div className="flex items-center justify-between gap-2">
              <span
                className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                  sourceMode === 'real-compiler'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-amber-500/20 text-amber-300'
                }`}
              >
                {sourceMode === 'real-compiler'
                  ? 'Real GCC/G++ (-O0 -g Intel)'
                  : 'Illustrative x86-64 Model'}
              </span>

              {trace?.fullAssemblyText && (
                <button
                  onClick={() => setShowFullAsm((v) => !v)}
                  className="rounded border border-slate-700 px-2 py-0.5 text-[10px] text-slate-300 hover:bg-slate-800"
                >
                  {showFullAsm ? 'Line View' : 'Full Assembly'}
                </button>
              )}
            </div>

            {showFullAsm ? (
              <pre className="overflow-auto rounded border border-slate-800 bg-slate-900 p-2.5 font-mono text-[11px] text-slate-200">
                {trace?.fullAssemblyText}
              </pre>
            ) : lineInstructions.length === 0 ? (
              <div className="flex items-center gap-2 text-slate-400">
                <Info className="h-3.5 w-3.5" />
                <span>No machine instructions mapped to this line.</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                <div className="space-y-1">
                  {lineInstructions.map((instr) => {
                    const isSel = selectedInstruction?.id === instr.id;
                    return (
                      <button
                        key={instr.id}
                        onClick={() => onSelectInstruction(instr)}
                        className={`flex w-full items-center justify-between rounded border px-2 py-1 text-left font-mono text-xs transition ${
                          isSel
                            ? 'border-purple-500 bg-purple-500/20 text-purple-200'
                            : 'border-slate-800 bg-slate-900 text-slate-200 hover:border-purple-500/50'
                        }`}
                      >
                        <span>
                          <strong className="text-purple-300">{instr.mnemonic}</strong>{' '}
                          {instr.operands}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="rounded border border-slate-800 bg-slate-900 p-2 text-xs text-slate-300">
                  {(() => {
                    const active =
                      lineInstructions.find((i) => i.id === selectedInstruction?.id) ??
                      lineInstructions[0];
                    return active.explanation;
                  })()}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
