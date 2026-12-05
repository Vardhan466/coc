import type { Attempt, Question, StudyPlanDay, TestPaper } from '../types/index.ts';
import { SAMPLE_30_QUESTIONS } from '../data/mockExamData.ts';
import { getCalendarDayDifference } from './gamification.ts';
import { getISTNowParts } from './istTime.ts';
import { balanceQuestionSetOptions } from './questionOptions.ts';
import { generate100WeekSyllabus, shiftIsoDate } from './syllabus100Weeks.ts';

export interface TwiceWeeklyDemoSchedule {
  editionKey: string; // e.g. "2026-11-30_E1" (Mon-Wed) or "2026-12-03_E2" (Thu-Sun)
  editionNumber: 1 | 2;
  editionBadge: 'Mon–Wed Edition' | 'Thu–Sun Edition';
  windowStartIso: string;
  windowEndIso: string;
  nextRefreshIso: string;
  nextRefreshLabel: string;
  daysUntilRefresh: number;
  studyTopic: StudyPlanDay;
}

export interface DemoAttemptSummary {
  editionKey: string;
  testId: string;
  isoDate: string;
  score: number;
  accuracy: number;
  correctCount: number;
  incorrectCount: number;
  unattemptedCount: number;
  timeTakenSeconds: number;
  cohortRank: number;
  percentile: number;
  submittedAt: string;
}

export interface DemoConsistencySummary {
  activeDates: string[];
  consecutiveDailyStreak: number;
  longestDailyStreak: number;
  totalDemoAttempts: number;
  bestScore: number | null;
  latestScore: number | null;
  demoCohortRank: number | null;
  demoPercentile: number | null;
  consistencyScore: number;
  attemptedCurrentEdition: boolean;
  attemptedTodayIST: boolean;
  attemptsByEdition: Record<string, DemoAttemptSummary>;
  history: DemoAttemptSummary[];
}

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

const MEMORY_CONSISTENCY_FALLBACK = new Map<string, string>();

const CONSISTENCY_KEY_PREFIX = 'coc_demo_consistency_v1_';

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function getStorageKey(userId: string): string {
  const clean = userId.trim() || 'student';
  return `${CONSISTENCY_KEY_PREFIX}${clean}`;
}

function readConsistencyRaw(key: string, storage?: StorageLike): string | null {
  if (storage) {
    return storage.getItem(key);
  }
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(key);
    }
  } catch {
    // Fallback below
  }
  return MEMORY_CONSISTENCY_FALLBACK.get(key) ?? null;
}

function writeConsistencyRaw(key: string, value: string, storage?: StorageLike): void {
  if (storage) {
    storage.setItem(key, value);
    return;
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
      return;
    }
  } catch {
    // Fallback below
  }
  MEMORY_CONSISTENCY_FALLBACK.set(key, value);
}

/**
 * Computes the IST twice-weekly CBT Demo Test rotation schedule:
 * - Edition 1: Monday (1) through Wednesday (3) -> refreshes Thursday 12:00 AM IST
 * - Edition 2: Thursday (4) through Sunday (0) -> refreshes Monday 12:00 AM IST
 */
export function getTwiceWeeklyDemoSchedule(nowMs: number = Date.now()): TwiceWeeklyDemoSchedule {
  const ist = getISTNowParts(nowMs);
  const dow = new Date(Date.UTC(ist.year, ist.month - 1, ist.day)).getUTCDay(); // 0=Sun..6=Sat

  const isEditionOne = dow >= 1 && dow <= 3;
  const editionNumber: 1 | 2 = isEditionOne ? 1 : 2;
  const editionBadge = isEditionOne ? 'Mon–Wed Edition' : 'Thu–Sun Edition';

  const daysSinceStart = isEditionOne ? dow - 1 : dow === 0 ? 3 : dow - 4;
  const windowLengthDays = isEditionOne ? 3 : 4;
  const windowStartIso = shiftIsoDate(ist.isoDate, -daysSinceStart);
  const windowEndIso = shiftIsoDate(windowStartIso, windowLengthDays - 1);

  const daysUntilRefresh = isEditionOne ? 4 - dow : dow === 0 ? 1 : 8 - dow;
  const nextRefreshIso = shiftIsoDate(ist.isoDate, daysUntilRefresh);
  const nextRefreshLabel = isEditionOne ? 'Thu 12:00 AM IST' : 'Mon 12:00 AM IST';
  const editionKey = `${windowStartIso}_E${editionNumber}`;

  const syllabus = generate100WeekSyllabus();
  const topicIndex = hashString(editionKey) % syllabus.length;
  const studyTopic = syllabus[topicIndex];

  return {
    editionKey,
    editionNumber,
    editionBadge,
    windowStartIso,
    windowEndIso,
    nextRefreshIso,
    nextRefreshLabel,
    daysUntilRefresh,
    studyTopic,
  };
}

