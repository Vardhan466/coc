import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Question, SubjectTag, TestPaper, UserProfile } from '../types/index.ts';
import type {
  AIMCQQuestion,
  AIModelOption,
  AIProviderConfig,
  AIProviderType,
  AIStatusSummary,
  AIUsageLog,
  AdminTopicsOverview,
  DailyExamScheduleConfig,
  DailyPaperGenerationMeta,
  ExamCategory,
  StudyPlanDay,
  StudyPlanOverride,
  TopicPoolStats,
} from '../types/aiSystem.ts';
import { SAMPLE_40_QUESTIONS } from '../data/mockExamData.ts';
import { getTodayIsoDateIST } from '../utils/istTime.ts';
import {
  TOTAL_SYLLABUS_TOPICS,
  findStudyPlanDayByKey,
  generate100WeekSyllabus,
  resolveCurrentStudyDay,
  shiftIsoDate,
} from '../utils/syllabus100Weeks.ts';
import { deduplicateQuestions } from '../utils/aiQuestionValidation.ts';
import {
  balanceQuestionSetOptions,
  canSafelyShuffleOptions,
  canShuffleFirstThreeKeepFourthFixed,
  shuffleQuestionOptions,
} from '../utils/questionOptions.ts';
import {
  filterVisibleAdminScheduledTests,
  LEGACY_HARDCODED_SCHEDULED_TEST_IDS,
} from '../utils/scheduledTestsPolicy.ts';
import { normalizeIndianStateName } from '../utils/adminStudentCensus.ts';
import {
  buildConductedDailyTestsList,
  type ConductedDailyTestPracticeItem,
} from '../utils/conductedDailyTests.ts';
import {
  getMonthlyGrandTestQuota,
  validateGrandTestScheduleDate,
  type MonthlyGrandTestQuota,
} from '../utils/grandTestEngine.ts';

export interface PersistentAIStoreState {
  aiConfig: AIProviderConfig;
  scheduleConfig: DailyExamScheduleConfig;
  questionOfTheDay: {
    istDate: string;
    question: AIMCQQuestion;
  };
  questionPool: AIMCQQuestion[];
  syllabusOverrides: Record<string, StudyPlanOverride>;
  dailyPapers: Record<string, TestPaper>;
  dailyPaperGenerationMeta?: Record<string, DailyPaperGenerationMeta>;
  scheduledTests?: TestPaper[];
  adminRules?: string[];
  dailyTopicHistory?: Record<string, string>; // istDate (YYYY-MM-DD) -> dayKey (W001_D1..W100_D5)
  usedTopicKeys?: string[]; // ordered list of assigned dayKeys in current 500-topic cycle
  topicCycleCount?: number; // number of full 500-topic cycles completed
  studentDirectory?: UserProfile[];
  usageLogs: AIUsageLog[];
  dailyRequestCounts: Record<string, number>;
  lastSuccessfulCallAt?: string;
  lastError?: string;
}

const STORE_DIR = path.join(process.cwd(), '.data');
function getStoreFilePath(): string {
  return process.env.AI_STORE_FILE_PATH || path.join(STORE_DIR, 'ai-practice-store.json');
}

const MINUTE_REQUEST_TIMESTAMPS: number[] = [];

function normalizeTopicLabel(topic: string): string {
  return topic.trim().toLowerCase().replace(/\s+/g, ' ');
}

function mapDefaultExamCategory(subject: SubjectTag, index: number): ExamCategory {
  if (subject === 'Quantitative Aptitude') {
    return index % 2 === 0 ? 'SSC' : 'Banking';
  }
  if (subject === 'Reasoning & Intelligence') {
    return index % 2 === 0 ? 'RRB NTPC' : 'SI';
  }
  if (subject === 'General Awareness') {
    return index % 3 === 0 ? 'UPSC' : index % 3 === 1 ? 'APPSC' : 'TSPSC';
  }
  return 'General Competitive Examinations';
}

function createInitialQuestionPool(): AIMCQQuestion[] {
  const nowIso = new Date().toISOString();
  const basePool: AIMCQQuestion[] = SAMPLE_40_QUESTIONS.map((q, idx) => ({
    ...q,
    examCategory: mapDefaultExamCategory(q.subject, idx),
    sourceType: 'admin_curated',
    referenceNote: `Curated Syllabus Question Bank (${mapDefaultExamCategory(q.subject, idx)})`,
    reviewStatus: 'approved',
    createdAt: nowIso,
    approvedAt: nowIso,
    approvedBy: 'system-seed',
  }));
  return balanceQuestionSetOptions(basePool, 'coc_initial_pool_v1');
}

function createDefaultQotd(istDate: string): AIMCQQuestion {
  const baseQotd: AIMCQQuestion = {
    id: `qotd_${istDate}_default`,
    qIndex: 0,
    text: 'If the Reserve Bank of India raises the Repo Rate by 50 basis points while keeping CRR unchanged, which immediate monetary outcome is most likely in the banking system?',
    options: [
      'Commercial banks borrow funds at a higher cost, dampening short-term liquidity',
      'Commercial banks expand consumer lending due to lower marginal cost of funds',
      'Statutory Liquidity Ratio automatically drops below 18%',
      'M3 broad money supply expands proportionally in the interbank market',
    ],
    correctIndex: 0,
    subject: 'General Awareness',
    topic: 'Indian Economy & RBI Monetary Policy',
    difficulty: 'medium',
    examCategory: 'Banking',
    sourceType: 'ai_generated',
    referenceNote: 'AI-Generated Syllabus Practice (Banking & UPSC)',
    reviewStatus: 'approved',
    explanation:
      'Repo Rate is the policy rate at which the RBI lends short-term funds to commercial banks against government securities. Raising the Repo Rate increases borrowing costs for commercial banks, curbing surplus liquidity and tightening credit expansion.',
    createdAt: new Date().toISOString(),
    approvedAt: new Date().toISOString(),
  };
  const dateSeedSum = istDate.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const targetSlot = (dateSeedSum % 3) + 1; // places default QOTD across B, C, or D naturally
  return shuffleQuestionOptions(baseQotd, targetSlot, istDate);
}

