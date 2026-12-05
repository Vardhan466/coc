import test from 'node:test';
import assert from 'node:assert/strict';
import type { AIMCQQuestion } from '../types/aiSystem';
import {
  buildPracticeReviewItems,
  canChangePracticeAnswer,
  isPracticeFeedbackMode,
  shouldRevealImmediateFeedback,
} from './practiceSessionMode';

const SAMPLE_QS: AIMCQQuestion[] = [
  {
    id: 'q1',
    qIndex: 0,
    subject: 'Quantitative Aptitude',
    topic: 'Percentages',
    text: 'What is 25% of 200?',
    options: ['40', '50', '60', '75'],
    correctIndex: 1,
    difficulty: 'easy',
    explanation: '0.25 * 200 = 50',
    examCategory: 'SSC',
    sourceType: 'admin_curated',
    referenceNote: 'Sample practice bank',
    reviewStatus: 'approved',
    createdAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'q2',
    qIndex: 1,
    subject: 'General Awareness',
    topic: 'Polity',
    text: 'Which article guarantees equality before law?',
    options: ['Article 14', 'Article 19', 'Article 21', 'Article 32'],
    correctIndex: 0,
    difficulty: 'easy',
    explanation: 'Article 14 covers equality before law.',
    examCategory: 'SSC',
    sourceType: 'admin_curated',
    referenceNote: 'Sample practice bank',
    reviewStatus: 'approved',
    createdAt: '2026-01-01T00:00:00Z',
  },
];

test('isPracticeFeedbackMode validates supported modes', () => {
  assert.equal(isPracticeFeedbackMode('exam'), true);
  assert.equal(isPracticeFeedbackMode('early_preview'), true);
  assert.equal(isPracticeFeedbackMode('other'), false);
});

test('exam mode hides immediate feedback and allows changing selections before completion', () => {
  assert.equal(shouldRevealImmediateFeedback('exam', false), false);
  assert.equal(shouldRevealImmediateFeedback('exam', true), false);
  assert.equal(canChangePracticeAnswer('exam', false), true);
  assert.equal(canChangePracticeAnswer('exam', true), true);
});

test('early preview mode reveals feedback on click and locks selection', () => {
  assert.equal(shouldRevealImmediateFeedback('early_preview', false), false);
  assert.equal(shouldRevealImmediateFeedback('early_preview', true), true);
  assert.equal(canChangePracticeAnswer('early_preview', false), true);
  assert.equal(canChangePracticeAnswer('early_preview', true), false);
});

test('buildPracticeReviewItems produces complete post-test key and outcome review', () => {
  const items = buildPracticeReviewItems(SAMPLE_QS, { q1: 1, q2: 2 });
  assert.equal(items.length, 2);
  assert.equal(items[0].isCorrect, true);
  assert.equal(items[0].selectedIndex, 1);
  assert.equal(items[0].correctIndex, 1);
  assert.equal(items[1].isCorrect, false);
  assert.equal(items[1].selectedIndex, 2);
  assert.equal(items[1].correctIndex, 0);
  assert.equal(items[1].question.explanation, 'Article 14 covers equality before law.');
});
