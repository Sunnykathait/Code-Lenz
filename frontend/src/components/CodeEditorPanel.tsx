import React, { useEffect, useRef, useState } from 'react';
import Editor, { OnMount } from '@monaco-editor/react';
import type * as Monaco from 'monaco-editor';
import { AlertCircle, CheckCircle2, ChevronDown, FileCode, RefreshCw } from 'lucide-react';
import {
  AssemblyInstruction,
  ExecutionError,
  ExecutionStep,
  ExecutionTrace,
  LanguageMode,
  LearningMode,
} from '../types/execution';
import { EXAMPLES, ExampleProgram } from '../data/examples';
import { AssemblyHoverTooltip, HoveredLineDiagnostic } from './AssemblyHoverTooltip';
import { SelectionAiTooltip } from './SelectionAiTooltip';
import {
  initHoverDatabase,
  lookupHoverTokenAtPosition,
  syncCodeToHoverDatabase,
} from '../db/hoverDatabase';
import {
  CodeSelectionRange,
  explainSelectedStatement,
  fetchAiSelectionUpgrade,
  SelectionAiResult,
} from '../services/selectionAiService';

interface CodeEditorPanelProps {
  code: string;
  language: LanguageMode;
  learningMode: LearningMode;
  trace: ExecutionTrace | null;
  activeStep: ExecutionStep | null;
  activeLine?: number;
  lineAssemblyMap: Record<number, AssemblyInstruction[]>;
  assemblySourceMode: 'real-compiler' | 'illustrative';
  diagnostics: { line: number; column?: number; message: string; severity: 'error' | 'warning' }[];
  compileError?: ExecutionError;
  traceErrors?: { line: number; message: string; beginnerHint?: string }[];
  compilerLabel?: string;
  backendConnected?: boolean;
  autoUpdate: boolean;
  currentObjective?: string;
  currentExampleId?: string;
  selectedInstructionId?: string;
  onCodeChange: (newCode: string) => void;
  onCursorLineChange?: (line: number) => void;
  onToggleAutoUpdate: () => void;
  onLanguageChange: (lang: LanguageMode) => void;
  onSelectExample: (example: ExampleProgram) => void;
  onSelectInstruction: (instr: AssemblyInstruction) => void;
  onHoverLineChange?: (line: number | null) => void;
}

