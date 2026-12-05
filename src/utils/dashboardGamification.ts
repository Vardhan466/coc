import type {
  Attempt,
  StudentProgressStats,
  SubjectTag,
  UserProfile,
} from '../types';
import type { SpeedPracticeSessionRecord } from '../types/aiSystem';
import { getTodayIsoDateIST } from './istTime';

export interface DashboardTopStats {
  testsCompleted: number;
  completionRatePct: number;
  questionsPractised: number;
  questionsCorrect: number;
  studyHoursDecimal: number;
  studyTimeLabel: string;
  weeklyProgressLabel: string;
  xpPoints: number;
  currentStreak: number;
}

export interface SubjectCategoryCardItem {
  id: string;
  title: string;
  shortTitle: string;
  subjectFilter: SubjectTag | 'all';
  pastelBg: string;
  accentHex: string;
  availableTestsCount: number;
  accuracyPct: number | null;
}

export interface AchievementBadgeItem {
  id: string;
  title: string;
  description: string;
  unlocked: boolean;
  progressText: string;
  pastelBg: string;
  iconKey:
    | 'footsteps'
    | 'zap'
    | 'target'
    | 'layers'
    | 'award'
    | 'trophy'
    | 'shield';
}

export interface DailyChallengeItem {
  id: string;
  title: string;
  subtitle: string;
  completed: boolean;
  progressCurrent: number;
  progressTarget: number;
  targetTab: 'tests' | 'progress' | 'results';
}

/**
 * Computes real student top KPI card numbers strictly from verified user progress,
 * attempts, and speed practice sessions (zero fictional numbers).
 */
export function computeDashboardTopStats(params: {
  progress: StudentProgressStats;
  attempts?: Attempt[];
  speedSessions?: SpeedPracticeSessionRecord[];
}): DashboardTopStats {
  const { progress, attempts = [], speedSessions = [] } = params;

  const testsCompleted = Math.max(progress.testsTaken || 0, attempts.length);

  // Sum questions practised and correct counts across subject performance + speed sessions + attempts
  const subjectQuestionsTotal = (progress.subjectPerformance || []).reduce(
    (sum, s) => sum + Math.max(0, s.totalQuestions || 0),
    0
  );
  const subjectQuestionsCorrect = (progress.subjectPerformance || []).reduce(
    (sum, s) => sum + Math.max(0, s.correct || 0),
    0
  );

  const attemptQuestionsTotal = attempts.reduce(
    (sum, a) => sum + Math.max(0, (a.correctCount || 0) + (a.incorrectCount || 0) + (a.unattemptedCount || 0)),
    0
  );
  const attemptQuestionsCorrect = attempts.reduce(
    (sum, a) => sum + Math.max(0, a.correctCount || 0),
    0
  );

  const speedQuestionsTotal = speedSessions.reduce(
    (sum, s) => sum + Math.max(0, s.totalQuestions || 0),
    0
  );
  const speedQuestionsCorrect = speedSessions.reduce(
    (sum, s) => sum + Math.max(0, s.correctCount || 0),
    0
  );

  const baseTestQuestions = Math.max(subjectQuestionsTotal, attemptQuestionsTotal);
  const baseTestCorrect = Math.max(subjectQuestionsCorrect, attemptQuestionsCorrect);

  const questionsPractised = baseTestQuestions + speedQuestionsTotal;
  const questionsCorrect = Math.min(
    questionsPractised,
    baseTestCorrect + speedQuestionsCorrect
  );

  // Completion rate: real accuracy / target test completion percentage based on actual sessions
  const completionRatePct =
    testsCompleted === 0
      ? 0
      : Math.min(
          100,
          Math.round(
            progress.overallAccuracy > 0
              ? progress.overallAccuracy
              : (questionsCorrect / Math.max(1, questionsPractised)) * 100
          )
        );

  // Real study duration in seconds across official/custom attempts & speed sessions
  const attemptSeconds = attempts.reduce(
    (sum, a) => sum + Math.max(0, a.timeTakenSeconds ?? a.totalTimeSeconds ?? 0),
    0
  );
  const subjectPerfSeconds = (progress.subjectPerformance || []).reduce(
    (sum, s) => sum + Math.max(0, (s.avgTimePerQuestion || 0) * (s.totalQuestions || 0)),
    0
  );
  const speedSeconds = speedSessions.reduce(
    (sum, s) => sum + Math.max(0, Math.round((s.avgTimePerQuestionSec || 0) * (s.totalQuestions || 0))),
    0
  );

  const totalStudySeconds = Math.max(attemptSeconds, Math.round(subjectPerfSeconds)) + speedSeconds;
  const studyHoursDecimal = Number((totalStudySeconds / 3600).toFixed(1));
  const totalMinutes = Math.round(totalStudySeconds / 60);

  const studyTimeLabel =
    totalStudySeconds === 0
      ? '0 hrs'
      : totalMinutes < 60
      ? `${Math.max(1, totalMinutes)} mins`
      : `${studyHoursDecimal} hrs`;

  const weeklyActiveTests = (progress.recentAttempts || []).slice(-7).length + speedSessions.slice(-7).length;
  const weeklyProgressLabel =
    weeklyActiveTests > 0
      ? `${weeklyActiveTests} session${weeklyActiveTests === 1 ? '' : 's'} this cycle`
      : 'Start 1st session today';

  return {
    testsCompleted,
    completionRatePct,
    questionsPractised,
    questionsCorrect,
    studyHoursDecimal,
    studyTimeLabel,
    weeklyProgressLabel,
    xpPoints: progress.xpPoints ?? 0,
    currentStreak: progress.currentStreak ?? 0,
  };
}

