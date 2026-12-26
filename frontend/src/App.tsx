import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GripVertical, GripHorizontal } from 'lucide-react';
import { ExampleProgram } from './data/examples';
import {
  AssemblyInstruction,
  EngineMode,
  ExecutionTrace,
  LanguageMode,
  LearningMode,
  MemoryBlockData,
} from './types/execution';
import {
  BackendHealth,
  checkBackendHealth,
  checkSyntax,
  executeProgram,
} from './services/executionService';
import { Navbar, AppPage } from './components/Navbar';
import { HomePage } from './components/HomePage';
import { QuestionsPage } from './components/QuestionsPage';
import { CornerControlDock } from './components/CornerControlDock';
import { CodeEditorPanel } from './components/CodeEditorPanel';
import { MemoryPanel } from './components/MemoryPanel';
import { BottomPanel } from './components/BottomPanel';
import { ByteInspectorModal } from './components/ByteInspectorModal';
import { ExampleSelectorModal } from './components/ExampleSelectorModal';
import { DesktopOnlyScreen } from './components/DesktopOnlyScreen';

function isDesktopViewport(): boolean {
  if (typeof window === 'undefined') return true;
  if (window.innerWidth < 900) return false;
  if (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse) and (max-width: 1024px)').matches
  ) {
    return false;
  }
  return true;
}

const STARTER_CODE: Record<LanguageMode, string> = {
  c: `#include <stdio.h>

int main() {
    printf("Hello, World!\\n");
    return 0;
}`,
  cpp: `#include <iostream>
using namespace std;

int main() {
    cout << "Hello, World!" << endl;
    return 0;
}`,
};

