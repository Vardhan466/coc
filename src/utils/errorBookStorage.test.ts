import test from 'node:test';
import assert from 'node:assert/strict';
import katex from 'katex';
import {
  classifyAttemptWithKeySheet,
  getErrorBookWindowState,
  isErrorBookKeyReleased,
  resolveDailyAttemptForExamDate,
} from './errorBookStorage';
import { getTopicFormulaSlides } from './topicCheatCodes';
import { SAMPLE_30_QUESTIONS } from '../data/mockExamData';
import type { Attempt, SubjectTag } from '../types';

test('isErrorBookKeyReleased and getErrorBookWindowState enforce 8:00 PM IST unlock until next day 5:00 PM IST lock', () => {
  // Day 1 (2026-11-20):
  // 16:59:59 IST === 11:29:59 UTC -> still unlocked for Day 0 (2026-11-19) until 5 PM
  const before5pmMs = Date.UTC(2026, 10, 20, 11, 29, 59);
  const wBefore5pm = getErrorBookWindowState('20:00', '17:00', before5pmMs, false);
  assert.equal(wBefore5pm.isUnlocked, true);
  assert.equal(wBefore5pm.activeExamDate, '2026-11-19');
  assert.equal(wBefore5pm.secondsUntilLock, 1);
  assert.equal(wBefore5pm.locksToday, true);

  // 17:00:00 IST === 11:30:00 UTC -> LOCKED at 5:00 PM until 8:00 PM
  const exact5pmMs = Date.UTC(2026, 10, 20, 11, 30, 0);
  const wExact5pm = getErrorBookWindowState('20:00', '17:00', exact5pmMs, false);
  assert.equal(wExact5pm.isUnlocked, false);
  assert.equal(wExact5pm.activeExamDate, '2026-11-20');
  assert.equal(wExact5pm.secondsUntilUnlock, 3 * 3600);

  // 19:59:00 IST === 14:29:00 UTC -> LOCKED
  const before8pmMs = Date.UTC(2026, 10, 20, 14, 29, 0);
  // 20:00:00 IST === 14:30:00 UTC -> UNLOCKED for same day (2026-11-20)
  const exact8pmMs = Date.UTC(2026, 10, 20, 14, 30, 0);
  // 21:15:00 IST === 15:45:00 UTC -> UNLOCKED for same day (2026-11-20)
  const after8pmMs = Date.UTC(2026, 10, 20, 15, 45, 0);
  // Next day 09:00:00 IST === 2026-11-21 03:30:00 UTC -> UNLOCKED for 2026-11-20 until 5:00 PM
  const nextMorningMs = Date.UTC(2026, 10, 21, 3, 30, 0);

  assert.equal(isErrorBookKeyReleased('20:00', before8pmMs, false), false);
  assert.equal(isErrorBookKeyReleased('20:00', exact8pmMs, false), true);
  assert.equal(isErrorBookKeyReleased('20:00', after8pmMs, false), true);
  assert.equal(isErrorBookKeyReleased('20:00', before8pmMs, true), true);

  const w8pm = getErrorBookWindowState('20:00', '17:00', exact8pmMs, false);
  assert.equal(w8pm.isUnlocked, true);
  assert.equal(w8pm.activeExamDate, '2026-11-20');
  assert.equal(w8pm.locksToday, false);
  assert.equal(w8pm.secondsUntilLock, 21 * 3600);

  const wNextMorning = getErrorBookWindowState('20:00', '17:00', nextMorningMs, false);
  assert.equal(wNextMorning.isUnlocked, true);
  assert.equal(wNextMorning.activeExamDate, '2026-11-20');
  assert.equal(wNextMorning.locksToday, true);
  assert.equal(wNextMorning.secondsUntilLock, 8 * 3600);
});

test('resolveDailyAttemptForExamDate returns only matching non-custom daily attempt for active date', () => {
  const customAttempt: Attempt = {
    id: 'att_custom',
    testId: 'daily_mock_full_01',
    studentId: 'COC-2026-000123',
    studentName: 'Ravi',
    studentState: 'Andhra Pradesh',
    score: 10,
    correctCount: 10,
    incorrectCount: 0,
    unattemptedCount: 20,
    timeTakenSeconds: 100,
    answers: [],
    isCustomTest: true,
    completedAt: '2026-11-29T15:00:00.000Z',
  };

  const yesterdayDailyAttempt: Attempt = {
    id: 'att_prev',
    testId: 'daily_2026-11-28',
    studentId: 'COC-2026-000123',
    studentName: 'Ravi',
    studentState: 'Andhra Pradesh',
    score: 22,
    correctCount: 23,
    incorrectCount: 4,
    unattemptedCount: 3,
    timeTakenSeconds: 210,
    answers: [{ questionId: 'q1', questionIndex: 0, selectedOptionIndex: 1, timeSpentSeconds: 7 }],
    completedAt: '2026-11-28T13:45:00.000Z',
  };

  const todayDailyAttempt: Attempt = {
    id: 'att_today',
    testId: 'daily_2026-11-29',
    studentId: 'COC-2026-000123',
    studentName: 'Ravi',
    studentState: 'Andhra Pradesh',
    score: 25,
    correctCount: 25,
    incorrectCount: 0,
    unattemptedCount: 5,
    timeTakenSeconds: 180,
    answers: [{ questionId: 'q2', questionIndex: 0, selectedOptionIndex: 0, timeSpentSeconds: 6 }],
    completedAt: '2026-11-29T13:45:00.000Z',
  };

  assert.equal(
    resolveDailyAttemptForExamDate('2026-11-29', [customAttempt, yesterdayDailyAttempt], 'COC-2026-000123'),
    undefined
  );
  assert.equal(
    resolveDailyAttemptForExamDate(
      '2026-11-29',
      [customAttempt, yesterdayDailyAttempt, todayDailyAttempt],
      'COC-2026-000123'
    )?.id,
    'att_today'
  );
  assert.equal(
    resolveDailyAttemptForExamDate(
      '2026-11-28',
      [customAttempt, yesterdayDailyAttempt, todayDailyAttempt],
      'COC-2026-000123'
    )?.id,
    'att_prev'
  );
});

