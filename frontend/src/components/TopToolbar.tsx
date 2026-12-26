import React from 'react';
import {
  Play,
  SkipBack,
  SkipForward,
  Pause,
  RotateCcw,
  BookOpen,
  Sun,
  Moon,
  Cpu,
  Terminal,
} from 'lucide-react';
import { EngineMode, LearningMode } from '../types/execution';
import { BackendHealth } from '../services/executionService';

interface TopToolbarProps {
  isPlaying: boolean;
  hasTrace: boolean;
  currentStep: number;
  totalSteps: number;
  speedMs: number;
  learningMode: LearningMode;
  engineMode: EngineMode;
  theme: 'dark' | 'light';
  backendHealth: BackendHealth;
  isExecuting: boolean;
  onRun: () => void;
  onNext: () => void;
  onPrev: () => void;
  onTogglePlay: () => void;
  onReset: () => void;
  onSpeedChange: (ms: number) => void;
  onLearningModeChange: (mode: LearningMode) => void;
  onEngineModeChange: (mode: EngineMode) => void;
  onToggleTheme: () => void;
  onOpenExamples: () => void;
}

export const TopToolbar: React.FC<TopToolbarProps> = ({
  isPlaying,
  hasTrace,
  currentStep,
  totalSteps,
  speedMs,
  learningMode,
  engineMode,
  theme,
  backendHealth,
  isExecuting,
  onRun,
  onNext,
  onPrev,
  onTogglePlay,
  onReset,
  onSpeedChange,
  onLearningModeChange,
  onEngineModeChange,
  onToggleTheme,
  onOpenExamples,
}) => {
  const canPrev = hasTrace && currentStep > 0;
  const canNext = hasTrace && currentStep < totalSteps - 1;

  return (
    <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 dark:border-blue-950/80 dark:bg-[#060a14]">
      {/* Brand + Examples */}
      <div className="flex items-center gap-2.5">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-blue-600 text-white shadow-xs shadow-blue-900/40">
            <Cpu className="h-4 w-4" />
          </div>
          <span className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100">
            CodeLenzs
          </span>
        </div>

        <button
          onClick={onOpenExamples}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-blue-950 dark:bg-[#0b1222] dark:text-slate-200 dark:hover:bg-blue-950/60"
        >
          <BookOpen className="h-3.5 w-3.5 text-blue-400" />
          <span>Examples</span>
        </button>
      </div>

      {/* Execution Controls */}
      <div className="flex items-center gap-1.5">
        <button
          onClick={onRun}
          disabled={isExecuting}
          className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5 fill-current" />
          <span>{isExecuting ? 'Running...' : 'Run'}</span>
        </button>

        <button
          onClick={onPrev}
          disabled={!canPrev || isExecuting}
          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          title="Previous Step"
        >
          <SkipBack className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Prev</span>
        </button>

        <button
          onClick={onNext}
          disabled={(!canNext && hasTrace) || isExecuting}
          className="inline-flex items-center gap-1 rounded-md border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-xs font-semibold text-sky-700 transition hover:bg-sky-500/20 disabled:opacity-40 dark:text-sky-300"
          title="Next Step"
        >
          <span className="hidden sm:inline">Next</span>
          <SkipForward className="h-3.5 w-3.5" />
        </button>

        <button
          onClick={onTogglePlay}
          disabled={isExecuting || (hasTrace && currentStep >= totalSteps - 1 && !isPlaying)}
          className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition disabled:opacity-40 ${
            isPlaying
              ? 'bg-amber-500 text-white hover:bg-amber-400'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
          }`}
          title={isPlaying ? 'Pause' : 'Auto Play'}
        >
          {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          <span className="hidden md:inline">{isPlaying ? 'Pause' : 'Auto'}</span>
        </button>

        <button
          onClick={onReset}
          disabled={!hasTrace && !isPlaying}
          className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
          title="Reset"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>

        <select
          aria-label="Execution speed"
          value={speedMs}
          onChange={(e) => onSpeedChange(Number(e.target.value))}
          className="hidden rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 outline-none sm:block dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <option value={1600}>0.5x</option>
          <option value={950}>1x</option>
          <option value={500}>2x</option>
          <option value={220}>4x</option>
        </select>

        <span className="rounded bg-slate-100 px-2 py-1 font-mono text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
          {hasTrace ? `${currentStep + 1}/${totalSteps}` : '0/0'}
        </span>
      </div>

      {/* Mode & Theme */}
      <div className="flex items-center gap-1.5">
        <button
          onClick={() =>
            onLearningModeChange(learningMode === 'beginner' ? 'advanced' : 'beginner')
          }
          className="hidden rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 md:inline-flex dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          title="Switch between Beginner and Advanced detail"
        >
          {learningMode === 'beginner' ? 'Beginner' : 'Advanced'}
        </button>

        <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800">
          <button
            onClick={() => onEngineModeChange('simulator')}
            className={`rounded px-2 py-0.5 text-[11px] font-medium transition ${
              engineMode === 'simulator'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            Sim
          </button>
          <button
            onClick={() => onEngineModeChange('backend')}
            disabled={!backendHealth.available}
            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium transition disabled:opacity-40 ${
              engineMode === 'backend'
                ? 'bg-white text-emerald-700 shadow-xs dark:bg-slate-700 dark:text-emerald-300'
                : 'text-slate-500 dark:text-slate-400'
            }`}
            title={backendHealth.available ? 'Real GCC/GDB backend' : 'Backend offline'}
          >
            <Terminal className="h-3 w-3" />
            <span>GCC</span>
          </button>
        </div>

        <button
          onClick={onToggleTheme}
          className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
          title="Toggle light/dark UI"
        >
          {theme === 'dark' ? <Sun className="h-3.5 w-3.5 text-amber-400" /> : <Moon className="h-3.5 w-3.5" />}
        </button>
      </div>
    </header>
  );
};