/**
 * Builds a complete 30-MCQ, 5-minute (10s/Q) free CBT demo paper that rotates
 * deterministically twice every week in IST without requiring a subscription plan.
 */
export function buildTwiceWeeklyDemoTestPaper(
  nowMs: number = Date.now(),
  questionBank: Question[] = SAMPLE_30_QUESTIONS
): TestPaper {
  const schedule = getTwiceWeeklyDemoSchedule(nowMs);
  const baseBank = questionBank.length > 0 ? questionBank : SAMPLE_30_QUESTIONS;

  const subjectMatches = baseBank.filter((q) => q.subject === schedule.studyTopic.subject);
  const otherQuestions = baseBank.filter((q) => q.subject !== schedule.studyTopic.subject);
  const orderedPool = [...subjectMatches, ...otherQuestions];

  const offset = hashString(`order_${schedule.editionKey}`) % orderedPool.length;
  const rotated: Question[] = [];
  for (let i = 0; i < 30; i += 1) {
    const src = orderedPool[(offset + i) % orderedPool.length];
    rotated.push({
      ...src,
      id: `demo_${schedule.editionKey}_q${i + 1}`,
      qIndex: i,
    });
  }

  const balancedQuestions = balanceQuestionSetOptions(
    rotated,
    `demo_${schedule.editionKey}`
  ).map((q, idx) => ({ ...q, qIndex: idx }));

  return {
    id: `demo_cbt_${schedule.editionKey}`,
    testCode: `COC-DEMO-E${schedule.editionNumber}`,
    title: 'Twice-Weekly Free CBT Demo Test',
    description: `Free camera-proctored 30-MCQ CBT demo (${schedule.editionBadge}) · Focus: ${schedule.studyTopic.topic} (${schedule.studyTopic.subject}). Changes twice weekly; no subscription plan required.`,
    date: schedule.windowStartIso,
    windowStart: '00:00',
    windowEnd: '23:59',
    answerKeyReleaseTime: '00:00',
    totalQuestions: 30,
    totalDurationSeconds: 300,
    questionDurationSeconds: 10,
    status: 'live',
    questions: balancedQuestions,
    lockedForEditing: true,
    totalSubscribers: 120,
    isCustomScheduled: true,
    isDemoPractice: true,
    isSpeedPractice: false,
    category: 'Demo Practice',
  };
}

const DEMO_PEER_SCORES_119: ReadonlyArray<{ score: number; time: number }> = Array.from(
  { length: 119 },
  (_, idx) => {
    const raw = 28.5 - idx * 0.2;
    const score = Math.round(raw * 4) / 4;
    const time = 205 + ((idx * 7) % 90);
    return { score, time };
  }
);

export function computeDemoCohortRank(score: number, timeTakenSeconds: number): {
  rank: number;
  percentile: number;
} {
  const safeTime = Math.max(10, Math.round(timeTakenSeconds));
  const combined = [
    ...DEMO_PEER_SCORES_119.map((p) => ({ ...p, isUser: false })),
    { score, time: safeTime, isUser: true },
  ].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.time !== b.time) return a.time - b.time;
    return a.isUser ? -1 : 1;
  });

  const idx = combined.findIndex((entry) => entry.isUser);
  const rank = idx >= 0 ? idx + 1 : 120;
  const percentile = Number((((120 - rank) / 119) * 100).toFixed(1));
  return { rank, percentile };
}

export function computeConsecutiveDailyStreak(
  activeDates: string[],
  todayIst: string
): { consecutive: number; longest: number } {
  const uniqueSorted = Array.from(new Set(activeDates.filter(Boolean))).sort();
  if (uniqueSorted.length === 0) {
    return { consecutive: 0, longest: 0 };
  }

  let longest = 1;
  let run = 1;
  for (let i = 1; i < uniqueSorted.length; i += 1) {
    const diff = getCalendarDayDifference(uniqueSorted[i - 1], uniqueSorted[i]);
    if (diff === 1) {
      run += 1;
      if (run > longest) longest = run;
    } else if (diff > 1) {
      run = 1;
    }
  }

  const lastDate = uniqueSorted[uniqueSorted.length - 1];
  const gapFromToday = getCalendarDayDifference(lastDate, todayIst);
  if (gapFromToday > 1) {
    return { consecutive: 0, longest };
  }

  let consecutive = 1;
  for (let i = uniqueSorted.length - 2; i >= 0; i -= 1) {
    const diff = getCalendarDayDifference(uniqueSorted[i], uniqueSorted[i + 1]);
    if (diff === 1) {
      consecutive += 1;
    } else {
      break;
    }
  }
  return { consecutive, longest };
}

interface StoredDemoConsistency {
  activeDates: string[];
  attemptsByEdition: Record<string, DemoAttemptSummary>;
  history: DemoAttemptSummary[];
}

