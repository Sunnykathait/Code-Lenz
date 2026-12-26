import React from 'react';
import { motion } from 'framer-motion';
import { Code2, Cpu, HelpCircle, Home } from 'lucide-react';

export type AppPage = 'home' | 'editor' | 'questions';

interface NavbarProps {
  activePage: AppPage;
  onSelectPage: (page: AppPage) => void;
}

const NAV_OPTIONS: {
  id: AppPage;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'home', label: 'Home', Icon: Home },
  { id: 'editor', label: 'Code editor', Icon: Code2 },
  { id: 'questions', label: 'Questions', Icon: HelpCircle },
];

export const Navbar: React.FC<NavbarProps> = ({ activePage, onSelectPage }) => {
  return (
    <nav
      aria-label="Primary navigation"
      className="relative z-40 flex h-11 shrink-0 items-center justify-between gap-2 border-b border-neutral-200 bg-white px-2.5 text-black sm:px-4 dark:border-white/15 dark:bg-[#050505] dark:text-white"
    >
      {/* Brand */}
      <button
        type="button"
        onClick={() => onSelectPage('home')}
        className="flex shrink-0 items-center gap-1.5 text-left transition hover:opacity-80 sm:gap-2"
      >
        <div className="flex h-6 w-6 items-center justify-center rounded-md border border-neutral-300 bg-black text-white sm:h-7 sm:w-7 dark:border-white/25 dark:bg-white dark:text-black">
          <Cpu className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
        </div>
        <span className="text-xs font-bold tracking-tight sm:text-sm">CodeLenzs</span>
      </button>

      {/* Single-Page Navigation Bar with Sliding Active White Pill */}
      <div className="flex items-center gap-1 rounded-full border border-neutral-200 bg-neutral-100/80 p-0.5 sm:gap-1.5 dark:border-white/15 dark:bg-[#0e0e0e]">
        {NAV_OPTIONS.map(({ id, label, Icon }) => {
          const isActive = activePage === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectPage(id)}
              className={`relative inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold transition-colors duration-200 sm:gap-1.5 sm:px-3 sm:text-xs ${
                isActive
                  ? 'text-white dark:text-black'
                  : 'text-neutral-600 hover:text-black dark:text-white/70 dark:hover:text-white'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="navbar-active-pill"
                  transition={{
                    type: 'spring',
                    stiffness: 420,
                    damping: 32,
                    mass: 0.85,
                  }}
                  className="absolute inset-0 rounded-full bg-black shadow-sm dark:bg-white dark:shadow-[0_0_16px_rgba(255,255,255,0.28)]"
                />
              )}
              <Icon className="relative z-10 h-3.5 w-3.5" />
              <span className="relative z-10">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
