import type { SubjectTag } from '../types/index.ts';
import { SAMPLE_30_QUESTIONS } from '../data/mockExamData.ts';
import {
  EXAM_CATEGORIES,
  type AIMCQQuestion,
  type AIModelOption,
  type AIProviderType,
  type ExamCategory,
  type StudyPlanDay,
} from '../types/aiSystem.ts';
import {
  deduplicateQuestions,
  validateMCQItem,
} from '../utils/aiQuestionValidation.ts';
import { balanceQuestionSetOptions } from '../utils/questionOptions.ts';
import {
  appendUsageLog,
  checkAndReserveRateLimit,
  loadStoreState,
} from './store.ts';

function isGeminiModel(model: string): boolean {
  return model.startsWith('gemini-');
}

function resolveProviderAndModel(
  requestedModel?: AIModelOption,
  requestedProvider?: AIProviderType
): { provider: AIProviderType; model: AIModelOption } {
  const state = loadStoreState();
  const model = requestedModel || state.aiConfig.model || 'gemini-4-hydrogen';
  let provider: AIProviderType = requestedProvider || state.aiConfig.provider || 'gemini';

  if (requestedModel) {
    provider = isGeminiModel(requestedModel) ? 'gemini' : 'groq';
  }

  if (provider === 'groq' && isGeminiModel(model)) {
    return { provider: 'groq', model: 'openai/gpt-oss-120b' };
  }
  if (provider === 'gemini' && !isGeminiModel(model)) {
    return { provider: 'gemini', model: 'gemini-4-hydrogen' };
  }

  return { provider, model };
}

export async function callActiveAIChatCompletion(params: {
  systemInstruction: string;
  prompt: string;
  requestedModel?: AIModelOption;
}): Promise<{ text: string; provider: AIProviderType; model: AIModelOption }> {
  const { provider, model } = resolveProviderAndModel(params.requestedModel);
  const topicLine = params.prompt.trim().slice(0, 140);

  return {
    text: `Built-in local syllabus controller active (${provider}:${model}). Request noted: "${topicLine}". Daily 7:00 PM Grand Tests, 500-topic rotation, and curated MCQ bank run locally without external AI API keys.`,
    provider,
    model,
  };
}

export async function testAIConnectivity(
  requestedModel?: AIModelOption,
  requestedProvider?: AIProviderType
): Promise<{
  ok: boolean;
  provider: AIProviderType;
  model: string;
  latencyMs: number;
  message: string;
}> {
  const { provider, model } = resolveProviderAndModel(requestedModel, requestedProvider);
  const limitCheck = checkAndReserveRateLimit();
  if (!limitCheck.allowed) {
    return {
      ok: false,
      provider,
      model,
      latencyMs: 0,
      message: limitCheck.reason || 'Rate limit reached.',
    };
  }

  const startedAt = Date.now();
  const latencyMs = Math.max(1, Date.now() - startedAt);
  appendUsageLog({
    operation: 'connectivity_test',
    model: `local:${model}`,
    status: 'success',
    latencyMs,
    itemsGenerated: 0,
    message: 'Built-in key-free local syllabus & question engine active.',
  });

  return {
    ok: true,
    provider,
    model,
    latencyMs,
    message: `Built-in key-free local question engine active (${model}) — zero external API keys required.`,
  };
}

export async function testGeminiConnectivity(
  requestedModel?: AIModelOption,
  requestedProvider?: AIProviderType
) {
  return testAIConnectivity(requestedModel, requestedProvider);
}

function normalizeTargetDifficulty(
  diff?: 'easy' | 'medium' | 'hard' | 'mixed',
  index = 0
): 'easy' | 'medium' | 'hard' {
  if (diff && diff !== 'mixed') return diff;
  const cycle: Array<'easy' | 'medium' | 'hard'> = ['easy', 'medium', 'hard'];
  return cycle[index % cycle.length];
}