function parseStoredConsistency(raw: string | null): StoredDemoConsistency {
  if (!raw) {
    return { activeDates: [], attemptsByEdition: {}, history: [] };
  }
  try {
    const parsed = JSON.parse(raw);
    return {
      activeDates: Array.isArray(parsed?.activeDates)
        ? parsed.activeDates.filter((d: unknown): d is string => typeof d === 'string')
        : [],
      attemptsByEdition:
        parsed?.attemptsByEdition && typeof parsed.attemptsByEdition === 'object'
          ? parsed.attemptsByEdition
          : {},
      history: Array.isArray(parsed?.history) ? parsed.history : [],
    };
  } catch {
    return { activeDates: [], attemptsByEdition: {}, history: [] };
  }
}

function buildSummaryFromStored(
  stored: StoredDemoConsistency,
  schedule: TwiceWeeklyDemoSchedule,
  todayIst: string
): DemoConsistencySummary {
  const activeDates = Array.from(new Set(stored.activeDates)).sort();
  const { consecutive, longest } = computeConsecutiveDailyStreak(activeDates, todayIst);
  const history = [...stored.history];
  const latest = history[0] || null;
  const bestScore =
    history.length > 0 ? Math.max(...history.map((h) => Number(h.score) || 0)) : null;

  const recent7Days = activeDates.filter((d) => {
    const diff = getCalendarDayDifference(d, todayIst);
    return diff >= 0 && diff < 7;
  }).length;

  const consistencyScore =
    history.length === 0
      ? 0
      : Math.min(
          100,
          Math.round(
            Math.min(50, consecutive * 8) +
              Math.min(30, recent7Days * 5) +
              (latest ? Math.min(20, Math.round((latest.percentile || 0) * 0.2)) : 0)
          )
        );

  return {
    activeDates,
    consecutiveDailyStreak: consecutive,
    longestDailyStreak: longest,
    totalDemoAttempts: history.length,
    bestScore,
    latestScore: latest ? latest.score : null,
    demoCohortRank: latest ? latest.cohortRank : null,
    demoPercentile: latest ? latest.percentile : null,
    consistencyScore,
    attemptedCurrentEdition: Boolean(stored.attemptsByEdition[schedule.editionKey]),
    attemptedTodayIST: activeDates.includes(todayIst),
    attemptsByEdition: stored.attemptsByEdition,
    history,
  };
}

export function loadDemoPracticeConsistency(
  userId: string,
  nowMs: number = Date.now(),
  storage?: StorageLike
): DemoConsistencySummary {
  const ist = getISTNowParts(nowMs);
  const schedule = getTwiceWeeklyDemoSchedule(nowMs);
  const stored = parseStoredConsistency(readConsistencyRaw(getStorageKey(userId), storage));
  return buildSummaryFromStored(stored, schedule, ist.isoDate);
}

export function recordDemoPracticeAttempt(params: {
  userId: string;
  attempt: Attempt;
  nowMs?: number;
  storage?: StorageLike;
}): DemoConsistencySummary {
  const nowMs = params.nowMs ?? Date.now();
  const ist = getISTNowParts(nowMs);
  const schedule = getTwiceWeeklyDemoSchedule(nowMs);
  const key = getStorageKey(params.userId);
  const stored = parseStoredConsistency(readConsistencyRaw(key, params.storage));

  const totalAttempted = params.attempt.correctCount + params.attempt.incorrectCount;
  const accuracy =
    totalAttempted > 0
      ? Math.round((params.attempt.correctCount / totalAttempted) * 100)
      : 0;
  const timeTakenSeconds = Math.max(
    10,
    params.attempt.timeTakenSeconds ?? params.attempt.totalTimeSeconds ?? 240
  );
  const { rank, percentile } = computeDemoCohortRank(params.attempt.score, timeTakenSeconds);

  const summary: DemoAttemptSummary = {
    editionKey: schedule.editionKey,
    testId: params.attempt.testId || `demo_cbt_${schedule.editionKey}`,
    isoDate: ist.isoDate,
    score: params.attempt.score,
    accuracy,
    correctCount: params.attempt.correctCount,
    incorrectCount: params.attempt.incorrectCount,
    unattemptedCount: params.attempt.unattemptedCount,
    timeTakenSeconds,
    cohortRank: rank,
    percentile,
    submittedAt: new Date(nowMs).toISOString(),
  };

  const nextActiveDates = Array.from(new Set([...stored.activeDates, ist.isoDate])).sort();
  const nextStored: StoredDemoConsistency = {
    activeDates: nextActiveDates,
    attemptsByEdition: {
      ...stored.attemptsByEdition,
      [schedule.editionKey]: summary,
    },
    history: [summary, ...stored.history].slice(0, 60),
  };

  writeConsistencyRaw(key, JSON.stringify(nextStored), params.storage);
  return buildSummaryFromStored(nextStored, schedule, ist.isoDate);
}