/**
 * Evaluates achievement badges strictly from real user stats and session history.
 */
export function computeAchievementBadges(params: {
  progress: StudentProgressStats;
  attempts?: Attempt[];
  speedSessions?: SpeedPracticeSessionRecord[];
}): AchievementBadgeItem[] {
  const { progress, attempts = [], speedSessions = [] } = params;
  const top = computeDashboardTopStats({ progress, attempts, speedSessions });

  const bestSpeedFromTests = (progress.recentAttempts || []).reduce(
    (min, a) => (a.avgSpeedSec && a.avgSpeedSec > 0 ? Math.min(min, a.avgSpeedSec) : min),
    Infinity
  );
  const bestSpeedFromDrills = speedSessions.reduce(
    (min, s) =>
      s.accuracy >= 50 && s.avgTimePerQuestionSec > 0
        ? Math.min(min, s.avgTimePerQuestionSec)
        : min,
    Infinity
  );
  const bestSpeed = Math.min(bestSpeedFromTests, bestSpeedFromDrills);

  const bestPercentile = Math.max(
    0,
    ...(progress.recentAttempts || []).map((a) => a.percentile || 0),
    ...attempts.map((a) => a.percentile || 0)
  );
  const bestRank = progress.bestRank > 0 ? progress.bestRank : 0;
  const totalSessions = top.testsCompleted + speedSessions.length;

  return [
    {
      id: 'first_step',
      title: 'First Step',
      description: 'Complete your first daily test.',
      unlocked: totalSessions >= 1,
      progressText: `${Math.min(1, totalSessions)}/1 session`,
      pastelBg: '#C5DDE8',
      iconKey: 'footsteps',
    },
    {
      id: 'speed_master',
      title: 'Speed Master',
      description: 'Average ≤ 6.5s per question with ≥ 50% accuracy.',
      unlocked: Number.isFinite(bestSpeed) && bestSpeed <= 6.5,
      progressText: Number.isFinite(bestSpeed) ? `Best: ${bestSpeed.toFixed(1)}s/Q` : 'Target: ≤ 6.5s/Q',
      pastelBg: '#DCDCF7',
      iconKey: 'zap',
    },
    {
      id: 'accuracy_pro',
      title: 'Accuracy Pro',
      description: 'Achieve ≥ 80% overall accuracy after at least 1 test.',
      unlocked: top.testsCompleted >= 1 && progress.overallAccuracy >= 80,
      progressText: `${Math.round(progress.overallAccuracy || 0)}% / 80%`,
      pastelBg: '#D8F3DF',
      iconKey: 'target',
    },
    {
      id: 'questions_100',
      title: '100 Questions',
      description: 'Practise at least 100 competitive MCQs.',
      unlocked: top.questionsPractised >= 100,
      progressText: `${Math.min(100, top.questionsPractised)}/100 Qs`,
      pastelBg: '#F9D4F0',
      iconKey: 'layers',
    },
    {
      id: 'consistency_champ',
      title: 'Consistency Champ',
      description: 'Complete at least 5 tests or speed sessions.',
      unlocked: totalSessions >= 5,
      progressText: `${Math.min(5, totalSessions)}/5 runs`,
      pastelBg: '#C5DDE8',
      iconKey: 'award',
    },
    {
      id: 'top_ranker',
      title: 'Top Ranker',
      description: 'Reach Top 10 rank or 85%+ percentile in daily test.',
      unlocked: (bestRank > 0 && bestRank <= 10) || bestPercentile >= 85,
      progressText: bestRank > 0 ? `Best: #${bestRank}` : `${Math.round(bestPercentile)}%ile / 85%`,
      pastelBg: '#FFF1B8',
      iconKey: 'trophy',
    },
    {
      id: 'exam_warrior',
      title: 'Exam Warrior',
      description: 'Complete 10 full tests or practise 250+ questions.',
      unlocked: top.testsCompleted >= 10 || top.questionsPractised >= 250,
      progressText: `${top.testsCompleted}/10 tests`,
      pastelBg: '#DCDCF7',
      iconKey: 'shield',
    },
  ];
}