test('classifyAttemptWithKeySheet separates errors made, right choices, and skipped questions', () => {
  const qs = SAMPLE_30_QUESTIONS.slice(0, 4);
  const attempt: Attempt = {
    id: 'att_key_test',
    testId: 'daily_test',
    studentId: 'COC-2026-000615',
    studentName: 'Test Student',
    studentState: 'Andhra Pradesh',
    score: 1.75,
    correctCount: 2,
    incorrectCount: 1,
    unattemptedCount: 1,
    timeTakenSeconds: 45,
    answers: [
      { questionId: qs[0].id, questionIndex: qs[0].qIndex, selectedOptionIndex: qs[0].correctIndex, timeSpentSeconds: 10 },
      { questionId: qs[1].id, questionIndex: qs[1].qIndex, selectedOptionIndex: (qs[1].correctIndex + 1) % 4, timeSpentSeconds: 12 },
      { questionId: qs[2].id, questionIndex: qs[2].qIndex, selectedOptionIndex: qs[2].correctIndex, timeSpentSeconds: 15 },
      // qs[3] skipped
    ],
  };

  const result = classifyAttemptWithKeySheet(qs, attempt);
  assert.equal(result.counts.all, 4);
  assert.equal(result.counts.correct, 2);
  assert.equal(result.counts.errors, 1);
  assert.equal(result.counts.skipped, 1);

  assert.equal(result.items[0].status, 'correct');
  assert.equal(result.items[1].status, 'error');
  assert.equal(result.items[2].status, 'correct');
  assert.equal(result.items[3].status, 'skipped');
  assert.equal(result.items[3].pickedIndex, null);
});

test('getTopicFormulaSlides generates valid KaTeX LaTeX formulas across all 4 subjects', () => {
  const subjects: Array<{ subject: SubjectTag; topic: string }> = [
    { subject: 'Quantitative Aptitude', topic: 'Number System & Divisibility' },
    { subject: 'Reasoning & Intelligence', topic: 'Syllogism & Logical Venn' },
    { subject: 'General Awareness', topic: 'Indian Polity & Constitution' },
    { subject: 'English Comprehension', topic: 'Active & Passive Voice' },
    { subject: 'Quantitative Aptitude', topic: 'Custom Unmatched Arithmetic Module' },
  ];

  for (const item of subjects) {
    const deck = getTopicFormulaSlides(
      {
        dayKey: 'W001_D1',
        weekNumber: 1,
        dayNumber: 1,
        globalDayIndex: 1,
        dayType: 'study',
        subject: item.subject,
        topic: item.topic,
        topicDescription: 'Daily practice formula check',
        learningObjectives: ['Master core rules'],
        difficultyDistribution: { easy: 10, medium: 15, hard: 5 },
        recommendedExamCategories: ['SSC'],
        approvalStatus: 'approved',
      },
      null
    );

    assert.ok(deck.formulas.length > 0, `Expected formulas for ${item.topic}`);
    assert.ok(deck.cheatCodes.length > 0, `Expected cheatCodes for ${item.topic}`);

    for (const f of deck.formulas) {
      assert.ok(f.formula.includes('$'), `Formula missing $ delimiter: ${f.formula}`);
      const matches = Array.from(f.formula.matchAll(/\$([^$]+)\$/g));
      assert.ok(matches.length > 0, `Expected KaTeX span in formula: ${f.formula}`);
      for (const m of matches) {
        assert.doesNotThrow(() => {
          katex.renderToString(m[1].trim(), { displayMode: true, throwOnError: true });
        });
      }
    }

    for (const c of deck.cheatCodes) {
      assert.ok(c.shortcut.includes('$'), `Shortcut missing $ delimiter: ${c.shortcut}`);
      const matches = Array.from(c.shortcut.matchAll(/\$([^$]+)\$/g));
      assert.ok(matches.length > 0, `Expected KaTeX span in shortcut: ${c.shortcut}`);
      for (const m of matches) {
        assert.doesNotThrow(() => {
          katex.renderToString(m[1].trim(), { displayMode: true, throwOnError: true });
        });
      }
    }
  }
});
