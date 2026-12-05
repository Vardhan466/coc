import type { TestPaper } from '../types/index.ts';
import type { DailyPaperGenerationMeta, StudyPlanDay } from '../types/aiSystem.ts';
import { deduplicateQuestions } from '../utils/aiQuestionValidation.ts';
import { getTodayIsoDateIST, isAfterISTTime } from '../utils/istTime.ts';
import {
  generateAIMCQBatch,
  type MCQBatchGeneratorFn,
} from './geminiService.ts';
import {
  buildOrGetDailyExamForDate,
  getApprovedDailyAiIdsForTopic,
  getOrAssignDailyTopicForDate,
  loadStoreState,
  needsDailyAiGeneration,
  saveStoreState,
  setDailyPaperGenerationMeta,
} from './store.ts';

const inFlightDailyGenerationDates = new Set<string>();

export function synchronizeDailyPaperStatus(istDate: string = getTodayIsoDateIST()): void {
  const state = loadStoreState();
  const cfg = state.scheduleConfig;
  const todayIst = getTodayIsoDateIST();
  const datesToCheck = Array.from(new Set([...Object.keys(state.dailyPapers || {}), istDate]));

  let changed = false;
  for (const dateKey of datesToCheck) {
    const paper = state.dailyPapers[dateKey];
    if (!paper) continue;

    let nextStatus = paper.status;
    if (dateKey < todayIst) {
      nextStatus = 'results_published';
    } else if (dateKey === todayIst) {
      if (isAfterISTTime(cfg.answerKeyReleaseTime)) {
        nextStatus = 'results_published';
      } else if (isAfterISTTime(cfg.examEndTime)) {
        nextStatus = 'closed';
      } else if (isAfterISTTime(cfg.examStartTime)) {
        nextStatus = 'live';
      } else {
        nextStatus = 'scheduled';
      }
    }

    if (nextStatus !== paper.status) {
      paper.status = nextStatus;
      changed = true;
    }
  }

  if (changed) {
    saveStoreState(state);
  }
}

function isFatalStopError(message: string): boolean {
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

export async function generateAndAttachDailyTopicMCQs(
  istDate: string = getTodayIsoDateIST(),
  forceGenerate = false,
  options?: {
    batchGenerator?: MCQBatchGeneratorFn;
    maxAttempts?: number;
  }
): Promise<{
  generatedCount: number;
  totalTopicAiCount: number;
  paper: TestPaper;
  topic: StudyPlanDay;
  meta: DailyPaperGenerationMeta | null;
}> {
  const assignedTopic = getOrAssignDailyTopicForDate(istDate);

  if (inFlightDailyGenerationDates.has(istDate)) {
    const existingPaper = buildOrGetDailyExamForDate(istDate, false);
    const state = loadStoreState();
    return {
      generatedCount: 0,
      totalTopicAiCount: getApprovedDailyAiIdsForTopic(state, assignedTopic).length,
      paper: existingPaper,
      topic: assignedTopic,
      meta: state.dailyPaperGenerationMeta?.[istDate] || null,
    };
  }

  inFlightDailyGenerationDates.add(istDate);

  try {
    const state = loadStoreState();
    const cfg = state.scheduleConfig;
    const desiredCount = Math.max(10, Math.min(50, cfg.totalQuestions || 30));
    const shouldGenerate = needsDailyAiGeneration(
      state,
      istDate,
      assignedTopic,
      Date.now(),
      forceGenerate
    );

    let totalGenerated = 0;
    let lastError: string | undefined;

    if (shouldGenerate) {
      const existingDailyIds = forceGenerate
        ? []
        : getApprovedDailyAiIdsForTopic(state, assignedTopic);
      const collectedIds: string[] = [...existingDailyIds];
      const batchGenerator = options?.batchGenerator ?? generateAIMCQBatch;
      const maxAttempts = Math.max(1, Math.min(12, options?.maxAttempts ?? 8));
      let attempts = 0;

      while (collectedIds.length < desiredCount && attempts < maxAttempts) {
        const remaining = desiredCount - collectedIds.length;
        const askCount = Math.min(12, attempts > 0 && remaining < 12 ? remaining + 2 : remaining);
        attempts += 1;

        try {
          const freshState = loadStoreState();
          const generated = await batchGenerator({
            count: askCount,
            examCategory: assignedTopic.recommendedExamCategories[0] || 'SSC',
            subject: assignedTopic.subject,
            topic: assignedTopic.topic,
            weekNumber: assignedTopic.weekNumber,
            dayNumber: assignedTopic.dayNumber,
            operation: 'generate_daily_exam',
            existingPool: freshState.questionPool,
          });

          if (generated.accepted.length > 0) {
            const nowIso = new Date().toISOString();
            const approvedBatch = generated.accepted.map((q) => ({
              ...q,
              reviewStatus: 'approved' as const,
              approvedAt: nowIso,
              approvedBy: 'ai-autonomous-scheduler',
            }));
            const deduped = deduplicateQuestions(approvedBatch, freshState.questionPool);
            const neededNow = desiredCount - collectedIds.length;
            const acceptedSlice = deduped.unique.slice(0, neededNow);
            if (acceptedSlice.length > 0) {
              freshState.questionPool = [...acceptedSlice, ...freshState.questionPool];
              acceptedSlice.forEach((q) => collectedIds.push(q.id));
              totalGenerated += acceptedSlice.length;
              saveStoreState(freshState);
            }
          }
        } catch (err) {
          lastError = err instanceof Error ? err.message : String(err);
          console.warn('Automated AI daily MCQ round notice:', lastError);
          if (isFatalStopError(lastError)) {
            break;
          }
        }
      }

      const finalIds = collectedIds.slice(0, desiredCount);
      const nowIso = new Date().toISOString();
      if (finalIds.length > 0) {
        const latestState = loadStoreState();
        latestState.syllabusOverrides[assignedTopic.dayKey] = {
          ...(latestState.syllabusOverrides[assignedTopic.dayKey] || {
            dayKey: assignedTopic.dayKey,
          }),
          dayKey: assignedTopic.dayKey,
          approvalStatus: 'approved',
          dailyMcqIds: finalIds,
          updatedAt: nowIso,
        };
        saveStoreState(latestState);
      }

      const status: DailyPaperGenerationMeta['status'] =
        finalIds.length >= desiredCount
          ? 'complete'
          : finalIds.length > 0
          ? 'partial'
          : 'failed';

      setDailyPaperGenerationMeta(istDate, {
        dayKey: assignedTopic.dayKey,
        topic: assignedTopic.topic,
        aiGeneratedCount: finalIds.length,
        targetCount: desiredCount,
        status,
        generatedAt: nowIso,
        lastAttemptAt: nowIso,
        autoApproved: true,
        ...(lastError ? { lastError } : {}),
      });
    }

    const paper = buildOrGetDailyExamForDate(istDate, forceGenerate || totalGenerated > 0);
    synchronizeDailyPaperStatus(istDate);

    const updatedState = loadStoreState();
    const updatedTopic = getOrAssignDailyTopicForDate(istDate);
    return {
      generatedCount: totalGenerated,
      totalTopicAiCount: getApprovedDailyAiIdsForTopic(updatedState, updatedTopic).length,
      paper: updatedState.dailyPapers[istDate] || paper,
      topic: updatedTopic,
      meta: updatedState.dailyPaperGenerationMeta?.[istDate] || null,
    };
  } finally {
    inFlightDailyGenerationDates.delete(istDate);
  }
}
