import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  Footprints,
  Layers,
  Lock,
  Play,
  Shield,
  Sparkles,
  Target,
  Trophy,
  Zap,
} from 'lucide-react';
import type { Attempt, StudentProgressStats, SubjectTag, UserProfile } from '../types';
import type { SpeedPracticeSessionRecord } from '../types/aiSystem';
import {
  buildSubjectCategoryCards,
  computeAchievementBadges,
  computeDailyChallenges,
  type AchievementBadgeItem,
} from '../utils/dashboardGamification';
import { RobotMascot } from './RobotMascot';
import type { StudentNavTab } from './Sidebar';

const BADGE_ICONS: Record<
  AchievementBadgeItem['iconKey'],
  React.ComponentType<{ className?: string }>
> = {
  footsteps: Footprints,
  zap: Zap,
  target: Target,
  layers: Layers,
  award: Award,
  trophy: Trophy,
  shield: Shield,
};

const SUBJECT_PASTEL_GRADIENTS = [
  'coc-grad-blue',
  'coc-grad-purple',
  'coc-grad-pink',
  'coc-grad-yellow',
  'coc-grad-mint',
] as const;

interface SubjectsViewProps {
  user: UserProfile;
  progress: StudentProgressStats;
  onStartQuickSprint: (subject: SubjectTag | 'all') => void;
}

