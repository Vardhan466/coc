import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AIMCQQuestion } from '../types/aiSystem.ts';
import {
  generateAndAttachDailyTopicMCQs,
  synchronizeDailyPaperStatus,
} from './dailyExamRunner.ts';
import type { MCQBatchGeneratorFn } from './geminiService.ts';
import {
  buildOrGetDailyExamForDate,
  getOrAssignDailyTopicForDate,
  loadStoreState,
  resetStoreMemoryForTests,
} from './store.ts';

const TEMP_STORE_FILE = path.join(
  os.tmpdir(),
  `coc-daily-runner-test-${process.pid}-${Date.now()}.json`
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

function makeTopicMcq(idx: number, tag: string, topic: string, subject: AIMCQQuestion['subject']): AIMCQQuestion {
  return {
    id: `daily_${tag}_${idx}`,
    qIndex: idx,
    text: `All-India Daily Exam Question ${tag}-${idx} covering ${topic}: analyze statement ${idx}.`,
    options: [`Choice A ${idx}`, `Choice B ${idx}`, `Choice C ${idx}`, `Choice D ${idx}`],
    correctIndex: idx % 4,
    subject,
    topic,
    difficulty: idx % 3 === 0 ? 'hard' : idx % 2 === 0 ? 'medium' : 'easy',
    explanation: `Official AI explanation ${tag}-${idx} for ${topic}.`,
    examCategory: 'SSC',
    sourceType: 'ai_generated',
    referenceNote: 'AI-Generated Syllabus Practice (SSC)',
    reviewStatus: 'pending',
    createdAt: '2026-12-25T10:00:00.000Z',
  };
}

test('generateAndAttachDailyTopicMCQs collects all 30 unique auto-approved AI MCQs across top-up rounds', async () => {
  if (fs.existsSync(TEMP_STORE_FILE)) fs.unlinkSync(TEMP_STORE_FILE);
  resetStoreMemoryForTests();

  const targetDate = '2026-12-25';
  const topic = getOrAssignDailyTopicForDate(targetDate);

  let round = 0;
  const mockBatchGenerator: MCQBatchGeneratorFn = async () => {
    round += 1;
    const counts = [11, 10, 9];
    const n = counts[round - 1] ?? 5;
    return {
      accepted: Array.from({ length: n }, (_, i) =>
        makeTopicMcq(i + 1, `R${round}`, topic.topic, topic.subject)
      ),
      rejectedCount: 0,
      duplicateCount: 0,
      model: 'local:builtin-syllabus-bank',
    };
  };

  const res = await generateAndAttachDailyTopicMCQs(targetDate, true, {
    batchGenerator: mockBatchGenerator,
    maxAttempts: 6,
  });

  assert.equal(res.totalTopicAiCount, 30);
  assert.equal(res.generatedCount, 30);
  assert.equal(res.paper.questions.length, 30);
  assert.equal(res.meta?.status, 'complete');
  assert.equal(res.meta?.aiGeneratedCount, 30);
  assert.ok(res.paper.questions.every((q) => (q as Partial<AIMCQQuestion>).sourceType === 'ai_generated'));
});

test('synchronizeDailyPaperStatus marks past dates (< todayIST) as results_published', () => {
  const pastDate = '2025-01-10';
  buildOrGetDailyExamForDate(pastDate, true);
  synchronizeDailyPaperStatus('2025-01-10');
  const state = loadStoreState();
  assert.equal(state.dailyPapers[pastDate]?.status, 'results_published');
});
