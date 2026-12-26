import React, { useState } from 'react';
import { X, Binary, Info } from 'lucide-react';
import { MemoryBlockData, TargetArchInfo } from '../types/execution';

type ByteFormat = 'hex' | 'dec' | 'bin' | 'char';

interface ByteInspectorModalProps {
  block: MemoryBlockData | null;
  targetArch: TargetArchInfo;
  onClose: () => void;
}

function formatByte(b: number, fmt: ByteFormat): string {
  if (fmt === 'hex') return '0x' + b.toString(16).toUpperCase().padStart(2, '0');
  if (fmt === 'dec') return String(b);
  if (fmt === 'bin') return b.toString(2).padStart(8, '0');
  if (b === 0) return "'\\0'";
  if (b >= 32 && b <= 126) return `'${String.fromCharCode(b)}'`;
  return '·';
}

export const ByteInspectorModal: React.FC<ByteInspectorModalProps> = ({
  block,
  targetArch,
  onClose,
}) => {
  const [format, setFormat] = useState<ByteFormat>('hex');

  if (!block) return null;

  const baseAddr = block.addressNum;
  const bytes = block.bytes;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs">
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400">
              <Binary className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Byte-Level Memory Inspector — <code className="text-sky-500">{block.name}</code>
              </h2>
              <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                {block.type} · {block.size} byte{block.size !== 1 ? 's' : ''} · Base {block.address} · Value: {block.value}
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

        {/* Representation Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-2.5 dark:border-slate-800 dark:bg-slate-950/60">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
            Primary Byte Representation:
          </span>
          <div className="inline-flex rounded-md border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-800">
            {(
              [
                ['hex', 'Hexadecimal'],
                ['dec', 'Decimal'],
                ['bin', 'Binary'],
                ['char', 'Character'],
              ] as [ByteFormat, string][]
            ).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setFormat(k)}
                className={`rounded px-2.5 py-1 text-xs font-medium transition ${
                  format === k
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-y-auto p-5 space-y-4">
          {/* Byte Strip */}
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Memory Cells (Low Address → High Address)
            </p>
            <div className="flex flex-wrap gap-2">
              {bytes.map((b, i) => {
                const addrStr = '0x' + (baseAddr + i).toString(16).padStart(8, '0');
                return (
                  <div
                    key={i}
                    className="flex min-w-[82px] flex-col items-center rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 font-mono dark:border-slate-700 dark:bg-slate-800/80"
                  >
                    <span className="text-[10px] text-slate-400">{addrStr}</span>
                    <span className="mt-1 text-sm font-bold text-sky-600 dark:text-sky-300">
                      {formatByte(b, format)}
                    </span>
                    <span className="mt-0.5 text-[10px] text-slate-500">
                      Byte +{i} {i === 0 ? '(LSB)' : i === bytes.length - 1 && bytes.length > 1 ? '(MSB)' : ''}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Full Comparison Table */}
          <div className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
            <table className="w-full text-left font-mono text-xs">
              <thead className="bg-slate-100 text-[11px] uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                <tr>
                  <th className="px-3 py-2">Address</th>
                  <th className="px-3 py-2">Hex</th>
                  <th className="px-3 py-2">Decimal</th>
                  <th className="px-3 py-2">Binary (8 bits)</th>
                  <th className="px-3 py-2">Char</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {bytes.slice(0, 32).map((b, i) => {
                  const addrStr = '0x' + (baseAddr + i).toString(16).padStart(8, '0');
                  return (
                    <tr
                      key={i}
                      className="bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800/50"
                    >
                      <td className="px-3 py-1.5 text-slate-500">{addrStr}</td>
                      <td className="px-3 py-1.5 font-semibold text-sky-600 dark:text-sky-300">
                        {b.toString(16).toUpperCase().padStart(2, '0')}
                      </td>
                      <td className="px-3 py-1.5">{b}</td>
                      <td className="px-3 py-1.5 text-purple-600 dark:text-purple-300">
                        {b.toString(2).padStart(8, '0')}
                      </td>
                      <td className="px-3 py-1.5 text-emerald-600 dark:text-emerald-400">
                        {formatByte(b, 'char')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Architecture & Little-Endian Explanation */}
          <div className="space-y-2 rounded-lg border border-sky-500/25 bg-sky-500/5 p-3.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
            <div className="flex items-center gap-1.5 font-semibold text-sky-700 dark:text-sky-300">
              <Info className="h-4 w-4" />
              <span>Why {block.size} bytes &amp; what is Little-Endian?</span>
            </div>
            <p>
              <strong>Target Size:</strong> On <code>{targetArch.name}</code>, a variable of type{' '}
              <code>{block.type}</code> occupies <strong>{block.size} byte{block.size !== 1 ? 's' : ''}</strong>{' '}
              ({block.size * 8} bits). Different architectures or compilers can give types different sizes
              (for example, <code>long</code> is 4 bytes on Windows LLP64 vs 8 bytes on Linux LP64).
            </p>
            {block.size > 1 && targetArch.endianness === 'little' && (
              <p>
                <strong>Little-Endian Ordering:</strong> x86-64 CPUs store the{' '}
                <em>least significant byte (LSB)</em> at the lowest memory address first. For example,
                the integer <code>258</code> (<code>0x00000102</code>) is stored starting with{' '}
                <code>02</code> at the base address, followed by <code>01</code>, <code>00</code>,{' '}
                <code>00</code>.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
