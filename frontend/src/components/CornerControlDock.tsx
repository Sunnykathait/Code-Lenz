import React, { useState } from 'react';
import {
  Play,
  SkipBack,
  SkipForward,
  Pause,
  RotateCcw,
  SlidersHorizontal,
  BookOpen,
  Sun,
  Moon,
  Terminal,
  X,
} from 'lucide-react';
import { EngineMode, LearningMode } from '../types/execution';
import { BackendHealth } from '../services/executionService';

interface CornerControlDockProps {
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

export const CornerControlDock: React.FC<CornerControlDockProps> = ({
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
  const [menuOpen, setMenuOpen] = useState(false);
  const canPrev = hasTrace && currentStep > 0;
  const canNext = hasTrace && currentStep < totalSteps - 1;

  return (
    <div className="relative z-30 flex w-full shrink-0 flex-col items-stretch border-b border-white/15 bg-black md:fixed md:top-11 md:right-0 md:z-40 md:w-auto md:items-end md:border-b-0 md:bg-transparent">
      {/* Mobile full-width bar -> Desktop curved Top-Right Black Corner Section */}
      <div
        className={`flex flex-wrap items-center justify-between gap-1.5 bg-black px-3 py-2 md:flex-nowrap md:justify-start md:rounded-bl-[28px] md:border-b md:border-l md:border-white/25 md:pt-2 md:pr-3 md:pb-2.5 md:pl-5 ${
          theme === 'dark'
            ? 'md:shadow-[0_14px_34px_rgba(0,0,0,0.95),-6px_10px_28px_rgba(255,255,255,0.18)]'
            : 'md:shadow-[0_12px_30px_rgba(0,0,0,0.38),-4px_6px_16px_rgba(0,0,0,0.22)]'
        }`}
      >
        <div className="flex items-center gap-1.5">
        <button
          onClick={onRun}
          disabled={isExecuting}
          className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-black transition hover:bg-slate-200 disabled:opacity-45"
          title="Run program"
        >
          <Play className="h-3 w-3 fill-current" />
          <span>{isExecuting ? '...' : 'Run'}</span>
        </button>

        <button
          onClick={onPrev}
          disabled={!canPrev || isExecuting}
          className="rounded-full border border-white/25 bg-white/10 p-1.5 text-white transition hover:bg-white hover:text-black disabled:opacity-30"
          title="Previous Step"
        >
          <SkipBack className="h-3.5 w-3.5" />
        </button>

        <button
          onClick={onNext}
          disabled={(!canNext && hasTrace) || isExecuting}
          className="rounded-full border border-white/25 bg-white/10 p-1.5 text-white transition hover:bg-white hover:text-black disabled:opacity-30"
          title="Next Step"
        >
          <SkipForward className="h-3.5 w-3.5" />
        </button>

        <button
          onClick={onTogglePlay}
          disabled={isExecuting || (hasTrace && currentStep >= totalSteps - 1 && !isPlaying)}
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-30 ${
            isPlaying
              ? 'bg-white text-black'
              : 'border border-white/25 bg-white/10 text-white hover:bg-white hover:text-black'
          }`}
          title={isPlaying ? 'Pause Auto Play' : 'Auto Play'}
        >
          {isPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
          <span>{isPlaying ? 'Pause' : 'Auto'}</span>
        </button>

        <button
          onClick={onReset}
          disabled={!hasTrace && !isPlaying}
          className="rounded-full border border-white/25 bg-white/10 p-1.5 text-white transition hover:bg-white hover:text-black disabled:opacity-30"
          title="Reset"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>

        <span className="px-1 font-mono text-[11px] font-semibold text-white/80">
          {hasTrace ? `${currentStep + 1}/${totalSteps}` : '0/0'}
        </span>
        </div>

        <button
          onClick={() => setMenuOpen((v) => !v)}
          className={`rounded-full border p-1.5 transition ${
            menuOpen
              ? 'border-white bg-white text-black'
              : 'border-white/25 bg-white/10 text-white hover:bg-white hover:text-black'
          }`}
          title="Examples, Speed & Mode Settings"
        >
          {menuOpen ? <X className="h-3.5 w-3.5" /> : <SlidersHorizontal className="h-3.5 w-3.5" />}
        </button>
      </div>

      {/* Expandable Black Settings Drawer */}
      {menuOpen && (
        <div
          className={`absolute top-full right-2 z-50 mt-1.5 w-64 max-w-[calc(100vw-1rem)] space-y-2.5 rounded-2xl border border-white/25 bg-black p-3 text-xs text-white md:static md:mr-2 ${
            theme === 'dark'
              ? 'shadow-[0_14px_34px_rgba(0,0,0,0.95),0_4px_22px_rgba(255,255,255,0.16)]'
              : 'shadow-[0_12px_30px_rgba(0,0,0,0.38),0_4px_14px_rgba(0,0,0,0.22)]'
          }`}
        >
          <button
            onClick={() => {
              setMenuOpen(false);
              onOpenExamples();
            }}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-black transition hover:bg-slate-200"
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span>Browse Examples</span>
          </button>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-white/70">Speed</span>
            <select
              aria-label="Execution speed"
              value={speedMs}
              onChange={(e) => onSpeedChange(Number(e.target.value))}
              className="rounded-md border border-white/20 bg-neutral-900 px-2 py-1 text-[11px] text-white outline-none"
            >
              <option value={1600}>0.5x Slow</option>
              <option value={950}>1x Normal</option>
              <option value={500}>2x Fast</option>
              <option value={220}>4x Turbo</option>
            </select>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-white/70">Detail Mode</span>
            <div className="inline-flex rounded-md border border-white/20 p-0.5">
              <button
                onClick={() => onLearningModeChange('beginner')}
                className={`rounded px-2 py-0.5 text-[11px] font-semibold transition ${
                  learningMode === 'beginner' ? 'bg-white text-black' : 'text-white/70'
                }`}
              >
                Beginner
              </button>
              <button
                onClick={() => onLearningModeChange('advanced')}
                className={`rounded px-2 py-0.5 text-[11px] font-semibold transition ${
                  learningMode === 'advanced' ? 'bg-white text-black' : 'text-white/70'
                }`}
              >
                Advanced
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-white/70">Engine</span>
            <div className="inline-flex rounded-md border border-white/20 p-0.5">
              <button
                onClick={() => onEngineModeChange('simulator')}
                className={`rounded px-2 py-0.5 text-[11px] font-semibold transition ${
                  engineMode === 'simulator' ? 'bg-white text-black' : 'text-white/70'
                }`}
              >
                Sim
              </button>
              <button
                onClick={() => onEngineModeChange('backend')}
                disabled={!backendHealth.available}
                className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold transition disabled:opacity-35 ${
                  engineMode === 'backend' ? 'bg-white text-black' : 'text-white/70'
                }`}
              >
                <Terminal className="h-3 w-3" />
                <span>GCC</span>
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2">
            <span className="text-[11px] text-white/70">Theme</span>
            <button
              onClick={onToggleTheme}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/25 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-white hover:text-black"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="h-3.5 w-3.5" />
                  <span>Light</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5" />
                  <span>Dark</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