function buildSyllabusBankCandidate(params: {
  idx: number;
  seedTag: string;
  subject: SubjectTag;
  topic: string;
  examCategory: ExamCategory;
  difficulty: 'easy' | 'medium' | 'hard';
  weekNumber?: number;
  dayNumber?: number;
  baseQuestion?: {
    text: string;
    options: [string, string, string, string];
    correctIndex: number;
    explanation: string;
  };
}): AIMCQQuestion {
  const nowIso = new Date().toISOString();

  if (params.baseQuestion) {
    return {
      id: `local_${params.seedTag}_${params.idx}_${Math.random().toString(36).slice(2, 6)}`,
      qIndex: params.idx,
      text: params.baseQuestion.text,
      options: [...params.baseQuestion.options] as [string, string, string, string],
      correctIndex: params.baseQuestion.correctIndex,
      subject: params.subject,
      topic: params.topic,
      difficulty: params.difficulty,
      explanation:
        params.baseQuestion.explanation ||
        `Core syllabus concept review for ${params.topic} (${params.subject}).`,
      examCategory: params.examCategory,
      sourceType: 'ai_generated',
      referenceNote: `Built-in Syllabus Practice (${params.examCategory})`,
      reviewStatus: 'pending',
      ...(params.weekNumber ? { weekNumber: params.weekNumber } : {}),
      ...(params.dayNumber ? { dayNumber: params.dayNumber } : {}),
      createdAt: nowIso,
    };
  }

  const a = 12 + ((params.idx * 7) % 35);
  const b = 4 + ((params.idx * 5) % 19);
  const templates: Array<{
    text: string;
    options: [string, string, string, string];
    correctIndex: number;
    explanation: string;
  }> = [
    {
      text: `[${params.examCategory} · Set ${params.seedTag}-${params.idx + 1}] Under timed 10-second speed rules for ${params.topic}, if a candidate scores ${a} positive marks and incurs ${b} incorrect attempts (-0.25 penalty each), what is the net score?`,
      options: [
        `${(a - b * 0.25).toFixed(2)}`,
        `${(a - b * 0.5).toFixed(2)}`,
        `${(a + b * 0.25).toFixed(2)}`,
        `${(a - b).toFixed(2)}`,
      ],
      correctIndex: 0,
      explanation: `With +1.0 for each right answer and -0.25 for each wrong answer, net score = ${a} - (0.25 × ${b}) = ${(a - b * 0.25).toFixed(2)}.`,
    },
    {
      text: `[${params.examCategory} · Set ${params.seedTag}-${params.idx + 1}] In ${params.subject} (${params.topic}), a base quantity ${a * 4} increases by 25% and then decreases by 20%. What is the final value?`,
      options: [
        `${a * 4 + 4}`,
        `${a * 4}`,
        `${a * 4 - 4}`,
        `${a * 5}`,
      ],
      correctIndex: 1,
      explanation: `+25% followed by -20% yields a net multiplier of 1.25 × 0.80 = 1.00, returning the exact base value ${a * 4}.`,
    },
    {
      text: `[${params.examCategory} · Set ${params.seedTag}-${params.idx + 1}] Solving a ${params.topic} drill of ${a + b} items at ${b * 5} seconds per item vs 10s reflex target saves how many total seconds compared to 15s per item?`,
      options: [
        `${(a + b) * 3} sec`,
        `${(a + b) * 5} sec`,
        `${(a + b) * 7} sec`,
        `${(a + b) * 2} sec`,
      ],
      correctIndex: 1,
      explanation: `Saving (15 - 10) = 5 seconds per question across ${a + b} questions saves ${(a + b) * 5} seconds overall.`,
    },
    {
      text: `[${params.examCategory} · Set ${params.seedTag}-${params.idx + 1}] Which strategy maximizes percentile in ${params.topic} (${params.subject}) when negative marking is -0.25?`,
      options: [
        'Guessing all unattempted items randomly',
        'Skipping low-confidence traps after 8s verification',
        'Spending 45 seconds on a single question',
        'Leaving the first 10 solvable items blank',
      ],
      correctIndex: 1,
      explanation: 'Skipping blind guesses prevents cumulative -0.25 negative losses while preserving speed across solvable questions.',
    },
  ];

  const chosen = templates[params.idx % templates.length];
  return {
    id: `local_${params.seedTag}_${params.idx}_${Math.random().toString(36).slice(2, 6)}`,
    qIndex: params.idx,
    text: chosen.text,
    options: chosen.options,
    correctIndex: chosen.correctIndex,
    subject: params.subject,
    topic: params.topic,
    difficulty: params.difficulty,
    explanation: chosen.explanation,
    examCategory: params.examCategory,
    sourceType: 'ai_generated',
    referenceNote: `Built-in Syllabus Practice (${params.examCategory})`,
    reviewStatus: 'pending',
    ...(params.weekNumber ? { weekNumber: params.weekNumber } : {}),
    ...(params.dayNumber ? { dayNumber: params.dayNumber } : {}),
    createdAt: nowIso,
  };
}

