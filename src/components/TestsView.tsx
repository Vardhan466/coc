import React, { useState, useEffect } from 'react';
import { Attempt, TestPaper, UserProfile } from '../types';
import { getTranslation } from '../utils/i18n';
import {
  getISTNowParts,
  parseHHMMToSeconds,
  isDailyExamWindowLive,
  isCustomTestWindowActiveIST,
  formatCountdownHMS,
} from '../utils/istTime';
import type { DailyExamScheduleConfig, StudyPlanDay } from '../types/aiSystem';
import { resolveCurrentStudyDay, shiftIsoDate } from '../utils/syllabus100Weeks';
import {
  filterVisibleAdminScheduledTests,
  isAdminAuthorizedForScheduledTests,
} from '../utils/scheduledTestsPolicy';
import {
  Clock,
  AlertCircle,
  CheckCircle2,
  Calendar,
  ShieldCheck,
  FileText,
  FileKey,
  Users,
  Timer,
  Play,
  Award,
  Zap,
  Check,
  Sparkles,
  BookOpen,
  Trash2,
  Lock,
  Unlock,
  Coins,
  Crown,
} from 'lucide-react';
import type { UserWalletState } from '../utils/subscriptionStore';
import {
  analyzeSubscriptionPlanQuota,
  isWeekdayMonToFri,
} from '../utils/grandTestEngine';