function DesktopAppWorkspace() {
  const [activePage, setActivePage] = useState<AppPage>('home');
  const [code, setCode] = useState<string>(STARTER_CODE.c);
  const [language, setLanguage] = useState<LanguageMode>('c');
  const [currentExample, setCurrentExample] = useState<ExampleProgram | null>(null);

  const [learningMode, setLearningMode] = useState<LearningMode>('beginner');
  const [engineMode, setEngineMode] = useState<EngineMode>('simulator');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  const [trace, setTrace] = useState<ExecutionTrace | null>(null);
  const [currentStep, setCurrentStep] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [speedMs, setSpeedMs] = useState<number>(950);
  const [isExecuting, setIsExecuting] = useState<boolean>(false);

  const [hoveredLine, setHoveredLine] = useState<number | null>(null);
  const [selectedInstruction, setSelectedInstruction] = useState<AssemblyInstruction | null>(null);
  const [inspectedBlock, setInspectedBlock] = useState<MemoryBlockData | null>(null);
  const [examplesOpen, setExamplesOpen] = useState<boolean>(false);
  const [autoUpdate, setAutoUpdate] = useState<boolean>(true);
  const cursorLineRef = useRef<number | null>(null);
  const isInitialMountRef = useRef<boolean>(true);
  const [backendHealth, setBackendHealth] = useState<BackendHealth>({
    available: false,
    gccAvailable: false,
    gxxAvailable: false,
    gdbAvailable: false,
  });
  const [liveDiagnostics, setLiveDiagnostics] = useState<
    { line: number; column?: number; message: string; severity: 'error' | 'warning' }[]
  >([]);
  const [compilerLabel, setCompilerLabel] = useState<string | undefined>(undefined);

  // Resizable layout state
  const [editorWidthPct, setEditorWidthPct] = useState<number>(46);
  const [bottomHeightPx, setBottomHeightPx] = useState<number>(170);
  const [resizingAxis, setResizingAxis] = useState<'x' | 'y' | null>(null);
  const workspaceRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  useEffect(() => {
    checkBackendHealth().then(setBackendHealth);
    executeProgram(STARTER_CODE.c, 'c', 'simulator').then((initial) => {
      setTrace(initial);
      setCurrentStep(0);
    });
  }, []);

  // Live debounced GCC / G++ diagnostics in the editor whenever code or language changes
  useEffect(() => {
    if (!backendHealth.available || !code.trim()) {
      setLiveDiagnostics([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      checkSyntax(code, language).then((res) => {
        if (cancelled || !res) return;
        setCompilerLabel(res.compiler);
        setLiveDiagnostics(res.diagnostics);
      });
    }, 450);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [code, language, backendHealth.available]);

  // Auto-update memory trace live as the student edits code
  useEffect(() => {
    if (isInitialMountRef.current) {
      isInitialMountRef.current = false;
      return;
    }
    if (!code.trim()) {
      setTrace(null);
      setLiveDiagnostics([]);
      setCurrentStep(0);
      return;
    }
    if (!autoUpdate || isPlaying) return;
    if (engineMode === 'backend' && !backendHealth.available) return;

    let cancelled = false;
    const delay = engineMode === 'simulator' ? 420 : 950;
    const timer = window.setTimeout(async () => {
      try {
        const res = await executeProgram(code, language, engineMode);
        if (cancelled) return;
        if (res.compileError && !backendHealth.available) {
          setLiveDiagnostics(
            res.compileError.line
              ? [{ line: res.compileError.line, message: res.compileError.message, severity: 'error' }]
              : []
          );
        } else if (!res.compileError && res.steps.length > 0) {
          if (!backendHealth.available) {
            setLiveDiagnostics([]);
          }
          setTrace(res);
          const cLine = cursorLineRef.current;
          let targetStepIdx = Math.max(0, res.steps.length - 2);
          if (cLine) {
            const exact = res.steps.findIndex((s) => s.sourceLine === cLine);
            if (exact >= 0) {
              targetStepIdx = exact;
            } else {
              const before = res.steps
                .map((s, idx) => ({ line: s.sourceLine, idx }))
                .filter((x) => x.line <= cLine);
              if (before.length > 0) {
                targetStepIdx = before[before.length - 1].idx;
              }
            }
          }
          setCurrentStep(Math.min(targetStepIdx, res.steps.length - 1));
        }
      } catch {
        // Ignore transient errors while user is mid-typing
      }
    }, delay);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [code, language, engineMode, autoUpdate, isPlaying, backendHealth.available]);

  const runTrace = useCallback(
    async (startStep = 0): Promise<ExecutionTrace | null> => {
      setIsExecuting(true);
      setIsPlaying(false);
      setSelectedInstruction(null);
      try {
        const result = await executeProgram(code, language, engineMode);
        setTrace(result);
        setCurrentStep(Math.min(startStep, Math.max(0, result.steps.length - 1)));
        return result;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setTrace({
          engine: engineMode,
          language,
          targetArch: {
            name: 'Error',
            endianness: 'little',
            pointerSize: 8,
            typeSizes: {},
            isSimulated: engineMode === 'simulator',
            abiNote: msg,
          },
          steps: [],
          lineAssemblyMap: {},
          fullAssemblyText: '',
          assemblySourceMode: engineMode === 'backend' ? 'real-compiler' : 'illustrative',
          compileError: {
            type: 'runtime',
            message: msg,
            beginnerHint:
              'Check if the backend server is running, or switch to Simulator mode.',
          },
          diagnostics: [],
          textSegmentSummary: [],
        });
        return null;
      } finally {
        setIsExecuting(false);
      }
    },
    [code, language, engineMode]
  );

  const handleRun = () => {
    void runTrace(0);
  };

  const handleNext = async () => {
    if (!trace) {
      await runTrace(0);
      return;
    }
    if (currentStep < trace.steps.length - 1) {
      setCurrentStep((s) => s + 1);
      setSelectedInstruction(null);
    }
  };

  const handlePrev = () => {
    setIsPlaying(false);
    if (trace && currentStep > 0) {
      setCurrentStep((s) => s - 1);
      setSelectedInstruction(null);
    }
  };

  const handleTogglePlay = async () => {
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    if (!trace) {
      const built = await runTrace(0);
      if (built && built.steps.length > 1) {
        setIsPlaying(true);
      }
      return;
    }
    if (currentStep >= trace.steps.length - 1) {
      setCurrentStep(0);
    }
    setIsPlaying(true);
  };

  const handleReset = () => {
    setIsPlaying(false);
    setTrace(null);
    setCurrentStep(0);
    setSelectedInstruction(null);
  };

  useEffect(() => {
    if (!isPlaying || !trace) return;
    if (currentStep >= trace.steps.length - 1) {
      setIsPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setCurrentStep((s) => s + 1);
      setSelectedInstruction(null);
    }, speedMs);
    return () => window.clearTimeout(timer);
  }, [isPlaying, trace, currentStep, speedMs]);

  const handleCodeChange = (newCode: string) => {
    setCode(newCode);
    setIsPlaying(false);
    if (!autoUpdate) {
      setTrace(null);
      setCurrentStep(0);
    }
    setSelectedInstruction(null);
    if (currentExample && newCode !== currentExample.code) {
      setCurrentExample(null);
    }
  };

  const handleLanguageChange = (newLang: LanguageMode) => {
    setLanguage(newLang);
    const isStarterOrEmpty =
      !code.trim() || code === STARTER_CODE.c || code === STARTER_CODE.cpp;
    if (isStarterOrEmpty) {
      setCode(STARTER_CODE[newLang]);
    }
    setIsPlaying(false);
    if (!autoUpdate) {
      setTrace(null);
      setCurrentStep(0);
    }
    setSelectedInstruction(null);
  };

  const handleSelectExample = (ex: ExampleProgram) => {
    setCode(ex.code);
    setLanguage(ex.language);
    setCurrentExample(ex);
    setIsPlaying(false);
    setSelectedInstruction(null);
    executeProgram(ex.code, ex.language, engineMode).then((res) => {
      setTrace(res);
      setCurrentStep(0);
    });
  };

  const handleEngineModeChange = (mode: EngineMode) => {
    setEngineMode(mode);
    setIsPlaying(false);
    setTrace(null);
    setCurrentStep(0);
    setSelectedInstruction(null);
  };

  // Horizontal resize (Editor <-> Memory) with full-screen pointer guard so Monaco never steals mouse events
  const startHorizontalResize = (e: React.MouseEvent) => {
    e.preventDefault();
    setResizingAxis('x');
    const onMove = (moveEvent: MouseEvent) => {
      const container = workspaceRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const pct = ((moveEvent.clientX - rect.left) / rect.width) * 100;
      setEditorWidthPct(Math.max(20, Math.min(80, pct)));
    };
    const onUp = () => {
      setResizingAxis(null);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Vertical resize (Main <-> Terminal)
  const startVerticalResize = (e: React.MouseEvent) => {
    e.preventDefault();
    setResizingAxis('y');
    const startY = e.clientY;
    const startH = bottomHeightPx;
    const onMove = (moveEvent: MouseEvent) => {
      const delta = startY - moveEvent.clientY;
      setBottomHeightPx(Math.max(100, Math.min(420, startH + delta)));
    };
    const onUp = () => {
      setResizingAxis(null);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const activeStep = trace && trace.steps.length > 0 ? trace.steps[currentStep] ?? null : null;

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-white text-black dark:bg-black dark:text-white">
      <Navbar activePage={activePage} onSelectPage={setActivePage} />

      {activePage === 'home' ? (
        <HomePage />
      ) : activePage === 'questions' ? (
        <QuestionsPage />
      ) : (
        <>
          {/* Transparent drag overlay prevents Monaco from stealing mousemove during split resize */}
          {resizingAxis && (
            <div
              className={`fixed inset-0 z-50 ${
                resizingAxis === 'x' ? 'cursor-col-resize' : 'cursor-row-resize'
              }`}
            />
          )}

          <CornerControlDock
            isPlaying={isPlaying}
            hasTrace={Boolean(trace && trace.steps.length > 0)}
            currentStep={currentStep}
            totalSteps={trace?.steps.length ?? 0}
            speedMs={speedMs}
            learningMode={learningMode}
            engineMode={engineMode}
            theme={theme}
            backendHealth={backendHealth}
            isExecuting={isExecuting}
            onRun={handleRun}
            onNext={handleNext}
            onPrev={handlePrev}
            onTogglePlay={handleTogglePlay}
            onReset={handleReset}
            onSpeedChange={setSpeedMs}
            onLearningModeChange={setLearningMode}
            onEngineModeChange={handleEngineModeChange}
            onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            onOpenExamples={() => setExamplesOpen(true)}
          />

          {/* Scrollable stack on mobile (< md), fixed split workspace on desktop (md+) */}
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:overflow-hidden">
          {/* Left (Code Editor) + Horizontal Resizer + Right (Live Memory) */}
          <div ref={workspaceRef} className="flex flex-col md:min-h-0 md:flex-1 md:flex-row">
            <div
              style={{ ['--editor-w' as string]: `${editorWidthPct}%` }}
              className="h-[340px] w-full shrink-0 border-b border-neutral-200 md:h-full md:w-[var(--editor-w)] md:border-b-0 dark:border-white/15"
            >
              <CodeEditorPanel
                code={code}
                language={language}
                learningMode={learningMode}
                trace={trace}
                activeStep={activeStep}
                activeLine={activeStep?.sourceLine}
                lineAssemblyMap={trace?.lineAssemblyMap ?? {}}
                assemblySourceMode={trace?.assemblySourceMode ?? 'illustrative'}
                diagnostics={
                  liveDiagnostics.length > 0 ? liveDiagnostics : trace?.diagnostics ?? []
                }
                compileError={trace?.compileError}
                traceErrors={
                  trace?.steps
                    .filter((s) => s.error && s.error.line)
                    .map((s) => ({
                      line: s.error!.line!,
                      message: s.error!.message,
                      beginnerHint: s.error!.beginnerHint,
                    })) ?? []
                }
                compilerLabel={compilerLabel}
                backendConnected={backendHealth.available}
                autoUpdate={autoUpdate}
                currentExampleId={currentExample?.id}
                selectedInstructionId={selectedInstruction?.id}
                onCodeChange={handleCodeChange}
                onCursorLineChange={(ln) => {
                  cursorLineRef.current = ln;
                }}
                onToggleAutoUpdate={() => setAutoUpdate((v) => !v)}
                onLanguageChange={handleLanguageChange}
                onSelectExample={handleSelectExample}
                onSelectInstruction={setSelectedInstruction}
                onHoverLineChange={setHoveredLine}
              />
            </div>

            {/* Visible Horizontal Drag Divider */}
            <div
              onMouseDown={startHorizontalResize}
              role="separator"
              aria-orientation="vertical"
              title="Drag left or right to resize Code Editor and Memory panels"
              className="hidden w-2.5 shrink-0 cursor-col-resize items-center justify-center border-x border-neutral-200 bg-neutral-100 text-neutral-500 transition hover:bg-neutral-300 hover:text-black md:flex dark:border-white/15 dark:bg-[#080808] dark:text-white/50 dark:hover:bg-white/15 dark:hover:text-white"
            >
              <GripVertical className="h-4 w-4" />
            </div>

            <div className="min-h-[360px] min-w-0 flex-1 md:min-h-0">
              <MemoryPanel
                trace={trace}
                step={activeStep}
                learningMode={learningMode}
                selectedInstruction={selectedInstruction}
                onInspectBlock={setInspectedBlock}
              />
            </div>
          </div>

          {/* Visible Vertical Drag Divider & Bottom Terminal (hidden while playing to maximize visual area) */}
          {!isPlaying && (
            <>
              <div
                onMouseDown={startVerticalResize}
                role="separator"
                aria-orientation="horizontal"
                title="Drag up or down to resize Terminal"
                className="hidden h-2 shrink-0 cursor-row-resize items-center justify-center border-t border-neutral-200 bg-neutral-100 text-neutral-500 transition hover:bg-neutral-300 hover:text-black md:flex dark:border-white/15 dark:bg-[#080808] dark:text-white/50 dark:hover:bg-white/15 dark:hover:text-white"
              >
                <GripHorizontal className="h-3.5 w-3.5" />
              </div>

              <div
                style={{ ['--bottom-h' as string]: `${bottomHeightPx}px` }}
                className="h-[190px] shrink-0 md:h-[var(--bottom-h)]"
              >
                <BottomPanel
                  trace={trace}
                  step={activeStep}
                  hoveredLine={hoveredLine}
                  learningMode={learningMode}
                  selectedInstruction={selectedInstruction}
                  onSelectInstruction={setSelectedInstruction}
                />
              </div>
            </>
          )}
          </div>

          {inspectedBlock && trace && (
            <ByteInspectorModal
              block={inspectedBlock}
              targetArch={trace.targetArch}
              onClose={() => setInspectedBlock(null)}
            />
          )}

          <ExampleSelectorModal
            isOpen={examplesOpen}
            onClose={() => setExamplesOpen(false)}
            onSelect={handleSelectExample}
            currentExampleId={currentExample?.id}
          />
        </>
      )}
    </div>
  );
}

export function App() {
  const [isDesktop, setIsDesktop] = useState<boolean>(() => isDesktopViewport());

  useEffect(() => {
    const update = () => setIsDesktop(isDesktopViewport());
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  if (!isDesktop) {
    return <DesktopOnlyScreen />;
  }

  return <DesktopAppWorkspace />;
}

export default App;