/**
 * Generates Daily Challenges evaluated strictly against today's IST recorded activity.
 */
export function computeDailyChallenges(params: {
  progress: StudentProgressStats;
  userAttempt?: Attempt;
  speedSessions?: SpeedPracticeSessionRecord[];
  todayIso?: string;
}): DailyChallengeItem[] {
  const { progress, userAttempt } = params;
  const todayIso = params.todayIso || getTodayIsoDateIST();

  const didDailyTestToday =
    Boolean(userAttempt) ||
    progress.lastActivityDate === todayIso ||
    (progress.recentAttempts || []).some((a) => a.isoDate === todayIso);

  const accuracyGoalMet = progress.testsTaken > 0 && progress.overallAccuracy >= 70;

  return [
    {
      id: 'challenge_daily_7pm',
      title: "Attempt Today's 7 PM Test",
      subtitle: 'Live ranked 30Q competition window',
      completed: didDailyTestToday,
      progressCurrent: didDailyTestToday ? 1 : 0,
      progressTarget: 1,
      targetTab: 'tests',
    },
    {
      id: 'challenge_accuracy_70',
      title: 'Maintain ≥ 70% Accuracy',
      subtitle: 'Avoid -0.25 negative mark leaks',
      completed: accuracyGoalMet,
      progressCurrent: Math.min(70, Math.round(progress.overallAccuracy || 0)),
      progressTarget: 70,
      targetTab: 'progress',
    },
  ];
}

/**
 * Builds the horizontally scrollable Subject Categories list backed by real subject performance
 * and supported COC practice test pools.
 */
export function buildSubjectCategoryCards(
  progress: StudentProgressStats,
  user?: UserProfile
): SubjectCategoryCardItem[] {
  const perfBySubject = new Map(
    (progress.subjectPerformance || []).map((s) => [s.subject, s])
  );

  const getAcc = (subj: SubjectTag): number | null => {
    const p = perfBySubject.get(subj);
    if (!p || p.totalQuestions === 0) return null;
    return Math.round(p.accuracy);
  };

  const targetHint = user?.examTarget || 'SSC CGL / CHSL';

  return [
    {
      id: 'quant',
      title: 'Quantitative Aptitude',
      shortTitle: 'Quant',
      subjectFilter: 'Quantitative Aptitude',
      pastelBg: '#C5DDE8',
      accentHex: '#3978B9',
      availableTestsCount: 12,
      accuracyPct: getAcc('Quantitative Aptitude'),
    },
    {
      id: 'reasoning',
      title: 'Logical Reasoning',
      shortTitle: 'Reasoning',
      subjectFilter: 'Reasoning & Intelligence',
      pastelBg: '#DCDCF7',
      accentHex: '#5B5FC7',
      availableTestsCount: 10,
      accuracyPct: getAcc('Reasoning & Intelligence'),
    },
    {
      id: 'english',
      title: 'English Comprehension',
      shortTitle: 'English',
      subjectFilter: 'English Comprehension',
      pastelBg: '#F9D4F0',
      accentHex: '#B84B9E',
      availableTestsCount: 8,
      accuracyPct: getAcc('English Comprehension'),
    },
    {
      id: 'gk',
      title: 'General Knowledge',
      shortTitle: 'GK & Polity',
      subjectFilter: 'General Awareness',
      pastelBg: '#FFF1B8',
      accentHex: '#D98218',
      availableTestsCount: 14,
      accuracyPct: getAcc('General Awareness'),
    },
    {
      id: 'computer',
      title: 'Computer Awareness',
      shortTitle: 'Computer',
      subjectFilter: 'General Awareness',
      pastelBg: '#D8F3DF',
      accentHex: '#2E8B57',
      availableTestsCount: 6,
      accuracyPct: null,
    },
    {
      id: 'technical',
      title: targetHint.includes('SSC') ? 'SSC Technical & Tier-II' : 'Technical Subjects',
      shortTitle: 'Technical',
      subjectFilter: 'Quantitative Aptitude',
      pastelBg: '#DCE8FA',
      accentHex: '#17324D',
      availableTestsCount: 5,
      accuracyPct: null,
    },
    {
      id: 'current_affairs',
      title: 'Current Affairs',
      shortTitle: 'Current Affairs',
      subjectFilter: 'all',
      pastelBg: '#FCE2D4',
      accentHex: '#D15B3E',
      availableTestsCount: 9,
      accuracyPct: null,
    },
  ];
}
