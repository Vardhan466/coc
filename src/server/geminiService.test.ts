import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AIMCQQuestion } from '../types/aiSystem.ts';
import { generateExactAIMCQCount, type MCQBatchGeneratorFn } from './geminiService.ts';
import { resetStoreMemoryForTests } from './store.ts';

const TEMP_STORE_FILE = path.join(
  os.tmpdir(),
  `coc-gemini-svc-test-${process.pid}-${Date.now()}.json`
);
let prevStoreEnv: string | undefined;

test.before(() => {
  prevStoreEnv = process.env.AI_STORE_FILE_PATH;
  process.env.AI_STORE_FILE_PATH = TEMP_STORE_FILE;
  resetStoreMemoryForTests();
});

test.after(() => {
  resetStoreMemoryForTests();
  if (prevStoreEnv === undefined) delete process.env.AI_STORE_FILE_PATH;
  else process.env.AI_STORE_FILE_PATH = prevStoreEnv;
  if (fs.existsSync(TEMP_STORE_FILE)) fs.unlinkSync(TEMP_STORE_FILE);
});

function makeMcq(idx: number, tag = 'Q'): AIMCQQuestion {
  return {
    id: `mcq_${tag}_${idx}`,
    qIndex: idx,
    text: `Distinct Competitive Exam Question ${tag} #${idx}: What is the historical significance of event ${idx}?`,
    options: [`Option A ${idx}`, `Option B ${idx}`, `Option C ${idx}`, `Option D ${idx}`],
    correctIndex: idx % 4,
    subject: 'General Awareness',
    topic: 'Maratha Empire',
    difficulty: 'medium',
    explanation: `Verified explanation for question ${tag} #${idx}.`,
    examCategory: 'SSC',
    sourceType: 'ai_generated',
    referenceNote: 'AI-Generated Syllabus Practice (SSC)',
    reviewStatus: 'pending',
    createdAt: '2026-11-17T10:00:00.000Z',
  };
}

test('generateExactAIMCQCount iterates, deduplicates, recovers transient failures, and trims to exact targetCount 30', async () => {
  let callNum = 0;
  const mockGenerator: MCQBatchGeneratorFn = async (params) => {
    callNum += 1;
    if (callNum === 1) {
      // Round 1 returns 12 unique items
      return {
        accepted: Array.from({ length: 12 }, (_, i) => makeMcq(i + 1, 'R1')),
        rejectedCount: 1,
        duplicateCount: 0,
        model: 'local:syllabus-engine',
      };
    }
    if (callNum === 2) {
      // Simulate transient timeout in round 2
      throw new Error('Transient socket timeout');
    }
    if (callNum === 3) {
      // Round 3 includes 2 duplicates from Round 1 + 10 new unique items
      return {
        accepted: [
          makeMcq(1, 'R1'),
          makeMcq(2, 'R1'),
          ...Array.from({ length: 10 }, (_, i) => makeMcq(i + 1, 'R3')),
        ],
        rejectedCount: 0,
        duplicateCount: 0,
        model: 'local:syllabus-engine',
      };
    }
    // Round 4 returns extra items so exact slicing is verified
    return {
      accepted: Array.from({ length: params.count + 4 }, (_, i) => makeMcq(i + 1, 'R4')),
      rejectedCount: 0,
      duplicateCount: 0,
      model: 'local:syllabus-engine',
    };
  };

  const result = await generateExactAIMCQCount({
    targetCount: 30,
    examCategory: 'SSC',
    subject: 'General Awareness',
    topic: 'Maratha Empire',
    maxAttempts: 6,
    batchGenerator: mockGenerator,
  });

  assert.equal(result.accepted.length, 30);
  assert.equal(result.attempts, 4);
  assert.equal(result.rejectedCount, 1);
  assert.ok(result.duplicateCount >= 2);
  assert.equal(result.accepted[0].qIndex, 0);
  assert.equal(result.accepted[29].qIndex, 29);
});
