import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { BarChart2, BookOpen, Clock } from 'lucide-react';
import type { DashboardTopStats } from '../utils/dashboardGamification';

interface StatCardsRowProps {
  stats: DashboardTopStats;
  onCardClick?: (targetTab: 'progress' | 'tests') => void;
}

function useCountUpOnVisible(target: number, durationMs = 650): {
  ref: React.RefObject<HTMLDivElement | null>;
  value: number;
} {
  const ref = useRef<HTMLDivElement | null>(null);
  const reduceMotion = useReducedMotion();
  const [hasBeenVisible, setHasBeenVisible] = useState(false);
  const [value, setValue] = useState<number>(reduceMotion ? target : 0);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setHasBeenVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setHasBeenVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.15 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!hasBeenVisible) return;
    if (reduceMotion || target === 0) {
      setValue(target);
      return;
    }
    let frameId = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(Math.round(target * eased));
      if (t < 1) {
        frameId = window.requestAnimationFrame(tick);
      }
    };
    frameId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frameId);
  }, [target, hasBeenVisible, reduceMotion, durationMs]);

  return { ref, value };
}

export const StatCardsRow: React.FC<StatCardsRowProps> = ({ stats, onCardClick }) => {
  const reduceMotion = useReducedMotion();
  const testsCounter = useCountUpOnVisible(stats.testsCompleted);
  const questionsCounter = useCountUpOnVisible(stats.questionsPractised);

  return (
    <div
      ref={testsCounter.ref}
      className="grid grid-cols-3 gap-2 sm:gap-3 shrink-0"
    >
      {/* Card 1: Tests Completed */}
      <motion.button
        type="button"
        initial={reduceMotion ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, delay: 0 }}
        onClick={() => onCardClick?.('progress')}
        className="text-left group nexus-card rounded-2xl p-3 sm:p-4 cursor-pointer flex items-center justify-between gap-2 min-w-0"
      >
        <div className="min-w-0 w-full">
          <div className="text-[10px] sm:text-xs font-semibold text-slate-500 truncate">
            <span className="sm:hidden">Tests</span>
            <span className="hidden sm:inline">Tests Completed</span>
          </div>
          <div className="mt-1 flex flex-wrap items-baseline gap-1.5 sm:gap-2">
            <span className="font-display text-xl sm:text-2xl leading-none font-bold text-slate-900 tabular-nums tracking-tight">
              {testsCounter.value}
            </span>
            <span className="text-[10px] sm:text-xs font-semibold text-[#6d28d9] tabular-nums truncate">
              {stats.testsCompleted === 0
                ? '0% acc'
                : `· ${stats.completionRatePct}% acc`}
            </span>
          </div>
          <div className="hidden sm:block mt-1 text-[11px] text-slate-500 truncate">
            {stats.testsCompleted === 0
              ? 'Take your first test at 7 PM'
              : 'Ranked & custom sessions'}
          </div>
        </div>

        <div className="hidden min-[440px]:flex w-9 h-9 rounded-xl bg-violet-50 border border-violet-100 text-[#6d28d9] items-center justify-center group-hover:scale-105 transition-transform shrink-0">
          <BarChart2 className="w-4 h-4" />
        </div>
      </motion.button>

      {/* Card 2: Questions Attempted */}
      <motion.button
        type="button"
        ref={questionsCounter.ref as any}
        initial={reduceMotion ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, delay: reduceMotion ? 0 : 0.05 }}
        onClick={() => onCardClick?.('tests')}
        className="text-left group nexus-card rounded-2xl p-3 sm:p-4 cursor-pointer flex items-center justify-between gap-2 min-w-0"
      >
        <div className="min-w-0 w-full">
          <div className="text-[10px] sm:text-xs font-semibold text-slate-500 truncate">
            <span className="sm:hidden">Questions</span>
            <span className="hidden sm:inline">Questions Attempted</span>
          </div>
          <div className="mt-1 flex flex-wrap items-baseline gap-1.5 sm:gap-2">
            <span className="font-display text-xl sm:text-2xl leading-none font-bold text-slate-900 tabular-nums tracking-tight">
              {questionsCounter.value}
            </span>
            <span className="text-[10px] sm:text-xs font-semibold text-[#0891b2] tabular-nums truncate">
              · {stats.questionsCorrect} ok
            </span>
          </div>
          <div className="hidden sm:block mt-1 text-[11px] text-slate-500 truncate">
            {stats.questionsPractised === 0
              ? "Join Today's 7 PM Grand Test"
              : `${Math.round(
                  (stats.questionsCorrect / Math.max(1, stats.questionsPractised)) * 100
                )}% verified hit rate`}
          </div>
        </div>

        <div className="hidden min-[440px]:flex w-9 h-9 rounded-xl bg-cyan-50 border border-cyan-100 text-[#0891b2] items-center justify-center group-hover:scale-105 transition-transform shrink-0">
          <BookOpen className="w-4 h-4" />
        </div>
      </motion.button>

      {/* Card 3: Study Hours */}
      <motion.button
        type="button"
        initial={reduceMotion ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, delay: reduceMotion ? 0 : 0.1 }}
        onClick={() => onCardClick?.('progress')}
        className="text-left group nexus-card rounded-2xl p-3 sm:p-4 cursor-pointer flex items-center justify-between gap-2 min-w-0"
      >
        <div className="min-w-0 w-full">
          <div className="text-[10px] sm:text-xs font-semibold text-slate-500 truncate">
            <span className="sm:hidden">Study</span>
            <span className="hidden sm:inline">Study Hours</span>
          </div>
          <div className="mt-1 flex flex-wrap items-baseline gap-1.5">
            <span className="font-display text-xl sm:text-2xl leading-none font-bold text-slate-900 tabular-nums tracking-tight">
              {stats.studyTimeLabel}
            </span>
          </div>
          <div className="hidden sm:block mt-1 text-[11px] text-slate-500 truncate">
            {stats.weeklyProgressLabel}
          </div>
        </div>

        <div className="hidden min-[440px]:flex w-9 h-9 rounded-xl bg-amber-50 border border-amber-100 text-amber-600 items-center justify-center group-hover:scale-105 transition-transform shrink-0">
          <Clock className="w-4 h-4" />
        </div>
      </motion.button>
    </div>
  );
};