export async function generateAIMCQBatch(params: {
  count: number;
  examCategory: ExamCategory;
  subject?: SubjectTag | 'Mixed';
  topic?: string;
  difficulty?: 'easy' | 'medium' | 'hard' | 'mixed';
  weekNumber?: number;
  dayNumber?: number;
  operation?: 'generate_mcqs' | 'generate_qotd' | 'generate_daily_exam';
  existingPool?: { id: string; text: string }[];
}): Promise<{
  accepted: AIMCQQuestion[];
  rejectedCount: number;
  duplicateCount: number;
  model: string;
}> {
  const state = loadStoreState();
  const limitCheck = checkAndReserveRateLimit();
  if (!limitCheck.allowed) {
    appendUsageLog({
      operation: params.operation || 'generate_mcqs',
      model: 'local:syllabus-engine',
      status: 'rate_limited',
      latencyMs: 0,
      itemsGenerated: 0,
      message: limitCheck.reason,
    });
    throw new Error(limitCheck.reason);
  }

  const startedAt = Date.now();
  const safeCount = Math.max(1, Math.min(15, Math.round(params.count)));
  const safeCategory: ExamCategory = EXAM_CATEGORIES.includes(params.examCategory)
    ? params.examCategory
    : 'SSC';
  const targetSubjects: SubjectTag[] =
    !params.subject || params.subject === 'Mixed'
      ? [
          'Quantitative Aptitude',
          'Reasoning & Intelligence',
          'General Awareness',
          'English Comprehension',
        ]
      : [params.subject];
  const topicLabel = (params.topic || 'General Competitive Syllabus').trim();

  const poolTexts = new Set(
    (params.existingPool || state.questionPool || []).map((q) =>
      q.text.trim().toLowerCase().replace(/\s+/g, ' ')
    )
  );

  const rawCandidates: AIMCQQuestion[] = [];
  const seedSources = [
    ...SAMPLE_30_QUESTIONS,
    ...(state.questionPool || []),
  ].filter((q) => !poolTexts.has(q.text.trim().toLowerCase().replace(/\s+/g, ' ')));

  const subjectMatched = seedSources.filter((q) => targetSubjects.includes(q.subject));
  const combinedSeeds = [...subjectMatched, ...seedSources];
  const seedTag = `${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

  for (let i = 0; i < safeCount; i++) {
    const subj = targetSubjects[i % targetSubjects.length];
    const diff = normalizeTargetDifficulty(params.difficulty, i);
    const seed = combinedSeeds[i];

    const candidate = buildSyllabusBankCandidate({
      idx: i,
      seedTag,
      subject: seed?.subject && targetSubjects.includes(seed.subject) ? seed.subject : subj,
      topic: topicLabel || seed?.topic || 'General Syllabus',
      examCategory: safeCategory,
      difficulty: diff,
      weekNumber: params.weekNumber,
      dayNumber: params.dayNumber,
      baseQuestion:
        seed && params.operation !== 'generate_daily_exam'
          ? {
              text: seed.text,
              options: seed.options,
              correctIndex: seed.correctIndex,
              explanation: seed.explanation,
            }
          : undefined,
    });

    if (validateMCQItem(candidate).valid) {
      rawCandidates.push(candidate);
    }
  }

  const { unique, duplicateCount } = deduplicateQuestions(
    rawCandidates,
    params.existingPool || state.questionPool
  );

  const balancedAccepted = balanceQuestionSetOptions(
    unique,
    `${safeCategory}:${topicLabel}:${startedAt}`
  );

  const latencyMs = Math.max(1, Date.now() - startedAt);
  appendUsageLog({
    operation: params.operation || 'generate_mcqs',
    model: 'local:syllabus-engine',
    status: 'success',
    latencyMs,
    itemsGenerated: balancedAccepted.length,
    message: `Generated ${balancedAccepted.length} curated MCQ(s) locally for ${safeCategory} (${duplicateCount} dup skipped).`,
  });

  return {
    accepted: balancedAccepted,
    rejectedCount: Math.max(0, safeCount - rawCandidates.length),
    duplicateCount,
    model: 'local:syllabus-engine',
  };
}

export interface MCQBatchGeneratorParams {
  count: number;
  examCategory: ExamCategory;
  subject?: SubjectTag | 'Mixed';
  topic?: string;
  difficulty?: 'easy' | 'medium' | 'hard' | 'mixed';
  weekNumber?: number;
  dayNumber?: number;
  operation?: 'generate_mcqs' | 'generate_qotd' | 'generate_daily_exam';
  existingPool?: { id: string; text: string }[];
}

export type MCQBatchGeneratorFn = (
  params: MCQBatchGeneratorParams
) => Promise<{
  accepted: AIMCQQuestion[];
  rejectedCount: number;
  duplicateCount: number;
  model: string;
}>;

function isFatalGenerationError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('not configured') ||
    lower.includes('daily ai request limit') ||
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied') ||
    lower.includes('401') ||
    lower.includes('403')
  );
}

/**
 * Iteratively generates and deduplicates MCQs across up to `maxAttempts` calls
 * until `targetCount` unique valid questions are collected.
 */
export async function generateExactAIMCQCount(params: {
  targetCount: number;
  examCategory: ExamCategory;
  subject?: SubjectTag | 'Mixed';
  topic?: string;
  difficulty?: 'easy' | 'medium' | 'hard' | 'mixed';
  weekNumber?: number;
  dayNumber?: number;
  operation?: 'generate_mcqs' | 'generate_qotd' | 'generate_daily_exam';
  existingPool?: { id: string; text: string }[];
  maxAttempts?: number;
  batchGenerator?: MCQBatchGeneratorFn;
}): Promise<{
  accepted: AIMCQQuestion[];
  rejectedCount: number;
  duplicateCount: number;
  model: string;
  attempts: number;
  lastError?: string;
}> {
  const safeTarget = Math.max(1, Math.min(50, Math.round(params.targetCount)));
  const maxAttempts = Math.max(1, Math.min(12, params.maxAttempts ?? 8));
  const generator = params.batchGenerator ?? generateAIMCQBatch;
  const basePool = params.existingPool || [];

  const collected: AIMCQQuestion[] = [];
  let rejectedCount = 0;
  let duplicateCount = 0;
  let model = 'local:syllabus-engine';
  let attempts = 0;
  let lastError: string | undefined;

  while (collected.length < safeTarget && attempts < maxAttempts) {
    const remaining = safeTarget - collected.length;
    const askCount = Math.min(12, attempts > 0 && remaining < 12 ? remaining + 2 : remaining);
    attempts += 1;

    try {
      const batch = await generator({
        count: askCount,
        examCategory: params.examCategory,
        subject: params.subject,
        topic: params.topic,
        difficulty: params.difficulty,
        weekNumber: params.weekNumber,
        dayNumber: params.dayNumber,
        operation: params.operation,
        existingPool: [...collected, ...basePool],
      });

      model = batch.model || model;
      rejectedCount += batch.rejectedCount || 0;
      duplicateCount += batch.duplicateCount || 0;

      if (batch.accepted.length > 0) {
        const deduped = deduplicateQuestions(batch.accepted, [...collected, ...basePool]);
        duplicateCount += deduped.duplicateCount;
        const neededNow = safeTarget - collected.length;
        for (const item of deduped.unique.slice(0, neededNow)) {
          collected.push({ ...item, qIndex: collected.length });
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      lastError = msg;
      if (isFatalGenerationError(msg)) {
        break;
      }
    }
  }

  const finalBalanced = balanceQuestionSetOptions(
    collected.slice(0, safeTarget),
    `${params.examCategory}:${params.topic || ''}:exact:${collected.length}`
  ).map((q, idx) => ({ ...q, qIndex: idx }));

  return {
    accepted: finalBalanced,
    rejectedCount,
    duplicateCount,
    model,
    attempts,
    ...(lastError ? { lastError } : {}),
  };
}

export async function generateTopicRefinement(
  day: StudyPlanDay
): Promise<{
  topic: string;
  topicDescription: string;
  learningObjectives: string[];
}> {
  const startedAt = Date.now();
  const categories = day.recommendedExamCategories.join(', ') || 'SSC, Banking, Railways';

  appendUsageLog({
    operation: 'generate_topic_notes',
    model: 'local:syllabus-engine',
    status: 'success',
    latencyMs: Math.max(1, Date.now() - startedAt),
    itemsGenerated: 1,
    message: `Refined topic ${day.dayKey} locally`,
  });

  return {
    topic: day.topic,
    topicDescription: `${day.topic} — focused 10-second reflex mastery for ${day.subject} covering ${categories}.`,
    learningObjectives: [
      `Master core shortcuts & high-frequency patterns in ${day.topic}.`,
      'Solve mixed-difficulty questions under the 10-second per-MCQ countdown.',
      'Eliminate negative-marking traps (-0.25) with rapid verification checks.',
    ],
  };
}
