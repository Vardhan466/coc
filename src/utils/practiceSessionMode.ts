import type { AIMCQQuestion } from '../types/aiSystem';

export type PracticeFeedbackMode = 'exam' | 'early_preview';

export const PRACTICE_MODE_STORAGE_KEY = 'coc_practice_mode';

export function isPracticeFeedbackMode(value: unknown): value is PracticeFeedbackMode {
  return value === 'exam' || value === 'early_preview';
}

export function loadPersistedPracticeMode(): PracticeFeedbackMode {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(PRACTICE_MODE_STORAGE_KEY);
      if (isPracticeFeedbackMode(saved)) {
        return saved;
      }
    }
  } catch {
    // Fallback cleanly
  }
  return 'exam';
}

export function savePersistedPracticeMode(mode: PracticeFeedbackMode): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(PRACTICE_MODE_STORAGE_KEY, mode);
    }
  } catch {
    // Ignore storage quota issues
  }
}

export function canChangePracticeAnswer(
  mode: PracticeFeedbackMode,
  hasAnsweredCurrent: boolean
): boolean {
  if (mode === 'exam') {
    return true;
  }
  return !hasAnsweredCurrent;
}

export function shouldRevealImmediateFeedback(
  mode: PracticeFeedbackMode,
  hasAnsweredCurrent: boolean
): boolean {
  return mode === 'early_preview' && hasAnsweredCurrent;
}

export interface PracticeQuestionReviewItem {
  question: AIMCQQuestion;
  questionNumber: number;
  selectedIndex: number | null;
  correctIndex: number;
  isCorrect: boolean;
  isUnanswered: boolean;
}

export function buildPracticeReviewItems(
  questions: AIMCQQuestion[],
  selections: Record<string, number>
): PracticeQuestionReviewItem[] {
  return questions.map((question, idx) => {
    const rawPicked = selections[question.id];
    const selectedIndex = typeof rawPicked === 'number' ? rawPicked : null;
    const isUnanswered = selectedIndex === null;
    const isCorrect = !isUnanswered && selectedIndex === question.correctIndex;
    return {
      question,
      questionNumber: idx + 1,
      selectedIndex,
      correctIndex: question.correctIndex,
      isCorrect,
      isUnanswered,
    };
  });
}
