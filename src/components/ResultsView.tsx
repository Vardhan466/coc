import React, { useMemo, useState } from 'react';
import {
  Attempt,
  LeaderboardTimeframe,
  SkillTier,
  TestPaper,
  UserProfile,
} from '../types';
import type { DailyExamScheduleConfig } from '../types/aiSystem';
import { getTranslation } from '../utils/i18n';
import { INDIAN_STATES_AND_DISTRICTS } from '../utils/scoring';
import {
  assignAttemptSkillTier,
  doesStateMatch,
  filterLeaderboardByScope,
  normalizeLocationLabel,
  type RankScope,
  SKILL_TIERS_ORDER,
} from '../utils/gamification';
import {
  Award,
  Building2,
  CheckCircle2,
  Globe2,
  HelpCircle,
  Lock,
  MapPin,
  RotateCcw,
  Search,
  Share2,
  Trophy,
  XCircle,
} from 'lucide-react';
import { ShareResultsModal } from './ShareResultsModal';
import type { GrandTestAttemptSummary } from '../utils/grandTestEngine';

interface ResultsViewProps {
  test: TestPaper;
  user: UserProfile;
  userAttempt?: Attempt;
  attemptedTests?: Attempt[];
  walletAttempts?: GrandTestAttemptSummary[];
  leaderboardAttempts: Attempt[];
  scheduleConfig?: DailyExamScheduleConfig;
  onNavigateToDailyTest?: () => void;
}

