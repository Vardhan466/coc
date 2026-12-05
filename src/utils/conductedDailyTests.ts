import type { SubjectTag, TestPaper } from '../types/index.ts';
import type {
  AIMCQQuestion,
  DailyExamScheduleConfig,
  ExamCategory,
  StudyPlanDay,
  StudyPlanOverride,
} from '../types/aiSystem.ts';
import { toSanitizedQuestion } from './aiQuestionValidation.ts';
import { getTodayIsoDateIST, isAfterISTTime } from './istTime.ts';
import { findStudyPlanDayByKey, generate100WeekSyllabus } from './syllabus100Weeks.ts';

export interface ConductedDailyTestPracticeItem {
  id: string;
  testCode: string;
  conductedDate: string; // YYYY-MM-DD (IST)
  topicNumber: number; // 1..500 global topic index
  dayKey: string; // W001_D1..W100_D5
  topicTitle: string;
  topicDescription: string;
  subject: SubjectTag;
  examCategory: ExamCategory | string;
  conductedBy: string;
  status: TestPaper['status'];
  totalQuestions: number;
  aiGeneratedCount: number;
  keyReleased: boolean;
  answerKeyReleaseTime: string;
  questions: AIMCQQuestion[];
}

export interface BuildConductedDailyTestsParams {
  dailyPapers: Record<string, TestPaper>;
  dailyTopicHistory?: Record<string, string>;
  syllabusOverrides?: Record<string, StudyPlanOverride>;
  scheduleConfig: DailyExamScheduleConfig;
  nowMs?: number;
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Formats an ISO IST date ("YYYY-MM-DD") into a compact readable label like "19 Nov 2026".
 */
export function formatConductedDateIST(isoDate?: string): string {
  if (!isoDate || typeof isoDate !== 'string') return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate.trim();
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return isoDate.trim();
  const monthName = SHORT_MONTHS[month - 1];
  return `${day} ${monthName} ${year}`;
}

function inferTopicFromPaperDescription(description?: string): string {
  if (!description) return '';
  const match = /(?:Daily Exam Focus|100-Week Plan Focus):\s*([^(\n]+?)(?:\s*\(|$)/i.exec(description);
  return match?.[1]?.trim() || '';
}

function toSpeedPracticeQuestions(paper: TestPaper, keyReleased: boolean): AIMCQQuestion[] {
  return (paper.questions || []).map((q, idx) => {
    const asAi = q as Partial<AIMCQQuestion>;
    if (!keyReleased) {
      const sanitized = toSanitizedQuestion(q);
      return {
        ...sanitized,
        qIndex: idx,
        correctIndex: -1,
        explanation: '',
        examCategory: (asAi.examCategory || 'General Competitive Examinations') as ExamCategory,
        sourceType: asAi.sourceType || 'ai_generated',
        referenceNote: asAi.referenceNote || 'Official Daily Exam Archive',
        reviewStatus: asAi.reviewStatus || 'approved',
        createdAt: asAi.createdAt || `${paper.date}T19:00:00.000Z`,
      };
    }

    return {
      ...q,
      qIndex: idx,
      examCategory: (asAi.examCategory || 'General Competitive Examinations') as ExamCategory,
      sourceType: asAi.sourceType || 'ai_generated',
      referenceNote: asAi.referenceNote || `Conducted Daily Exam (${paper.date})`,
      reviewStatus: asAi.reviewStatus || 'approved',
      createdAt: asAi.createdAt || `${paper.date}T19:00:00.000Z`,
    };
  });
}

/**
 * Collects all conducted Daily Exams (previous days < todayIST, plus today's exam once finished)
 * with Topic Number heading, Conducted Date, Conducted By, Topic Description, and Speed Practice MCQs.
 * Strictly respects IST answerKeyReleaseTime before revealing correctIndex/explanation on the same day.
 */
export function buildConductedDailyTestsList(
  params: BuildConductedDailyTestsParams
): ConductedDailyTestPracticeItem[] {
  const nowMs = params.nowMs ?? Date.now();
  const todayIst = getTodayIsoDateIST(nowMs);
  const cfg = params.scheduleConfig;
  const overrides = params.syllabusOverrides || {};
  const history = params.dailyTopicHistory || {};
  const allDays = generate100WeekSyllabus(overrides);

  const items: ConductedDailyTestPracticeItem[] = [];
  let legacyFallbackNumber = 0;

  const sortedEntries = Object.entries(params.dailyPapers || {}).sort(([a], [b]) =>
    a.localeCompare(b)
  );

  for (const [dateKey, paper] of sortedEntries) {
    if (!paper || !Array.isArray(paper.questions) || paper.questions.length === 0) {
      continue;
    }

    const isPastDay = dateKey < todayIst;
    const isToday = dateKey === todayIst;
    const examEndTime = paper.windowEnd || cfg.examEndTime;
    const releaseTime = paper.answerKeyReleaseTime || cfg.answerKeyReleaseTime;

    const hasTodayFinished =
      isToday &&
      (paper.status === 'closed' ||
        paper.status === 'results_published' ||
        isAfterISTTime(examEndTime, nowMs));

    if (!isPastDay && !hasTodayFinished) {
      continue;
    }

    const keyReleased = isPastDay || isAfterISTTime(releaseTime, nowMs);

    const mappedDayKey = history[dateKey];
    let planDay: StudyPlanDay | null = mappedDayKey
      ? findStudyPlanDayByKey(mappedDayKey, overrides)
      : null;

    if (!planDay) {
      const inferredTitle = inferTopicFromPaperDescription(paper.description).toLowerCase();
      if (inferredTitle) {
        planDay =
          allDays.find((d) => d.topic.toLowerCase() === inferredTitle) ||
          allDays.find((d) => d.topic.toLowerCase().includes(inferredTitle)) ||
          null;
      }
    }

    const topicNumber = planDay?.globalDayIndex ?? (legacyFallbackNumber += 1);
    const dayKey = planDay?.dayKey ?? (mappedDayKey || `ARCHIVE_${topicNumber}`);
    const topicTitle =
      planDay?.topic ||
      inferTopicFromPaperDescription(paper.description) ||
      paper.questions[0]?.topic ||
      paper.title;
    const topicDescription =
      planDay?.topicDescription ||
      paper.description ||
      `Full ${paper.questions.length}-question archive from the ${dateKey} All-India Daily Exam on ${topicTitle}.`;
    const subject: SubjectTag =
      planDay?.subject || paper.questions[0]?.subject || 'General Awareness';

    const aiGeneratedCount = paper.questions.filter(
      (q) => (q as Partial<AIMCQQuestion>).sourceType === 'ai_generated'
    ).length;

    const effectiveStatus: TestPaper['status'] = keyReleased ? 'results_published' : 'closed';

    items.push({
      id: paper.id || `daily_${dateKey}`,
      testCode: paper.testCode || `COC-DAILY-${dateKey}`,
      conductedDate: dateKey,
      topicNumber,
      dayKey,
      topicTitle,
      topicDescription,
      subject,
      examCategory: paper.category || planDay?.recommendedExamCategories[0] || 'SSC',
      conductedBy: paper.creatorEmail
        ? `${paper.creatorEmail} · Club Of Competition`
        : 'AI Autonomous Exam Engine · Club Of Competition',
      status: effectiveStatus,
      totalQuestions: paper.questions.length,
      aiGeneratedCount,
      keyReleased,
      answerKeyReleaseTime: releaseTime,
      questions: toSpeedPracticeQuestions(paper, keyReleased),
    });
  }

  return items.sort((a, b) => b.conductedDate.localeCompare(a.conductedDate));
}
