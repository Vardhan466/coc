import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDashboardTopStats,
  computeAchievementBadges,
  computeDailyChallenges,
  buildSubjectCategoryCards,
} from './dashboardGamification.ts';
import { EMPTY_STUDENT_PROGRESS } from './studentProgressStorage.ts';
import type { Attempt, StudentProgressStats } from '../types/index.ts';
import type { SpeedPracticeSessionRecord } from '../types/aiSystem.ts';

test('computeDashboardTopStats returns clean zero-states for brand new student', () => {
  const stats = computeDashboardTopStats({
    progress: EMPTY_STUDENT_PROGRESS,
    attempts: [],
    speedSessions: [],
  });

  assert.equal(stats.testsCompleted, 0);
  assert.equal(stats.completionRatePct, 0);
  assert.equal(stats.questionsPractised, 0);
  assert.equal(stats.questionsCorrect, 0);
  assert.equal(stats.studyTimeLabel, '0 hrs');
});

test('computeDashboardTopStats aggregates real tests and speed practice drills accurately', () => {
  const progress: StudentProgressStats = {
    ...EMPTY_STUDENT_PROGRESS,
    testsTaken: 2,
    overallAccuracy: 82.5,
    currentStreak: 3,
    xpPoints: 240,
    subjectPerformance: [
      { subject: 'Quantitative Aptitude', totalQuestions: 30, correct: 25, accuracy: 83.3, avgTimePerQuestion: 6.0 },
      { subject: 'Reasoning & Intelligence', totalQuestions: 30, correct: 24, accuracy: 80.0, avgTimePerQuestion: 5.0 },
      { subject: 'General Awareness', totalQuestions: 0, correct: 0, accuracy: 0, avgTimePerQuestion: 0 },
      { subject: 'English Comprehension', totalQuestions: 0, correct: 0, accuracy: 0, avgTimePerQuestion: 0 },
    ],
  };

  const attempts: Attempt[] = [
    {
      id: 'att1',
      testId: 't1',
      studentId: 'COC-1',
      studentName: 'Ravi',
      studentState: 'Andhra Pradesh',
      answers: [],
      score: 22.5,
      correctCount: 25,
      incorrectCount: 5,
      unattemptedCount: 0,
      timeTakenSeconds: 180,
    },
  ];

  const speedSessions: SpeedPracticeSessionRecord[] = [
    {
      id: 'sp1',
      examCategory: 'SSC',
      subject: 'Quantitative Aptitude',
      difficulty: 'medium',
      poolFilter: 'all',
      totalQuestions: 15,
      correctCount: 12,
      incorrectCount: 3,
      accuracy: 80,
      avgTimePerQuestionSec: 4,
      questionIds: [],
      missedQuestionIds: [],
      completedAt: '2026-11-16T10:00:00Z',
    },
  ];

  const top = computeDashboardTopStats({ progress, attempts, speedSessions });
  assert.equal(top.testsCompleted, 2);
  assert.equal(top.completionRatePct, 83);
  assert.equal(top.questionsPractised, 75); // 60 from progress + 15 speed
  assert.equal(top.questionsCorrect, 61); // 49 from progress + 12 speed
  assert.equal(top.studyTimeLabel, '7 mins');
});

test('computeAchievementBadges and computeDailyChallenges unlock strictly on verified milestones', () => {
  const progress: StudentProgressStats = {
    ...EMPTY_STUDENT_PROGRESS,
    testsTaken: 5,
    overallAccuracy: 84,
    bestRank: 4,
    currentStreak: 7,
    longestStreak: 7,
    lastActivityDate: '2026-11-16',
    recentAttempts: [
      {
        testDate: 'Nov 16',
        isoDate: '2026-11-16',
        testTitle: 'Daily Test',
        score: 24.5,
        peerAvgScore: 18,
        rank: 4,
        percentile: 96,
        accuracy: 84,
        avgSpeedSec: 5.8,
      },
    ],
    subjectPerformance: [
      { subject: 'Quantitative Aptitude', totalQuestions: 110, correct: 92, accuracy: 83.6, avgTimePerQuestion: 5.8 },
      { subject: 'Reasoning & Intelligence', totalQuestions: 0, correct: 0, accuracy: 0, avgTimePerQuestion: 0 },
      { subject: 'General Awareness', totalQuestions: 0, correct: 0, accuracy: 0, avgTimePerQuestion: 0 },
      { subject: 'English Comprehension', totalQuestions: 0, correct: 0, accuracy: 0, avgTimePerQuestion: 0 },
    ],
  };

  const badges = computeAchievementBadges({ progress });
  const unlockedIds = badges.filter((b) => b.unlocked).map((b) => b.id);
  assert.ok(unlockedIds.includes('first_step'));
  assert.ok(!unlockedIds.includes('streak_7'));
  assert.ok(unlockedIds.includes('speed_master'));
  assert.ok(unlockedIds.includes('accuracy_pro'));
  assert.ok(unlockedIds.includes('questions_100'));
  assert.ok(unlockedIds.includes('consistency_champ'));
  assert.ok(unlockedIds.includes('top_ranker'));
  assert.ok(!unlockedIds.includes('exam_warrior')); // only 5 tests and 110 Qs

  const challenges = computeDailyChallenges({ progress, todayIso: '2026-11-16' });
  assert.equal(challenges.find((c) => c.id === 'challenge_daily_7pm')?.completed, true);
  assert.equal(challenges.find((c) => c.id === 'challenge_accuracy_70')?.completed, true);
  assert.equal(challenges.length, 2);

  const categories = buildSubjectCategoryCards(progress);
  assert.equal(categories.length, 7);
  assert.equal(categories[0].accuracyPct, 84);
  assert.equal(categories[1].accuracyPct, null);
});
