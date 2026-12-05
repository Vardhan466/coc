import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  LayoutDashboard,
  Clock,
  Trophy,
  User,
} from 'lucide-react';

export type StudentNavTab =
  | 'dashboard'
  | 'tests'
  | 'subjects'
  | 'results'
  | 'achievements'
  | 'progress'
  | 'profile';

interface SidebarProps {
  activeTab: string;
  onSelectTab: (tab: StudentNavTab) => void;
  onOpenSettings?: () => void;
  onLogout?: () => void;
  hasLiveExamNow?: boolean;
}

const MAIN_NAV_ITEMS: Array<{
  id: StudentNavTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Dashboard', icon: LayoutDashboard },
  { id: 'tests', label: "Today's Test", shortLabel: "Today's Test", icon: Clock },
  { id: 'results', label: 'Leaderboard', shortLabel: 'Leaderboard', icon: Trophy },
  { id: 'profile', label: 'Profile', shortLabel: 'Profile', icon: User },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  hasLiveExamNow = false,
}) => {
  const reduceMotion = useReducedMotion();

  return (
    <div className="hidden lg:flex items-center justify-center w-full shrink-0 pt-1">
      <nav
        aria-label="Primary bottom navigation"
        className="inline-flex items-center gap-1.5 px-2 py-1.5 bg-white/95 backdrop-blur-md text-slate-700 rounded-xl shadow-[0_10px_28px_-8px_rgba(15,23,42,0.12)] border border-slate-200/90 select-none"
      >
        {MAIN_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <motion.button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              whileTap={reduceMotion ? undefined : { scale: 0.96 }}
              aria-label={item.label}
              aria-current={isActive ? 'page' : undefined}
              title={item.label}
              className={`relative h-9 px-4 rounded-lg flex items-center gap-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                isActive
                  ? 'text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="cocDesktopDockPill"
                  transition={
                    reduceMotion
                      ? { duration: 0 }
                      : { type: 'spring', stiffness: 460, damping: 34 }
                  }
                  className="absolute inset-0 rounded-lg bg-linear-to-r from-[#6d28d9] to-[#0891b2] shadow-[0_6px_14px_-4px_rgba(109,40,217,0.45)]"
                  aria-hidden="true"
                />
              )}
              <Icon className="relative z-10 w-4 h-4 shrink-0" />
              <span className="relative z-10">{item.shortLabel}</span>
              {item.id === 'tests' && hasLiveExamNow && (
                <span
                  aria-hidden="true"
                  className="relative z-10 w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-white shrink-0"
                />
              )}
            </motion.button>
          );
        })}
      </nav>
    </div>
  );
};
