import test from 'node:test';
import assert from 'node:assert/strict';
import type { Question } from '../types/index.ts';
import {
  balanceQuestionSetOptions,
  canSafelyShuffleOptions,
  shuffleQuestionOptions,
} from './questionOptions.ts';
import { SAMPLE_30_QUESTIONS } from '../data/mockExamData.ts';
import { getDiagnosticQuestions } from './diagnosticQuiz.ts';

function makeDummyQuestion(idx: number, correctIndex = 0): Question {
  return {
    id: `test_q_${idx}`,
    qIndex: idx,
    text: `Sample question number ${idx + 1}?`,
    options: [
      `Correct answer ${idx + 1}`,
      `Distractor B ${idx + 1}`,
      `Distractor C ${idx + 1}`,
      `Distractor D ${idx + 1}`,
    ],
    optionsTe: [
      `సరైన సమాధానం ${idx + 1}`,
      `తప్పు B ${idx + 1}`,
      `తప్పు C ${idx + 1}`,
      `తప్పు D ${idx + 1}`,
    ],
    optionsHi: [
      `सही उत्तर ${idx + 1}`,
      `गलत B ${idx + 1}`,
      `गलत C ${idx + 1}`,
      `गलत D ${idx + 1}`,
    ],
    correctIndex,
    subject: 'Quantitative Aptitude',
    topic: 'Percentages',
    difficulty: 'medium',
    explanation: 'Sample step-by-step explanation.',
  };
}

test('balanceQuestionSetOptions distributes correctIndex evenly across A, B, C, D and preserves answer text', () => {
  const allOptionA = Array.from({ length: 24 }, (_, idx) => makeDummyQuestion(idx, 0));
  const balanced = balanceQuestionSetOptions(allOptionA, 'unit_seed_24');

  const counts = [0, 0, 0, 0];
  balanced.forEach((q, idx) => {
    assert.ok(q.correctIndex >= 0 && q.correctIndex <= 3);
    counts[q.correctIndex] += 1;

    // Correct text & localized options stay synced to correctIndex
    assert.equal(q.options[q.correctIndex], `Correct answer ${idx + 1}`);
    assert.equal(q.optionsTe?.[q.correctIndex], `సరైన సమాధానం ${idx + 1}`);
    assert.equal(q.optionsHi?.[q.correctIndex], `सही उत्तर ${idx + 1}`);
  });

  // 24 items in 4-slot cycles -> exact 6 of each slot A, B, C, D
  assert.deepEqual(counts, [6, 6, 6, 6]);
});

test('canSafelyShuffleOptions skips positional or aggregate choices and leaves locked keys untouched', () => {
  assert.equal(
    canSafelyShuffleOptions(['Part A', 'Part B ("have" -> "has")', 'Part C', 'Part D']),
    false
  );
  assert.equal(
    canSafelyShuffleOptions(['Option 1', 'Option 2', 'All of the above', 'Only 1']),
    false
  );
  assert.equal(
    canSafelyShuffleOptions(['Both A and B', 'Only A', 'Only B', 'Neither']),
    false
  );
  assert.equal(canSafelyShuffleOptions(['12%', '15%', '18%', '20%']), true);

  const positionalQ: Question = {
    ...makeDummyQuestion(99, 1),
    options: ['Part A', 'Part B', 'Part C', 'Part D'],
  };
  assert.deepEqual(shuffleQuestionOptions(positionalQ, 3), positionalQ);

  const lockedQ: Question = {
    ...makeDummyQuestion(100, -1),
  };
  assert.deepEqual(balanceQuestionSetOptions([lockedQ]), [lockedQ]);
});

test('SAMPLE_30_QUESTIONS balances options A-D and preserves translations and positional items', () => {
  const counts = [0, 0, 0, 0];
  SAMPLE_30_QUESTIONS.forEach((q) => {
    assert.ok(q.correctIndex >= 0 && q.correctIndex <= 3);
    counts[q.correctIndex] += 1;
  });

  // All 4 options A, B, C, D must be well represented and none > 40%
  assert.ok(counts.every((count) => count >= 5 && count <= 12), `Unexpected counts: ${counts}`);

  // Verify q1 multilingual options remain aligned to Article 14
  const q1 = SAMPLE_30_QUESTIONS.find((q) => q.id === 'q1');
  assert.ok(q1);
  assert.equal(q1.options[q1.correctIndex], 'Article 14');
  assert.equal(q1.optionsTe?.[q1.correctIndex], 'అధికరణ 14');
  assert.equal(q1.optionsHi?.[q1.correctIndex], 'अनुच्छेद 14');

  // Verify positional error-detection item q34 keeps Part A..D order intact
  const q34 = SAMPLE_30_QUESTIONS.find((q) => q.id === 'q34');
  assert.ok(q34);
  assert.equal(q34.correctIndex, 1);
  assert.ok(q34.options[1].startsWith('Part B'));
});

test('getDiagnosticQuestions selects 3 questions with distinct option slots', () => {
  const diag = getDiagnosticQuestions(SAMPLE_30_QUESTIONS);
  assert.equal(diag.length, 3);
  const distinctSlots = new Set(diag.map((q) => q.correctIndex));
  assert.equal(distinctSlots.size, 3);
});

test('balanceQuestionSetOptions rotates A/B/C evenly when Option D is "None of the above"', () => {
  const legacySet: Question[] = Array.from({ length: 12 }, (_, idx) => ({
    ...makeDummyQuestion(idx, 0),
    options: [
      `Primary formulation ${idx + 1}`,
      `Distractor B ${idx + 1}`,
      `Distractor C ${idx + 1}`,
      'None of the above options can be mathematically or logically justified.',
    ],
  }));

  const balanced = balanceQuestionSetOptions(legacySet, 'legacy_none_above');
  const counts = [0, 0, 0, 0];
  balanced.forEach((q, idx) => {
    counts[q.correctIndex] += 1;
    assert.equal(q.options[3], 'None of the above options can be mathematically or logically justified.');
    assert.equal(q.options[q.correctIndex], `Primary formulation ${idx + 1}`);
  });
  assert.deepEqual(counts, [4, 4, 4, 0]);
});
