import React, { useState } from 'react';
import { X, Code2, Sparkles } from 'lucide-react';
import { DifficultyLevel, EXAMPLES, ExampleProgram } from '../data/examples';

interface ExampleSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (example: ExampleProgram) => void;
  currentExampleId?: string;
}

const LEVELS: { key: DifficultyLevel; label: string; badgeClass: string }[] = [
  {
    key: 'beginner',
    label: 'Beginner',
    badgeClass: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
  },
  {
    key: 'intermediate',
    label: 'Intermediate',
    badgeClass: 'bg-sky-500/15 text-sky-600 dark:text-sky-400',
  },
  {
    key: 'advanced',
    label: 'Advanced',
    badgeClass: 'bg-purple-500/15 text-purple-600 dark:text-purple-400',
  },
];

export const ExampleSelectorModal: React.FC<ExampleSelectorModalProps> = ({
  isOpen,
  onClose,
  onSelect,
  currentExampleId,
}) => {
  const [filter, setFilter] = useState<DifficultyLevel | 'all'>('all');

  if (!isOpen) return null;

  const visible =
    filter === 'all' ? EXAMPLES : EXAMPLES.filter((ex) => ex.difficulty === filter);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs">
      <div className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-5 w-5 text-sky-500" />
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Interactive Learning Examples
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Choose a curated C or C++ program to explore how memory works
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Difficulty tabs */}
        <div className="flex gap-2 border-b border-slate-200 bg-slate-50 px-5 py-2.5 dark:border-slate-800 dark:bg-slate-950/50">
          <button
            onClick={() => setFilter('all')}
            className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
              filter === 'all'
                ? 'bg-slate-900 text-white dark:bg-sky-600'
                : 'text-slate-600 hover:bg-slate-200 dark:text-slate-400 dark:hover:bg-slate-800'
            }`}
          >
            All ({EXAMPLES.length})
          </button>
          {LEVELS.map((lvl) => (
            <button
              key={lvl.key}
              onClick={() => setFilter(lvl.key)}
              className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                filter === lvl.key
                  ? 'bg-slate-900 text-white dark:bg-sky-600'
                  : 'text-slate-600 hover:bg-slate-200 dark:text-slate-400 dark:hover:bg-slate-800'
              }`}
            >
              {lvl.label}
            </button>
          ))}
        </div>

        {/* List */}
        <div className="grid grid-cols-1 gap-3 overflow-y-auto p-5 sm:grid-cols-2">
          {visible.map((ex) => {
            const lvlMeta = LEVELS.find((l) => l.key === ex.difficulty)!;
            const active = ex.id === currentExampleId;
            return (
              <button
                key={ex.id}
                onClick={() => {
                  onSelect(ex);
                  onClose();
                }}
                className={`flex flex-col justify-between rounded-lg border p-3.5 text-left transition ${
                  active
                    ? 'border-sky-500 bg-sky-500/10 ring-1 ring-sky-500'
                    : 'border-slate-200 bg-white hover:border-sky-400 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-800/60 dark:hover:border-sky-500/60 dark:hover:bg-slate-800'
                }`}
              >
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${lvlMeta.badgeClass}`}>
                      {lvlMeta.label}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-slate-600 dark:bg-slate-900 dark:text-slate-300">
                      <Code2 className="h-3 w-3" />
                      {ex.language === 'cpp' ? 'C++' : 'C'}
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {ex.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {ex.objective}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
