import test from 'node:test';
import assert from 'node:assert/strict';
import type { TestPaper } from '../types/index.ts';
import type { AIMCQQuestion, DailyExamScheduleConfig } from '../types/aiSystem.ts';
import { buildConductedDailyTestsList, formatConductedDateIST } from './conductedDailyTests.ts';

const BASE_SCHEDULE: DailyExamScheduleConfig = {
  cohortStartDate: '2025-11-08',
  timezone: 'Asia/Kolkata',
  questionGenerationTime: '18:00',
  examStartTime: '19:00',
  examEndTime: '19:15',
  answerKeyReleaseTime: '20:00',
  totalQuestions: 30,
  examDurationSeconds: 300,
  questionDurationSeconds: 10,
  leaderboardVisibility: 'public',
  updatedAt: '2026-11-17T00:00:00.000Z',
};

function makeQuestions(count: number, topic: string): AIMCQQuestion[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `q_${topic.replace(/\s+/g, '_')}_${idx}`,
    qIndex: idx,
    text: `Sample MCQ ${idx + 1} for ${topic}?`,
    options: ['Alpha', 'Beta', 'Gamma', 'Delta'],
    correctIndex: 2,
    subject: 'General Awareness',
    topic,
    difficulty: 'medium',
    explanation: `Detailed explanation ${idx + 1} for ${topic}.`,
    examCategory: 'SSC',
    sourceType: 'ai_generated',
    referenceNote: 'AI-Generated Syllabus Practice (SSC)',
    reviewStatus: 'approved',
    createdAt: '2026-11-17T10:00:00.000Z',
  }));
}

function makePaper(date: string, status: TestPaper['status'], topic: string): TestPaper {
  return {
    id: `daily_${date}`,
    testCode: `COC-DAILY-${date}`,
    title: 'All-India Daily Exam',
    description: `Daily Exam Focus: ${topic} (General Awareness). Strict forward-only CBT protocol.`,
    date,
    windowStart: '19:00',
    windowEnd: '19:15',
    answerKeyReleaseTime: '20:00',
    totalQuestions: 30,
    totalDurationSeconds: 300,
    questionDurationSeconds: 10,
    status,
    questions: makeQuestions(30, topic),
    lockedForEditing: true,
    totalSubscribers: 4850,
    dataSource: 'local',
    category: 'SSC',
  };
}

test('buildConductedDailyTestsList includes past days & finished today tests with topic number, metadata, and key lock enforcement', () => {
  const dailyPapers: Record<string, TestPaper> = {
    '2026-11-16': makePaper('2026-11-16', 'closed', 'Mughal Administration'),
    '2026-11-17': makePaper('2026-11-17', 'results_published', 'Maratha Empire'),
    '2026-11-18': makePaper('2026-11-18', 'live', 'Bhakti & Sufi Movements'),
  };

  // At 19:10 IST on 2026-11-18 (exam is live; yesterday and prior day completed)
  // 19:10 IST == 13:40 UTC
  const duringExamNowMs = Date.parse('2026-11-18T13:40:00.000Z');
  const duringList = buildConductedDailyTestsList({
    dailyPapers,
    dailyTopicHistory: {
      '2026-11-17': 'W075_D5',
    },
    scheduleConfig: BASE_SCHEDULE,
    nowMs: duringExamNowMs,
  });

  assert.equal(duringList.length, 2);
  // Sorted newest conductedDate first
  assert.equal(duringList[0].conductedDate, '2026-11-17');
  assert.equal(duringList[0].dayKey, 'W075_D5');
  assert.ok(duringList[0].topicNumber > 1);
  assert.equal(duringList[0].conductedBy, 'AI Autonomous Exam Engine · Club Of Competition');
  assert.ok(duringList[0].topicDescription.length > 10);
  assert.equal(duringList[0].totalQuestions, 30);
  assert.equal(duringList[0].keyReleased, true);
  assert.equal(duringList[0].questions.length, 30);
  assert.equal(duringList[0].questions[0].correctIndex, 2);

  // At 19:25 IST (13:55 UTC) on 2026-11-18: today's exam ended (19:15 IST), before 20:00 IST key release
  const afterExamPreKeyMs = Date.parse('2026-11-18T13:55:00.000Z');
  const preKeyList = buildConductedDailyTestsList({
    dailyPapers,
    scheduleConfig: BASE_SCHEDULE,
    nowMs: afterExamPreKeyMs,
  });
  assert.equal(preKeyList.length, 3);
  assert.equal(preKeyList[0].conductedDate, '2026-11-18');
  assert.equal(preKeyList[0].keyReleased, false);
  assert.equal(preKeyList[0].questions[0].correctIndex, -1);
  assert.equal(preKeyList[0].questions[0].explanation, '');

  // At 20:05 IST (14:35 UTC) on 2026-11-18: answer key is released for today's paper too
  const afterKeyMs = Date.parse('2026-11-18T14:35:00.000Z');
  const afterKeyList = buildConductedDailyTestsList({
    dailyPapers,
    scheduleConfig: BASE_SCHEDULE,
    nowMs: afterKeyMs,
  });
  assert.equal(afterKeyList[0].conductedDate, '2026-11-18');
  assert.equal(afterKeyList[0].keyReleased, true);
  assert.equal(afterKeyList[0].questions[0].correctIndex, 2);
});

test('formatConductedDateIST formats YYYY-MM-DD into compact readable dates with safe fallback', () => {
  assert.equal(formatConductedDateIST('2026-11-19'), '19 Nov 2026');
  assert.equal(formatConductedDateIST('2026-01-05'), '5 Jan 2026');
  assert.equal(formatConductedDateIST(''), '');
  assert.equal(formatConductedDateIST('invalid-date'), 'invalid-date');
});
