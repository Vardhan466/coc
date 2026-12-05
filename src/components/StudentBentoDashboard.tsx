import React, { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Award,
  CheckCircle2,
  Clock,
  Footprints,
  Layers,
  Lock,
  Play,
  Shield,
  Sparkles,
  Target,
  Trophy,
  Zap,
  ArrowRight,
  X,
  Coins,
  Crown,
  AlertTriangle,
  Calendar,
  Flame,
  TrendingUp,
} from 'lucide-react';
import type {
  Attempt,
  PreviousYearPaper,
  StudentProgressStats,
  TestPaper,
  UserProfile,
} from '../types';
import type {
  DailyExamScheduleConfig,
  SpeedPracticeSessionRecord,
  StudyPlanDay,
} from '../types/aiSystem';
import type { UserWalletState } from '../utils/subscriptionStore';
import {
  analyzeSubscriptionPlanQuota,
} from '../utils/grandTestEngine';
import {
  computeAchievementBadges,
  computeDashboardTopStats,
  type AchievementBadgeItem,
} from '../utils/dashboardGamification';
import {
  buildTwiceWeeklyDemoTestPaper,
  getTwiceWeeklyDemoSchedule,
  loadDemoPracticeConsistency,
} from '../utils/demoTestEngine';
import { StatCardsRow } from './StatCardsRow';
import { NeuralNexusCanvas } from './NeuralNexusCanvas';
import { TopicFormulaSlideDeck } from './TopicFormulaSlideDeck';
import { StudentNavTab } from './Sidebar';

interface StudentBentoDashboardProps {
  user: UserProfile;
  progress: StudentProgressStats;
  testPapers: TestPaper[];
  userAttempt?: Attempt;
  customTestAttempts?: Record<string, Attempt>;
  leaderboardAttempts?: Attempt[];
  speedSessions?: SpeedPracticeSessionRecord[];
  uploadedPQPs?: PreviousYearPaper[];
  scheduleConfig?: DailyExamScheduleConfig;
  todayStudyTopic?: StudyPlanDay | null;
  nextDayStudyTopic?: StudyPlanDay | null;
  walletState?: UserWalletState;
  onOpenPlans?: () => void;
  onOpenWallet?: () => void;
  onStartExam: (test: TestPaper) => void;
  onNavigateTab: (tab: StudentNavTab) => void;
  onViewCustomResult?: (test: TestPaper) => void;
  onModalStateChange?: (isOpen: boolean) => void;
  closeModalSignal?: number;
}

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

