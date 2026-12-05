import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { LayoutDashboard, Clock, Trophy, User } from 'lucide-react';

interface BottomNavProps {
  activeTab: string;
  setActiveTab: (tab: any) => void;
  isExamActive: boolean;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  setActiveTab,
  isExamActive,
}) => {
  const reduceMotion = useReducedMotion();

  if (isExamActive) return null;

  const items = [
    { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
    { id: 'tests', label: "Today's Test", icon: Clock },
    { id: 'results', label: 'Ranks', icon: Trophy },
    { id: 'profile', label: 'Profile', icon: User },
  ];

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="lg:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-md border-t border-slate-200 z-30 shadow-[0_-8px_24px_-6px_rgba(15,23,42,0.08)] pb-[env(safe-area-inset-bottom)] transition-colors"
    >
      <div className="grid grid-cols-4 h-14 px-1.5">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <motion.button
              key={item.id}
              type="button"
              whileTap={reduceMotion ? undefined : { scale: 0.94 }}
              onClick={() => setActiveTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 transition-colors relative min-h-[44px] min-w-0 px-1 rounded-lg cursor-pointer ${
                isActive
                  ? 'text-[#6d28d9] font-bold'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <div className="relative p-1.5 rounded-lg flex items-center justify-center">
                {isActive && (
                  <motion.span
                    layoutId="cocMobileDockPill"
                    transition={
                      reduceMotion
                        ? { duration: 0 }
                        : { type: 'spring', stiffness: 450, damping: 32 }
                    }
                    className="absolute inset-0 rounded-lg bg-linear-to-r from-[#6d28d9]/12 to-[#0891b2]/12 border border-violet-200/80"
                    aria-hidden="true"
                  />
                )}
                <Icon className="relative z-10 w-4 h-4 shrink-0" />
              </div>
              <span className="text-[10px] leading-tight tracking-tight truncate max-w-full text-center">
                {item.label}
              </span>
            </motion.button>
          );
        })}
      </div>
    </nav>
  );
};
