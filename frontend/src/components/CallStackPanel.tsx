import React from 'react';
import { Layers, ArrowUpRight } from 'lucide-react';
import { CallStackFrame } from '../types/execution';

interface CallStackPanelProps {
  frames: CallStackFrame[];
}

export const CallStackPanel: React.FC<CallStackPanelProps> = ({ frames }) => {
  if (frames.length === 0) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
        No active call frames yet. Click <strong>Run</strong> or <strong>Next Step</strong> to start execution.
      </div>
    );
  }

  // Show top-of-stack (newest frame) at the top
  const displayFrames = [...frames].reverse();

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-2 flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
          <Layers className="h-3.5 w-3.5 text-sky-500" />
          <span>Call Stack ({frames.length} active frame{frames.length > 1 ? 's' : ''})</span>
        </div>
        <span className="text-[10px] text-slate-400">Top of stack first</span>
      </div>

      <div className="space-y-1.5">
        {displayFrames.map((f) => (
          <div
            key={f.frameId}
            className={`flex items-center justify-between rounded-md border px-2.5 py-1.5 font-mono text-xs ${
              f.isActive
                ? 'border-sky-500/60 bg-sky-500/10 text-sky-900 dark:text-sky-200'
                : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  f.status === 'returning'
                    ? 'bg-red-500'
                    : f.isActive
                      ? 'bg-sky-500'
                      : 'bg-slate-400'
                }`}
              />
              <span className="truncate font-semibold">
                {f.functionName}(
                {f.parameters.map((p) => `${p.name}=${p.value}`).join(', ')})
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0 text-[10px]">
              {f.returnValue !== undefined && (
                <span className="inline-flex items-center gap-0.5 rounded bg-emerald-500/20 px-1.5 py-0.5 text-emerald-700 dark:text-emerald-300">
                  <ArrowUpRight className="h-3 w-3" />
                  ret {f.returnValue}
                </span>
              )}
              <span className="text-slate-400">line {f.line}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
