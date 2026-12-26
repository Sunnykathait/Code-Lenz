import React, { useCallback, useEffect, useRef, useState } from 'react';
import Editor, { OnMount } from '@monaco-editor/react';
import type * as Monaco from 'monaco-editor';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Compass,
  FastForward,
  GripVertical,
  Lightbulb,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Sparkles,
  XCircle,
} from 'lucide-react';
import {
  DATA_STRUCTURE_SECTIONS,
  DsQuestion,
  DsQuestionMode,
  StackOperation,
  computeExpectedHasCycle,
  computeExpectedMerged,
  computeExpectedMiddle,
  computeExpectedSorted,
  computeExpectedStackState,
  formatStackOpsInput,
  parseStackOpsInput,
  runLinkedListFunctionOnly,
  runStackProgramOnly,
} from '../data/dsQuestions';
import { ExecutionTrace, LanguageMode } from '../types/execution';
import { findNextMilestoneStep } from '../utils/pointerTracker';
import { LinkedListVisualizerPanel } from './LinkedListVisualizerPanel';
import { StackVisualizerPanel } from './StackVisualizerPanel';

interface TestCheckResult {
  label: string;
  values: number[];
  expectedText: string;
  actual: string;
  passed: boolean;
  errorMsg?: string;
}

export const QuestionsPage: React.FC = () => {
  const [selectedSectionId, setSelectedSectionId] = useState<string>('linked-list');
  const activeSection =
    DATA_STRUCTURE_SECTIONS.find((s) => s.id === selectedSectionId) ??
    DATA_STRUCTURE_SECTIONS[0];
  const [selectedQuestionId, setSelectedQuestionId] = useState<string>(
    activeSection.questions[0].id
  );
  const activeQuestion: DsQuestion =
    activeSection.questions.find((q) => q.id === selectedQuestionId) ??
    activeSection.questions[0];

  const [language, setLanguage] = useState<LanguageMode>('c');
  const [selectedTestCaseId, setSelectedTestCaseId] = useState<string>(
    activeQuestion.testCases[0].id
  );
  const [customInput, setCustomInput] = useState<string>(
    activeQuestion.testCases[0].values.join(', ')
  );
  const [customValues, setCustomValues] = useState<number[] | null>(null);
  const [customSecondInput, setCustomSecondInput] = useState<string>(
    (activeQuestion.testCases[0].secondValues ?? []).join(', ')
  );
  const [customSecondValues, setCustomSecondValues] = useState<number[] | null>(null);
  const [customCycleInput, setCustomCycleInput] = useState<string>(
    String(activeQuestion.testCases[0].cycleIndex ?? -1)
  );
  const [customCycleIndex, setCustomCycleIndex] = useState<number | null>(null);
  const [customStackOps, setCustomStackOps] = useState<StackOperation[] | null>(null);
  const [customStackCapacityInput, setCustomStackCapacityInput] = useState<string>(
    String(activeQuestion.testCases[0].stackCapacity ?? 5)
  );
  const [customStackCapacity, setCustomStackCapacity] = useState<number | null>(null);
  const [code, setCode] = useState<string>(() => activeQuestion.starterFunction.c);

  const [trace, setTrace] = useState<ExecutionTrace | null>(null);
  const [currentStep, setCurrentStep] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [needsRun, setNeedsRun] = useState<boolean>(false);
  const [speedMs, setSpeedMs] = useState<number>(800);
  const [showHint, setShowHint] = useState<boolean>(false);
  const [promptCollapsed, setPromptCollapsed] = useState<boolean>(false);
  const [checkResults, setCheckResults] = useState<TestCheckResult[] | null>(null);

  const [leftWidthPct, setLeftWidthPct] = useState<number>(47);
  const [isResizing, setIsResizing] = useState<boolean>(false);
  const splitRef = useRef<HTMLDivElement | null>(null);
  const [questionMenuOpenId, setQuestionMenuOpenId] = useState<string | null>(null);
  const sectionMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!questionMenuOpenId) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (sectionMenuRef.current && !sectionMenuRef.current.contains(e.target as Node)) {
        setQuestionMenuOpenId(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setQuestionMenuOpenId(null);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [questionMenuOpenId]);

  const editorRef = useRef<Monaco.editor.IStandaloneCodeEditor | null>(null);
  const monacoRef = useRef<typeof Monaco | null>(null);
  const decorationsRef = useRef<string[]>([]);
  const [editorMounted, setEditorMounted] = useState<boolean>(false);

  const selectedTestCase =
    activeQuestion.testCases.find((t) => t.id === selectedTestCaseId) ??
    activeQuestion.testCases[0];
  const activeValues = customValues ?? selectedTestCase.values;
  const activeSecondValues = customSecondValues ?? selectedTestCase.secondValues ?? [];
  const activeCycleIndex = customCycleIndex ?? selectedTestCase.cycleIndex ?? -1;
  const activeStackOps = customStackOps ?? selectedTestCase.stackOps ?? [];
  const activeStackCapacity = customStackCapacity ?? selectedTestCase.stackCapacity ?? 5;
  const expectedMiddle = computeExpectedMiddle(activeValues);
  const expectedSortedValues = computeExpectedSorted(activeValues);
  const expectedMergedValues = computeExpectedMerged(activeValues, activeSecondValues);

  const runTraceForQuestion = useCallback(
    (
      nextLang: LanguageMode,
      nextCode: string,
      nextValues: number[],
      fnName: string,
      mode: DsQuestionMode,
      nextSecondValues: number[],
      cycleIdx: number,
      stackOps: StackOperation[],
      stackCap: number
    ): ExecutionTrace => {
      if (mode === 'stack') {
        return runStackProgramOnly(nextLang, nextCode, stackOps, stackCap);
      }
      return runLinkedListFunctionOnly(
        nextLang,
        nextCode,
        nextValues,
        fnName,
        mode,
        nextSecondValues,
        cycleIdx
      );
    },
    []
  );

  // Initial synchronous trace on mount starting directly inside the target question function
  useEffect(() => {
    const initial = runTraceForQuestion(
      language,
      code,
      activeValues,
      activeQuestion.functionName,
      activeQuestion.expectedMode,
      activeSecondValues,
      activeCycleIndex,
      activeStackOps,
      activeStackCapacity
    );
    setTrace(initial);
    setCurrentStep(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Step-by-step Auto-play timer
  useEffect(() => {
    if (!isPlaying || !trace || trace.steps.length === 0) return;
    if (currentStep >= trace.steps.length - 1) {
      setIsPlaying(false);
      return;
    }
    const t = window.setTimeout(() => {
      setCurrentStep((s) => Math.min(s + 1, trace.steps.length - 1));
    }, speedMs);
    return () => window.clearTimeout(t);
  }, [isPlaying, currentStep, trace, speedMs]);

  // Update Monaco execution line highlight + white pointing hand glyph margin
  useEffect(() => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    if (!editor || !monaco) return;

    const activeLine = trace?.steps[currentStep]?.sourceLine;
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

    decorationsRef.current = editor.deltaDecorations(
      decorationsRef.current,
      newDecorations
    );
  }, [trace, currentStep, editorMounted]);

  // Resizable split drag handler
  useEffect(() => {
    if (!isResizing) return;
    const onMove = (e: MouseEvent) => {
      if (!splitRef.current) return;
      const rect = splitRef.current.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setLeftWidthPct(Math.max(30, Math.min(68, pct)));
    };
    const onUp = () => setIsResizing(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [isResizing]);

  const handleEditorMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;
    monaco.editor.defineTheme('codelenzs-questions-black', {
      base: 'vs-dark',
      inherit: true,
      rules: [],
      colors: {
        'editor.background': '#000000',
        'editorGutter.background': '#000000',
        'editorLineNumber.foreground': '#525252',
        'editorLineNumber.activeForeground': '#ffffff',
        'editor.lineHighlightBackground': '#0f0f0f',
      },
    });
    monaco.editor.setTheme('codelenzs-questions-black');
    setEditorMounted(true);
  };

  const applyTraceAtFunctionStart = useCallback(
    (
      nextCode: string,
      nextLang: LanguageMode,
      nextValues: number[],
      fnName = activeQuestion.functionName,
      mode: DsQuestionMode = activeQuestion.expectedMode,
      nextSecondValues: number[] = activeSecondValues,
      cycleIdx: number = activeCycleIndex,
      nextStackOps: StackOperation[] = activeStackOps,
      nextStackCap: number = activeStackCapacity
    ) => {
      setIsPlaying(false);
      setNeedsRun(false);
      setCheckResults(null);
      const t = runTraceForQuestion(
        nextLang,
        nextCode,
        nextValues,
        fnName,
        mode,
        nextSecondValues,
        cycleIdx,
        nextStackOps,
        nextStackCap
      );
      setTrace(t);
      setCurrentStep(0);
    },
    [
      activeQuestion.functionName,
      activeQuestion.expectedMode,
      activeSecondValues,
      activeCycleIndex,
      activeStackOps,
      activeStackCapacity,
      runTraceForQuestion,
    ]
  );

  const loadQuestionState = (nextQ: DsQuestion) => {
    setSelectedSectionId(nextQ.sectionId);
    setSelectedQuestionId(nextQ.id);
    setShowHint(false);
    setCustomValues(null);
    setCustomSecondValues(null);
    setCustomCycleIndex(null);
    setCustomStackOps(null);
    setCustomStackCapacity(null);
    const firstTc = nextQ.testCases[0];
    setSelectedTestCaseId(firstTc.id);
    setCustomInput(
      nextQ.expectedMode === 'stack'
        ? formatStackOpsInput(firstTc.stackOps ?? [])
        : firstTc.values.join(', ')
    );
    setCustomSecondInput((firstTc.secondValues ?? []).join(', '));
    setCustomCycleInput(String(firstTc.cycleIndex ?? -1));
    setCustomStackCapacityInput(String(firstTc.stackCapacity ?? 5));
    const nextCode = nextQ.starterFunction[language];
    setCode(nextCode);
    applyTraceAtFunctionStart(
      nextCode,
      language,
      firstTc.values,
      nextQ.functionName,
      nextQ.expectedMode,
      firstTc.secondValues ?? [],
      firstTc.cycleIndex ?? -1,
      firstTc.stackOps ?? [],
      firstTc.stackCapacity ?? 5
    );
  };

  const handleSelectSection = (sectionId: string) => {
    if (sectionId === selectedSectionId) return;
    const sec = DATA_STRUCTURE_SECTIONS.find((s) => s.id === sectionId);
    if (!sec || !sec.available || sec.questions.length === 0) return;
    loadQuestionState(sec.questions[0]);
  };

  const handleSelectQuestion = (questionId: string) => {
    const nextQ = DATA_STRUCTURE_SECTIONS.flatMap((s) => s.questions).find(
      (q) => q.id === questionId
    );
    if (!nextQ || nextQ.id === activeQuestion.id) return;
    loadQuestionState(nextQ);
  };

  const handleLanguageChange = (nextLang: LanguageMode) => {
    if (nextLang === language) return;
    setLanguage(nextLang);
    const nextCode = activeQuestion.starterFunction[nextLang];
    setCode(nextCode);
    applyTraceAtFunctionStart(nextCode, nextLang, activeValues);
  };

  const handleSelectTestCase = (tcId: string) => {
    const tc = activeQuestion.testCases.find((t) => t.id === tcId);
    if (!tc) return;
    setCustomValues(null);
    setCustomSecondValues(null);
    setCustomCycleIndex(null);
    setCustomStackOps(null);
    setCustomStackCapacity(null);
    setSelectedTestCaseId(tcId);
    setCustomInput(
      activeQuestion.expectedMode === 'stack'
        ? formatStackOpsInput(tc.stackOps ?? [])
        : tc.values.join(', ')
    );
    setCustomSecondInput((tc.secondValues ?? []).join(', '));
    setCustomCycleInput(String(tc.cycleIndex ?? -1));
    setCustomStackCapacityInput(String(tc.stackCapacity ?? 5));
    applyTraceAtFunctionStart(
      code,
      language,
      tc.values,
      activeQuestion.functionName,
      activeQuestion.expectedMode,
      tc.secondValues ?? [],
      tc.cycleIndex ?? -1,
      tc.stackOps ?? [],
      tc.stackCapacity ?? 5
    );
  };

  const parseNodeListInput = (raw: string, maxNodes = 9): number[] =>
    raw
      .split(/[\s,->]+/)
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !Number.isNaN(n))
      .slice(0, maxNodes);

  const handleApplyCustomList = () => {
    if (activeQuestion.expectedMode === 'stack') {
      const parsedOps = parseStackOpsInput(customInput);
      if (parsedOps.length === 0) return;
      const parsedCap = parseInt(customStackCapacityInput.trim(), 10);
      const validCap = Number.isNaN(parsedCap)
        ? activeStackCapacity
        : Math.max(2, Math.min(10, parsedCap));
      setCustomStackOps(parsedOps);
      setCustomStackCapacity(validCap);
      setCustomStackCapacityInput(String(validCap));
      setCustomInput(formatStackOpsInput(parsedOps));
      applyTraceAtFunctionStart(
        code,
        language,
        activeValues,
        activeQuestion.functionName,
        'stack',
        [],
        -1,
        parsedOps,
        validCap
      );
      return;
    }

    const maxPerList = activeQuestion.expectedMode === 'merge' ? 6 : 9;
    const parsed = parseNodeListInput(customInput, maxPerList);
    if (parsed.length === 0) return;

    if (activeQuestion.expectedMode === 'merge') {
      const parsedSecond = parseNodeListInput(customSecondInput, maxPerList);
      if (parsedSecond.length === 0) return;
      setCustomValues(parsed);
      setCustomSecondValues(parsedSecond);
      applyTraceAtFunctionStart(
        code,
        language,
        parsed,
        activeQuestion.functionName,
        activeQuestion.expectedMode,
        parsedSecond,
        -1
      );
      return;
    }

    if (activeQuestion.expectedMode === 'cycle') {
      const parsedIdx = parseInt(customCycleInput.trim(), 10);
      const validCycleIdx =
        !Number.isNaN(parsedIdx) && parsedIdx >= 0 && parsedIdx < parsed.length
          ? parsedIdx
          : -1;
      setCustomValues(parsed);
      setCustomCycleIndex(validCycleIdx);
      setCustomCycleInput(String(validCycleIdx));
      applyTraceAtFunctionStart(
        code,
        language,
        parsed,
        activeQuestion.functionName,
        activeQuestion.expectedMode,
        [],
        validCycleIdx
      );
      return;
    }

    setCustomValues(parsed);
    applyTraceAtFunctionStart(code, language, parsed);
  };

  const handleLoadSolution = () => {
    const nextCode = activeQuestion.solutionFunction[language];
    setCode(nextCode);
    applyTraceAtFunctionStart(nextCode, language, activeValues);
  };

  const handleResetStarter = () => {
    const nextCode = activeQuestion.starterFunction[language];
    setCode(nextCode);
    applyTraceAtFunctionStart(nextCode, language, activeValues);
  };

  const handleRunStepByStep = () => {
    const t = runTraceForQuestion(
      language,
      code,
      activeValues,
      activeQuestion.functionName,
      activeQuestion.expectedMode,
      activeSecondValues,
      activeCycleIndex,
      activeStackOps,
      activeStackCapacity
    );
    setTrace(t);
    setNeedsRun(false);
    if (t.steps.length > 0 && !t.compileError) {
      setCurrentStep(0);
      setIsPlaying(true);
    } else {
      setIsPlaying(false);
    }
  };

  const handleNextStep = () => {
    setIsPlaying(false);
    if (needsRun || !trace) {
      const t = runTraceForQuestion(
        language,
        code,
        activeValues,
        activeQuestion.functionName,
        activeQuestion.expectedMode,
        activeSecondValues,
        activeCycleIndex,
        activeStackOps,
        activeStackCapacity
      );
      setTrace(t);
      setNeedsRun(false);
      setCurrentStep(0);
      return;
    }
    setCurrentStep((s) => Math.min(Math.max(0, trace.steps.length - 1), s + 1));
  };

  const handleNextMilestone = () => {
    setIsPlaying(false);
    let activeTrace = trace;
    let baseStep = currentStep;
    if (needsRun || !activeTrace) {
      activeTrace = runTraceForQuestion(
        language,
        code,
        activeValues,
        activeQuestion.functionName,
        activeQuestion.expectedMode,
        activeSecondValues,
        activeCycleIndex,
        activeStackOps,
        activeStackCapacity
      );
      setTrace(activeTrace);
      setNeedsRun(false);
      baseStep = 0;
    }
    const nextIdx = findNextMilestoneStep(
      activeTrace.steps,
      baseStep,
      code,
      activeQuestion.expectedMode
    );
    setCurrentStep(nextIdx);
  };

  const handleCheckAllTests = () => {
    setIsPlaying(false);

    if (activeQuestion.expectedMode === 'stack') {
      const stackSuites = [
        ...activeQuestion.testCases.map((tc) => ({
          label: tc.label,
          ops: tc.stackOps ?? [],
          capacity: tc.stackCapacity ?? 5,
        })),
        ...(customStackOps
          ? [
              {
                label: `Custom (cap=${activeStackCapacity}: ${formatStackOpsInput(customStackOps)})`,
                ops: customStackOps,
                capacity: activeStackCapacity,
              },
            ]
          : []),
      ];

      const stackResults: TestCheckResult[] = stackSuites.map((suite) => {
        const expected = computeExpectedStackState(suite.ops, suite.capacity);
        const expectedText = `Stack [${expected.stack.join(', ')}] | Popped [${expected.popped.join(', ')}]`;
        const t = runStackProgramOnly(language, code, suite.ops, suite.capacity);

        if (t.compileError) {
          return {
            label: suite.label,
            values: [],
            expectedText,
            actual: 'Compile Error',
            passed: false,
            errorMsg: t.compileError.message,
          };
        }
        const errStep = t.steps.find((s) => s.error);
        if (errStep?.error) {
          return {
            label: suite.label,
            values: [],
            expectedText,
            actual: 'Runtime Error',
            passed: false,
            errorMsg: errStep.error.message,
          };
        }
        const out = t.steps[t.steps.length - 1]?.consoleOutput ?? '';
        const stackMatch = /^Stack:[ \t]*([^\r\n]*)$/m.exec(out);
        const poppedMatch = /^Popped:[ \t]*([^\r\n]*)$/m.exec(out);
        const parseNums = (raw: string | undefined): number[] =>
          (raw ?? '')
            .trim()
            .split(/\s+/)
            .filter(Boolean)
            .map((n) => parseInt(n, 10))
            .filter((n) => !Number.isNaN(n));

        const actualStack = parseNums(stackMatch?.[1]);
        const actualPopped = parseNums(poppedMatch?.[1]);
        const stackOk =
          stackMatch !== null &&
          actualStack.length === expected.stack.length &&
          actualStack.every((v, idx) => v === expected.stack[idx]);
        const poppedOk =
          poppedMatch !== null &&
          actualPopped.length === expected.popped.length &&
          actualPopped.every((v, idx) => v === expected.popped[idx]);

        return {
          label: suite.label,
          values: [],
          expectedText,
          actual:
            stackMatch || poppedMatch
              ? `Stack [${actualStack.join(', ')}] | Popped [${actualPopped.join(', ')}]`
              : '(nothing printed)',
          passed: stackOk && poppedOk,
        };
      });

      setCheckResults(stackResults);
      return;
    }

    const suites = [
      ...activeQuestion.testCases.map((tc) => ({
        label: tc.label,
        values: tc.values,
        secondValues: tc.secondValues ?? [],
        cycleIndex: tc.cycleIndex ?? -1,
      })),
      ...(customValues
        ? [
            {
              label:
                activeQuestion.expectedMode === 'merge'
                  ? `Custom ([${customValues.join(' → ')}] + [${(customSecondValues ?? activeSecondValues).join(' → ')}])`
                  : activeQuestion.expectedMode === 'cycle'
                    ? `Custom (${customValues.join(' → ')}, loop=${activeCycleIndex})`
                    : `Custom (${customValues.join(' → ')})`,
              values: customValues,
              secondValues: customSecondValues ?? activeSecondValues,
              cycleIndex: activeCycleIndex,
            },
          ]
        : []),
    ];

    const results: TestCheckResult[] = suites.map((suite) => {
      const expectedHasCycle = computeExpectedHasCycle(suite.cycleIndex);
      const expectedText =
        activeQuestion.expectedMode === 'sort'
          ? computeExpectedSorted(suite.values).join(' → ')
          : activeQuestion.expectedMode === 'merge'
            ? computeExpectedMerged(suite.values, suite.secondValues).join(' → ')
            : activeQuestion.expectedMode === 'cycle'
              ? expectedHasCycle
                ? 'true (Loop)'
                : 'false (No Loop)'
              : String(computeExpectedMiddle(suite.values));

      const t = runLinkedListFunctionOnly(
        language,
        code,
        suite.values,
        activeQuestion.functionName,
        activeQuestion.expectedMode,
        suite.secondValues,
        suite.cycleIndex
      );
      if (t.compileError) {
        return {
          label: suite.label,
          values: suite.values,
          expectedText,
          actual: 'Compile Error',
          passed: false,
          errorMsg: t.compileError.message,
        };
      }
      const errStep = t.steps.find((s) => s.error);
      if (errStep?.error) {
        return {
          label: suite.label,
          values: suite.values,
          expectedText,
          actual: 'Runtime Error',
          passed: false,
          errorMsg: errStep.error.message,
        };
      }
      const out = t.steps[t.steps.length - 1]?.consoleOutput ?? '';
      if (activeQuestion.expectedMode === 'cycle') {
        const match = /Loop detected:\s*(true|false)/.exec(out);
        const actualBool = match ? match[1] === 'true' : null;
        return {
          label: suite.label,
          values: suite.values,
          expectedText,
          actual: match ? match[1] : '(nothing printed)',
          passed: actualBool !== null && actualBool === expectedHasCycle,
        };
      }
      if (activeQuestion.expectedMode === 'sort' || activeQuestion.expectedMode === 'merge') {
        const pattern =
          activeQuestion.expectedMode === 'merge'
            ? /Merged list:\s*([-\d\s]+)/
            : /Sorted list:\s*([-\d\s]+)/;
        const match = pattern.exec(out);
        const actualArr = match
          ? match[1]
              .trim()
              .split(/\s+/)
              .map((n) => parseInt(n, 10))
              .filter((n) => !Number.isNaN(n))
          : [];
        const expectedArr =
          activeQuestion.expectedMode === 'merge'
            ? computeExpectedMerged(suite.values, suite.secondValues)
            : computeExpectedSorted(suite.values);
        const passed =
          actualArr.length === expectedArr.length &&
          actualArr.every((v, i) => v === expectedArr[i]);
        return {
          label: suite.label,
          values: suite.values,
          expectedText,
          actual: actualArr.length > 0 ? actualArr.join(' → ') : '(nothing printed)',
          passed,
        };
      }

      const match = /Middle element:\s*(-?\d+)/.exec(out);
      const actualVal = match ? match[1] : '(nothing printed)';
      return {
        label: suite.label,
        values: suite.values,
        expectedText,
        actual: actualVal,
        passed:
          match !== null && Number(actualVal) === computeExpectedMiddle(suite.values),
      };
    });

    setCheckResults(results);
  };

  const totalSteps = trace?.steps.length ?? 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-black text-white md:overflow-hidden">
      {/* Data Structures Section Selector + Execution Controls */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/15 bg-[#070707] px-3 py-2 sm:px-4">
        {/* Data Structure Topics */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-white/50">
            <Compass className="h-3.5 w-3.5" />
            <span>Data Structures</span>
          </span>
          <div ref={sectionMenuRef} className="flex flex-wrap items-center gap-1.5">
            {DATA_STRUCTURE_SECTIONS.map((sec) => {
              const isSelected = sec.id === selectedSectionId;
              const isMenuOpen = questionMenuOpenId === sec.id;
              const hasQuestions = sec.available && sec.questions.length > 0;
              return (
                <div key={sec.id} className="relative inline-flex items-center">
                  <div
                    className={`inline-flex items-center rounded-full border text-xs font-semibold transition ${
                      isSelected
                        ? 'border-white bg-white text-black'
                        : sec.available
                          ? 'border-white/20 bg-white/5 text-white/80 hover:border-white/40 hover:text-white'
                          : 'cursor-not-allowed border-white/10 bg-transparent text-white/35'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={!sec.available}
                      onClick={() => sec.available && handleSelectSection(sec.id)}
                      title={sec.available ? sec.tagline : `${sec.name} section coming soon`}
                      className={`inline-flex items-center gap-1.5 py-1 pl-3 ${
                        hasQuestions ? 'pr-1.5' : 'pr-3'
                      }`}
                    >
                      <span>{sec.name}</span>
                      {!sec.available && (
                        <span className="rounded bg-white/10 px-1 py-0.2 text-[9px] font-normal">
                          Soon
                        </span>
                      )}
                    </button>

                    {hasQuestions && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!isSelected) {
                            handleSelectSection(sec.id);
                            setQuestionMenuOpenId(sec.id);
                          } else {
                            setQuestionMenuOpenId((prev) => (prev === sec.id ? null : sec.id));
                          }
                        }}
                        aria-label={`Show ${sec.name} questions`}
                        aria-expanded={isMenuOpen}
                        title={`Show ${sec.name} questions`}
                        className={`inline-flex items-center justify-center rounded-r-full border-l px-2 py-1 transition ${
                          isSelected
                            ? 'border-black/15 hover:bg-black/10'
                            : 'border-white/15 hover:bg-white/10'
                        }`}
                      >
                        <ChevronRight
                          className={`h-3.5 w-3.5 transition-transform ${
                            isMenuOpen ? 'rotate-90' : ''
                          }`}
                        />
                      </button>
                    )}
                  </div>

                  {isMenuOpen && sec.questions.length > 0 && (
                    <div
                      role="menu"
                      aria-label={`${sec.name} questions`}
                      className="absolute left-0 top-full z-50 mt-1.5 w-[min(20rem,calc(100vw-2rem))] rounded-xl border border-white/20 bg-[#0d0d0d] p-1.5 shadow-2xl"
                    >
                      <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white/45">
                        {sec.name} Questions
                      </div>
                      <div className="mt-0.5 space-y-1">
                        {sec.questions.map((q, qIdx) => {
                          const active = q.id === activeQuestion.id && sec.id === selectedSectionId;
                          return (
                            <button
                              key={q.id}
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                handleSelectQuestion(q.id);
                                setQuestionMenuOpenId(null);
                              }}
                              className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition ${
                                active
                                  ? 'bg-white font-semibold text-black'
                                  : 'text-white/80 hover:bg-white/10 hover:text-white'
                              }`}
                            >
                              <span className="truncate">
                                <span className="mr-1.5 font-mono text-[11px] opacity-75">
                                  Q{qIdx + 1}:
                                </span>
                                {q.title}
                              </span>
                              <span
                                className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                                  active
                                    ? 'bg-black/15 text-black'
                                    : 'border border-emerald-400/35 bg-emerald-500/15 text-emerald-300'
                                }`}
                              >
                                {q.difficulty}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Step Controls + Language */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="mr-1 inline-flex rounded-full border border-white/20 bg-[#111111] p-0.5 text-[11px] font-semibold">
            {(['c', 'cpp'] as LanguageMode[]).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => handleLanguageChange(lang)}
                className={`rounded-full px-2.5 py-0.5 transition ${
                  language === lang ? 'bg-white text-black' : 'text-white/65 hover:text-white'
                }`}
              >
                {lang === 'c' ? 'C' : 'C++'}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => (isPlaying ? setIsPlaying(false) : handleRunStepByStep())}
            className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-xs font-bold text-black transition hover:bg-neutral-200"
            title="Execute your function step by step and animate pointers and nodes"
          >
            {isPlaying ? (
              <>
                <Pause className="h-3 w-3 fill-current" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="h-3 w-3 fill-current" />
                <span>Run Step-by-Step</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              setCurrentStep((s) => Math.max(0, s - 1));
            }}
            disabled={currentStep <= 0}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/20 bg-[#111111] text-white transition hover:border-white/50 disabled:opacity-35"
            title="Previous Step"
          >
            <SkipBack className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={handleNextStep}
            disabled={!needsRun && currentStep >= totalSteps - 1}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/20 bg-[#111111] text-white transition hover:border-white/50 disabled:opacity-35"
            title="Next Step (updates visuals flow by flow)"
          >
            <SkipForward className="h-3.5 w-3.5" />
          </button>

          {(activeQuestion.expectedMode === 'sort' ||
            activeQuestion.expectedMode === 'merge') && (
            <button
              type="button"
              onClick={handleNextMilestone}
              disabled={!needsRun && currentStep >= totalSteps - 1}
              className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-[#111111] px-2.5 py-1 text-[11px] font-semibold text-white transition hover:border-white/50 disabled:opacity-35"
              title="Jump directly to the next split, base case, or merge comparison"
            >
              <FastForward className="h-3 w-3" />
              <span>Next Phase</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (needsRun || !trace) {
                handleRunStepByStep();
                return;
              }
              if (trace.steps.length === 0) return;
              if (currentStep >= trace.steps.length - 1) setCurrentStep(0);
              setIsPlaying((p) => !p);
            }}
            disabled={!needsRun && totalSteps === 0}
            className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-[#111111] px-2.5 py-1 text-[11px] font-semibold text-white transition hover:border-white/50 disabled:opacity-35"
            title="Resume / Pause auto step-by-step from current line"
          >
            {isPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            <span>{isPlaying ? 'Playing' : 'Resume'}</span>
          </button>

          <div className="inline-flex rounded-full border border-white/15 bg-[#111111] p-0.5 text-[10px]">
            {[
              { label: '0.5x', ms: 1300 },
              { label: '1x', ms: 800 },
              { label: '2x', ms: 380 },
            ].map((sp) => (
              <button
                key={sp.label}
                type="button"
                onClick={() => setSpeedMs(sp.ms)}
                className={`rounded-full px-2 py-0.5 font-mono transition ${
                  speedMs === sp.ms ? 'bg-white text-black font-bold' : 'text-white/60 hover:text-white'
                }`}
              >
                {sp.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              if (needsRun) {
                const t = runTraceForQuestion(
                  language,
                  code,
                  activeValues,
                  activeQuestion.functionName,
                  activeQuestion.expectedMode,
                  activeSecondValues,
                  activeCycleIndex,
                  activeStackOps,
                  activeStackCapacity
                );
                setTrace(t);
                setNeedsRun(false);
              }
              setCurrentStep(0);
            }}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/20 bg-[#111111] text-white transition hover:border-white/50"
            title="Reset to Step 1"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          {totalSteps > 1 && !needsRun && (
            <input
              type="range"
              min={0}
              max={totalSteps - 1}
              value={currentStep}
              onChange={(e) => {
                setIsPlaying(false);
                setCurrentStep(Number(e.target.value));
              }}
              aria-label="Step scrubber"
              className="w-20 accent-white cursor-pointer"
            />
          )}

          {needsRun && (
            <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-200">
              Edited · click Run or Next
            </span>
          )}

          <span className="ml-1 font-mono text-[11px] text-white/60">
            {totalSteps > 0 ? `${currentStep + 1}/${totalSteps}` : '0/0'}
          </span>
        </div>
      </div>

      {/* Main Split Workspace: Left = Question + Code Editor, Right = Visual Data Structure */}
      <div ref={splitRef} className="flex flex-col md:min-h-0 md:flex-1 md:flex-row">
        {/* LEFT: Question Prompt + Monaco Editor */}
        <div
          style={{ ['--left-w' as string]: `${leftWidthPct}%` }}
          className="flex w-full shrink-0 flex-col border-b border-white/15 bg-[#060606] md:min-h-0 md:w-[var(--left-w)] md:border-b-0"
        >
          {/* Question Card */}
          <div className="shrink-0 border-b border-white/15 bg-[#0a0a0a] px-3 py-2.5 sm:px-4 sm:py-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <button
                type="button"
                onClick={() => setPromptCollapsed((c) => !c)}
                className="flex items-center gap-1.5 text-left"
              >
                {promptCollapsed ? (
                  <ChevronRight className="h-4 w-4 text-white/60" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-white/60" />
                )}
                <h2 className="text-sm font-bold text-white">{activeQuestion.title}</h2>
                <span className="ml-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  {activeQuestion.difficulty}
                </span>
              </button>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowHint((h) => !h)}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition ${
                    showHint
                      ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                      : 'border-white/20 text-white/70 hover:text-white'
                  }`}
                >
                  <Lightbulb className="h-3 w-3" />
                  <span>Hint</span>
                </button>
                <button
                  type="button"
                  onClick={handleLoadSolution}
                  className="inline-flex items-center gap-1 rounded-md border border-white/25 bg-white/10 px-2 py-1 text-[11px] font-semibold text-white transition hover:bg-white/20"
                >
                  <Sparkles className="h-3 w-3" />
                  <span>Load Solution</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetStarter}
                  className="inline-flex items-center gap-1 rounded-md border border-white/15 px-2 py-1 text-[11px] text-white/65 transition hover:text-white"
                >
                  <span>Starter</span>
                </button>
              </div>
            </div>

            {!promptCollapsed && (
              <div className="mt-2.5 space-y-2.5 text-xs">
                <p className="leading-relaxed text-white/80">
                  {activeQuestion.summary}{' '}
                  <span className="text-white/55">{activeQuestion.evenRuleNote}</span>
                </p>

                {showHint && (
                  <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-100">
                    <strong className="text-amber-300">Hint: </strong>
                    {activeQuestion.hint}
                  </div>
                )}

                {/* Test Case Switcher + Custom Input */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {activeQuestion.testCases.map((tc) => {
                      const active =
                        customValues === null &&
                        customStackOps === null &&
                        tc.id === selectedTestCaseId;
                      return (
                        <button
                          key={tc.id}
                          type="button"
                          onClick={() => handleSelectTestCase(tc.id)}
                          className={`rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                            active
                              ? 'border-white bg-white text-black font-semibold'
                              : 'border-white/15 bg-black/60 text-white/70 hover:border-white/40 hover:text-white'
                          }`}
                        >
                          {tc.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-white/50">
                        {activeQuestion.expectedMode === 'merge'
                          ? 'Left:'
                          : activeQuestion.expectedMode === 'stack'
                            ? 'Ops:'
                            : 'Custom nodes:'}
                      </span>
                      <input
                        type="text"
                        value={customInput}
                        onChange={(e) => setCustomInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleApplyCustomList();
                        }}
                        placeholder={
                          activeQuestion.expectedMode === 'merge'
                            ? 'e.g. 10, 30, 50'
                            : activeQuestion.expectedMode === 'stack'
                              ? 'e.g. push 10, push 20, pop, push 30'
                              : 'e.g. 5, 15, 25, 35'
                        }
                        className={`${
                          activeQuestion.expectedMode === 'stack'
                            ? 'min-w-[160px] flex-1 sm:w-56 sm:flex-none'
                            : 'min-w-[120px] flex-1 sm:w-36 sm:flex-none'
                        } rounded border border-white/20 bg-black px-2 py-0.5 font-mono text-[11px] text-white focus:border-white focus:outline-none`}
                      />
                      {activeQuestion.expectedMode === 'stack' && (
                        <>
                          <span
                            className="text-[11px] text-white/50"
                            title="Stack capacity (2..10)"
                          >
                            Cap:
                          </span>
                          <input
                            type="text"
                            value={customStackCapacityInput}
                            onChange={(e) => setCustomStackCapacityInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleApplyCustomList();
                            }}
                            placeholder="5"
                            title="Stack capacity (2..10)"
                            className="w-12 rounded border border-white/20 bg-black px-2 py-0.5 font-mono text-[11px] text-white focus:border-white focus:outline-none"
                          />
                        </>
                      )}
                      {activeQuestion.expectedMode === 'merge' && (
                        <>
                          <span className="text-[11px] text-white/50">Right:</span>
                          <input
                            type="text"
                            value={customSecondInput}
                            onChange={(e) => setCustomSecondInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleApplyCustomList();
                            }}
                            placeholder="e.g. 20, 40, 60"
                            className="w-36 rounded border border-white/20 bg-black px-2 py-0.5 font-mono text-[11px] text-white focus:border-white focus:outline-none"
                          />
                        </>
                      )}
                      {activeQuestion.expectedMode === 'cycle' && (
                        <>
                          <span
                            className="text-[11px] text-white/50"
                            title="0-based node index where tail points (-1 for no loop)"
                          >
                            Loop idx:
                          </span>
                          <input
                            type="text"
                            value={customCycleInput}
                            onChange={(e) => setCustomCycleInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleApplyCustomList();
                            }}
                            placeholder="-1 or 0..N-1"
                            title="0-based node index where tail->next points (-1 for NULL)"
                            className="w-16 rounded border border-white/20 bg-black px-2 py-0.5 font-mono text-[11px] text-white focus:border-white focus:outline-none"
                          />
                        </>
                      )}
                      <button
                        type="button"
                        onClick={handleApplyCustomList}
                        className="rounded border border-white/25 bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-white transition hover:bg-white/20"
                      >
                        Apply
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={handleCheckAllTests}
                      className="inline-flex items-center gap-1.5 rounded-md bg-emerald-400 px-2.5 py-1 text-[11px] font-bold text-black transition hover:bg-emerald-300"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Check All Tests</span>
                    </button>
                  </div>
                </div>

                {/* Test Verification Results */}
                {checkResults && (
                  <div className="grid grid-cols-1 gap-1.5 rounded-lg border border-white/15 bg-black/80 p-2">
                    {checkResults.map((res, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between gap-2 text-[11px]"
                      >
                        <span className="inline-flex items-center gap-1.5 font-medium text-white/85">
                          {res.passed ? (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                          ) : (
                            <XCircle className="h-3.5 w-3.5 shrink-0 text-red-400" />
                          )}
                          <span>{res.label}</span>
                        </span>
                        <span
                          className={`font-mono text-[10px] ${
                            res.passed ? 'text-emerald-300' : 'text-red-300'
                          }`}
                        >
                          {res.errorMsg
                            ? res.errorMsg
                            : `got ${res.actual} (expected ${res.expectedText})`}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {trace?.compileError && (
            <div className="shrink-0 border-b border-red-500/40 bg-red-950/40 px-4 py-2 text-xs text-red-200">
              <strong>Line {trace.compileError.line}:</strong> {trace.compileError.message}
            </div>
          )}

          {/* Slim Struct Reference Header (main() stays hidden) */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-1 border-b border-white/10 bg-[#050505] px-3 py-1.5 font-mono text-[11px] text-white/55 sm:px-4">
            <span className="break-all">
              {activeQuestion.expectedMode === 'stack'
                ? 'struct Stack { int *data; int top; int capacity; };'
                : language === 'cpp'
                  ? 'struct Node { int data; Node *next; };'
                  : 'struct Node { int data; struct Node *next; };'}
            </span>
            <span className="font-sans text-[10px] text-white/40">
              Test setup &amp; main() handled automatically
            </span>
          </div>

          {/* Monaco Editor */}
          <div className="relative h-[280px] bg-black sm:h-[320px] md:h-auto md:min-h-0 md:flex-1">
            <Editor
              height="100%"
              language={language === 'cpp' ? 'cpp' : 'c'}
              theme="codelenzs-questions-black"
              value={code}
              onChange={(val) => {
                setIsPlaying(false);
                setCode(val ?? '');
                setNeedsRun(true);
                setCheckResults(null);
              }}
              onMount={handleEditorMount}
              options={{
                minimap: { enabled: false },
                fontSize: 13.5,
                lineHeight: 22,
                glyphMargin: true,
                scrollBeyondLastLine: false,
                automaticLayout: true,
                padding: { top: 10, bottom: 10 },
                tabSize: 4,
              }}
            />
          </div>
        </div>

        {/* Horizontal Resize Bar */}
        <div
          onMouseDown={() => setIsResizing(true)}
          role="separator"
          aria-orientation="vertical"
          title="Drag left or right to resize Code Editor and Linked List visualizer"
          className="hidden w-2.5 shrink-0 cursor-col-resize items-center justify-center border-x border-white/15 bg-[#080808] text-white/50 transition hover:bg-white/15 hover:text-white md:flex"
        >
          <GripVertical className="h-4 w-4" />
        </div>

        {/* RIGHT: Live Data Structure Visualizer */}
        <div className="min-h-[420px] min-w-0 flex-1 md:min-h-0">
          {activeQuestion.expectedMode === 'stack' ? (
            <StackVisualizerPanel
              trace={trace}
              currentStepIndex={currentStep}
              isPlaying={isPlaying}
              testCase={selectedTestCase}
              customCapacity={customStackCapacity}
              onSelectStep={(idx) => {
                setIsPlaying(false);
                setCurrentStep(idx);
              }}
            />
          ) : (
            <LinkedListVisualizerPanel
              trace={trace}
              currentStepIndex={currentStep}
              isPlaying={isPlaying}
              testCase={selectedTestCase}
              customValues={customValues}
              secondValues={activeSecondValues}
              expectedMiddle={expectedMiddle}
              expectedMode={activeQuestion.expectedMode}
              expectedSortedValues={expectedSortedValues}
              expectedMergedValues={expectedMergedValues}
              sourceCode={code}
              onSelectStep={(idx) => {
                setIsPlaying(false);
                setCurrentStep(idx);
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
};