export const SubjectsExplorerView: React.FC<SubjectsViewProps> = ({
  user,
  progress,
  onStartQuickSprint,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const categories = buildSubjectCategoryCards(progress, user);

  return (
    <div className="space-y-3 sm:space-y-5 animate-smooth-in">
      <div className="rounded-2xl coc-grad-hero p-4 sm:p-6 nexus-card flex items-center justify-between gap-3 sm:gap-4">
        <div className="space-y-0.5 sm:space-y-1 min-w-0">
          <div className="text-[10.5px] sm:text-xs font-extrabold uppercase tracking-[0.12em] text-[#6d28d9]">
            Targeted Exam Syllabus
          </div>
          <h2 className="font-display text-lg sm:text-2xl font-extrabold text-slate-900 tracking-tight leading-tight">
            Competitive Subject Categories
          </h2>
          <p className="text-[11px] sm:text-sm text-[#253448]/80 max-w-xl line-clamp-2 sm:line-clamp-none">
            Browse competitive subject breakdowns and launch a 10-question reflex sprint.
          </p>
        </div>
        <RobotMascot pose="study" floatAnimation className="w-12 h-12 sm:w-20 sm:h-20 rounded-2xl sm:rounded-3xl border-2 border-white shadow-md shrink-0" />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-4">
        {categories.map((cat, idx) => {
          const gradClass = SUBJECT_PASTEL_GRADIENTS[idx % SUBJECT_PASTEL_GRADIENTS.length];
          return (
            <motion.div
              key={cat.id}
              initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, delay: idx * 0.04, ease: [0.16, 1, 0.3, 1] }}
              className={`${gradClass} rounded-[16px] sm:rounded-[26px] p-2.5 sm:p-5 coc-clay-card coc-clay-lift border border-white/75 dark:border-slate-700/80 flex flex-col justify-between gap-2 sm:gap-4`}
            >
              <div className="flex items-start justify-between gap-1.5 sm:gap-3">
                <div
                  className="w-8 h-8 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl coc-clay-tile flex items-center justify-center shrink-0"
                  style={{ color: cat.accentHex }}
                >
                  <BookOpen className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
                <span className="px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded-full coc-clay-tile text-[#17324D] dark:text-slate-100 text-[10px] sm:text-[11px] font-extrabold tabular-nums">
                  {cat.availableTestsCount} Tests
                </span>
              </div>

              <div className="min-w-0">
                <h3 className="text-[13px] sm:text-base font-extrabold text-[#17324D] dark:text-white leading-tight truncate sm:whitespace-normal">
                  {cat.shortTitle || cat.title}
                </h3>
                <p className="text-[10.5px] sm:text-xs font-semibold text-[#253448]/80 dark:text-slate-300 mt-0.5 sm:mt-1 tabular-nums truncate sm:whitespace-normal">
                  {cat.accuracyPct !== null
                    ? `Accuracy: ${cat.accuracyPct}%`
                    : 'No drills yet'}
                </p>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 pt-0.5 sm:pt-1">
                <button
                  type="button"
                  onClick={() => onStartQuickSprint(cat.subjectFilter)}
                  className="btn-nexus w-full h-9 px-2.5 sm:px-3.5 text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Play className="w-3 h-3 fill-current" />
                  <span>Start 10Q Sprint</span>
                </button>
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
};

interface AchievementsHubProps {
  progress: StudentProgressStats;
  userAttempt?: Attempt;
  speedSessions?: SpeedPracticeSessionRecord[];
  onNavigateTab: (tab: StudentNavTab) => void;
}

export const AchievementsHubView: React.FC<AchievementsHubProps> = ({
  progress,
  userAttempt,
  speedSessions = [],
  onNavigateTab,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const badges = computeAchievementBadges({
    progress,
    attempts: userAttempt ? [userAttempt] : [],
    speedSessions,
  });
  const challenges = computeDailyChallenges({
    progress,
    userAttempt,
    speedSessions,
  });
  const unlockedCount = badges.filter((b) => b.unlocked).length;

  return (
    <div className="space-y-3 sm:space-y-5 animate-smooth-in">
      <div className="rounded-[18px] sm:rounded-[28px] coc-grad-yellow p-3 sm:p-6 coc-clay-card border border-white/75 dark:border-amber-800/60 flex items-center justify-between gap-3 sm:gap-4">
        <div className="space-y-1 sm:space-y-1.5 min-w-0">
          <div className="inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-full coc-clay-tile text-[#17324D] dark:text-amber-300 text-[10.5px] sm:text-xs font-extrabold max-w-full">
            <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#F5A623] shrink-0" />
            <span className="truncate">
              {unlockedCount}/{badges.length} Badges · {(progress.xpPoints ?? 0).toLocaleString()} XP
            </span>
          </div>
          <h2 className="text-lg sm:text-2xl font-extrabold text-[#17324D] dark:text-white tracking-tight leading-tight">
            Achievements &amp; Challenges
          </h2>
          <p className="text-[11px] sm:text-sm text-[#253448]/80 max-w-xl line-clamp-2 sm:line-clamp-none">
            Every badge unlocks automatically from verified exam attempts and accuracy milestones.
          </p>
        </div>
        <RobotMascot
          pose="trophy"
          floatAnimation
          className="w-12 h-12 sm:w-24 sm:h-24 rounded-2xl sm:rounded-3xl border-2 border-white shadow-md shrink-0"
        />
      </div>

      {/* All Badges Grid (2-col on mobile) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
        {badges.map((badge, idx) => {
          const Icon = BADGE_ICONS[badge.iconKey];
          return (
            <motion.div
              key={badge.id}
              initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.26, delay: idx * 0.035, ease: [0.16, 1, 0.3, 1] }}
              className={`rounded-[16px] sm:rounded-[26px] p-2.5 sm:p-5 coc-clay-card coc-clay-lift border flex flex-col justify-between gap-2 sm:gap-3 ${
                badge.unlocked
                  ? 'bg-white/95 dark:bg-slate-900/95 border-[#6CCB83]/60'
                  : 'bg-white/80 dark:bg-slate-900/75 border-white/75 dark:border-slate-800 opacity-85'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5 sm:gap-2">
                <div
                  style={{ backgroundColor: badge.unlocked ? badge.pastelBg : '#EEF2F6' }}
                  className="w-10 h-10 sm:w-14 sm:h-14 rounded-full flex items-center justify-center text-[#17324D] shadow-sm border-2 border-white shrink-0"
                >
                  <Icon className="w-4 h-4 sm:w-6 sm:h-6" />
                </div>
                {badge.unlocked ? (
                  <span className="inline-flex items-center gap-0.5 sm:gap-1 px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded-full bg-[#6CCB83]/25 text-[#17324D] dark:text-emerald-300 text-[10px] sm:text-[11px] font-extrabold">
                    <CheckCircle2 className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#2E8B57]" />
                    <span>Done</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-0.5 sm:gap-1 px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded-full coc-clay-tile text-[#758398] text-[10px] sm:text-[11px] font-bold">
                    <Lock className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                    <span>Locked</span>
                  </span>
                )}
              </div>

              <div className="min-w-0">
                <h3 className="text-[12.5px] sm:text-sm font-extrabold text-[#17324D] dark:text-white leading-tight truncate sm:whitespace-normal">
                  {badge.title}
                </h3>
                <p className="text-[10.5px] sm:text-xs text-[#758398] dark:text-slate-400 mt-0.5 sm:mt-1 leading-snug line-clamp-2 sm:line-clamp-none">
                  {badge.description}
                </p>
              </div>

              <div className="text-[10.5px] sm:text-xs font-extrabold text-[#3978B9] dark:text-sky-400 tabular-nums truncate">
                {badge.progressText}
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Today's Challenges */}
      <div className="bg-white/95 dark:bg-slate-900/95 rounded-[18px] sm:rounded-[28px] p-3 sm:p-6 coc-clay-card border border-white/80 dark:border-slate-800 space-y-2.5 sm:space-y-4">
        <h3 className="text-sm sm:text-base font-extrabold text-[#17324D] dark:text-white">
          Today's Verified Challenges
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3">
          {challenges.map((ch) => {
            const pct = Math.min(
              100,
              Math.round((ch.progressCurrent / Math.max(1, ch.progressTarget)) * 100)
            );
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => onNavigateTab(ch.targetTab)}
                className="p-2.5 sm:p-4 rounded-xl sm:rounded-2xl coc-clay-tile coc-clay-lift text-left space-y-1.5 sm:space-y-2 cursor-pointer"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-extrabold text-[#17324D] dark:text-white">
                      {ch.title}
                    </div>
                    <div className="text-[10.5px] sm:text-[11px] text-[#758398] dark:text-slate-400">
                      {ch.subtitle}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10.5px] sm:text-[11px] font-extrabold tabular-nums ${
                      ch.completed
                        ? 'bg-[#6CCB83] text-[#17324D]'
                        : 'bg-white dark:bg-slate-700 text-[#758398] dark:text-slate-200'
                    }`}
                  >
                    {ch.completed ? 'Completed' : `${ch.progressCurrent}/${ch.progressTarget}`}
                  </span>
                </div>
                <div className="w-full h-1.5 sm:h-2 rounded-full bg-white dark:bg-slate-700 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${ch.completed ? 'bg-[#6CCB83]' : 'bg-[#3978B9]'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