export const StudentBentoDashboard: React.FC<StudentBentoDashboardProps> = ({
  user,
  progress,
  userAttempt,
  customTestAttempts = {},
  speedSessions = [],
  walletState,
  onOpenPlans,
  onOpenWallet,
  onStartExam,
  onNavigateTab,
  onViewCustomResult,
  onModalStateChange,
  closeModalSignal = 0,
}) => {
  const shouldReduceMotion = useReducedMotion();
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [showCheatDeck, setShowCheatDeck] = useState(false);

  useEffect(() => {
    onModalStateChange?.(showCheatDeck);
  }, [showCheatDeck, onModalStateChange]);

  useEffect(() => {
    if (closeModalSignal > 0) {
      setShowCheatDeck(false);
    }
  }, [closeModalSignal]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);

  const topStats = useMemo(
    () =>
      computeDashboardTopStats({
        progress,
        attempts: userAttempt ? [userAttempt] : [],
        speedSessions,
      }),
    [progress, userAttempt, speedSessions]
  );

  const badges = useMemo(
    () =>
      computeAchievementBadges({
        progress,
        attempts: userAttempt ? [userAttempt] : [],
        speedSessions,
      }),
    [progress, userAttempt, speedSessions]
  );

  const activeSub = walletState?.activeSubscription;
  const latestSub = activeSub || walletState?.subscriptions?.[0] || null;
  const hasActivePass = Boolean(activeSub && activeSub.remaining > 0);
  const quotaAnalysis = useMemo(
    () => analyzeSubscriptionPlanQuota(walletState, nowMs),
    [walletState, nowMs]
  );

  const userStorageKey = user?.uid || user?.studentId || 'guest';
  const demoSchedule = useMemo(() => getTwiceWeeklyDemoSchedule(nowMs), [nowMs]);
  const demoPaper = useMemo(
    () => buildTwiceWeeklyDemoTestPaper(nowMs),
    [demoSchedule.editionKey]
  );
  const demoConsistency = useMemo(
    () => loadDemoPracticeConsistency(userStorageKey, nowMs),
    [userStorageKey, customTestAttempts, demoSchedule.editionKey, nowMs]
  );
  const currentDemoAttempt = customTestAttempts[demoPaper.id];
  const resolvedDemoTopic = demoSchedule.studyTopic;

  const unlockedBadgeCount = badges.filter((b) => b.unlocked).length;

  return (
    <div className="xl:h-full flex flex-col gap-3 animate-smooth-in">
      {/* TOP 3 STAT CARDS */}
      <StatCardsRow
        stats={topStats}
        onCardClick={(tab) => onNavigateTab(tab)}
      />

      {/* GRAND TEST PASS & GOLD COINS STATUS BAR */}
      {(onOpenPlans || onOpenWallet) && (
        <section
          aria-label="Subscription Pass and Gold Coins"
          data-testid="dashboard-pass-banner"
          className="bg-white rounded-2xl px-4 py-3 border border-slate-200/90 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                hasActivePass
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-amber-50 border-amber-200 text-amber-700'
              }`}
            >
              {hasActivePass ? <Crown className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                {hasActivePass
                  ? `${activeSub?.planName} · Active`
                  : latestSub?.status === 'exhausted'
                  ? `${latestSub.planName} Exhausted (0 remaining)`
                  : 'No Active Grand Test Plan (View-Only Mode)'}
              </div>
              <div className="text-[11px] text-slate-500 tabular-nums truncate">
                {hasActivePass
                  ? `Used ${activeSub?.used}/${activeSub?.total} · Remaining ${activeSub?.remaining} · Monthly Referrals ${quotaAnalysis.monthlyReferralsUsed}/${quotaAnalysis.monthlyReferralsCap}`
                  : 'Buy a ₹15 (1 test), ₹100 (10 tests), or ₹150 (20 tests) pass — full quota carries over past month-end'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {onOpenWallet && (
              <button
                type="button"
                onClick={onOpenWallet}
                className="min-h-[38px] px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer tabular-nums transition-colors"
              >
                <Coins className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>{walletState?.coinBalance ?? 0} Coins</span>
              </button>
            )}
            {onOpenPlans && (
              <button
                type="button"
                onClick={onOpenPlans}
                className="btn-nexus min-h-[38px] px-4 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>{hasActivePass ? 'Upgrade / Top Up' : 'Buy Plan'}</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            )}
          </div>
        </section>
      )}

      {/* CLEAN 2-COLUMN DESKTOP BENTO GRID */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 xl:flex-1 xl:min-h-0 items-stretch">
        {/* LEFT COLUMN: TWICE-WEEKLY FREE CBT DEMO TEST & DAILY CONSISTENCY */}
        <div className="xl:col-span-6 flex flex-col xl:min-h-0">
          <motion.section
            aria-label="Twice-weekly free CBT demo test"
            data-testid="twice-weekly-demo-card"
            initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: shouldReduceMotion ? 0 : 0.06 }}
            className="relative overflow-hidden rounded-2xl p-4 sm:p-6 bg-white border border-slate-200/90 shadow-xs flex flex-col justify-between gap-4 xl:flex-1"
          >
            {/* Interactive Spectral Particle Network Accent inside Featured Demo Card */}
            <NeuralNexusCanvas
              className="absolute inset-0 w-full h-full pointer-events-none opacity-60"
              densityFactor={0.42}
              connectDistance={120}
              mouseDistance={160}
              speed={0.35}
              maxLineOpacity={0.18}
              interactiveMouse={true}
            />

            <div className="relative z-10 flex items-start justify-between gap-3">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                  <span className="text-emerald-700">Free Demo · No Plan Required</span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span className="text-[#6d28d9]">{demoSchedule.editionBadge}</span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span className="text-slate-600">Changes Twice Weekly</span>
                </div>

                <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight leading-snug text-balance">
                  Twice-Weekly CBT Demo Test
                </h2>

                <div className="text-xs sm:text-sm font-medium text-slate-600">
                  Practice Focus:{' '}
                  <span className="font-semibold text-[#6d28d9]">
                    {resolvedDemoTopic.topic}
                  </span>{' '}
                  <span className="text-xs text-slate-500">({resolvedDemoTopic.subject})</span>
                </div>
              </div>
            </div>

            {/* Key Exam Metrics */}
            <div className="relative z-10 grid grid-cols-3 gap-2.5 sm:gap-3">
              <div className="rounded-xl bg-slate-50/90 border border-slate-200/80 px-3 py-2.5">
                <div className="text-[10px] font-semibold uppercase text-slate-500">
                  CBT Format
                </div>
                <div className="font-display text-sm sm:text-base font-bold text-slate-900 tabular-nums mt-0.5">
                  30 MCQs
                </div>
              </div>
              <div className="rounded-xl bg-slate-50/90 border border-slate-200/80 px-3 py-2.5">
                <div className="text-[10px] font-semibold uppercase text-slate-500">
                  Timer
                </div>
                <div className="font-display text-sm sm:text-base font-bold text-slate-900 tabular-nums mt-0.5">
                  5 Mins (10s/Q)
                </div>
              </div>
              <div className="rounded-xl bg-slate-50/90 border border-slate-200/80 px-3 py-2.5">
                <div className="text-[10px] font-semibold uppercase text-slate-500">
                  Access / Score
                </div>
                <div className="font-display text-sm sm:text-base font-bold text-emerald-700 tabular-nums mt-0.5">
                  Free · +1/-0.25
                </div>
              </div>
            </div>

            {/* Daily Ranking Consistency Tracker */}
            <div
              data-testid="daily-ranking-consistency-panel"
              className="relative z-10 rounded-xl bg-slate-50/95 border border-slate-200/90 p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <TrendingUp className="w-4 h-4 text-[#0891b2] shrink-0" />
                  <span>Daily Ranking Consistency</span>
                </div>
                <span
                  className={`text-[11px] font-bold tabular-nums ${
                    demoConsistency.attemptedTodayIST ? 'text-emerald-700' : 'text-[#6d28d9]'
                  }`}
                >
                  {demoConsistency.attemptedTodayIST
                    ? 'Ranked Today (IST)'
                    : 'Attempt Today for Daily Rank'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="rounded-lg bg-white border border-slate-200/80 px-2.5 py-2">
                  <div className="text-[10px] font-semibold uppercase text-slate-500">
                    Daily Streak
                  </div>
                  <div className="font-display text-sm font-extrabold text-slate-900 tabular-nums mt-0.5 flex items-center gap-1">
                    <Flame className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span>{demoConsistency.consecutiveDailyStreak}d</span>
                  </div>
                </div>
                <div className="rounded-lg bg-white border border-slate-200/80 px-2.5 py-2">
                  <div className="text-[10px] font-semibold uppercase text-slate-500">
                    Demo Rank
                  </div>
                  <div className="font-display text-sm font-extrabold text-[#6d28d9] tabular-nums mt-0.5">
                    {demoConsistency.demoCohortRank
                      ? `#${demoConsistency.demoCohortRank}/120`
                      : '-- / 120'}
                  </div>
                </div>
                <div className="rounded-lg bg-white border border-slate-200/80 px-2.5 py-2">
                  <div className="text-[10px] font-semibold uppercase text-slate-500">
                    Percentile
                  </div>
                  <div className="font-display text-sm font-extrabold text-slate-900 tabular-nums mt-0.5">
                    {demoConsistency.demoPercentile !== null
                      ? `${demoConsistency.demoPercentile}%`
                      : '--'}
                  </div>
                </div>
                <div className="rounded-lg bg-white border border-slate-200/80 px-2.5 py-2">
                  <div className="text-[10px] font-semibold uppercase text-slate-500">
                    Consistency
                  </div>
                  <div className="font-display text-sm font-extrabold text-emerald-700 tabular-nums mt-0.5">
                    {demoConsistency.consistencyScore}/100
                  </div>
                </div>
              </div>
            </div>

            {/* Refresh Countdown + Actions */}
            <div className="relative z-10 flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-slate-100">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 tabular-nums">
                <Clock className="w-4 h-4 text-[#0891b2] shrink-0" />
                <span>
                  Rotates {demoSchedule.nextRefreshLabel} ({demoSchedule.daysUntilRefresh}d) · Camera On
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setShowCheatDeck(true)}
                  className="flex-1 sm:flex-initial justify-center text-center px-3.5 min-h-[40px] py-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span className="min-[400px]:hidden">Formulas</span>
                  <span className="hidden min-[400px]:inline">Topic Formulas</span>
                </button>

                {currentDemoAttempt && onViewCustomResult && (
                  <button
                    type="button"
                    onClick={() => onViewCustomResult(demoPaper)}
                    className="flex-1 sm:flex-initial justify-center text-center px-3.5 min-h-[40px] py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-all cursor-pointer whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>View Result</span>
                  </button>
                )}

                <button
                  type="button"
                  data-testid="start-free-demo-btn"
                  onClick={() => onStartExam(demoPaper)}
                  className="btn-nexus flex-1 sm:flex-initial justify-center text-center px-4 min-h-[40px] py-2 text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-4 h-4 fill-current shrink-0" />
                  <span>{currentDemoAttempt ? 'Practice Again (Free)' : 'Start Free Demo Test'}</span>
                </button>
              </div>
            </div>
          </motion.section>
        </div>

        {/* RIGHT COLUMN: PLAN TEST ALLOWANCE ANALYZER + ACHIEVEMENT BADGES */}
        <div className="xl:col-span-6 flex flex-col gap-3 xl:min-h-0">
          {/* 1. PLAN TEST QUOTA & MONTHLY REFERRAL ANALYZER */}
          <motion.section
            aria-label="Plan test allowance and monthly referral analyzer"
            data-testid="plan-quota-analyzer-card"
            initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: shouldReduceMotion ? 0 : 0.1 }}
            className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 shadow-xs space-y-3 xl:flex-1 flex flex-col justify-between"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 truncate">
                  Plan Test Allowance &amp; Quota Analyzer
                </h2>
                <p className="text-xs font-normal text-slate-500 truncate">
                  {quotaAnalysis.statusHeadline}
                </p>
              </div>
              {onOpenPlans && (
                <button
                  type="button"
                  onClick={onOpenPlans}
                  className="text-xs font-semibold text-[#6d28d9] hover:underline cursor-pointer whitespace-nowrap min-h-[36px] px-2"
                >
                  {hasActivePass ? 'Manage Plan' : 'Choose Pass'}
                </button>
              )}
            </div>

            {/* Quota Metrics Row */}
            <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2">
                <div className="text-[10px] font-semibold uppercase text-slate-500">Allowed</div>
                <div className="font-display text-base sm:text-lg font-extrabold text-slate-900 tabular-nums">
                  {quotaAnalysis.allowedTests} {quotaAnalysis.allowedTests === 1 ? 'Test' : 'Tests'}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2">
                <div className="text-[10px] font-semibold uppercase text-slate-500">Written</div>
                <div className="font-display text-base sm:text-lg font-extrabold text-[#6d28d9] tabular-nums">
                  {quotaAnalysis.usedTests}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2">
                <div className="text-[10px] font-semibold uppercase text-slate-500">Remaining</div>
                <div
                  className={`font-display text-base sm:text-lg font-extrabold tabular-nums ${
                    quotaAnalysis.isLowRemaining
                      ? 'text-amber-600'
                      : quotaAnalysis.hasActivePlan
                      ? 'text-emerald-700'
                      : 'text-slate-500'
                  }`}
                >
                  {quotaAnalysis.remainingTests}
                </div>
              </div>
            </div>

            {/* Utilization Bar & Carry-over Note */}
            <div className="space-y-1.5">
              <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    quotaAnalysis.isLowRemaining
                      ? 'bg-amber-500'
                      : 'bg-linear-to-r from-[#6d28d9] to-[#0891b2]'
                  }`}
                  style={{ width: `${quotaAnalysis.utilizationPercent}%` }}
                />
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1 min-w-0 truncate">
                  <Calendar className="w-3.5 h-3.5 text-[#0891b2] shrink-0" />
                  <span className="truncate">
                    Mid-month buys keep all {quotaAnalysis.allowedTests || 20} paid{' '}
                    {(quotaAnalysis.allowedTests || 20) === 1 ? 'test' : 'tests'} valid past month-end
                  </span>
                </span>
                <span className="font-mono font-bold text-slate-800 shrink-0 tabular-nums">
                  Ref {quotaAnalysis.monthlyReferralsUsed}/{quotaAnalysis.monthlyReferralsCap} ({quotaAnalysis.monthlyReferralMonthKey})
                </span>
              </div>
            </div>

            {/* Pre-Expiry Alert Before Last 2 Tests End */}
            {quotaAnalysis.isLowRemaining && (
              <div
                data-testid="low-tests-dashboard-alert"
                className="rounded-xl bg-amber-50 border border-amber-300 px-3.5 py-2.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-amber-950 truncate">
                      Only {quotaAnalysis.remainingTests} test{quotaAnalysis.remainingTests === 1 ? '' : 's'} remaining on your pass!
                    </div>
                    <div className="text-[11px] text-amber-800 truncate">
                      Renew before your last {quotaAnalysis.remainingTests}{' '}
                      {quotaAnalysis.remainingTests === 1 ? 'test finishes.' : 'tests finish.'}
                    </div>
                  </div>
                </div>
                {onOpenPlans && (
                  <button
                    type="button"
                    onClick={onOpenPlans}
                    className="btn-nexus px-3 py-1.5 min-h-[34px] text-[11px] font-bold shrink-0 cursor-pointer"
                  >
                    Renew Pass
                  </button>
                )}
              </div>
            )}
          </motion.section>

          {/* 2. ACHIEVEMENT BADGES */}
          <motion.section
            aria-label="Achievement badges"
            initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: shouldReduceMotion ? 0 : 0.14 }}
            className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 shadow-xs space-y-2.5 shrink-0"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#6d28d9]" />
                <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
                  Achievement Badges
                </h2>
                <span className="text-xs font-medium text-slate-500 tabular-nums">
                  ({unlockedBadgeCount}/{badges.length})
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('achievements')}
                className="text-xs font-semibold text-[#6d28d9] hover:underline cursor-pointer whitespace-nowrap min-h-[36px] px-2"
              >
                View all
              </button>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {badges.map((badge) => {
                const Icon = BADGE_ICONS[badge.iconKey];
                return (
                  <motion.div
                    key={badge.id}
                    whileHover={shouldReduceMotion ? undefined : { scale: 1.04 }}
                    title={`${badge.title}: ${badge.description} (${badge.progressText})`}
                    className={`flex flex-col items-center text-center p-1 rounded-xl transition-opacity ${
                      badge.unlocked ? 'opacity-100' : 'opacity-65'
                    }`}
                  >
                    <div
                      className={`relative w-10 h-10 rounded-full flex items-center justify-center border ${
                        badge.unlocked
                          ? 'bg-linear-to-br from-violet-50 to-cyan-50 border-violet-200 text-[#6d28d9]'
                          : 'bg-slate-100 border-slate-200 text-slate-400'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      {!badge.unlocked && (
                        <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-white border border-slate-200 text-slate-500 flex items-center justify-center">
                          <Lock className="w-2 h-2" />
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] sm:text-[11px] font-semibold text-slate-700 mt-1 leading-tight line-clamp-2 whitespace-normal break-words w-full">
                      {badge.title}
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </motion.section>
        </div>
      </div>

      {/* TOPIC FORMULAS & CHEAT CODES MODAL */}
      {showCheatDeck && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Today's Topic Formulas and Cheat Codes"
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs p-3 sm:p-6 flex items-center justify-center"
          onClick={() => setShowCheatDeck(false)}
        >
          <div
            className="w-full max-w-3xl max-h-[88dvh] overflow-y-auto bg-white rounded-2xl p-4 sm:p-6 border border-slate-200 shadow-2xl space-y-3 animate-modal-pop"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base sm:text-lg font-bold text-slate-900">
                  Demo Topic Formulas &amp; Cheat Codes
                </h3>
                <p className="text-xs text-slate-500">
                  {resolvedDemoTopic.subject} · {resolvedDemoTopic.topic}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCheatDeck(false)}
                aria-label="Close formulas dialog"
                className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center hover:bg-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <TopicFormulaSlideDeck
              todayTopic={resolvedDemoTopic}
              testTitle={demoPaper.title}
              eyebrowLabel={`${demoSchedule.editionBadge} · Formulas & Cheat Codes`}
              badgeNote={resolvedDemoTopic.subject}
            />
          </div>
        </div>
      )}
    </div>
  );
};