function formatHHMMTo12h(hhmm: string): string {
  const [rawH, rawM] = hhmm.split(':').map(Number);
  const h = Number.isFinite(rawH) ? rawH : 19;
  const m = Number.isFinite(rawM) ? rawM : 0;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

interface TestsViewProps {
  testPapers: TestPaper[];
  user: UserProfile;
  userAttempt?: Attempt;
  customTestAttempts?: Record<string, Attempt>;
  currentSimulatedTime?: string;
  scheduleConfig?: DailyExamScheduleConfig;
  todayStudyTopic?: StudyPlanDay | null;
  nextDayStudyTopic?: StudyPlanDay | null;
  walletState?: UserWalletState;
  onOpenPlans?: () => void;
  onOpenWallet?: () => void;
  onStartExam: (test: TestPaper) => void;
  onNavigateToProfile: () => void;
  onNavigateToResults?: () => void;
  onViewCustomResult?: (test: TestPaper) => void;
  onDeleteCustomTest?: (testId: string) => void;
}

export const TestsView: React.FC<TestsViewProps> = ({
  testPapers,
  user,
  userAttempt,
  customTestAttempts = {},
  scheduleConfig,
  todayStudyTopic,
  nextDayStudyTopic,
  walletState,
  onOpenPlans,
  onOpenWallet,
  onStartExam,
  onNavigateToProfile,
  onNavigateToResults,
  onViewCustomResult,
  onDeleteCustomTest,
}) => {
  const lang = user.language === 'te' ? 'te' : 'en';
  const t = getTranslation(user.language);
  // Live wall-clock ticker (updates every second, anchored strictly to IST)
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const activeSub = walletState?.activeSubscription || null;
  const latestSub = activeSub || walletState?.subscriptions?.[0] || null;
  const hasActivePass = Boolean(activeSub && activeSub.remaining > 0 && activeSub.status === 'active');
  const planQuota = analyzeSubscriptionPlanQuota(walletState, nowMs);
  const todayTest = testPapers.find((p) => !p.isCustomScheduled) || testPapers[0];
  const customScheduledTests = filterVisibleAdminScheduledTests(testPapers);
  const canDeleteScheduledTests = isAdminAuthorizedForScheduledTests(user);

  const todayQuestionCount = todayTest.questions?.length || todayTest.totalQuestions || 30;
  const todayQuestionDuration = todayTest.questionDurationSeconds || 10;
  const todayDurationSeconds =
    todayTest.totalDurationSeconds || todayQuestionCount * todayQuestionDuration;
  const todayDurationMins = Math.max(1, Math.round(todayDurationSeconds / 60));

  const [pendingDeleteCustomId, setPendingDeleteCustomId] = useState<string | null>(null);
  const [topicDeckTab, setTopicDeckTab] = useState<'today' | 'tomorrow' | null>(null);

  const cleanTestTitle = (title: string) =>
    (title || '').replace(/ · Week \d+ Day \d+/gi, '').replace(/Week \d+ · Day \d+ · /gi, '');

  const istNow = getISTNowParts(nowMs);
  const effectiveTodayTopic =
    todayStudyTopic ||
    resolveCurrentStudyDay(scheduleConfig?.cohortStartDate || '2026-10-01', nowMs);
  const effectiveNextDayTopic =
    nextDayStudyTopic ||
    resolveCurrentStudyDay(
      scheduleConfig?.cohortStartDate || '2026-10-01',
      nowMs,
      {},
      shiftIsoDate(istNow.isoDate, 1)
    );

  const currentSecondsOfDay = istNow.secondsSinceMidnight;

  const windowStartStr = scheduleConfig?.examStartTime || todayTest.windowStart || '19:00';
  const windowEndStr = scheduleConfig?.examEndTime || todayTest.windowEnd || '19:15';
  const answerKeyReleaseStr = scheduleConfig?.answerKeyReleaseTime || todayTest.answerKeyReleaseTime || '20:00';

  const windowStartDisplay = formatHHMMTo12h(windowStartStr);
  const windowEndDisplay = formatHHMMTo12h(windowEndStr);
  const answerKeyReleaseDisplay = formatHHMMTo12h(answerKeyReleaseStr);

  const windowStartSeconds = parseHHMMToSeconds(windowStartStr);
  const windowEndSeconds = parseHHMMToSeconds(windowEndStr);
  const preExamStartSeconds = Math.max(0, windowStartSeconds - 3600);
  const lobbyStartDisplay = formatHHMMTo12h(
    `${String(Math.floor(preExamStartSeconds / 3600)).padStart(2, '0')}:${String(
      Math.floor((preExamStartSeconds % 3600) / 60)
    ).padStart(2, '0')}`
  );

  const isMonToFriToday = isWeekdayMonToFri(istNow.isoDate);
  const isRealBefore7PM = currentSecondsOfDay < windowStartSeconds;
  const isRealBetween7And715 = isDailyExamWindowLive(windowStartStr, windowEndStr, nowMs);
  const isRealAfter715 = currentSecondsOfDay >= windowEndSeconds;

  // Has the student completed today's official test attempt?
  const hasCompletedToday = Boolean(userAttempt && userAttempt.testId === todayTest.id);

  // Strict IST Pre-Exam Lobby (60 min prior to scheduled start time, Mon-Fri only)
  const isPreExamWindowActive =
    isMonToFriToday &&
    currentSecondsOfDay >= preExamStartSeconds &&
    currentSecondsOfDay < windowStartSeconds &&
    !hasCompletedToday;

  // Effective window state (Mon-Fri enforced)
  const isLiveWindow = isMonToFriToday && isRealBetween7And715 && !hasCompletedToday;
  const isBefore7PM = isMonToFriToday && isRealBefore7PM && !hasCompletedToday;
  const isPastWindow = isMonToFriToday && (hasCompletedToday || isRealAfter715);

  // Countdown to TODAY scheduled exam start IST
  const secondsToToday7PM = Math.max(0, windowStartSeconds - currentSecondsOfDay);
  const today7Hours = Math.floor(secondsToToday7PM / 3600);
  const today7Mins = Math.floor((secondsToToday7PM % 3600) / 60);
  const today7Secs = secondsToToday7PM % 60;

  // Countdown to scheduled end IST (Window closing)
  const secondsToWindowClose = Math.max(0, windowEndSeconds - currentSecondsOfDay);
  const windowCloseMins = Math.floor(secondsToWindowClose / 60);
  const windowCloseSecs = secondsToWindowClose % 60;

  // Countdown to NEXT DATE scheduled start IST
  const secondsToNextDate7PM =
    currentSecondsOfDay < windowStartSeconds
      ? windowStartSeconds - currentSecondsOfDay
      : 86400 - currentSecondsOfDay + windowStartSeconds;
  const next7Hours = Math.floor(secondsToNextDate7PM / 3600);
  const next7Mins = Math.floor((secondsToNextDate7PM % 3600) / 60);
  const next7Secs = secondsToNextDate7PM % 60;

  return (
    <div className="max-w-4xl mx-auto px-0 sm:px-4 py-1.5 sm:py-5 space-y-3 sm:space-y-5 animate-smooth-in">
      {/* Subscription Pass & Mon-Fri Schedule Status Panel */}
      {(onOpenPlans || onOpenWallet) && (
        <section
          aria-label={lang === 'te' ? 'సబ్‌స్క్రిప్షన్ పాస్ వివరాలు' : 'Subscription Pass Details'}
          data-testid="tests-subscription-card"
          className="bg-white/95 dark:bg-slate-900/95 border border-white/80 dark:border-slate-800 rounded-[20px] sm:rounded-[26px] p-3.5 sm:p-5 coc-clay-card space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  hasActivePass
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                    : 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                }`}
              >
                {hasActivePass ? <Crown className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm sm:text-base font-extrabold text-[#17324D] dark:text-white">
                    {hasActivePass
                      ? activeSub?.planName
                      : latestSub?.status === 'exhausted'
                      ? `${latestSub.planName} (${lang === 'te' ? 'ముగిసింది' : 'Exhausted'})`
                      : lang === 'te'
                      ? 'యాక్టివ్ ప్లాన్ లేదు (చూడటానికి మాత్రమే)'
                      : 'No Active Plan (View-Only Access)'}
                  </h2>
                  <span
                    data-testid="tests-pass-status-label"
                    className={`text-[11px] font-extrabold uppercase ${
                      hasActivePass
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    ·{' '}
                    {hasActivePass
                      ? lang === 'te'
                        ? 'అన్‌లాక్ చేయబడింది'
                        : 'Unlocked'
                      : lang === 'te'
                      ? 'లాక్ చేయబడింది'
                      : 'Locked'}
                  </span>
                </div>
                <p className="text-xs text-[#758398] dark:text-slate-400 mt-0.5 tabular-nums">
                  {hasActivePass
                    ? `${lang === 'te' ? 'మొత్తం' : 'Allowed'}: ${planQuota.allowedTests} · ${lang === 'te' ? 'వాడినవి' : 'Written'}: ${planQuota.usedTests} · ${lang === 'te' ? 'మిగిలినవి' : 'Remaining'}: ${planQuota.remainingTests}${
                        activeSub?.expiresAt
                          ? ` · ${lang === 'te' ? 'గడువు' : 'Expires'}: ${new Date(activeSub.expiresAt).toLocaleDateString()}`
                          : ''
                      }`
                    : lang === 'te'
                    ? 'గ్రాండ్ టెస్ట్‌లు సోమ–శుక్ర మాత్రమే (నెలకు 20). మధ్యలో కొన్నా పూర్తి టెస్ట్ కోటా వర్తిస్తుంది.'
                    : 'Grand Tests run Mon–Fri only (20/month). Buying mid-month still grants your full test quota.'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {onOpenWallet && (
                <button
                  type="button"
                  onClick={onOpenWallet}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 dark:bg-amber-950/70 border border-amber-300 dark:border-amber-700/60 text-amber-900 dark:text-amber-200 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer tabular-nums"
                >
                  <Coins className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    {walletState?.coinBalance ?? 0} {lang === 'te' ? 'కాయిన్లు' : 'Gold Coins'}
                  </span>
                </button>
              )}
              {onOpenPlans && (
                <button
                  type="button"
                  data-testid="tests-buy-upgrade-btn"
                  onClick={onOpenPlans}
                  className="btn-nexus min-h-[40px] px-4 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>
                    {hasActivePass
                      ? lang === 'te'
                        ? 'ప్లాన్ అప్‌గ్రేడ్ చేయండి'
                        : 'Upgrade Plan'
                      : lang === 'te'
                      ? 'ప్లాన్ కొనండి (₹15 నుండి)'
                      : 'Buy Plan (From ₹15)'}
                  </span>
                </button>
              )}
            </div>
          </div>

          {hasActivePass && (
            <div
              data-testid="tests-quota-analyzer"
              className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-slate-700 tabular-nums">
                <span>
                  Plan Allowance Analyzer: {planQuota.usedTests}/{planQuota.allowedTests} tests written ({planQuota.remainingTests} remaining)
                </span>
                <span className="text-[#6d28d9]">
                  Referrals ({planQuota.monthlyReferralMonthKey}): {planQuota.monthlyReferralsUsed}/{planQuota.monthlyReferralsCap} · Resets monthly
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    planQuota.isLowRemaining
                      ? 'bg-linear-to-r from-amber-500 to-rose-500'
                      : 'bg-linear-to-r from-[#6d28d9] to-[#0891b2]'
                  }`}
                  style={{ width: `${Math.min(100, Math.max(6, planQuota.utilizationPercent))}%` }}
                />
              </div>
              <div className="text-[11px] text-slate-500 font-medium">
                Mid-month buys keep all {planQuota.allowedTests} paid{' '}
                {planQuota.allowedTests === 1 ? 'test' : 'tests'} active past month-end until completed.
              </div>
              {planQuota.isLowRemaining && (
                <div
                  role="alert"
                  data-testid="tests-low-remaining-alert"
                  className="rounded-lg bg-amber-50 border border-amber-300 px-3 py-2 text-xs font-bold text-amber-900 flex flex-wrap items-center justify-between gap-2"
                >
                  <span className="flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      Only {planQuota.remainingTests} {planQuota.remainingTests === 1 ? 'test' : 'tests'} left in your {planQuota.planName}. Renew early to keep writing uninterrupted.
                    </span>
                  </span>
                  {onOpenPlans && (
                    <button
                      type="button"
                      onClick={onOpenPlans}
                      className="text-xs font-extrabold text-[#6d28d9] hover:underline cursor-pointer"
                    >
                      Renew Pass
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {!isMonToFriToday && (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 px-3 py-2 text-xs font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                {lang === 'te'
                  ? 'ఈరోజు వారాంతం (శని/ఆదివారం). గ్రాండ్ టెస్ట్‌లు సోమవారం నుండి శుక్రవారం వరకు మాత్రమే నిర్వహించబడతాయి.'
                  : 'Weekend Holiday: Grand Tests run strictly Monday–Friday (20 tests/month).'}
              </span>
            </div>
          )}
        </section>
      )}

      {/* Profile Incomplete Notice */}
      {!user.profileComplete && (
        <div className="coc-grad-yellow coc-clay-card border border-white/75 dark:border-amber-800/70 rounded-[20px] sm:rounded-[24px] p-3 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 sm:gap-3 text-xs text-[#17324D] dark:text-amber-100">
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="font-extrabold text-[#17324D] dark:text-amber-200 text-sm">
                Profile Verification Required
              </div>
              <p className="text-[#253448]/85 dark:text-amber-300 mt-0.5 leading-relaxed">
                To prevent fraudulent duplicate entries, all-India 7 PM exams require a verified state and district.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onNavigateToProfile}
            className="w-full sm:w-auto justify-center bg-[#17324D] hover:bg-[#23486d] dark:bg-[#3978B9] dark:hover:bg-sky-500 text-white font-bold px-4 py-2 rounded-xl text-xs shrink-0 coc-clay-lift cursor-pointer whitespace-nowrap shadow-sm"
          >
            Complete Profile
          </button>
        </div>
      )}

      {/* 6:00 PM – 7:00 PM Pre-Exam Preparation Banner with Live Countdown & Browser Notification */}
      {isPreExamWindowActive && (
        <section
          aria-label={`Pre-Exam Lobby (${lobbyStartDisplay} to ${windowStartDisplay} IST)`}
          data-testid="pre-exam-lobby-banner"
          className="relative overflow-hidden rounded-[22px] sm:rounded-[26px] bg-white border border-violet-200/80 shadow-md"
        >
          <div className="nexus-spectrum-bar" aria-hidden="true" />
          {/* Subtle architectural gradient atmosphere */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-linear-to-br from-violet-50/90 via-white to-cyan-50/85"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-20 -right-16 w-64 h-64 rounded-full bg-violet-400/15 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-20 -left-16 w-56 h-56 rounded-full bg-cyan-400/15 blur-3xl"
          />

          <div className="relative p-4 sm:p-6 space-y-4">
            {/* Banner Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200/80 pb-3.5 sm:pb-4">
              <div className="flex items-start sm:items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-linear-to-br from-[#6d28d9] to-[#0891b2] text-white flex items-center justify-center shadow-sm shrink-0">
                  <Clock className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="inline-flex items-center gap-1.5 text-[10px] sm:text-[11px] font-extrabold tracking-wider uppercase text-[#6d28d9]">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    <span>
                      Pre-Exam Lobby ({lobbyStartDisplay} – {windowStartDisplay} IST)
                    </span>
                  </div>
                  <h2 className="font-display text-sm sm:text-lg font-extrabold text-slate-900 tracking-tight mt-0.5">
                    High-Stakes {windowStartDisplay} IST Exam Starts Soon — Prepare Your Setup!
                  </h2>
                </div>
              </div>

              {/* Countdown Badge to start */}
              <div className="flex items-center gap-2.5 bg-linear-to-br from-[#6d28d9] to-[#0891b2] text-white px-3.5 py-2 sm:px-4 sm:py-2.5 rounded-xl self-start sm:self-auto shadow-md shrink-0">
                <Timer className="w-4 h-4 text-cyan-200 shrink-0" />
                <div className="text-xs">
                  <div className="text-[10px] uppercase font-bold text-white/80 tracking-wider">
                    Countdown to {windowStartDisplay}
                  </div>
                  <div className="font-mono text-sm sm:text-lg font-extrabold text-white tabular-nums">
                    {today7Hours > 0 ? `${today7Hours}h ` : ''}
                    {String(today7Mins).padStart(2, '0')}m {String(today7Secs).padStart(2, '0')}s
                  </div>
                </div>
              </div>
            </div>

            {/* Readiness Summary */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 sm:gap-3">
              <div className="bg-white/90 border border-slate-200/90 rounded-xl sm:rounded-2xl p-3 text-xs space-y-1 shadow-2xs">
                <div className="text-slate-600 font-bold flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Verified Candidate</span>
                </div>
                <div className="font-mono text-slate-900 font-extrabold truncate">
                  {user.studentId}
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  {user.fullName} · {user.address.state}
                </div>
              </div>

              <div className="bg-white/90 border border-slate-200/90 rounded-xl sm:rounded-2xl p-3 text-xs space-y-1 shadow-2xs">
                <div className="text-slate-600 font-bold flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-[#6d28d9] shrink-0" />
                  <span>High-Speed Format</span>
                </div>
                <div className="text-slate-900 font-extrabold">
                  {todayQuestionCount} Questions in {todayDurationSeconds} Seconds
                </div>
                <div className="text-[11px] text-[#0891b2] font-semibold">
                  {todayQuestionDuration}s/Q limit · Strict forward flow
                </div>
              </div>

              <div className="bg-white/90 border border-slate-200/90 rounded-xl sm:rounded-2xl p-3 text-xs space-y-1 shadow-2xs">
                <div className="text-slate-600 font-bold flex items-center gap-1.5">
                  <Award className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span>Marking Strategy</span>
                </div>
                <div className="text-slate-900 font-extrabold">
                  +1 Correct · -0.25 Negative
                </div>
                <div className="text-[11px] text-slate-500">
                  0 for skipped · No negative guesswork
                </div>
              </div>
            </div>

            {/* Lobby Status Footer */}
            <div className="rounded-xl bg-white/80 border border-slate-200/80 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-700 font-medium">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  Stay on this tab — the official &ldquo;Write Exam&rdquo; button activates automatically at {windowStartDisplay} IST.
                </span>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Primary Card: Today's Daily Official Test */}
      <div className="coc-grad-hero coc-clay-card border border-white/75 dark:border-slate-700/80 rounded-[20px] sm:rounded-[28px] p-3 sm:p-7 space-y-3 sm:space-y-5 text-[#17324D] dark:text-slate-100 transition-colors">
        {/* Header Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 border-b border-[#17324D]/10 dark:border-slate-700/80 pb-2.5 sm:pb-4">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
            <span className="font-mono text-xs font-extrabold text-[#17324D] dark:text-slate-100 coc-clay-tile px-2.5 sm:px-3 py-1 rounded-xl">
              {todayTest.testCode}
            </span>
            <span className="text-xs text-[#253448]/75 dark:text-slate-300 font-semibold">
              · {t.todaysOfficialTest}
            </span>
          </div>

          {/* Status Indicator */}
          <div className="text-xs font-semibold flex items-center gap-2">
            {hasCompletedToday ? (
              <span className="text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-3 py-1 rounded-md flex items-center gap-1.5 font-bold">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Today's Exam Completed</span>
              </span>
            ) : isLiveWindow ? (
              <span className="text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-3 py-1 rounded-md flex items-center gap-1.5 font-bold">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>ENTRY WINDOW LIVE ({windowStartDisplay} – {windowEndDisplay})</span>
              </span>
            ) : isBefore7PM ? (
              <span className="text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-3 py-1 rounded-md flex items-center gap-1.5 border border-slate-200 dark:border-slate-700">
                <Clock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                <span>Lobby · Entry Opens at {windowStartDisplay} IST</span>
              </span>
            ) : (
              <span className="text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-1 rounded-md flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                <span>Today's Window Closed ({windowEndDisplay} IST)</span>
              </span>
            )}
          </div>
        </div>

        {/* Title & Description */}
        <div>
          <h2 className="text-lg sm:text-2xl font-extrabold text-[#17324D] dark:text-white tracking-tight">
            {cleanTestTitle(todayTest.title)}
          </h2>
          <p className="text-[#253448]/80 dark:text-slate-300 text-xs sm:text-sm mt-1 leading-relaxed">
            {todayTest.description?.replace(/100-Week Plan Focus:/gi, 'Daily Exam Focus:')}
          </p>
        </div>

        {/* Timing Guarantee Callout */}
        <div className="coc-clay-tile rounded-xl sm:rounded-2xl p-2.5 sm:p-3.5 flex items-center gap-2 sm:gap-2.5 text-xs text-[#253448] dark:text-slate-200">
          <Timer className="w-4 h-4 text-[#3978B9] dark:text-sky-400 shrink-0" />
          <span className="font-medium">{t.fullDurationGuaranteed}</span>
        </div>

        {/* Daily Exam Topic Slide Deck: Automatically shifts to Tomorrow's AI-Selected Topic after test completion / results */}
        {(() => {
          const showNextDayByDefault = isPastWindow || hasCompletedToday;
          const activeDeckTab: 'today' | 'tomorrow' =
            topicDeckTab ?? (showNextDayByDefault ? 'tomorrow' : 'today');
          const showingTomorrow = activeDeckTab === 'tomorrow';
          const activeTopicForDeck = showingTomorrow ? effectiveNextDayTopic : effectiveTodayTopic;

          return (
            <div className="space-y-2 sm:space-y-2.5">
              {showNextDayByDefault && (
                <div
                  data-testid="next-day-topic-banner"
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-2.5 coc-grad-mint coc-clay-card border border-white/75 dark:border-emerald-800/70 rounded-[18px] sm:rounded-[22px] px-3 py-2.5 sm:px-4 sm:py-3.5"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Sparkles className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-900 dark:text-emerald-300">
                        AI Selected Next-Day Exam Topic (Non-Repeating Daily Pool)
                      </div>
                      <div className="text-xs sm:text-sm font-extrabold text-[#17324D] dark:text-white truncate">
                        Tomorrow&apos;s Test: {effectiveNextDayTopic.topic} · {effectiveNextDayTopic.subject}
                      </div>
                    </div>
                  </div>

                  <div
                    role="tablist"
                    aria-label="Exam Topic Formula Deck View"
                    className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl coc-clay-tile max-w-full self-start sm:self-center"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={showingTomorrow}
                      onClick={() => setTopicDeckTab('tomorrow')}
                      className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        showingTomorrow
                          ? 'bg-[#17324D] dark:bg-[#3978B9] text-white shadow-xs'
                          : 'text-[#253448] dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800'
                      }`}
                    >
                      Tomorrow&apos;s Prep
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={!showingTomorrow}
                      onClick={() => setTopicDeckTab('today')}
                      className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        !showingTomorrow
                          ? 'bg-[#17324D] dark:bg-[#3978B9] text-white shadow-xs'
                          : 'text-[#253448] dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800'
                      }`}
                    >
                      Today&apos;s Review
                    </button>
                  </div>
                </div>
              )}

              <div className="nexus-card rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-slate-900 flex items-center gap-1.5">
                    <BookOpen className="w-4 h-4 text-[#6d28d9]" />
                    <span>Daily Examination Schedule &amp; Topics</span>
                  </div>
                  <span className="text-[11px] font-bold text-emerald-700">
                    Active Routine
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3.5 sm:p-4 rounded-xl bg-slate-50 space-y-1.5 border border-slate-200">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#6d28d9]">
                      Today&apos;s Exam Topic
                    </div>
                    <div className="font-display text-sm font-extrabold text-slate-900">
                      {effectiveTodayTopic.topic}
                    </div>
                    <div className="text-xs text-slate-500 font-medium">
                      {effectiveTodayTopic.subject} · 7:00 PM – 7:15 PM IST
                    </div>
                  </div>

                  <div className="p-3.5 sm:p-4 rounded-xl bg-emerald-50/50 space-y-1.5 border border-emerald-200">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-800">
                      Tomorrow&apos;s Exam Topic (AI Next-Day)
                    </div>
                    <div className="font-display text-sm font-extrabold text-slate-900">
                      {effectiveNextDayTopic.topic}
                    </div>
                    <div className="text-xs text-emerald-800/80 font-medium">
                      {effectiveNextDayTopic.subject} · Unlocks Tomorrow 7:00 PM
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

        {/* ACTION AREA: STRICT 7:00-7:15 PM WRITE EXAM VS COUNTDOWN TIMER */}
        <div className="pt-2">
          {/* CASE 1: INSIDE THE 7:00 - 7:15 PM WINDOW (AND NOT YET ATTEMPTED) */}
          {isLiveWindow && (
            <div className="space-y-3">
              <div className="coc-grad-mint coc-clay-card border border-white/75 dark:border-emerald-800 rounded-[22px] p-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-2xl bg-emerald-600 text-white flex items-center justify-center font-bold shadow-xs">
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  </div>
                  <div>
                    <div className="font-extrabold text-[#17324D] dark:text-emerald-200 text-sm">
                      Official Entry Window is Live Now
                    </div>
                    <div className="text-[#253448]/85 dark:text-emerald-300">
                      Window closes in <span className="font-mono font-bold text-[#17324D] dark:text-white">{String(windowCloseMins).padStart(2, '0')}:{String(windowCloseSecs).padStart(2, '0')}</span> IST. Launch to write your exam!
                    </div>
                  </div>
                </div>

                <div className="font-mono text-sm font-extrabold text-[#17324D] dark:text-emerald-200 coc-clay-tile px-3.5 py-1.5 rounded-xl">
                  {String(windowCloseMins).padStart(2, '0')}:{String(windowCloseSecs).padStart(2, '0')} remaining
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                {hasActivePass ? (
                  <button
                    type="button"
                    onClick={() => onStartExam(todayTest)}
                    disabled={!user.profileComplete}
                    className={`flex-1 py-3 sm:py-3.5 px-4 sm:px-6 rounded-2xl font-extrabold text-sm sm:text-base transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer text-center ${
                      !user.profileComplete
                        ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                        : 'bg-emerald-600 hover:bg-emerald-700 text-white coc-clay-lift'
                    }`}
                  >
                    <Play className="w-4 h-4 sm:w-5 sm:h-5 fill-current shrink-0" />
                    <span>Write Exam Now ({todayQuestionCount}Q · {todayDurationSeconds}s)</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpenPlans?.()}
                    className="flex-1 py-3 sm:py-3.5 px-4 sm:px-6 rounded-2xl font-extrabold text-sm sm:text-base transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer text-center bg-amber-600 hover:bg-amber-700 text-white coc-clay-lift"
                  >
                    <Lock className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                    <span>
                      {lang === 'te'
                        ? 'పరీక్ష రాయడానికి సబ్‌స్క్రిప్షన్ ప్లాన్ కొనండి'
                        : 'Locked · Buy Subscription Plan to Attempt'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* CASE 2: BEFORE SCHEDULED START TODAY -> COUNTDOWN TIMER */}
          {isBefore7PM && (
            <div className="coc-clay-tile rounded-[20px] sm:rounded-[24px] p-3 sm:p-5 text-center space-y-2.5 sm:space-y-3">
              <div className="flex items-center justify-center gap-2 text-[#17324D] dark:text-slate-200 font-bold text-xs uppercase tracking-wider">
                <Clock className="w-4 h-4 text-[#3978B9] dark:text-sky-400 shrink-0" />
                <span>Today&apos;s Exam Launches Strictly at {windowStartDisplay} IST</span>
              </div>

              <div className="text-xs text-[#758398] dark:text-slate-400">
                Entry window runs {windowStartDisplay} to {windowEndDisplay} IST. Countdown to entry opening:
              </div>

              {/* Countdown Digits to start */}
              <div className="flex items-center justify-center gap-1.5 sm:gap-3 py-1">
                <div className="bg-white/95 dark:bg-slate-900 border border-white/80 dark:border-slate-700 rounded-xl sm:rounded-2xl px-2 sm:px-4 py-1.5 sm:py-2 min-w-[52px] sm:min-w-[76px] coc-clay-card">
                  <div className="text-lg sm:text-3xl font-black text-[#17324D] dark:text-white font-mono tabular-nums">
                    {String(today7Hours).padStart(2, '0')}
                  </div>
                  <div className="text-[10px] text-[#758398] uppercase font-bold tracking-wider mt-0.5">Hours</div>
                </div>

                <span className="text-base sm:text-xl font-bold text-[#758398] dark:text-slate-500 pb-2">:</span>

                <div className="bg-white/95 dark:bg-slate-900 border border-white/80 dark:border-slate-700 rounded-xl sm:rounded-2xl px-2 sm:px-4 py-1.5 sm:py-2 min-w-[52px] sm:min-w-[76px] coc-clay-card">
                  <div className="text-lg sm:text-3xl font-black text-[#17324D] dark:text-white font-mono tabular-nums">
                    {String(today7Mins).padStart(2, '0')}
                  </div>
                  <div className="text-[10px] text-[#758398] uppercase font-bold tracking-wider mt-0.5">Minutes</div>
                </div>

                <span className="text-base sm:text-xl font-bold text-[#758398] dark:text-slate-500 pb-2">:</span>

                <div className="bg-white/95 dark:bg-slate-900 border border-white/80 dark:border-slate-700 rounded-xl sm:rounded-2xl px-2 sm:px-4 py-1.5 sm:py-2 min-w-[52px] sm:min-w-[76px] coc-clay-card">
                  <div className="text-lg sm:text-3xl font-black text-[#F5A623] dark:text-amber-400 font-mono tabular-nums">
                    {String(today7Secs).padStart(2, '0')}
                  </div>
                  <div className="text-[10px] text-[#758398] uppercase font-bold tracking-wider mt-0.5">Seconds</div>
                </div>
              </div>

              <div className="text-[11px] text-[#758398] dark:text-slate-400">
                The <span className="font-bold text-[#17324D] dark:text-slate-200">Open Exam Lobby</span> button unlocks automatically when the test window opens at {windowStartDisplay} IST.
              </div>

              <div className="pt-1 flex justify-center">
                <button
                  type="button"
                  data-testid="tests-daily-lobby-btn"
                  disabled
                  aria-disabled="true"
                  className="min-h-[42px] px-5 py-2.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-400 text-xs font-bold inline-flex items-center gap-2 cursor-not-allowed"
                >
                  <Lock className="w-4 h-4 shrink-0" />
                  <span>Open Exam Lobby · Available at {windowStartDisplay} IST</span>
                </button>
              </div>
            </div>
          )}

          {/* CASE 3: AFTER WINDOW CLOSES OR EXAM COMPLETED -> COUNTDOWN TO NEXT DATE */}
          {isPastWindow && (
            <div className="coc-clay-tile rounded-[20px] sm:rounded-[24px] p-3 sm:p-5 text-center space-y-2.5 sm:space-y-3">
              <div className="flex items-center justify-center gap-2 text-[#17324D] dark:text-slate-200 font-extrabold text-xs uppercase tracking-wider">
                <Calendar className="w-4 h-4 text-[#3978B9] dark:text-sky-400 shrink-0" />
                <span>Next Official Exam: Tomorrow at {windowStartDisplay} IST</span>
              </div>

              {hasCompletedToday ? (
                <div className="text-xs text-emerald-800 dark:text-emerald-300 font-semibold">
                  You have successfully submitted today's exam! Ranks are calculated against all competitors.
                </div>
              ) : (
                <div className="text-xs text-[#253448]/80 dark:text-slate-400">
                  Today&apos;s {windowStartDisplay} – {windowEndDisplay} entry window has concluded. Prepare for tomorrow&apos;s live test:
                </div>
              )}

              {/* Countdown Digits to Next Date start */}
              <div className="flex items-center justify-center gap-1.5 sm:gap-3 py-1">
                <div className="bg-white/95 dark:bg-slate-900 border border-white/80 dark:border-slate-700 rounded-xl sm:rounded-2xl px-2 sm:px-4 py-1.5 sm:py-2 min-w-[52px] sm:min-w-[76px] coc-clay-card">
                  <div className="text-lg sm:text-3xl font-black text-[#17324D] dark:text-white font-mono tabular-nums">
                    {String(next7Hours).padStart(2, '0')}
                  </div>
                  <div className="text-[10px] text-[#758398] uppercase font-bold tracking-wider mt-0.5">Hours</div>
                </div>

                <span className="text-base sm:text-xl font-bold text-[#758398] dark:text-slate-500 pb-2">:</span>

                <div className="bg-white/95 dark:bg-slate-900 border border-white/80 dark:border-slate-700 rounded-xl sm:rounded-2xl px-2 sm:px-4 py-1.5 sm:py-2 min-w-[52px] sm:min-w-[76px] coc-clay-card">
                  <div className="text-lg sm:text-3xl font-black text-[#17324D] dark:text-white font-mono tabular-nums">
                    {String(next7Mins).padStart(2, '0')}
                  </div>
                  <div className="text-[10px] text-[#758398] uppercase font-bold tracking-wider mt-0.5">Minutes</div>
                </div>

                <span className="text-base sm:text-xl font-bold text-[#758398] dark:text-slate-500 pb-2">:</span>

                <div className="bg-white/95 dark:bg-slate-900 border border-white/80 dark:border-slate-700 rounded-xl sm:rounded-2xl px-2 sm:px-4 py-1.5 sm:py-2 min-w-[52px] sm:min-w-[76px] coc-clay-card">
                  <div className="text-lg sm:text-3xl font-black text-[#3978B9] dark:text-sky-400 font-mono tabular-nums">
                    {String(next7Secs).padStart(2, '0')}
                  </div>
                  <div className="text-[10px] text-[#758398] uppercase font-bold tracking-wider mt-0.5">Seconds</div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2.5 mt-2">
                {hasCompletedToday && onNavigateToResults ? (
                  <button
                    type="button"
                    onClick={onNavigateToResults}
                    className="btn-nexus w-full sm:w-auto max-w-full justify-center text-center inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold cursor-pointer whitespace-normal"
                  >
                    <Award className="w-4 h-4 text-amber-300 shrink-0" />
                    <span>View Today's Rankcard & Leaderboard</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="tests-daily-lobby-btn"
                    disabled
                    aria-disabled="true"
                    className="min-h-[42px] px-5 py-2.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-400 text-xs font-bold inline-flex items-center gap-2 cursor-not-allowed"
                  >
                    <Lock className="w-4 h-4 shrink-0" />
                    <span>Open Exam Lobby · Closed Until {windowStartDisplay} IST</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* CASE 4: WEEKEND HOLIDAY (MON-FRI ONLY) -> LOBBY EXPLICITLY DISABLED */}
          {!isMonToFriToday && !hasCompletedToday && (
            <div className="coc-clay-tile rounded-[20px] sm:rounded-[24px] p-4 sm:p-5 text-center space-y-3">
              <div className="flex items-center justify-center gap-2 text-[#17324D] font-extrabold text-xs uppercase tracking-wider">
                <Calendar className="w-4 h-4 text-[#3978B9] shrink-0" />
                <span>Grand Tests Resume Monday at {windowStartDisplay} IST</span>
              </div>
              <p className="text-xs text-[#758398]">
                Exam lobby stays closed on weekends. Review Today&apos;s and Tomorrow&apos;s syllabus topics above while waiting for the next weekday session.
              </p>
              <button
                type="button"
                data-testid="tests-daily-lobby-btn"
                disabled
                aria-disabled="true"
                className="min-h-[42px] px-5 py-2.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-400 text-xs font-bold inline-flex items-center gap-2 cursor-not-allowed"
              >
                <Lock className="w-4 h-4 shrink-0" />
                <span>Open Exam Lobby · Closed on Weekends</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* SEPARATE SECTION: ADMIN SCHEDULED & ON-DEMAND TESTS (Only visible when admin has scheduled exams) */}
      {customScheduledTests.length > 0 && (
        <div className="space-y-3 sm:space-y-4 pt-1 sm:pt-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#17324D]/10 dark:border-slate-800 pb-2.5 sm:pb-3">
            <div>
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 sm:w-5 sm:h-5 text-[#3978B9] dark:text-sky-400" />
                <h2 className="text-base sm:text-lg font-extrabold text-[#17324D] dark:text-white">
                  Special Scheduled &amp; On-Demand Exams
                </h2>
              </div>
              <p className="text-xs text-[#758398] dark:text-slate-400 mt-0.5">
                Custom timed tests scheduled by administrators at specific times. Results are published on independent scorecards and do not affect the main 7:00 PM All-India Leaderboard.
              </p>
            </div>

            <div className="text-[11px] font-bold text-[#17324D] dark:text-slate-300 coc-clay-tile px-3 py-1 rounded-xl self-start sm:self-auto">
              {customScheduledTests.length} Scheduled {customScheduledTests.length === 1 ? 'Exam' : 'Exams'}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4">
            {customScheduledTests.map((customTest) => {
              const attempt = customTestAttempts[customTest.id];
              const isCompleted = Boolean(attempt);

              // Strict IST window enforcement for custom scheduled tests
              const startTimeStr = customTest.scheduledStartTime || customTest.windowStart || '20:30';
              const customStatus = isCustomTestWindowActiveIST(customTest, nowMs);
              const customCountdown = formatCountdownHMS(customStatus.secondsToStart);
              const customLiveCountdown = formatCountdownHMS(customStatus.secondsToEnd);

              const isBeforeWindow = customStatus.status === 'upcoming';
              const isInsideWindow = customStatus.status === 'live';

              const qCount = customTest.questions?.length || customTest.totalQuestions || 30;
              const durMins = customTest.totalDurationSeconds
                ? Math.max(1, Math.round(customTest.totalDurationSeconds / 60))
                : Math.max(1, Math.round((qCount * (customTest.questionDurationSeconds || 10)) / 60));

              const customTestDate = (customTest.scheduledDate || customTest.date || istNow.isoDate).slice(0, 10);
              const isCustomWeekday = isWeekdayMonToFri(customTestDate);

              return (
                <div
                  key={customTest.id}
                  data-testid={`custom-test-card-${customTest.id}`}
                  className="bg-white/95 dark:bg-slate-900/95 border border-white/80 dark:border-slate-800 rounded-[20px] sm:rounded-[26px] p-3 sm:p-5 coc-clay-card coc-clay-lift space-y-3 sm:space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 px-2 py-0.5 rounded border border-indigo-200 dark:border-indigo-800">
                        {customTest.testCode}
                      </span>
                      <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                        {customTest.category || 'Grand Test'} · {customTestDate}
                      </span>
                      {!isCompleted && !customTest.isSpeedPractice && (
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                            hasActivePass
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          {hasActivePass ? (
                            <>
                              <Unlock className="w-3 h-3" />
                              <span>{lang === 'te' ? 'అన్‌లాక్' : 'Unlocked'}</span>
                            </>
                          ) : (
                            <>
                              <Lock className="w-3 h-3" />
                              <span>{lang === 'te' ? 'ప్లాన్ అవసరం' : 'Plan Required'}</span>
                            </>
                          )}
                        </span>
                      )}
                    </div>

                    <div className="text-xs font-semibold">
                      {isCompleted ? (
                        <span className="text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-2.5 py-1 rounded-md flex items-center gap-1.5 font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span>Exam Completed</span>
                        </span>
                      ) : !isCustomWeekday && !customTest.isSpeedPractice ? (
                        <span className="text-rose-800 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-2.5 py-1 rounded-md flex items-center gap-1.5 font-semibold">
                          <Lock className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                          <span>Mon–Fri Only</span>
                        </span>
                      ) : isInsideWindow ? (
                        <span className="text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-2.5 py-1 rounded-md flex items-center gap-1.5 font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span>WINDOW LIVE ({startTimeStr} IST)</span>
                        </span>
                      ) : isBeforeWindow ? (
                        <span className="text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 px-2.5 py-1 rounded-md flex items-center gap-1.5 font-semibold">
                          <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                          <span>Scheduled for {startTimeStr} IST</span>
                        </span>
                      ) : (
                        <span className="text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2.5 py-1 rounded-md flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                          <span>Window Concluded ({startTimeStr} IST)</span>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        {customTest.title}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 max-w-xl">
                        {customTest.description}
                      </p>
                      <div className="flex items-center gap-3 pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-slate-700 dark:text-slate-300">
                          {qCount} Questions
                        </span>
                        <span>·</span>
                        <span>{durMins} mins</span>
                        <span>·</span>
                        <span className="text-amber-700 dark:text-amber-400 font-medium">{customTest.questionDurationSeconds || 10}s/Question rule</span>
                        <span>·</span>
                        <span className="text-indigo-600 dark:text-indigo-400 font-medium">Isolated Scorecard</span>
                      </div>
                    </div>

                    {/* Action Area */}
                    <div className="w-full sm:w-auto flex flex-wrap items-center gap-2">
                      {isCompleted ? (
                        <button
                          type="button"
                          onClick={() => onViewCustomResult?.(customTest)}
                          className="flex-1 sm:flex-initial justify-center text-center px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer shadow-xs flex items-center gap-1.5 whitespace-normal sm:whitespace-nowrap"
                        >
                          <Award className="w-4 h-4 shrink-0" />
                          <span>View Test Results</span>
                        </button>
                      ) : !hasActivePass && !customTest.isSpeedPractice ? (
                        <button
                          type="button"
                          onClick={() => onOpenPlans?.()}
                          className="flex-1 sm:flex-initial justify-center text-center px-3.5 sm:px-4 py-2.5 rounded-lg text-xs font-bold transition-colors shadow-xs flex items-center gap-2 whitespace-normal sm:whitespace-nowrap bg-amber-600 hover:bg-amber-700 text-white cursor-pointer"
                        >
                          <Lock className="w-4 h-4 shrink-0" />
                          <span>{lang === 'te' ? 'ప్లాన్ కొనండి' : 'Buy Plan to Attempt'}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={!isInsideWindow || (!isCustomWeekday && !customTest.isSpeedPractice)}
                          onClick={() => isInsideWindow && onStartExam(customTest)}
                          className={`flex-1 sm:flex-initial justify-center text-center px-3.5 sm:px-4 py-2.5 rounded-lg text-xs font-bold transition-colors shadow-xs flex items-center gap-2 whitespace-normal sm:whitespace-nowrap ${
                            isInsideWindow && (isCustomWeekday || customTest.isSpeedPractice)
                              ? 'bg-slate-900 hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white cursor-pointer'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-slate-700 cursor-not-allowed'
                          }`}
                        >
                          {isInsideWindow ? (
                            <>
                              <Play className="w-4 h-4 fill-current shrink-0" />
                              <span>Write Exam Now ({customLiveCountdown.formatted} left)</span>
                            </>
                          ) : isBeforeWindow ? (
                            <>
                              <Clock className="w-4 h-4 shrink-0" />
                              <span>Opens {startTimeStr} IST ({customCountdown.formatted})</span>
                            </>
                          ) : (
                            <>
                              <Clock className="w-4 h-4 shrink-0" />
                              <span>Entry Window Closed</span>
                            </>
                          )}
                        </button>
                      )}

                      {/* Admin Delete Action */}
                      {canDeleteScheduledTests && onDeleteCustomTest && (
                        pendingDeleteCustomId === customTest.id ? (
                          <div className="flex items-center gap-1.5 bg-rose-50 dark:bg-rose-950/60 p-1 rounded-lg border border-rose-200 dark:border-rose-800">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteCustomTest(customTest.id);
                                setPendingDeleteCustomId(null);
                              }}
                              className="px-2 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer transition-colors"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDeleteCustomId(null)}
                              className="px-2 py-1 rounded text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-medium cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setPendingDeleteCustomId(customTest.id)}
                            title="Delete this scheduled exam"
                            className="p-2 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg border border-rose-200 dark:border-rose-900/60 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  {/* Isolated Scorecard Guarantee Note */}
                  <div className="bg-slate-50 dark:bg-slate-800/60 rounded-lg p-2.5 text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2 border border-slate-100 dark:border-slate-800">
                    <ShieldCheck className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                    <span>
                      Results for this test are evaluated separately on its dedicated scorecard and do not affect the 7:00 PM All-India Daily Leaderboard.
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Rules and Integrity Details */}
      <div className="bg-white/95 dark:bg-slate-900/95 border border-white/80 dark:border-slate-800 rounded-[20px] sm:rounded-[26px] p-3.5 sm:p-6 coc-clay-card space-y-3 sm:space-y-4">
        <h3 className="font-extrabold text-[#17324D] dark:text-white text-sm flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#3978B9] dark:text-sky-400" />
          <span>{t.antiCheatTitle}</span>
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-3 text-xs">
          <div className="p-2.5 sm:p-3.5 rounded-xl sm:rounded-2xl coc-grad-blue border border-white/75 dark:border-slate-700/80 space-y-1">
            <div className="font-extrabold text-[#17324D] dark:text-white">{t.rule1Title}</div>
            <p className="text-[#253448]/85 dark:text-slate-300 leading-relaxed">{t.rule1Desc}</p>
          </div>
          <div className="p-2.5 sm:p-3.5 rounded-xl sm:rounded-2xl coc-grad-purple border border-white/75 dark:border-slate-700/80 space-y-1">
            <div className="font-extrabold text-[#17324D] dark:text-white">{t.rule2Title}</div>
            <p className="text-[#253448]/85 dark:text-slate-300 leading-relaxed">{t.rule2Desc}</p>
          </div>
          <div className="p-2.5 sm:p-3.5 rounded-xl sm:rounded-2xl coc-grad-yellow border border-white/75 dark:border-slate-700/80 space-y-1">
            <div className="font-extrabold text-[#17324D] dark:text-white">{t.rule3Title}</div>
            <p className="text-[#253448]/85 dark:text-slate-300 leading-relaxed">{t.rule3Desc}</p>
          </div>
        </div>
      </div>
    </div>
  );
};
