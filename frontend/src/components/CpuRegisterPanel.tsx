import React, { useState } from 'react';
import { Cpu, ChevronDown, ChevronRight, Info } from 'lucide-react';
import { AssemblyInstruction, RegisterEntry } from '../types/execution';

interface CpuRegisterPanelProps {
  registers: RegisterEntry[];
  registersAvailable: boolean;
  selectedInstruction?: AssemblyInstruction | null;
  defaultOpen?: boolean;
}

const SIMULATED_REG_SHELL = [
  { name: 'RAX', role: 'Accumulator & function return values' },
  { name: 'RBX', role: 'Callee-saved general-purpose register' },
  { name: 'RCX', role: 'Loop counter / 1st arg (Win64) or 4th arg (SysV)' },
  { name: 'RDX', role: 'Data / I/O / 2nd arg (Win64) or 3rd arg (SysV)' },
  { name: 'RSP', role: 'Stack Pointer (top of Stack)' },
  { name: 'RBP', role: 'Base Pointer (current Stack Frame)' },
  { name: 'RIP', role: 'Instruction Pointer (next CPU instruction)' },
];

export const CpuRegisterPanel: React.FC<CpuRegisterPanelProps> = ({
  registers,
  registersAvailable,
  selectedInstruction,
  defaultOpen = false,
}) => {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  const readSet = new Set(selectedInstruction?.readsRegisters ?? []);
  const writeSet = new Set(selectedInstruction?.writesRegisters ?? []);

  const rows = registersAvailable
    ? registers
    : SIMULATED_REG_SHELL.map((r) => ({
        name: r.name,
        value: 'Unavailable',
        role: r.role,
        access: (
          readSet.has(r.name) && writeSet.has(r.name)
            ? 'read-write'
            : writeSet.has(r.name)
              ? 'write'
              : readSet.has(r.name)
                ? 'read'
                : 'none'
        ) as RegisterEntry['access'],
        isAvailable: false,
      }));

  return (
    <div className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <button
        onClick={() => setIsOpen((v) => !v)}
        className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/60"
      >
        <div className="flex items-center gap-2">
          <Cpu className="h-3.5 w-3.5 text-purple-500" />
          <span>CPU Registers (x86-64)</span>
          <span
            className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
              registersAvailable
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
            }`}
          >
            {registersAvailable ? 'Live Process Data' : 'Simulator Mode'}
          </span>
        </div>
        {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
      </button>

      {isOpen && (
        <div className="border-t border-slate-200 p-3 dark:border-slate-800">
          {!registersAvailable && (
            <div className="mb-2.5 flex items-start gap-2 rounded-md bg-slate-100 p-2 text-[11px] text-slate-600 dark:bg-slate-800/80 dark:text-slate-300">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-500" />
              <span>
                Real register values are only produced by an actual compiled binary. CodeLenzs never
                fabricates register numbers. Switch to <strong>GCC/GDB Mode</strong> for live CPU
                registers; clicking assembly instructions still highlights which registers they read or modify.
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {rows.map((reg) => {
              const effectiveAccess =
                readSet.has(reg.name) && writeSet.has(reg.name)
                  ? 'read-write'
                  : writeSet.has(reg.name)
                    ? 'write'
                    : readSet.has(reg.name)
                      ? 'read'
                      : reg.access;

              const highlightCls =
                effectiveAccess === 'write' || effectiveAccess === 'read-write'
                  ? 'border-amber-500/70 bg-amber-500/10'
                  : effectiveAccess === 'read'
                    ? 'border-sky-500/70 bg-sky-500/10'
                    : 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950/60';

              return (
                <div
                  key={reg.name}
                  className={`flex items-center justify-between rounded-md border px-2.5 py-1.5 font-mono text-xs ${highlightCls}`}
                  title={reg.role}
                >
                  <div>
                    <span className="font-bold text-purple-600 dark:text-purple-300">
                      {reg.name}
                    </span>
                    {effectiveAccess !== 'none' && (
                      <span className="ml-1.5 rounded bg-slate-200 px-1 py-0.5 text-[9px] font-bold uppercase text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {effectiveAccess}
                      </span>
                    )}
                    <div className="font-sans text-[10px] text-slate-500 dark:text-slate-400">
                      {reg.role}
                    </div>
                  </div>
                  <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    {reg.value}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