export const CodeEditorPanel: React.FC<CodeEditorPanelProps> = ({
  code,
  language,
  learningMode,
  trace,
  activeStep,
  activeLine,
  lineAssemblyMap,
  assemblySourceMode,
  diagnostics,
  compileError,
  traceErrors = [],
  compilerLabel,
  backendConnected,
  autoUpdate,
  currentExampleId,
  selectedInstructionId,
  onCodeChange,
  onCursorLineChange,
  onToggleAutoUpdate,
  onLanguageChange,
  onSelectExample,
  onSelectInstruction,
  onHoverLineChange,
}) => {
  const editorRef = useRef<Monaco.editor.IStandaloneCodeEditor | null>(null);
  const monacoRef = useRef<typeof Monaco | null>(null);
  const decorationsRef = useRef<string[]>([]);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const hoverTimeoutRef = useRef<number | null>(null);
  const isInsideTooltipRef = useRef(false);
  const disposablesRef = useRef<Monaco.IDisposable[]>([]);

  useEffect(() => {
    void initHoverDatabase();
    return () => {
      disposablesRef.current.forEach((d) => d.dispose());
      disposablesRef.current = [];
    };
  }, []);

  // Index & save all user-defined symbols + syntax links to the Hover Database as the user types
  useEffect(() => {
    syncCodeToHoverDatabase(code, language);
  }, [code, language]);

  const [hoveredPos, setHoveredPos] = useState<{ line: number; column: number } | null>(null);
  const [ctrlHeld, setCtrlHeld] = useState<boolean>(false);
  const [editorMounted, setEditorMounted] = useState<boolean>(false);
  const [tooltipPos, setTooltipPos] = useState<{ top: number; left: number }>({
    top: 40,
    left: 40,
  });
  const lastHoverRef = useRef<{
    line: number;
    column: number;
    pos: { top: number; left: number };
  } | null>(null);

  // Selected statement AI Help state
  const [activeSelection, setActiveSelection] = useState<CodeSelectionRange | null>(null);
  const [selectionPos, setSelectionPos] = useState<{ top: number; left: number }>({
    top: 48,
    left: 24,
  });
  const [selectionDismissed, setSelectionDismissed] = useState(false);
  const [aiEnhancedResult, setAiEnhancedResult] = useState<SelectionAiResult | null>(null);
  const [isEnhancingSelection, setIsEnhancingSelection] = useState(false);
  const selectionDebounceRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (selectionDebounceRef.current) {
        window.clearTimeout(selectionDebounceRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const onEsc = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setSelectionDismissed(true);
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, []);

  const localSelectionResult = activeSelection
    ? explainSelectedStatement(
        code,
        language,
        activeSelection,
        trace,
        activeStep,
        learningMode
      )
    : null;

  useEffect(() => {
    setAiEnhancedResult(null);
    if (!activeSelection || selectionDismissed || !backendConnected || !localSelectionResult) {
      setIsEnhancingSelection(false);
      return;
    }
    let cancelled = false;
    setIsEnhancingSelection(true);
    fetchAiSelectionUpgrade(
      code,
      language,
      activeSelection,
      trace,
      activeStep,
      localSelectionResult
    )
      .then((upgraded) => {
        if (!cancelled && upgraded) {
          setAiEnhancedResult(upgraded);
        }
      })
      .finally(() => {
        if (!cancelled) setIsEnhancingSelection(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    activeSelection?.text,
    activeSelection?.startLine,
    activeSelection?.endLine,
    selectionDismissed,
    backendConnected,
    language,
  ]);

  const friendlyHintForMessage = (msg: string): string | undefined => {
    const lower = msg.toLowerCase();
    if (lower.includes('read-only')) {
      return 'This variable or pointer target is marked const, so it cannot be modified after initialization.';
    }
    if (lower.includes("expected ';'") || lower.includes('semicolon')) {
      return 'Add a semicolon (;) at the end of this statement or the line just above it.';
    }
    if (lower.includes('undeclared') || lower.includes('was not declared')) {
      return 'Declare this identifier before using it, or check for a typo / missing #include header.';
    }
    if (lower.includes('unused variable')) {
      return 'Compiler warning: this variable is declared but never read.';
    }
    if (lower.includes('incompatible') || lower.includes('invalid conversion')) {
      return 'Type mismatch: the value or pointer type on the right does not match the target variable type.';
    }
    return undefined;
  };

  const getLineErrors = (lineNum: number): HoveredLineDiagnostic[] => {
    const out: HoveredLineDiagnostic[] = [];
    for (const d of diagnostics) {
      if (d.line === lineNum && d.severity === 'error') {
        out.push({
          message: d.message,
          severity: d.severity,
          hint: friendlyHintForMessage(d.message),
        });
      }
    }
    if (compileError && compileError.line === lineNum) {
      if (!out.some((e) => e.message === compileError.message)) {
        out.push({
          message: compileError.message,
          severity: 'error',
          hint: compileError.beginnerHint,
        });
      }
    }
    if (activeStep?.error && activeStep.error.line === lineNum) {
      if (!out.some((e) => e.message === activeStep.error!.message)) {
        out.push({
          message: activeStep.error.message,
          severity: 'error',
          hint: activeStep.error.beginnerHint,
        });
      }
    }
    for (const te of traceErrors) {
      if (te.line === lineNum && !out.some((e) => e.message === te.message)) {
        out.push({
          message: te.message,
          severity: 'error',
          hint: te.beginnerHint,
        });
      }
    }
    return out;
  };
  const getLineErrorsRef = useRef(getLineErrors);
  getLineErrorsRef.current = getLineErrors;

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Control') {
        setCtrlHeld(true);
        if (lastHoverRef.current) {
          setHoveredPos({
            line: lastHoverRef.current.line,
            column: lastHoverRef.current.column,
          });
          setTooltipPos(lastHoverRef.current.pos);
          onHoverLineChange?.(lastHoverRef.current.line);
        }
      }
    };
    const onKeyUp = (ev: KeyboardEvent) => {
      if (ev.key === 'Control') {
        setCtrlHeld(false);
        if (!isInsideTooltipRef.current) {
          setHoveredPos(null);
          onHoverLineChange?.(null);
        }
      }
    };
    const onBlur = () => {
      setCtrlHeld(false);
      setHoveredPos(null);
      onHoverLineChange?.(null);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [onHoverLineChange]);

  const handleMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;
    setEditorMounted(true);

    monaco.editor.defineTheme('codelenzs-black-white', {
      base: 'vs-dark',
      inherit: true,
      rules: [],
      colors: {
        'editor.background': '#000000',
        'editor.lineHighlightBackground': '#111111',
        'editorGutter.background': '#000000',
        'editorLineNumber.foreground': '#525252',
        'editorLineNumber.activeForeground': '#ffffff',
        'editor.selectionBackground': '#ffffff26',
      },
    });
    monaco.editor.setTheme('codelenzs-black-white');

    disposablesRef.current.forEach((d) => d.dispose());
    disposablesRef.current = [];

    // Re-measure font metrics once Google Fonts (JetBrains Mono) finishes loading so the text cursor aligns accurately
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        monaco.editor.remeasureFonts();
      });
    }

    const cursorDisp = editor.onDidChangeCursorPosition((e) => {
      onCursorLineChange?.(e.position.lineNumber);
    });
    disposablesRef.current.push(cursorDisp);

    const selDisp = editor.onDidChangeCursorSelection((e) => {
      if (selectionDebounceRef.current) {
        window.clearTimeout(selectionDebounceRef.current);
        selectionDebounceRef.current = null;
      }
      const model = editor.getModel();
      const sel = e.selection;
      if (!model || sel.isEmpty()) {
        setActiveSelection(null);
        setSelectionDismissed(false);
        setAiEnhancedResult(null);
        return;
      }
      const selectedText = model.getValueInRange(sel);
      if (!selectedText.trim()) {
        setActiveSelection(null);
        setSelectionDismissed(false);
        setAiEnhancedResult(null);
        return;
      }

      selectionDebounceRef.current = window.setTimeout(() => {
        const coords = editor.getScrolledVisiblePosition({
          lineNumber: sel.endLineNumber,
          column: sel.endColumn,
        });
        const rect = containerRef.current?.getBoundingClientRect();
        const top = coords
          ? Math.min(coords.top + coords.height + 10, Math.max(24, (rect?.height ?? 420) - 250))
          : 52;
        const left = coords
          ? Math.min(Math.max(16, coords.left), Math.max(16, (rect?.width ?? 520) - 415))
          : 24;
        setSelectionPos({ top: Math.max(12, top), left: Math.max(14, left) });
        setSelectionDismissed(false);
        setActiveSelection({
          text: selectedText,
          startLine: sel.startLineNumber,
          startColumn: sel.startColumn,
          endLine: sel.endLineNumber,
          endColumn: sel.endColumn,
        });
      }, 240);
    });
    disposablesRef.current.push(selDisp);

    editor.onMouseMove((e) => {
      const posTarget = e.target.position;
      if (!posTarget?.lineNumber) return;
      const lineNum = posTarget.lineNumber;
      const colNum = posTarget.column ?? 1;

      if (hoverTimeoutRef.current) {
        window.clearTimeout(hoverTimeoutRef.current);
        hoverTimeoutRef.current = null;
      }

      const rect = containerRef.current?.getBoundingClientRect();
      const top = rect ? Math.min(e.event.posy - rect.top + 18, rect.height - 210) : 60;
      const left = rect ? Math.min(e.event.posx - rect.left + 12, Math.max(16, rect.width - 355)) : 40;
      const pos = { top: Math.max(12, top), left: Math.max(12, left) };

      lastHoverRef.current = { line: lineNum, column: colNum, pos };

      if (e.event.ctrlKey) {
        setCtrlHeld(true);
        setHoveredPos((prev) =>
          prev && prev.line === lineNum && prev.column === colNum
            ? prev
            : { line: lineNum, column: colNum }
        );
        setTooltipPos(pos);
        onHoverLineChange?.(lineNum);
      } else if (!isInsideTooltipRef.current) {
        setCtrlHeld(false);
        setHoveredPos(null);
        onHoverLineChange?.(null);
      }
    });

    editor.onMouseLeave(() => {
      lastHoverRef.current = null;
      hoverTimeoutRef.current = window.setTimeout(() => {
        if (!isInsideTooltipRef.current) {
          setHoveredPos(null);
          onHoverLineChange?.(null);
        }
      }, 220);
    });
  };

  useEffect(() => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    if (!editor || !monaco) return;

    const newDecorations: Monaco.editor.IModelDeltaDecoration[] = [];
    if (activeLine && activeLine > 0) {
      newDecorations.push({
        range: new monaco.Range(activeLine, 1, activeLine, 1),
        options: {
          isWholeLine: true,
          className: 'monaco-exec-line',
          glyphMarginClassName: 'monaco-exec-glyph',
          glyphMarginHoverMessage: { value: 'Current execution line' },
        },
      });
      editor.revealLineInCenterIfOutsideViewport(activeLine);
    }

    decorationsRef.current = editor.deltaDecorations(decorationsRef.current, newDecorations);
  }, [activeLine, editorMounted]);

  useEffect(() => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    if (!editor || !monaco) return;
    const model = editor.getModel();
    if (!model) return;

    const markers: Monaco.editor.IMarkerData[] = diagnostics.map((d) => {
      const ln = Math.min(model.getLineCount(), Math.max(1, d.line));
      const startCol = Math.max(1, d.column ?? 1);
      return {
        startLineNumber: ln,
        startColumn: startCol,
        endLineNumber: ln,
        endColumn: model.getLineMaxColumn(ln),
        message: d.message,
        severity:
          d.severity === 'warning'
            ? monaco.MarkerSeverity.Warning
            : monaco.MarkerSeverity.Error,
      };
    });

    if (compileError && compileError.line && diagnostics.length === 0) {
      const ln = Math.min(model.getLineCount(), Math.max(1, compileError.line));
      markers.push({
        startLineNumber: ln,
        startColumn: 1,
        endLineNumber: ln,
        endColumn: model.getLineMaxColumn(ln),
        message: compileError.message,
        severity: monaco.MarkerSeverity.Error,
      });
    }

    for (const te of traceErrors) {
      if (te.line > 0 && !markers.some((m) => m.startLineNumber === te.line)) {
        const ln = Math.min(model.getLineCount(), Math.max(1, te.line));
        markers.push({
          startLineNumber: ln,
          startColumn: 1,
          endLineNumber: ln,
          endColumn: model.getLineMaxColumn(ln),
          message: te.message,
          severity: monaco.MarkerSeverity.Error,
        });
      }
    }

    monaco.editor.setModelMarkers(model, 'codelenzs', markers);
  }, [diagnostics, compileError, traceErrors]);

  const codeLines = code.split('\n');
  const hoveredLine = hoveredPos?.line ?? null;
  const hoveredLineText = hoveredLine ? codeLines[hoveredLine - 1] ?? '' : '';
  const hoveredLineErrors =
    hoveredLine !== null && ctrlHeld ? getLineErrors(hoveredLine) : [];
  const hoveredTarget =
    hoveredPos !== null && ctrlHeld
      ? lookupHoverTokenAtPosition(
          code,
          language,
          hoveredPos.line,
          hoveredPos.column,
          activeStep,
          learningMode,
          lineAssemblyMap
        )
      : null;
  const hasHoverContent =
    ctrlHeld &&
    hoveredLine !== null &&
    (hoveredLineErrors.length > 0 || hoveredTarget !== null);
  const errorDiags = diagnostics.filter((d) => d.severity === 'error');
  const firstDiagError = errorDiags[0];
  const displayErrorText = compileError
    ? `${compileError.line ? `Line ${compileError.line}: ` : ''}${compileError.message}`
    : firstDiagError
      ? `Line ${firstDiagError.line}: ${firstDiagError.message}`
      : null;

  return (
    <div className="flex h-full flex-col bg-black text-white">
      {/* GCC / G++ IDE File Tab & Compiler Status Bar */}
      <div className="flex min-h-9 shrink-0 flex-wrap items-center justify-between gap-1.5 border-b border-white/15 bg-[#080808] px-2.5 py-1 md:flex-nowrap md:py-0">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <div className="flex items-center gap-1.5 rounded-t border border-b-0 border-white/20 bg-black px-2.5 py-1 font-mono text-xs font-semibold text-white">
            <FileCode className="h-3.5 w-3.5 text-white" />
            <span>{language === 'cpp' ? 'main.cpp' : 'main.c'}</span>
          </div>

          <select
            aria-label="Language selector"
            value={language}
            onChange={(e) => onLanguageChange(e.target.value as LanguageMode)}
            className="rounded border border-white/20 bg-[#111111] px-1.5 py-0.5 font-mono text-[11px] font-medium text-white outline-none focus:border-white"
          >
            <option value="c">gcc (C11)</option>
            <option value="cpp">g++ (C++17)</option>
          </select>

          {backendConnected && (
            <span
              className={`hidden items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] sm:inline-flex ${
                errorDiags.length > 0
                  ? 'bg-red-500/15 text-red-300'
                  : 'bg-white/10 text-white/90'
              }`}
              title={compilerLabel ?? (language === 'cpp' ? 'g++ -std=c++17 -Wall' : 'gcc -std=c11 -Wall')}
            >
              {errorDiags.length > 0 ? (
                <>
                  <AlertCircle className="h-3 w-3" />
                  <span>{errorDiags.length} error{errorDiags.length > 1 ? 's' : ''}</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3 w-3" />
                  <span>{language === 'cpp' ? 'g++ ok' : 'gcc ok'}</span>
                </>
              )}
            </span>
          )}

          <button
            onClick={onToggleAutoUpdate}
            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold transition ${
              autoUpdate
                ? 'bg-white text-black'
                : 'border border-white/20 bg-[#111111] text-white/60 hover:text-white'
            }`}
            title="Auto-update memory visualization as you edit code"
          >
            <RefreshCw className={`h-2.5 w-2.5 ${autoUpdate ? '' : 'opacity-60'}`} />
            <span>Auto</span>
          </button>

          <span className="hidden text-[10px] text-white/45 xl:inline">
            Ctrl + Hover for info
          </span>
        </div>

        <div className="relative flex items-center">
          <select
            aria-label="Quick example selector"
            value={currentExampleId ?? ''}
            onChange={(e) => {
              const found = EXAMPLES.find((ex) => ex.id === e.target.value);
              if (found) onSelectExample(found);
            }}
            className="max-w-[140px] sm:max-w-[175px] appearance-none rounded border border-white/20 bg-[#111111] py-0.5 pr-6 pl-2 text-[11px] text-white outline-none hover:border-white/40 focus:border-white"
          >
            <option value="" disabled>
              Custom Code
            </option>
            {EXAMPLES.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.title}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-1.5 h-3 w-3 text-slate-400" />
        </div>
      </div>

      {/* Live GCC/G++ Compile Error Strip */}
      {displayErrorText && (
        <div className="flex items-start gap-2 border-b border-red-500/30 bg-red-950/60 px-3 py-1.5 font-mono text-[11px] text-red-200">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
          <span className="truncate">{displayErrorText}</span>
        </div>
      )}

      {/* Prompt label above the editor */}
      <div className="border-b border-white/10 bg-[#050505] px-3 py-1.5 text-xs font-medium text-white/65">
        Write your code here
      </div>

      {/* Monaco Editor */}
      <div ref={containerRef} className="relative min-h-0 flex-1">
        <Editor
          height="100%"
          language={language === 'cpp' ? 'cpp' : 'c'}
          value={code}
          theme="codelenzs-black-white"
          onChange={(v) => onCodeChange(v ?? '')}
          onMount={handleMount}
          options={{
            minimap: { enabled: false },
            fontSize: 13.5,
            fontFamily: "'JetBrains Mono', Consolas, 'Courier New', monospace",
            fontLigatures: false,
            lineNumbers: 'on',
            glyphMargin: true,
            autoIndent: 'full',
            autoClosingBrackets: 'always',
            autoClosingQuotes: 'always',
            autoSurround: 'languageDefined',
            formatOnType: true,
            formatOnPaste: true,
            matchBrackets: 'always',
            automaticLayout: true,
            scrollBeyondLastLine: false,
            tabSize: 4,
            padding: { top: 8, bottom: 8 },
            suggestOnTriggerCharacters: false,
            tabCompletion: 'off',
            wordBasedSuggestions: 'off',
            quickSuggestions: false,
            parameterHints: { enabled: false },
            hover: { enabled: false },
          }}
        />

        {localSelectionResult && !selectionDismissed && (
          <SelectionAiTooltip
            result={aiEnhancedResult ?? localSelectionResult}
            position={selectionPos}
            selectedInstructionId={selectedInstructionId}
            isEnhancing={isEnhancingSelection}
            onSelectInstruction={onSelectInstruction}
            onClose={() => setSelectionDismissed(true)}
          />
        )}

        {hasHoverContent && hoveredLine !== null && !(localSelectionResult && !selectionDismissed) && (
          <AssemblyHoverTooltip
            line={hoveredLine}
            lineCode={hoveredLineText}
            target={hoveredTarget}
            lineErrors={hoveredLineErrors}
            learningMode={learningMode}
            showFullDetails={ctrlHeld}
            sourceMode={assemblySourceMode}
            position={tooltipPos}
            selectedInstructionId={selectedInstructionId}
            onSelectInstruction={onSelectInstruction}
            onMouseEnter={() => {
              isInsideTooltipRef.current = true;
              if (hoverTimeoutRef.current) {
                window.clearTimeout(hoverTimeoutRef.current);
                hoverTimeoutRef.current = null;
              }
            }}
            onMouseLeave={() => {
              isInsideTooltipRef.current = false;
              setHoveredPos(null);
              onHoverLineChange?.(null);
            }}
          />
        )}
      </div>
    </div>
  );
};