function getDefaultStoreState(): PersistentAIStoreState {
  const todayIst = getTodayIsoDateIST();
  return {
    aiConfig: {
      provider: 'gemini',
      model: 'gemini-4-hydrogen',
      dailyRequestLimit: 250,
      perMinuteLimit: 30,
      retryAttempts: 2,
      autoGenerateDailyExam: true,
      autoGenerateQotd: true,
      updatedAt: new Date().toISOString(),
    },
    scheduleConfig: {
      timezone: 'Asia/Kolkata',
      questionGenerationTime: '18:00',
      examStartTime: '19:00',
      examEndTime: '19:15',
      answerKeyReleaseTime: '20:00',
      totalQuestions: 30,
      examDurationSeconds: 300,
      questionDurationSeconds: 10,
      cohortStartDate: '2026-10-01',
      leaderboardVisibility: 'public',
      updatedAt: new Date().toISOString(),
    },
    questionOfTheDay: {
      istDate: todayIst,
      question: createDefaultQotd(todayIst),
    },
    questionPool: createInitialQuestionPool(),
    syllabusOverrides: {},
    dailyPapers: {},
    dailyPaperGenerationMeta: {},
    scheduledTests: [],
    adminRules: [],
    dailyTopicHistory: {},
    usedTopicKeys: [],
    topicCycleCount: 1,
    studentDirectory: [],
    usageLogs: [],
    dailyRequestCounts: {},
  };
}

let memoryState: PersistentAIStoreState | null = null;
let loadedStoreFilePath: string | null = null;

export function resetStoreMemoryForTests(): void {
  memoryState = null;
  loadedStoreFilePath = null;
  MINUTE_REQUEST_TIMESTAMPS.length = 0;
}

