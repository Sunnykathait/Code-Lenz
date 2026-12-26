import { simulateProgram } from '../engine/interpreter';
import { EngineMode, ExecutionTrace, LanguageMode } from '../types/execution';
import { buildApiUrl } from './apiConfig';

export interface BackendHealth {
  available: boolean;
  gccAvailable: boolean;
  gxxAvailable: boolean;
  gdbAvailable: boolean;
  gccVersion?: string;
  gdbVersion?: string;
  sandboxMode?: string;
  securityNotice?: string;
}

export async function checkBackendHealth(): Promise<BackendHealth> {
  try {
    const res = await fetch(buildApiUrl('/api/health'), { method: 'GET' });
    if (!res.ok) return { available: false, gccAvailable: false, gxxAvailable: false, gdbAvailable: false };
    const data = await res.json();
    return {
      available: data.status === 'ok',
      gccAvailable: Boolean(data.gcc_available),
      gxxAvailable: Boolean(data.gxx_available),
      gdbAvailable: Boolean(data.gdb_available),
      gccVersion: data.gcc_version ?? undefined,
      gdbVersion: data.gdb_version ?? undefined,
      sandboxMode: data.sandbox_mode ?? undefined,
      securityNotice: data.security_notice ?? undefined,
    };
  } catch {
    return { available: false, gccAvailable: false, gxxAvailable: false, gdbAvailable: false };
  }
}

export interface SyntaxCheckResult {
  compiler: string;
  ok: boolean;
  diagnostics: { line: number; column?: number; message: string; severity: 'error' | 'warning' }[];
}

export async function checkSyntax(
  code: string,
  language: LanguageMode
): Promise<SyntaxCheckResult | null> {
  try {
    const res = await fetch(buildApiUrl('/api/check'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, language }),
    });
    if (!res.ok) return null;
    return (await res.json()) as SyntaxCheckResult;
  } catch {
    return null;
  }
}

export async function executeProgram(
  code: string,
  language: LanguageMode,
  engine: EngineMode
): Promise<ExecutionTrace> {
  if (engine === 'simulator') {
    return simulateProgram(code, language);
  }

  const res = await fetch(buildApiUrl('/api/execute'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, language }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Backend execution failed (${res.status}): ${text}`);
  }

  return (await res.json()) as ExecutionTrace;
}
