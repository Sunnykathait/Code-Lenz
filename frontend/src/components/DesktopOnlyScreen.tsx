import React from 'react';
import { Cpu, Laptop, Monitor } from 'lucide-react';

export const DesktopOnlyScreen: React.FC = () => {
  return (
    <main className="relative flex min-h-[100dvh] w-full flex-col items-center justify-center overflow-hidden bg-black px-6 py-10 text-white">
      {/* Subtle laboratory dot matrix matching HomePage */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.14]"
        style={{
          backgroundImage: 'radial-gradient(currentColor 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      />

      <div className="relative z-10 w-full max-w-md rounded-2xl border border-white/20 bg-[#08080a]/95 p-7 text-center shadow-[0_0_50px_rgba(255,255,255,0.08)]">
        {/* Brand Badge */}
        <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/5 px-3 py-1">
          <div className="flex h-5 w-5 items-center justify-center rounded bg-white text-black">
            <Cpu className="h-3.5 w-3.5" />
          </div>
          <span className="text-xs font-bold tracking-tight text-white">CodeLenzs</span>
        </div>

        {/* Laptop / PC Icon */}
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-white/20 bg-white/10 text-white">
          <Laptop className="h-8 w-8" />
        </div>

        <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
          Designed for PC &amp; Laptop Users
        </h1>

        <p className="mt-3 text-sm leading-relaxed text-white/75">
          CodeLenzs is built exclusively for desktop and laptop screens so you have full room for the C/C++ editor, live Stack &amp; Heap memory maps, pointer arrows, and assembly inspection.
        </p>

        <div className="mt-6 rounded-xl border border-white/15 bg-black/70 px-4 py-3 text-left text-xs text-white/70">
          <div className="flex items-center gap-2 font-semibold text-white">
            <Monitor className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>Open on a PC or Laptop to Continue</span>
          </div>
          <p className="mt-1 leading-relaxed text-white/55">
            Mobile and narrow screens (&lt; 900px) are not supported. Please visit this site from a laptop or desktop browser.
          </p>
        </div>
      </div>
    </main>
  );
};