export function loadStoreState(): PersistentAIStoreState {
  const storeFile = getStoreFilePath();
  if (memoryState && loadedStoreFilePath === storeFile) return memoryState;
  const fallback = getDefaultStoreState();

  try {
    if (fs.existsSync(storeFile)) {
      const raw = fs.readFileSync(storeFile, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistentAIStoreState>;
      const mergedAiConfig: AIProviderConfig = {
        ...fallback.aiConfig,
        ...(parsed.aiConfig || {}),
      };
      const validGroqModels: AIModelOption[] = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b'];
      if (mergedAiConfig.provider === 'groq' && !validGroqModels.includes(mergedAiConfig.model)) {
        mergedAiConfig.model = 'openai/gpt-oss-120b';
        mergedAiConfig.updatedAt = new Date().toISOString();
      }

      // Filter dailyTopicHistory & usedTopicKeys to valid 500-topic keys cleanly
      const validKeySet = new Set(generate100WeekSyllabus().map((d) => d.dayKey));
      const cleanHistory: Record<string, string> = {};
      if (parsed.dailyTopicHistory && typeof parsed.dailyTopicHistory === 'object') {
        for (const [dateKey, dayKey] of Object.entries(parsed.dailyTopicHistory)) {
          if (typeof dayKey === 'string' && validKeySet.has(dayKey)) {
            cleanHistory[dateKey] = dayKey;
          }
        }
      }
      const cleanUsedKeys = Array.isArray(parsed.usedTopicKeys)
        ? Array.from(new Set(parsed.usedTopicKeys.filter((k) => typeof k === 'string' && validKeySet.has(k))))
        : Object.values(cleanHistory);

      if (mergedAiConfig.perMinuteLimit < 24) {
        mergedAiConfig.perMinuteLimit = 30;
      }

      const rawPool =
        Array.isArray(parsed.questionPool) && parsed.questionPool.length > 0
          ? parsed.questionPool
          : fallback.questionPool;
      const eligiblePool = rawPool.filter(
        (q) =>
          q.correctIndex >= 0 &&
          q.correctIndex <= 3 &&
          (canSafelyShuffleOptions(q.options) || canShuffleFirstThreeKeepFourthFixed(q.options))
      );
      const poolCounts = [0, 0, 0, 0];
      eligiblePool.forEach((q) => {
        poolCounts[q.correctIndex] += 1;
      });
      const poolMax = Math.max(...poolCounts);
      const needsPoolRebalance = eligiblePool.length >= 4 && poolMax / eligiblePool.length > 0.42;
      const balancedPool = needsPoolRebalance
        ? balanceQuestionSetOptions(rawPool, 'coc_store_pool_rebalance_v2')
        : rawPool;

      const rawDailyPapers = parsed.dailyPapers || {};
      const todayIstNow = getTodayIsoDateIST();
      for (const [dateKey, paper] of Object.entries(rawDailyPapers)) {
        if (dateKey < todayIstNow && paper && Array.isArray(paper.questions) && paper.questions.length >= 4) {
          const elig = paper.questions.filter(
            (q) =>
              q.correctIndex >= 0 &&
              q.correctIndex <= 3 &&
              (canSafelyShuffleOptions(q.options) || canShuffleFirstThreeKeepFourthFixed(q.options))
          );
          const fullEligCount = elig.filter((q) => canSafelyShuffleOptions(q.options)).length;
          const counts = [0, 0, 0, 0];
          elig.forEach((q) => {
            counts[q.correctIndex] += 1;
          });
          const maxCount = Math.max(...counts);
          const minCount = Math.min(...counts);
          const isSkewed =
            elig.length >= 4 &&
            (maxCount / elig.length > 0.42 || (fullEligCount >= 12 && minCount === 0));
          if (isSkewed) {
            paper.questions = balanceQuestionSetOptions(paper.questions, `archive_v2_${dateKey}`);
          }
        }
      }

      const rawQotd = parsed.questionOfTheDay?.question
        ? parsed.questionOfTheDay
        : fallback.questionOfTheDay;
      if (
        rawQotd.question &&
        rawQotd.question.correctIndex === 0 &&
        rawQotd.question.id.endsWith('_default')
      ) {
        const sum = rawQotd.istDate.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
        rawQotd.question = shuffleQuestionOptions(rawQotd.question, (sum % 3) + 1, rawQotd.istDate);
      }

      memoryState = {
        ...fallback,
        ...parsed,
        aiConfig: mergedAiConfig,
        scheduleConfig: { ...fallback.scheduleConfig, ...(parsed.scheduleConfig || {}) },
        questionOfTheDay: rawQotd,
        questionPool: balancedPool,
        syllabusOverrides: parsed.syllabusOverrides || {},
        dailyPapers: rawDailyPapers,
        dailyPaperGenerationMeta: parsed.dailyPaperGenerationMeta || {},
        scheduledTests: Array.isArray(parsed.scheduledTests)
          ? filterVisibleAdminScheduledTests(parsed.scheduledTests)
          : [],
        adminRules: Array.isArray(parsed.adminRules) ? parsed.adminRules : [],
        dailyTopicHistory: cleanHistory,
        usedTopicKeys: cleanUsedKeys,
        topicCycleCount:
          typeof parsed.topicCycleCount === 'number' && parsed.topicCycleCount >= 1
            ? parsed.topicCycleCount
            : 1,
        studentDirectory: Array.isArray(parsed.studentDirectory) ? parsed.studentDirectory : [],
        usageLogs: Array.isArray(parsed.usageLogs) ? parsed.usageLogs : [],
        dailyRequestCounts: parsed.dailyRequestCounts || {},
      };
      loadedStoreFilePath = storeFile;
      return memoryState;
    }
  } catch (err) {
    console.warn('Initializing fresh AI practice store state:', err);
  }

  memoryState = fallback;
  loadedStoreFilePath = storeFile;
  saveStoreState(memoryState);
  return memoryState;
}

export function saveStoreState(state: PersistentAIStoreState): void {
  const storeFile = getStoreFilePath();
  memoryState = state;
  loadedStoreFilePath = storeFile;
  try {
    fs.mkdirSync(path.dirname(storeFile), { recursive: true });
    const tmpFile = `${storeFile}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmpFile, storeFile);
  } catch (err) {
    console.warn('Could not persist AI practice store to disk:', err);
  }
}

export function isGroqKeyConfigured(): boolean {
  return false;
}

export function isGeminiKeyConfigured(): boolean {
  return false;
}

export function isActiveProviderKeyConfigured(_providerOverride?: AIProviderType): boolean {
  return true;
}

export function getAIStatusSummary(): AIStatusSummary {
  const state = loadStoreState();
  const todayIst = getTodayIsoDateIST();
  const nowMs = Date.now();
  while (MINUTE_REQUEST_TIMESTAMPS.length > 0 && nowMs - MINUTE_REQUEST_TIMESTAMPS[0] > 60_000) {
    MINUTE_REQUEST_TIMESTAMPS.shift();
  }

  return {
    keyConfigured: isActiveProviderKeyConfigured(state.aiConfig.provider),
    groqKeyConfigured: isGroqKeyConfigured(),
    geminiKeyConfigured: isGeminiKeyConfigured(),
    provider: state.aiConfig.provider,
    model: state.aiConfig.model,
    dailyRequestsUsed: state.dailyRequestCounts[todayIst] || 0,
    dailyRequestLimit: state.aiConfig.dailyRequestLimit,
    minuteRequestsUsed: MINUTE_REQUEST_TIMESTAMPS.length,
    perMinuteLimit: state.aiConfig.perMinuteLimit,
    retryAttempts: state.aiConfig.retryAttempts,
    autoGenerateDailyExam: state.aiConfig.autoGenerateDailyExam,
    autoGenerateQotd: state.aiConfig.autoGenerateQotd,
    lastSuccessfulCallAt: state.lastSuccessfulCallAt,
    lastError: state.lastError,
    updatedAt: state.aiConfig.updatedAt,
  };
}

export function checkAndReserveRateLimit(): { allowed: boolean; reason?: string } {
  const state = loadStoreState();
  const nowMs = Date.now();
  const todayIst = getTodayIsoDateIST(nowMs);

  while (MINUTE_REQUEST_TIMESTAMPS.length > 0 && nowMs - MINUTE_REQUEST_TIMESTAMPS[0] > 60_000) {
    MINUTE_REQUEST_TIMESTAMPS.shift();
  }

  if (MINUTE_REQUEST_TIMESTAMPS.length >= state.aiConfig.perMinuteLimit) {
    return {
      allowed: false,
      reason: `Per-minute AI quota reached (${state.aiConfig.perMinuteLimit} req/min). Please retry shortly.`,
    };
  }

  const usedToday = state.dailyRequestCounts[todayIst] || 0;
  if (usedToday >= state.aiConfig.dailyRequestLimit) {
    return {
      allowed: false,
      reason: `Daily AI request limit reached (${state.aiConfig.dailyRequestLimit} req/day).`,
    };
  }

  MINUTE_REQUEST_TIMESTAMPS.push(nowMs);
  state.dailyRequestCounts[todayIst] = usedToday + 1;
  saveStoreState(state);
  return { allowed: true };
}

export function appendUsageLog(entry: Omit<AIUsageLog, 'id' | 'timestamp'>): AIUsageLog {
  const state = loadStoreState();
  const record: AIUsageLog = {
    id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    ...entry,
  };
  state.usageLogs = [record, ...state.usageLogs].slice(0, 150);
  if (entry.status === 'success') {
    state.lastSuccessfulCallAt = record.timestamp;
    state.lastError = undefined;
  } else {
    state.lastError = entry.message || 'AI operation error';
  }
  saveStoreState(state);
  return record;
}

export function updateAIConfig(patch: Partial<AIProviderConfig>): AIProviderConfig {
  const state = loadStoreState();
  const groqModels: AIModelOption[] = [
    'openai/gpt-oss-120b',
    'openai/gpt-oss-20b',
    'qwen/qwen3.8-27b',
  ];
  const geminiModels: AIModelOption[] = [
    'gemini-4-hydrogen',
    'gemini-3.8-flash',
    'gemini-flash-latest',
    'gemini-3.1-flash-lite',
  ];
  const allowedModels: AIModelOption[] = [...groqModels, ...geminiModels];

  const nextModel =
    patch.model && allowedModels.includes(patch.model)
      ? patch.model
      : state.aiConfig.model;

  let nextProvider: AIProviderType =
    patch.provider === 'groq' || patch.provider === 'gemini'
      ? patch.provider
      : state.aiConfig.provider;

  if (patch.model && allowedModels.includes(patch.model)) {
    nextProvider = geminiModels.includes(patch.model) ? 'gemini' : 'groq';
  } else if (patch.provider && patch.provider !== state.aiConfig.provider) {
    if (patch.provider === 'groq' && !groqModels.includes(nextModel)) {
      state.aiConfig.model = 'openai/gpt-oss-120b';
    } else if (patch.provider === 'gemini' && !geminiModels.includes(nextModel)) {
      state.aiConfig.model = 'gemini-4-hydrogen';
    }
  }

  const resolvedModel =
    nextProvider === 'groq' && !groqModels.includes(nextModel)
      ? 'openai/gpt-oss-120b'
      : nextProvider === 'gemini' && !geminiModels.includes(nextModel)
      ? 'gemini-4-hydrogen'
      : nextModel;

  state.aiConfig = {
    ...state.aiConfig,
    provider: nextProvider,
    model: resolvedModel,
    dailyRequestLimit:
      typeof patch.dailyRequestLimit === 'number' &&
      patch.dailyRequestLimit >= 5 &&
      patch.dailyRequestLimit <= 10000
        ? Math.round(patch.dailyRequestLimit)
        : state.aiConfig.dailyRequestLimit,
    perMinuteLimit:
      typeof patch.perMinuteLimit === 'number' &&
      patch.perMinuteLimit >= 1 &&
      patch.perMinuteLimit <= 120
        ? Math.round(patch.perMinuteLimit)
        : state.aiConfig.perMinuteLimit,
    retryAttempts:
      typeof patch.retryAttempts === 'number' &&
      patch.retryAttempts >= 0 &&
      patch.retryAttempts <= 5
        ? Math.round(patch.retryAttempts)
        : state.aiConfig.retryAttempts,
    autoGenerateDailyExam:
      typeof patch.autoGenerateDailyExam === 'boolean'
        ? patch.autoGenerateDailyExam
        : state.aiConfig.autoGenerateDailyExam,
    autoGenerateQotd:
      typeof patch.autoGenerateQotd === 'boolean'
        ? patch.autoGenerateQotd
        : state.aiConfig.autoGenerateQotd,
    updatedAt: new Date().toISOString(),
  };

  saveStoreState(state);
  return state.aiConfig;
}

/**
 * Randomly selects and persists one unused topic from the 500-topic pool for the given IST date.
 * Guarantees topics NEVER repeat until all 500 slots in the current cycle are completed.
 */
export function getOrAssignDailyTopicForDate(
  istDate: string,
  options?: { forceReroll?: boolean; targetDayKey?: string }
): StudyPlanDay {
  const state = loadStoreState();
  const fullPlan = generate100WeekSyllabus(state.syllabusOverrides);

  if (!state.dailyTopicHistory) {
    state.dailyTopicHistory = {};
  }
  if (!Array.isArray(state.usedTopicKeys)) {
    state.usedTopicKeys = [];
  }

  // 1. Respect explicit admin scheduledDateOverride unless forcing reroll with another targetDayKey
  if (!options?.targetDayKey && !options?.forceReroll) {
    const scheduledMatch = fullPlan.find((d) => d.scheduledDateOverride === istDate);
    if (scheduledMatch) {
      let changed = false;
      if (state.dailyTopicHistory[istDate] !== scheduledMatch.dayKey) {
        state.dailyTopicHistory[istDate] = scheduledMatch.dayKey;
        changed = true;
      }
      if (!state.usedTopicKeys.includes(scheduledMatch.dayKey)) {
        state.usedTopicKeys = [...state.usedTopicKeys, scheduledMatch.dayKey];
        changed = true;
      }
      if (changed) saveStoreState(state);
      return scheduledMatch;
    }
  }

  // 2. If admin pinned an explicit topic key for this date
  if (options?.targetDayKey) {
    const pinned = fullPlan.find((d) => d.dayKey === options.targetDayKey);
    if (pinned) {
      state.dailyTopicHistory[istDate] = pinned.dayKey;
      if (!state.usedTopicKeys.includes(pinned.dayKey)) {
        state.usedTopicKeys = [...state.usedTopicKeys, pinned.dayKey];
      }
      saveStoreState(state);
      return pinned;
    }
  }

  // 3. Return already assigned topic for this IST date unless re-rolling
  const existingKey = state.dailyTopicHistory[istDate];
  if (existingKey && !options?.forceReroll) {
    const found = fullPlan.find((d) => d.dayKey === existingKey);
    if (found) {
      if (!state.usedTopicKeys.includes(found.dayKey)) {
        state.usedTopicKeys = [...state.usedTopicKeys, found.dayKey];
        saveStoreState(state);
      }
      return found;
    }
  }

  // 4. Filter unused pool (exclude usedTopicKeys & keys already reserved for other dates)
  const reservedKeys = new Set<string>([
    ...state.usedTopicKeys,
    ...Object.entries(state.dailyTopicHistory)
      .filter(([d]) => d !== istDate)
      .map(([, k]) => k),
  ]);

  if (options?.forceReroll && existingKey) {
    reservedKeys.add(existingKey);
  }

  let unusedCandidates = fullPlan.filter((d) => !reservedKeys.has(d.dayKey));

  // If all 500 topics are exhausted in this cycle, start a fresh cycle cleanly
  if (unusedCandidates.length === 0) {
    const stillReservedOtherDates = new Set(
      Object.entries(state.dailyTopicHistory)
        .filter(([d]) => d !== istDate)
        .map(([, k]) => k)
    );
    state.usedTopicKeys = Array.from(stillReservedOtherDates);
    state.topicCycleCount = (state.topicCycleCount || 1) + 1;
    unusedCandidates = fullPlan.filter(
      (d) => !stillReservedOtherDates.has(d.dayKey) && d.dayKey !== existingKey
    );
    if (unusedCandidates.length === 0) {
      unusedCandidates = fullPlan;
    }
  }

  // Prefer topics whose normalized title hasn't also appeared in reserved keys (handles 3 cross-week duplicate titles)
  const usedTitleSet = new Set(
    fullPlan
      .filter((d) => reservedKeys.has(d.dayKey))
      .map((d) => normalizeTopicLabel(d.topic))
  );
  const titleUniqueCandidates = unusedCandidates.filter(
    (d) => !usedTitleSet.has(normalizeTopicLabel(d.topic))
  );
  const pickPool = titleUniqueCandidates.length > 0 ? titleUniqueCandidates : unusedCandidates;

  const picked = pickPool[crypto.randomInt(pickPool.length)];
  state.dailyTopicHistory[istDate] = picked.dayKey;
  if (!state.usedTopicKeys.includes(picked.dayKey)) {
    state.usedTopicKeys = [...state.usedTopicKeys, picked.dayKey];
  }
  saveStoreState(state);
  return picked;
}

export function getTodayStudyPlanDay(nowMs: number = Date.now()): StudyPlanDay {
  const todayIst = getTodayIsoDateIST(nowMs);
  return getOrAssignDailyTopicForDate(todayIst);
}

export function getNextDayStudyPlanDay(nowMs: number = Date.now()): StudyPlanDay {
  const todayIst = getTodayIsoDateIST(nowMs);
  // Guarantee today's topic is assigned before tomorrow's so they are always distinct
  getOrAssignDailyTopicForDate(todayIst);
  const tomorrowIst = shiftIsoDate(todayIst, 1);
  return getOrAssignDailyTopicForDate(tomorrowIst);
}

export function getTopicPoolStats(): TopicPoolStats {
  const state = loadStoreState();
  const usedSet = new Set<string>(state.usedTopicKeys || []);
  const usedCount = Math.min(TOTAL_SYLLABUS_TOPICS, usedSet.size);
  return {
    totalTopics: TOTAL_SYLLABUS_TOPICS,
    usedCount,
    remainingCount: Math.max(0, TOTAL_SYLLABUS_TOPICS - usedCount),
    cycleCount: state.topicCycleCount || 1,
  };
}

export function getApprovedDailyAiIdsForTopic(
  state: PersistentAIStoreState,
  assignedTopic: StudyPlanDay
): string[] {
  const pinnedIds = state.syllabusOverrides[assignedTopic.dayKey]?.dailyMcqIds || [];
  if (pinnedIds.length === 0) return [];
  const approvedSet = new Set(
    state.questionPool
      .filter((q) => q.reviewStatus === 'approved')
      .map((q) => q.id)
  );
  return pinnedIds.filter((id) => approvedSet.has(id));
}

export const DAILY_AI_RETRY_COOLDOWN_MS = 3 * 60 * 1000;

export function needsDailyAiGeneration(
  state: PersistentAIStoreState,
  istDate: string,
  assignedTopic: StudyPlanDay,
  nowMs: number = Date.now(),
  forceGenerate = false
): boolean {
  if (!isActiveProviderKeyConfigured()) {
    return false;
  }
  if (forceGenerate) {
    return true;
  }
  if (!state.aiConfig.autoGenerateDailyExam) {
    return false;
  }

  const targetCount = Math.max(10, Math.min(50, state.scheduleConfig.totalQuestions || 30));
  const meta = state.dailyPaperGenerationMeta?.[istDate];
  const existingPaper = state.dailyPapers[istDate];
  const approvedPinnedIds = getApprovedDailyAiIdsForTopic(state, assignedTopic);
  const paperAiCount = existingPaper
    ? existingPaper.questions.filter(
        (q) =>
          (q as Partial<AIMCQQuestion>).sourceType === 'ai_generated' &&
          (approvedPinnedIds.includes(q.id) ||
            normalizeTopicLabel(q.topic) === normalizeTopicLabel(assignedTopic.topic) ||
            normalizeTopicLabel(q.topic).includes(normalizeTopicLabel(assignedTopic.topic)))
      ).length
    : 0;

  if (
    meta &&
    meta.dayKey === assignedTopic.dayKey &&
    meta.status === 'complete' &&
    approvedPinnedIds.length >= targetCount &&
    paperAiCount >= targetCount
  ) {
    return false;
  }

  if (
    paperAiCount >= targetCount &&
    existingPaper?.description?.includes(assignedTopic.topic)
  ) {
    return false;
  }

  // Enforce a short retry cooldown for automatic ticks when a previous attempt ran for the same day/topic
  if (meta && meta.dayKey === assignedTopic.dayKey && meta.lastAttemptAt) {
    const elapsed = nowMs - Date.parse(meta.lastAttemptAt);
    if (Number.isFinite(elapsed) && elapsed >= 0 && elapsed < DAILY_AI_RETRY_COOLDOWN_MS) {
      return false;
    }
  }

  return true;
}

export function setDailyPaperGenerationMeta(
  istDate: string,
  meta: DailyPaperGenerationMeta
): DailyPaperGenerationMeta {
  const state = loadStoreState();
  if (!state.dailyPaperGenerationMeta) {
    state.dailyPaperGenerationMeta = {};
  }
  state.dailyPaperGenerationMeta[istDate] = meta;
  saveStoreState(state);
  return meta;
}

export function getTopicPoolAdminSnapshot(nowMs: number = Date.now()): AdminTopicsOverview {
  const todayIst = getTodayIsoDateIST(nowMs);
  const tomorrowIst = shiftIsoDate(todayIst, 1);
  const todayTopic = getTodayStudyPlanDay(nowMs);
  const nextDayTopic = getNextDayStudyPlanDay(nowMs);
  const state = loadStoreState();
  const todayPaper = state.dailyPapers[todayIst];
  const todayPaperAiCount = todayPaper
    ? todayPaper.questions.filter(
        (q) => (q as Partial<AIMCQQuestion>).sourceType === 'ai_generated'
      ).length
    : 0;
  const todayGenerationMeta = state.dailyPaperGenerationMeta?.[todayIst] || null;

  return {
    stats: getTopicPoolStats(),
    todayIst,
    tomorrowIst,
    todayTopic,
    nextDayTopic,
    dailyTopicHistory: { ...(state.dailyTopicHistory || {}) },
    usedTopicKeys: [...(state.usedTopicKeys || [])],
    todayPaperGenerated: Boolean(
      todayPaper &&
        todayPaper.questions.length > 0 &&
        (todayPaperAiCount > 0 || (todayGenerationMeta?.aiGeneratedCount || 0) > 0)
    ),
    todayPaperQuestionCount: todayPaper?.questions?.length || 0,
    todayPaperAiCount,
    autoGenerateDailyExam: state.aiConfig.autoGenerateDailyExam,
    todayGenerationMeta,
  };
}

export function resetTopicPoolCycle(preserveActiveDates = true): AdminTopicsOverview {
  const state = loadStoreState();
  const todayIst = getTodayIsoDateIST();
  const tomorrowIst = shiftIsoDate(todayIst, 1);

  if (preserveActiveDates) {
    const activeKeys: string[] = [];
    if (state.dailyTopicHistory?.[todayIst]) activeKeys.push(state.dailyTopicHistory[todayIst]);
    if (state.dailyTopicHistory?.[tomorrowIst] && !activeKeys.includes(state.dailyTopicHistory[tomorrowIst])) {
      activeKeys.push(state.dailyTopicHistory[tomorrowIst]);
    }
    state.usedTopicKeys = activeKeys;
  } else {
    state.usedTopicKeys = [];
    state.dailyTopicHistory = {};
  }
  state.topicCycleCount = (state.topicCycleCount || 1) + 1;
  saveStoreState(state);
  return getTopicPoolAdminSnapshot();
}

/**
 * Ensures there is one deterministic, shared daily exam paper per IST date assembled strictly from approved pool questions.
 */
export function buildOrGetDailyExamForDate(
  istDate: string = getTodayIsoDateIST(),
  forceRebuild = false
): TestPaper {
  const state = loadStoreState();
  const existing = state.dailyPapers[istDate];
  const cfg = state.scheduleConfig;

  const todayPlan =
    getOrAssignDailyTopicForDate(istDate) ||
    resolveCurrentStudyDay(
      cfg.cohortStartDate,
      Date.parse(`${istDate}T08:00:00Z`),
      state.syllabusOverrides,
      istDate
    );

  const pinnedIds = todayPlan.dailyMcqIds || [];
  const pinnedIdSet = new Set(pinnedIds);
  const existingHasPinned =
    pinnedIds.length === 0 ||
    (existing &&
      pinnedIds.some((pid) => existing.questions.some((eq) => eq.id === pid)));

  if (
    existing &&
    !forceRebuild &&
    existingHasPinned &&
    existing.questions.length === cfg.totalQuestions &&
    existing.description?.includes(todayPlan.topic)
  ) {
    if (/Week \d+ Day \d+/i.test(existing.title) || /100-Week Plan Focus:/i.test(existing.description || '')) {
      existing.title = 'All-India Daily Exam';
      existing.description = (existing.description || '').replace(/100-Week Plan Focus:/gi, 'Daily Exam Focus:');
      saveStoreState(state);
    }
    return existing;
  }

  const approvedPool = state.questionPool.filter((q) => q.reviewStatus === 'approved');
  const normTopic = normalizeTopicLabel(todayPlan.topic);
  const topicWords = normTopic
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4);

  // 1. Explicitly generated/pinned dailyMcqIds first (preserving generation order), then AI topic matches
  const pinnedMatched = approvedPool.filter((q) => pinnedIdSet.has(q.id));
  const aiTopicMatched = approvedPool.filter(
    (q) =>
      !pinnedIdSet.has(q.id) &&
      q.sourceType === 'ai_generated' &&
      (normalizeTopicLabel(q.topic) === normTopic ||
        normalizeTopicLabel(q.topic).includes(normTopic))
  );
  const exactTopicMatched = [
    ...pinnedMatched,
    ...aiTopicMatched,
    ...approvedPool.filter(
      (q) =>
        !pinnedIdSet.has(q.id) &&
        q.sourceType !== 'ai_generated' &&
        (normalizeTopicLabel(q.topic) === normTopic ||
          normalizeTopicLabel(q.topic).includes(normTopic))
    ),
  ];
  // 2. Keyword + same subject matches
  const keywordSubjectMatched = approvedPool.filter(
    (q) =>
      !exactTopicMatched.some((m) => m.id === q.id) &&
      (q.subject === todayPlan.subject ||
        topicWords.some((w) => normalizeTopicLabel(q.topic).includes(w)))
  );
  // 3. Remaining approved questions to guarantee full paper count
  const restApproved = approvedPool.filter(
    (q) =>
      !exactTopicMatched.some((m) => m.id === q.id) &&
      !keywordSubjectMatched.some((m) => m.id === q.id)
  );

  const { unique } = deduplicateQuestions(
    [...exactTopicMatched, ...keywordSubjectMatched, ...restApproved],
    []
  );
  const targetCount = Math.max(10, Math.min(50, cfg.totalQuestions || 30));
  const selectedQuestions: Question[] = balanceQuestionSetOptions(
    unique.slice(0, targetCount),
    `daily_exam:${istDate}`
  ).map((q, idx) => ({
    ...q,
    qIndex: idx,
  }));

  const paper: TestPaper = {
    id: `daily_${istDate}`,
    testCode: `COC-DAILY-${istDate}`,
    title: 'All-India Daily Exam',
    description: `Daily Exam Focus: ${todayPlan.topic} (${todayPlan.subject}). Strict forward-only CBT protocol.`,
    date: istDate,
    windowStart: cfg.examStartTime,
    windowEnd: cfg.examEndTime,
    answerKeyReleaseTime: cfg.answerKeyReleaseTime,
    totalQuestions: selectedQuestions.length,
    totalDurationSeconds: cfg.examDurationSeconds,
    questionDurationSeconds: cfg.questionDurationSeconds,
    status: existing?.status || 'scheduled',
    questions: selectedQuestions,
    lockedForEditing: true,
    totalSubscribers: 4850,
    dataSource: 'local',
    category: todayPlan.recommendedExamCategories[0] || 'General Competitive Examinations',
  };

  state.dailyPapers[istDate] = paper;
  saveStoreState(state);
  return paper;
}

export function getScheduledTests(): TestPaper[] {
  const state = loadStoreState();
  return filterVisibleAdminScheduledTests(
    Array.isArray(state.scheduledTests) ? state.scheduledTests : []
  );
}

export function getScheduledTestsMonthlyQuota(monthKey: string): MonthlyGrandTestQuota {
  const state = loadStoreState();
  const visible = filterVisibleAdminScheduledTests(
    Array.isArray(state.scheduledTests) ? state.scheduledTests : []
  );
  return getMonthlyGrandTestQuota(monthKey, visible);
}

export function addScheduledTest(paper: TestPaper): TestPaper {
  if (!paper || !paper.id || LEGACY_HARDCODED_SCHEDULED_TEST_IDS.has(paper.id)) {
    throw new Error('Invalid scheduled test payload.');
  }
  const state = loadStoreState();
  if (!Array.isArray(state.scheduledTests)) {
    state.scheduledTests = [];
  }

  const targetDate = (paper.scheduledDate || paper.date || getTodayIsoDateIST()).slice(0, 10);
  if (!paper.isSpeedPractice) {
    const visibleExisting = filterVisibleAdminScheduledTests(state.scheduledTests);
    const check = validateGrandTestScheduleDate(targetDate, visibleExisting, paper.id);
    if (!check.valid) {
      throw new Error(check.reason || 'Grand Tests can only be scheduled Monday–Friday (max 20/month).');
    }
  }

  const normalizedPaper: TestPaper = {
    ...paper,
    date: targetDate,
    scheduledDate: targetDate,
    isCustomScheduled: true,
    isSpeedPractice: Boolean(paper.isSpeedPractice),
    createdByRole: paper.createdByRole || 'superAdmin',
    creatorEmail: paper.creatorEmail || 'admin@coc.in',
    createdAt: paper.createdAt || new Date().toISOString(),
    syncedToServer: true,
  };
  const existingIdx = state.scheduledTests.findIndex((t) => t.id === normalizedPaper.id);
  if (existingIdx >= 0) {
    state.scheduledTests[existingIdx] = normalizedPaper;
  } else {
    state.scheduledTests = [normalizedPaper, ...state.scheduledTests];
  }
  saveStoreState(state);
  return normalizedPaper;
}

export function deleteScheduledTest(id: string): boolean {
  const state = loadStoreState();
  if (!Array.isArray(state.scheduledTests)) {
    return false;
  }
  const beforeCount = state.scheduledTests.length;
  state.scheduledTests = state.scheduledTests.filter(
    (t) => t.id !== id && t.testCode !== id
  );
  const deleted = state.scheduledTests.length < beforeCount;
  if (deleted) {
    saveStoreState(state);
  }
  return deleted;
}

export function getAdminRules(): string[] {
  const state = loadStoreState();
  return Array.isArray(state.adminRules) ? state.adminRules : [];
}

export function addAdminRule(rule: string): string[] {
  const trimmed = rule.trim();
  const state = loadStoreState();
  if (!Array.isArray(state.adminRules)) {
    state.adminRules = [];
  }
  if (trimmed && !state.adminRules.includes(trimmed)) {
    state.adminRules = [...state.adminRules, trimmed];
    saveStoreState(state);
  }
  return state.adminRules;
}

export function clearAdminRules(): void {
  const state = loadStoreState();
  state.adminRules = [];
  saveStoreState(state);
}

export function getStudyPlanDayLookup(dayKey: string): StudyPlanDay | null {
  const state = loadStoreState();
  return findStudyPlanDayByKey(dayKey, state.syllabusOverrides);
}

export function getConductedDailyTests(nowMs: number = Date.now()): ConductedDailyTestPracticeItem[] {
  const state = loadStoreState();
  return buildConductedDailyTestsList({
    dailyPapers: state.dailyPapers,
    dailyTopicHistory: state.dailyTopicHistory,
    syllabusOverrides: state.syllabusOverrides,
    scheduleConfig: state.scheduleConfig,
    nowMs,
  });
}

const DEFAULT_SEEDED_STUDENTS: UserProfile[] = [
  {
    uid: 'user_ravi_01',
    studentId: 'COC-2026-000123',
    fullName: 'Ravi Kumar Reddy',
    email: 'ravi.reddy@student.coc.in',
    phone: '+91 98480 12345',
    address: {
      local: 'Maddur, Rayalaseema',
      district: 'Kurnool',
      state: 'Andhra Pradesh',
      country: 'India',
    },
    examTarget: 'SSC CGL / CHSL',
    language: 'en',
    profileComplete: true,
    role: 'student',
    createdAt: '2026-01-15T10:00:00Z',
    dpdpConsent: true,
    subscription: {
      isActive: true,
      plan: 'Pro Daily Pass',
      validUntil: '2026-12-31T23:59:59Z',
      consecutiveMissedDays: 0,
    },
  },
];

export function upsertStudentDirectoryRecord(profile: Partial<UserProfile>): UserProfile | null {
  if (!profile || (profile.role && profile.role !== 'student')) {
    return null;
  }
  const cleanName = (profile.fullName || '').trim().slice(0, 120);
  const cleanStudentId = (profile.studentId || '').trim().slice(0, 64);
  const cleanUid = (profile.uid || cleanStudentId || `stu_${Date.now()}`).trim().slice(0, 128);
  const cleanEmail = (profile.email || '').trim().toLowerCase().slice(0, 128);
  if (!cleanName && !cleanStudentId && !cleanUid) {
    return null;
  }

  const rawState = (profile.address?.state || '').trim();
  const normalizedState = rawState ? normalizeIndianStateName(rawState) : 'Unspecified State';
  const normalizedDistrict = (profile.address?.district || '').trim().slice(0, 80) || 'Unspecified District';

  const sanitized: UserProfile = {
    uid: cleanUid,
    studentId: cleanStudentId || cleanUid,
    fullName: cleanName || 'Student Candidate',
    email: cleanEmail,
    phone: (profile.phone || '').trim().slice(0, 24),
    address: {
      local: `${normalizedDistrict}, ${normalizedState}`,
      district: normalizedDistrict,
      state: normalizedState,
      country: 'India',
    },
    examTarget: (profile.examTarget || 'SSC CGL / CHSL') as UserProfile['examTarget'],
    language: profile.language || 'en',
    profileComplete: true,
    role: 'student',
    createdAt: profile.createdAt || new Date().toISOString(),
    dpdpConsent: profile.dpdpConsent ?? true,
    ...(profile.skillTier ? { skillTier: profile.skillTier } : {}),
    ...(Array.isArray(profile.badges) ? { badges: profile.badges.slice(0, 20) } : {}),
    subscription: {
      isActive: profile.subscription?.isActive ?? true,
      plan: profile.subscription?.plan || 'Pro Daily Pass',
      validUntil: profile.subscription?.validUntil || '2026-12-31T23:59:59Z',
      consecutiveMissedDays: profile.subscription?.consecutiveMissedDays ?? 0,
    },
  };

  const state = loadStoreState();
  const current = Array.isArray(state.studentDirectory) ? state.studentDirectory : [];
  const existingIdx = current.findIndex(
    (u) =>
      (sanitized.studentId && u.studentId.toLowerCase() === sanitized.studentId.toLowerCase()) ||
      (sanitized.email && u.email && u.email.toLowerCase() === sanitized.email) ||
      (sanitized.uid && u.uid === sanitized.uid)
  );

  if (existingIdx >= 0) {
    const prev = current[existingIdx];
    current[existingIdx] = {
      ...prev,
      ...sanitized,
      fullName: sanitized.fullName !== 'Student Candidate' ? sanitized.fullName : prev.fullName,
      address: {
        ...prev.address,
        state:
          sanitized.address.state !== 'Unspecified State'
            ? sanitized.address.state
            : prev.address.state,
        district:
          sanitized.address.district !== 'Unspecified District'
            ? sanitized.address.district
            : prev.address.district,
        local: `${
          sanitized.address.district !== 'Unspecified District'
            ? sanitized.address.district
            : prev.address.district
        }, ${
          sanitized.address.state !== 'Unspecified State'
            ? sanitized.address.state
            : prev.address.state
        }`,
        country: 'India',
      },
      email: sanitized.email || prev.email,
      phone: sanitized.phone || prev.phone,
    };
  } else {
    current.unshift(sanitized);
  }

  state.studentDirectory = current.slice(0, 5000);
  saveStoreState(state);
  return existingIdx >= 0 ? current[existingIdx] : sanitized;
}

export function getStudentDirectoryRecords(includeContactDetails = false): UserProfile[] {
  const state = loadStoreState();
  const persisted = Array.isArray(state.studentDirectory) ? state.studentDirectory : [];
  const combined: UserProfile[] = [...persisted];
  for (const seed of DEFAULT_SEEDED_STUDENTS) {
    const alreadyExists = combined.some(
      (u) =>
        u.studentId.toLowerCase() === seed.studentId.toLowerCase() ||
        (u.email && u.email.toLowerCase() === seed.email.toLowerCase())
    );
    if (!alreadyExists) {
      combined.push(seed);
    }
  }
  return combined
    .filter((u) => !u.role || u.role === 'student')
    .map((u) => ({
      ...u,
      email: includeContactDetails ? u.email : '',
      phone: includeContactDetails ? u.phone : '',
      address: {
        ...u.address,
        state: u.address?.state ? normalizeIndianStateName(u.address.state) : 'Unspecified State',
        district: (u.address?.district || '').trim() || 'Unspecified District',
      },
    }));
}

