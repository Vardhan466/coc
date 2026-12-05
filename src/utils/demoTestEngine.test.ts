import test from 'node:test';
import assert from 'node:assert/strict';
import type { Attempt } from '../types/index.ts';
import {
  buildTwiceWeeklyDemoTestPaper,
  computeConsecutiveDailyStreak,
  getTwiceWeeklyDemoSchedule,
  loadDemoPracticeConsistency,
  recordDemoPracticeAttempt,
  type StorageLike,
} from './demoTestEngine.ts';

function createMockStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
  };
}

function makeDemoAttempt(score: number, correctCount: number, incorrectCount: number): Attempt {
  return {
    id: `att_demo_${score}`,
    testId: 'demo_cbt',
    studentId: 'COC-2026-000123',
    studentName: 'Test Student',
    studentState: 'Telangana',
    answers: [],
    score,
    correctCount,
    incorrectCount,
    unattemptedCount: Math.max(0, 30 - correctCount - incorrectCount),
    timeTakenSeconds: 225,
  };
}

test('getTwiceWeeklyDemoSchedule rotates Mon-Wed (E1) and Thu-Sun (E2) strictly in IST', () => {
  // 2026-11-30 is Monday (12:00 IST -> 06:30 UTC)
  const monMs = Date.UTC(2026, 10, 30, 6, 30, 0);
  // 2026-12-02 is Wednesday (12:00 IST)
  const wedMs = Date.UTC(2026, 11, 2, 6, 30, 0);
  // 2026-12-03 is Thursday (12:00 IST)
  const thuMs = Date.UTC(2026, 11, 3, 6, 30, 0);
  // 2026-12-06 is Sunday (12:00 IST)
  const sunMs = Date.UTC(2026, 11, 6, 6, 30, 0);

  const monSched = getTwiceWeeklyDemoSchedule(monMs);
  const wedSched = getTwiceWeeklyDemoSchedule(wedMs);
  const thuSched = getTwiceWeeklyDemoSchedule(thuMs);
  const sunSched = getTwiceWeeklyDemoSchedule(sunMs);

  assert.equal(monSched.editionNumber, 1);
  assert.equal(monSched.editionBadge, 'Mon–Wed Edition');
  assert.equal(monSched.windowStartIso, '2026-11-30');
  assert.equal(monSched.windowEndIso, '2026-12-02');
  assert.equal(monSched.daysUntilRefresh, 3);
  assert.equal(monSched.nextRefreshIso, '2026-12-03');

  assert.equal(wedSched.editionKey, monSched.editionKey);
  assert.equal(wedSched.daysUntilRefresh, 1);
  assert.equal(wedSched.studyTopic.dayKey, monSched.studyTopic.dayKey);

  assert.equal(thuSched.editionNumber, 2);
  assert.equal(thuSched.editionBadge, 'Thu–Sun Edition');
  assert.equal(thuSched.windowStartIso, '2026-12-03');
  assert.equal(thuSched.windowEndIso, '2026-12-06');
  assert.equal(thuSched.daysUntilRefresh, 4);
  assert.equal(thuSched.nextRefreshIso, '2026-12-07');
  assert.notEqual(thuSched.editionKey, monSched.editionKey);

  // Sunday must match Thursday's edition window cleanly!
  assert.equal(sunSched.editionNumber, 2);
  assert.equal(sunSched.editionKey, thuSched.editionKey);
  assert.equal(sunSched.windowStartIso, '2026-12-03');
  assert.equal(sunSched.windowEndIso, '2026-12-06');
  assert.equal(sunSched.daysUntilRefresh, 1);
  assert.equal(sunSched.nextRefreshIso, '2026-12-07');
  assert.equal(sunSched.studyTopic.dayKey, thuSched.studyTopic.dayKey);
});

test('buildTwiceWeeklyDemoTestPaper generates 30-MCQ 5-minute free demo paper without plan gates', () => {
  const thuMs = Date.UTC(2026, 11, 3, 9, 0, 0);
  const paper = buildTwiceWeeklyDemoTestPaper(thuMs);

  assert.equal(paper.isDemoPractice, true);
  assert.equal(paper.isCustomScheduled, true);
  assert.equal(paper.isSpeedPractice, false);
  assert.equal(paper.totalQuestions, 30);
  assert.equal(paper.questions.length, 30);
  assert.equal(paper.totalDurationSeconds, 300);
  assert.equal(paper.questionDurationSeconds, 10);
  assert.equal(paper.status, 'live');
  assert.ok(paper.id.startsWith('demo_cbt_2026-12-03_E2'));
});

test('recordDemoPracticeAttempt and computeConsecutiveDailyStreak track daily ranking consistency', () => {
  const storage = createMockStorage();
  const userId = 'uid_consistency_test';

  const day1Ms = Date.UTC(2026, 11, 1, 10, 0, 0);
  const day2Ms = Date.UTC(2026, 11, 2, 10, 0, 0);
  const day3Ms = Date.UTC(2026, 11, 3, 10, 0, 0);

  const initial = loadDemoPracticeConsistency(userId, day1Ms, storage);
  assert.equal(initial.totalDemoAttempts, 0);
  assert.equal(initial.consecutiveDailyStreak, 0);
  assert.equal(initial.demoCohortRank, null);

  recordDemoPracticeAttempt({
    userId,
    attempt: makeDemoAttempt(19.5, 21, 6),
    nowMs: day1Ms,
    storage,
  });
  recordDemoPracticeAttempt({
    userId,
    attempt: makeDemoAttempt(22.0, 23, 4),
    nowMs: day2Ms,
    storage,
  });
  const day3Summary = recordDemoPracticeAttempt({
    userId,
    attempt: makeDemoAttempt(25.25, 26, 3),
    nowMs: day3Ms,
    storage,
  });

  assert.equal(day3Summary.totalDemoAttempts, 3);
  assert.equal(day3Summary.consecutiveDailyStreak, 3);
  assert.equal(day3Summary.longestDailyStreak, 3);
  assert.equal(day3Summary.attemptedTodayIST, true);
  assert.equal(day3Summary.attemptedCurrentEdition, true);
  assert.equal(day3Summary.bestScore, 25.25);
  assert.equal(day3Summary.latestScore, 25.25);
  assert.ok(day3Summary.demoCohortRank !== null && day3Summary.demoCohortRank >= 1 && day3Summary.demoCohortRank <= 120);
  assert.ok(day3Summary.demoPercentile !== null && day3Summary.demoPercentile > 50);
  assert.ok(day3Summary.consistencyScore > 0);

  // Gap of 2+ days resets active streak while preserving longest streak
  const streakAfterGap = computeConsecutiveDailyStreak(
    ['2026-12-01', '2026-12-02', '2026-12-03'],
    '2026-12-05'
  );
  assert.equal(streakAfterGap.consecutive, 0);
  assert.equal(streakAfterGap.longest, 3);
});