export const ResultsView: React.FC<ResultsViewProps> = ({
  test,
  user,
  userAttempt,
  leaderboardAttempts,
  scheduleConfig,
}) => {
  const lang = user.language === 'te' ? 'te' : 'en';
  const t = getTranslation(user.language);

  const [rankScope, setRankScope] = useState<RankScope>('india');
  const [timeframe, setTimeframe] = useState<LeaderboardTimeframe>('today');
  const [selectedTier, setSelectedTier] = useState<SkillTier | 'all'>('all');
  const [selectedState, setSelectedState] = useState<string>('all');
  const [selectedDistrict, setSelectedDistrict] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isShareModalOpen, setIsShareModalOpen] = useState<boolean>(false);

  const leaderboardVisibility = scheduleConfig?.leaderboardVisibility || 'public';
  const currentAttempt = userAttempt;

  // All states in India merged with any cohort states present in attempts
  const allStateOptions = useMemo(() => {
    const countByState = new Map<string, number>();
    for (const att of leaderboardAttempts) {
      if (att.studentState) {
        const key = att.studentState.trim();
        countByState.set(key, (countByState.get(key) || 0) + 1);
      }
    }
    const merged = Array.from(
      new Set([...Object.keys(INDIAN_STATES_AND_DISTRICTS), ...Array.from(countByState.keys())])
    );
    // Prioritize states that have candidates in the cohort, then alphabetically
    return merged
      .sort((a, b) => {
        const ca = countByState.get(a) || 0;
        const cb = countByState.get(b) || 0;
        if (cb !== ca) return cb - ca;
        return a.localeCompare(b);
      })
      .map((stateName) => ({
        name: stateName,
        count: countByState.get(stateName) || 0,
      }));
  }, [leaderboardAttempts]);

  // Districts for the active state (or all cohort cities), deduplicated cleanly
  const districtOptions = useMemo(() => {
    const targetState =
      selectedState !== 'all'
        ? selectedState
        : user.address?.state || allStateOptions[0]?.name || 'Andhra Pradesh';

    const cohortMatches = leaderboardAttempts.filter((a) => doesStateMatch(a.studentState, targetState));
    const countByNormDistrict = new Map<string, { label: string; count: number }>();

    for (const att of cohortMatches) {
      if (!att.studentCity) continue;
      const norm = normalizeLocationLabel(att.studentCity);
      const existing = countByNormDistrict.get(norm);
      if (existing) {
        existing.count += 1;
      } else {
        countByNormDistrict.set(norm, { label: att.studentCity.trim(), count: 1 });
      }
    }

    const officialDistricts = INDIAN_STATES_AND_DISTRICTS[targetState] || [];
    for (const dist of officialDistricts) {
      const norm = normalizeLocationLabel(dist);
      if (!countByNormDistrict.has(norm)) {
        countByNormDistrict.set(norm, { label: dist, count: 0 });
      }
    }

    return Array.from(countByNormDistrict.values()).sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.label.localeCompare(b.label);
    });
  }, [leaderboardAttempts, selectedState, user.address?.state, allStateOptions]);

  const handleSelectScope = (nextScope: RankScope) => {
    setRankScope(nextScope);
    if (nextScope === 'india') {
      setSelectedState('all');
      setSelectedDistrict('all');
      return;
    }

    const preferredState =
      selectedState !== 'all'
        ? selectedState
        : currentAttempt?.studentState ||
          user.address?.state ||
          allStateOptions.find((s) => s.count > 0)?.name ||
          allStateOptions[0]?.name ||
          'Andhra Pradesh';

    setSelectedState(preferredState);

    if (nextScope === 'state') {
      setSelectedDistrict('all');
      return;
    }

    // District-wide: resolve user's city/district or first district in that state with candidates
    const cohortInState = leaderboardAttempts.filter((a) =>
      doesStateMatch(a.studentState, preferredState)
    );
    const preferredDistrictRaw = currentAttempt?.studentCity || user.address?.district;
    const normPreferred = normalizeLocationLabel(preferredDistrictRaw);
    const matchingCohortCity = cohortInState.find(
      (a) => normalizeLocationLabel(a.studentCity) === normPreferred
    )?.studentCity;

    const firstDistrictInState =
      matchingCohortCity ||
      preferredDistrictRaw ||
      cohortInState.find((a) => Boolean(a.studentCity))?.studentCity ||
      INDIAN_STATES_AND_DISTRICTS[preferredState]?.[0] ||
      'all';

    setSelectedDistrict(firstDistrictInState);
  };

  const handleChangeState = (nextState: string) => {
    setSelectedState(nextState);
    if (rankScope === 'district') {
      const cohortInState = leaderboardAttempts.filter((a) =>
        doesStateMatch(a.studentState, nextState)
      );
      const firstDistrict =
        cohortInState.find((a) => Boolean(a.studentCity))?.studentCity ||
        INDIAN_STATES_AND_DISTRICTS[nextState]?.[0] ||
        'all';
      setSelectedDistrict(firstDistrict);
    } else {
      setSelectedDistrict('all');
    }
  };

  const scopedResult = useMemo(() => {
    return filterLeaderboardByScope(leaderboardAttempts, {
      scope: rankScope,
      selectedState,
      selectedDistrict,
      selectedTier,
      timeframe,
      searchQuery,
      userStudentId: user.studentId,
    });
  }, [
    leaderboardAttempts,
    rankScope,
    selectedState,
    selectedDistrict,
    selectedTier,
    timeframe,
    searchQuery,
    user.studentId,
  ]);

  const visibleRows = useMemo(() => {
    if (leaderboardVisibility === 'top_only') {
      const topIds = new Set(scopedResult.top3.map((a) => a.studentId));
      return scopedResult.ranked.filter(
        (a) => topIds.has(a.studentId) || a.studentId === user.studentId
      );
    }
    return scopedResult.ranked;
  }, [leaderboardVisibility, scopedResult, user.studentId]);

  const hasActiveResettableFilter =
    rankScope !== 'india' ||
    timeframe !== 'today' ||
    selectedTier !== 'all' ||
    searchQuery.trim() !== '';

  const handleResetFilters = () => {
    setRankScope('india');
    setTimeframe('today');
    setSelectedTier('all');
    setSelectedState('all');
    setSelectedDistrict('all');
    setSearchQuery('');
  };

  const activeScopeTitle =
    rankScope === 'india'
      ? 'All-India Rankings'
      : rankScope === 'state'
      ? `${selectedState === 'all' ? 'State' : selectedState} Rankings`
      : `${selectedDistrict === 'all' ? 'District' : selectedDistrict} Rankings`;

  const activeScopeRankLabel =
    rankScope === 'india'
      ? 'All-India Rank'
      : rankScope === 'state'
      ? `${selectedState} Rank`
      : `${selectedDistrict} Rank`;

  const timeframeLabel =
    timeframe === 'today'
      ? "Today's 7 PM"
      : timeframe === 'weekly'
      ? 'Weekly'
      : timeframe === 'monthly'
      ? 'Monthly'
      : 'All-Time';

  const totalQuestionsCount = test.questions?.length || 30;
  const userScopedRank = scopedResult.userEntry?.scopedRank ?? null;

  return (
    <div
      data-testid="ranks-page-root"
      className="max-w-4xl mx-auto px-0 sm:px-4 py-1.5 sm:py-5 space-y-3 sm:space-y-4 animate-smooth-in"
    >
      {/* 1. Student Rank Summary Card */}
      {currentAttempt ? (
        <div className="coc-grad-hero coc-clay-card border border-white/75 dark:border-slate-700/80 rounded-[20px] sm:rounded-[26px] p-3 sm:p-5 text-[#17324D] dark:text-slate-100 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#17324D]/10 dark:border-slate-700/80 pb-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl coc-clay-tile text-[#17324D] dark:text-slate-100 flex items-center justify-center shrink-0">
                <Trophy className="w-4 h-4 sm:w-5 sm:h-5 text-[#F5A623]" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-extrabold tracking-tight text-[#17324D] dark:text-white truncate">
                  Student Rankings
                </h2>
                <p className="text-[11px] sm:text-xs text-[#758398] dark:text-slate-300 font-mono truncate">
                  {user.studentId} · {user.fullName} ({currentAttempt.studentCity || user.address?.district || 'Guntur'}, {currentAttempt.studentState || user.address?.state})
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
              <div
                data-testid="user-active-scope-rank-badge"
                className="coc-grad-mint border border-white/75 dark:border-emerald-800 text-[#17324D] dark:text-emerald-300 px-3 py-1.5 rounded-xl text-xs font-extrabold tabular-nums flex items-center gap-1.5 shadow-2xs"
              >
                <MapPin className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                <span>
                  {userScopedRank
                    ? `${activeScopeRankLabel}: #${userScopedRank} of ${scopedResult.totalInScope}`
                    : `All-India #${currentAttempt.rank ?? 1}`}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setIsShareModalOpen(true)}
                className="btn-nexus font-bold min-h-[36px] px-3.5 py-1.5 text-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ml-auto sm:ml-0"
              >
                <Share2 className="w-3.5 h-3.5 shrink-0" />
                <span>Share Rank</span>
              </button>
            </div>
          </div>

          {/* 4 Compact Rank Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
            <div className="coc-grad-yellow coc-clay-card border border-white/75 dark:border-amber-800/60 rounded-xl sm:rounded-2xl p-2.5 sm:p-3 text-center min-w-0">
              <div className="text-[10px] sm:text-[11px] text-[#253448]/75 dark:text-slate-300 font-bold uppercase tracking-wider truncate">
                {activeScopeRankLabel}
              </div>
              <div className="text-xl sm:text-2xl font-extrabold text-[#17324D] dark:text-amber-300 mt-0.5 tabular-nums">
                {userScopedRank ? `#${userScopedRank}` : '—'}
              </div>
              <div className="text-[10px] text-[#253448]/75 dark:text-slate-300 truncate">
                {userScopedRank ? `out of ${scopedResult.totalInScope}` : 'Outside filter region'}
              </div>
            </div>

            <div className="coc-grad-blue coc-clay-card border border-white/75 dark:border-slate-700/80 rounded-xl sm:rounded-2xl p-2.5 sm:p-3 text-center min-w-0">
              <div className="text-[10px] sm:text-[11px] text-[#253448]/75 dark:text-slate-300 font-bold uppercase tracking-wider">
                {t.finalScore}
              </div>
              <div className="text-xl sm:text-2xl font-extrabold text-[#17324D] dark:text-white mt-0.5 tabular-nums">
                {currentAttempt.score.toFixed(2)}
              </div>
              <div className="text-[10px] text-[#253448]/75 dark:text-slate-300">
                out of {totalQuestionsCount}.0
              </div>
            </div>

            <div className="coc-grad-purple coc-clay-card border border-white/75 dark:border-indigo-800/60 rounded-xl sm:rounded-2xl p-2.5 sm:p-3 text-center min-w-0">
              <div className="text-[10px] sm:text-[11px] text-[#253448]/75 dark:text-slate-300 font-bold uppercase tracking-wider">
                {t.percentile}
              </div>
              <div className="text-xl sm:text-2xl font-extrabold text-[#17324D] dark:text-purple-300 mt-0.5 tabular-nums">
                {(currentAttempt.percentile ?? 0).toFixed(1)}%
              </div>
              <div className="text-[10px] text-[#253448]/75 dark:text-slate-300">
                All-India #{currentAttempt.rank ?? 1}
              </div>
            </div>

            <div className="coc-grad-mint coc-clay-card border border-white/75 dark:border-emerald-800/60 rounded-xl sm:rounded-2xl p-2.5 sm:p-3 text-center min-w-0">
              <div className="text-[10px] sm:text-[11px] text-[#253448]/75 dark:text-slate-300 font-bold uppercase tracking-wider">
                {t.accuracy}
              </div>
              <div className="text-xl sm:text-2xl font-extrabold text-[#17324D] dark:text-emerald-300 mt-0.5 tabular-nums">
                {Math.round(
                  (currentAttempt.correctCount /
                    Math.max(1, currentAttempt.correctCount + currentAttempt.incorrectCount)) *
                    100
                )}
                %
              </div>
              <div className="text-[10px] text-[#253448]/75 dark:text-slate-300">
                {currentAttempt.correctCount}R · {currentAttempt.incorrectCount}W · {currentAttempt.timeTakenSeconds ?? 0}s
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* 2. Leaderboard Scope Filter & Student Merit Standings */}
      {leaderboardVisibility === 'hidden_from_students' ? (
        <div className="bg-white/95 dark:bg-slate-900/95 border border-white/80 dark:border-slate-800 rounded-[20px] sm:rounded-[26px] p-4 sm:p-6 coc-clay-card text-center space-y-2">
          <Lock className="w-6 h-6 text-[#3978B9] dark:text-slate-400 mx-auto" />
          <h3 className="font-extrabold text-[#17324D] dark:text-white text-sm">
            Personal Rankcard Only Mode Active
          </h3>
          <p className="text-xs text-[#758398] dark:text-slate-400 max-w-lg mx-auto leading-relaxed">
            Administrators have configured this cycle&apos;s leaderboard visibility to personal rankcard only.
          </p>
        </div>
      ) : (
        <div className="bg-white/95 dark:bg-slate-900/95 border border-white/80 dark:border-slate-800 rounded-[20px] sm:rounded-[26px] p-3 sm:p-5 coc-clay-card space-y-3 sm:space-y-4">
          {/* Header + India / State / District Scope Tabs */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-[#17324D]/10 dark:border-slate-800 pb-3">
            <div className="min-w-0">
              <h3 className="font-extrabold text-[#17324D] dark:text-white text-sm flex items-center gap-2">
                <Globe2 className="w-4 h-4 text-[#3978B9] shrink-0" />
                <span className="truncate">{activeScopeTitle}</span>
              </h3>
              <p className="text-[11px] text-[#758398] dark:text-slate-400 mt-0.5">
                Check your rank India-wide, State-wide, or District-wide · {scopedResult.totalInScope} ranked
              </p>
            </div>

            {hasActiveResettableFilter && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="self-start sm:self-auto flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Scope</span>
              </button>
            )}
          </div>

          {/* Primary Scope Selector: India-wide | State-wide | District-wide */}
          <div
            role="tablist"
            aria-label="Rank Scope Filter"
            className="grid grid-cols-3 gap-1 p-1 rounded-2xl coc-clay-tile"
          >
            {(
              [
                { id: 'india', shortLabel: 'India', fullLabel: 'India-wide', icon: Globe2 },
                { id: 'state', shortLabel: 'State', fullLabel: 'State-wide', icon: Building2 },
                { id: 'district', shortLabel: 'District', fullLabel: 'District-wide', icon: MapPin },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = rankScope === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  data-testid={`rank-scope-${tab.id}`}
                  aria-selected={active}
                  onClick={() => handleSelectScope(tab.id)}
                  className={`min-h-[36px] px-1.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1 sm:gap-1.5 ${
                    active
                      ? 'bg-linear-to-r from-[#6d28d9] to-[#0891b2] text-white shadow-xs'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0 hidden min-[350px]:inline" />
                  <span className="sm:hidden">{tab.shortLabel}</span>
                  <span className="hidden sm:inline">{tab.fullLabel}</span>
                </button>
              );
            })}
          </div>

          {/* Dynamic State / District Selectors & Search */}
          <div
            className={`grid gap-2 ${
              rankScope === 'india'
                ? 'grid-cols-1'
                : rankScope === 'state'
                ? 'grid-cols-1 sm:grid-cols-2'
                : 'grid-cols-1 sm:grid-cols-3'
            }`}
          >
            {(rankScope === 'state' || rankScope === 'district') && (
              <div className="flex items-center gap-1.5 min-w-0 min-h-[40px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5">
                <Building2 className="w-3.5 h-3.5 text-[#3978B9] shrink-0" />
                <select
                  aria-label="Select State"
                  data-testid="rank-state-select"
                  value={selectedState}
                  onChange={(e) => handleChangeState(e.target.value)}
                  className="w-full min-w-0 truncate text-xs font-semibold bg-transparent py-1.5 focus:outline-none text-slate-800 dark:text-slate-100"
                >
                  {allStateOptions.map((st) => (
                    <option key={st.name} value={st.name} className="dark:bg-slate-900">
                      {st.name} {st.count > 0 ? `(${st.count})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {rankScope === 'district' && (
              <div className="flex items-center gap-1.5 min-w-0 min-h-[40px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5">
                <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <select
                  aria-label="Select District"
                  data-testid="rank-district-select"
                  value={selectedDistrict}
                  onChange={(e) => setSelectedDistrict(e.target.value)}
                  className="w-full min-w-0 truncate text-xs font-semibold bg-transparent py-1.5 focus:outline-none text-slate-800 dark:text-slate-100"
                >
                  <option value="all" className="dark:bg-slate-900">
                    All Districts in {selectedState}
                  </option>
                  {districtOptions.map((d) => (
                    <option key={d.label} value={d.label} className="dark:bg-slate-900">
                      {d.label} {d.count > 0 ? `(${d.count})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="relative min-w-0">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                aria-label="Search student name or ID"
                placeholder={t.searchPlaceholder}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full min-w-0 min-h-[40px] pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-1 focus:ring-[#17324D] dark:focus:ring-emerald-500"
              />
            </div>
          </div>

          {/* Timeframe & Skill Tier Controls */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
            <div
              role="tablist"
              aria-label="Leaderboard Timeframe"
              className="flex flex-wrap items-center gap-1 p-1 rounded-2xl coc-clay-tile max-w-full"
            >
              {(
                [
                  { id: 'today', label: "Today's 7 PM" },
                  { id: 'weekly', label: 'Weekly' },
                  { id: 'monthly', label: 'Monthly' },
                  { id: 'all_time', label: 'All-Time' },
                ] as const
              ).map((tf) => {
                const active = timeframe === tf.id;
                return (
                  <button
                    key={tf.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setTimeframe(tf.id)}
                    className={`px-2 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tf.label}
                  </button>
                );
              })}
            </div>

            <div
              role="tablist"
              aria-label="Skill Tier Bracket"
              className="flex flex-wrap items-center gap-1.5 max-w-full"
            >
              <button
                type="button"
                role="tab"
                aria-selected={selectedTier === 'all'}
                onClick={() => setSelectedTier('all')}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                  selectedTier === 'all'
                    ? 'bg-linear-to-r from-[#6d28d9] to-[#0891b2] text-white shadow-xs'
                    : 'bg-slate-50 border border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                All Tiers
              </button>
              {SKILL_TIERS_ORDER.map((tier) => {
                const active = selectedTier === tier;
                return (
                  <button
                    key={tier}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedTier(tier)}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#F5A623] text-[#17324D] shadow-xs'
                        : 'coc-clay-tile text-[#253448] dark:text-slate-200'
                    }`}
                  >
                    {tier}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Scoped Top 3 Podium */}
          {scopedResult.top3.length > 0 && (
            <div className="space-y-2 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-extrabold text-[#17324D] dark:text-white text-xs sm:text-sm flex items-center gap-1.5">
                  <Award className="w-4 h-4 text-[#F5A623] shrink-0" />
                  <span>
                    Top {scopedResult.top3.length} · {activeScopeTitle} ({timeframeLabel})
                  </span>
                </h4>
              </div>

              <div
                data-testid="ranks-top3-podium"
                className={`grid gap-2 sm:gap-3 ${
                  scopedResult.top3.length === 1
                    ? 'grid-cols-1 max-w-sm'
                    : 'grid-cols-1 min-[420px]:grid-cols-3'
                }`}
              >
                {scopedResult.top3.map((podium, index) => {
                  const tier = assignAttemptSkillTier(podium);
                  const podiumGrad =
                    index === 0 ? 'coc-grad-yellow' : index === 1 ? 'coc-grad-blue' : 'coc-grad-pink';
                  const podiumAccent =
                    index === 0
                      ? 'text-amber-700 dark:text-amber-300'
                      : index === 1
                      ? 'text-[#3978B9] dark:text-sky-300'
                      : 'text-rose-700 dark:text-pink-300';

                  return (
                    <div
                      key={podium.id || podium.studentId}
                      className={`p-2.5 sm:p-3.5 rounded-xl sm:rounded-2xl border border-white/75 dark:border-slate-700/80 ${podiumGrad} coc-clay-card flex flex-col justify-between min-w-0`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-mono font-extrabold ${podiumAccent}`}
                          >
                            <Award className="w-3.5 h-3.5 shrink-0" />
                            <span>#{podium.scopedRank}</span>
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg coc-clay-tile text-[#17324D] dark:text-slate-200 truncate">
                            {tier}
                          </span>
                        </div>
                        <div className="font-extrabold text-[#17324D] dark:text-white text-xs sm:text-sm truncate">
                          {podium.studentName}
                        </div>
                        <div className="text-[10px] sm:text-[11px] font-mono text-[#253448]/75 dark:text-slate-300 truncate">
                          {podium.studentCity ? `${podium.studentCity}, ` : ''}
                          {podium.studentState}
                        </div>
                      </div>

                      <div className="mt-2 pt-1.5 border-t border-[#17324D]/10 dark:border-slate-700/80 flex items-center justify-between gap-2 text-xs">
                        <span className="font-extrabold text-[#17324D] dark:text-white tabular-nums">
                          {podium.score.toFixed(2)} pts
                        </span>
                        <span className="text-[#253448]/75 dark:text-slate-300 font-mono text-[11px]">
                          All-India #{podium.allIndiaRank}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 4. Mobile Compact Rank List (< sm) */}
          <div className="sm:hidden space-y-2" data-testid="ranks-mobile-list">
            {visibleRows.length === 0 ? (
              <div className="p-5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2">
                <p>No students found in {activeScopeTitle} yet.</p>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="px-3 py-1.5 rounded-lg bg-[#17324D] text-white font-bold text-xs cursor-pointer"
                >
                  View All-India Ranks
                </button>
              </div>
            ) : (
              visibleRows.map((att) => {
                const isCurrentUser = att.studentId === user.studentId;
                const tierLabel = assignAttemptSkillTier(att);
                return (
                  <div
                    key={att.id || att.studentId}
                    className={`p-2.5 rounded-xl border transition-colors ${
                      isCurrentUser
                        ? 'bg-amber-50/80 dark:bg-amber-950/35 border-amber-300 dark:border-amber-700'
                        : 'bg-slate-50/70 dark:bg-slate-800/50 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`font-mono font-extrabold text-xs px-2 py-0.5 rounded-lg shrink-0 ${
                            att.scopedRank <= 3
                              ? 'bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-300'
                              : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          #{att.scopedRank}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-xs text-slate-900 dark:text-white truncate">
                              {att.studentName}
                            </span>
                            {isCurrentUser && (
                              <span className="bg-slate-900 dark:bg-emerald-600 text-white text-[9px] px-1.5 py-0.5 rounded uppercase font-bold">
                                {t.youBadge}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                            {att.studentCity ? `${att.studentCity}, ` : ''}
                            {att.studentState} · {tierLabel}
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-xs font-extrabold text-slate-900 dark:text-white tabular-nums">
                          {att.score.toFixed(2)} pts
                        </div>
                        <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                          AIR #{att.allIndiaRank}
                        </div>
                      </div>
                    </div>

                    <div className="mt-1.5 pt-1.5 border-t border-slate-200/70 dark:border-slate-700/60 flex items-center justify-between text-[10px] text-slate-600 dark:text-slate-300">
                      <span className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-0.5 text-emerald-700 dark:text-emerald-400 font-semibold">
                          <CheckCircle2 className="w-3 h-3" /> {att.correctCount}
                        </span>
                        <span className="inline-flex items-center gap-0.5 text-rose-700 dark:text-rose-400 font-semibold">
                          <XCircle className="w-3 h-3" /> {att.incorrectCount}
                        </span>
                        <span className="inline-flex items-center gap-0.5 text-slate-500">
                          <HelpCircle className="w-3 h-3" /> {att.unattemptedCount}
                        </span>
                      </span>
                      <span className="font-mono">{att.timeTakenSeconds ?? 0}s</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* 5. Desktop Ranked Student Table (>= sm) */}
          <div className="hidden sm:block overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400 font-semibold uppercase text-[10px] tracking-wider border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 px-3">{rankScope === 'india' ? 'Rank' : 'Local Rank'}</th>
                  <th className="py-2.5 px-3">All-India</th>
                  <th className="py-2.5 px-3">{t.studentHeader}</th>
                  <th className="py-2.5 px-3">District &amp; State</th>
                  <th className="py-2.5 px-3 text-center">{t.scoreHeader}</th>
                  <th className="py-2.5 px-3 text-center">{t.correctHeader}</th>
                  <th className="py-2.5 px-3 text-center">{t.wrongHeader}</th>
                  <th className="py-2.5 px-3 text-right">{t.timeHeader}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {visibleRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-500 dark:text-slate-400 text-xs">
                      No students found in {activeScopeTitle} yet.
                      <button
                        type="button"
                        onClick={handleResetFilters}
                        className="block mx-auto mt-2 text-slate-900 dark:text-emerald-400 font-semibold hover:underline cursor-pointer"
                      >
                        Reset to All-India Rankings
                      </button>
                    </td>
                  </tr>
                ) : (
                  visibleRows.map((att) => {
                    const isCurrentUser = att.studentId === user.studentId;
                    const tierLabel = assignAttemptSkillTier(att);

                    return (
                      <tr
                        key={att.id || att.studentId}
                        className={`hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors ${
                          isCurrentUser ? 'bg-amber-50/70 dark:bg-amber-950/35 font-semibold' : ''
                        }`}
                      >
                        <td className="py-2.5 px-3">
                          <span
                            className={`font-mono font-bold text-xs ${
                              att.scopedRank <= 3
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-slate-900 dark:text-slate-200'
                            }`}
                          >
                            #{att.scopedRank}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-500 dark:text-slate-400 text-[11px]">
                          #{att.allIndiaRank}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-slate-900 dark:text-white">{att.studentName}</span>
                            {isCurrentUser && (
                              <span className="bg-slate-900 dark:bg-emerald-600 text-white text-[9px] px-1.5 py-0.5 rounded uppercase font-bold">
                                {t.youBadge}
                              </span>
                            )}
                            <span className="text-[10px] font-semibold text-indigo-700 dark:text-indigo-300">
                              · {tierLabel}
                            </span>
                          </div>
                          <div className="text-[10px] font-mono text-slate-400 dark:text-slate-500 mt-0.5">
                            {att.studentId}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                          <div className="flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                            <span>
                              {att.studentCity ? `${att.studentCity}, ` : ''}
                              {att.studentState}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-center font-bold text-slate-900 dark:text-white tabular-nums">
                          {att.score.toFixed(2)}
                        </td>
                        <td className="py-2.5 px-3 text-center text-emerald-700 dark:text-emerald-400 font-medium tabular-nums">
                          {att.correctCount}
                        </td>
                        <td className="py-2.5 px-3 text-center text-rose-700 dark:text-rose-400 font-medium tabular-nums">
                          {att.incorrectCount}
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          {att.timeTakenSeconds ?? 0}s
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Share Results Modal */}
      {currentAttempt && (
        <ShareResultsModal
          isOpen={isShareModalOpen}
          onClose={() => setIsShareModalOpen(false)}
          attempt={currentAttempt}
          user={user}
          test={test}
          localizedRank={userScopedRank}
          localizedCohortSize={scopedResult.totalInScope}
        />
      )}
    </div>
  );
};
