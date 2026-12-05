import type { Question } from '../types/index.ts';

const LETTER_POSITIONAL_PATTERNS: RegExp[] = [
  /^\s*(?:part|section|statement)\s*\(?[a-d1-4]\)?\b/i,
  /\bboth\s*\(?[a-d]\)?\s*(?:and|&)\s*\(?[a-d]\)?\b/i,
  /\bneither\s*\(?[a-d]\)?\s*nor\s*\(?[a-d]\)?\b/i,
];

const AGGREGATE_OPTION_PATTERNS: RegExp[] = [
  /\ball\s+of\s+the\s+above\b/i,
  /\bnone\s+of\s+the\s+above\b/i,
  /\ball\s+of\s+these\b/i,
  /\bnone\s+of\s+these\b/i,
  /\ball\s+(?:the\s+)?above\b/i,
];

const POSITIONAL_OPTION_PATTERNS: RegExp[] = [
  ...LETTER_POSITIONAL_PATTERNS,
  ...AGGREGATE_OPTION_PATTERNS,
];

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0 || 1;
}

function nextRand(state: { value: number }): number {
  let x = state.value || 1;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  state.value = x >>> 0 || 1;
  return state.value / 4294967296;
}

function shuffleArray<T>(items: T[], randState: { value: number }): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand(randState) * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Checks whether a 4-option array can be safely reordered without breaking
 * positional references such as "Part A", "All of the above", or "Both A and B".
 */
export function canSafelyShuffleOptions(options: readonly string[]): boolean {
  if (!Array.isArray(options) || options.length !== 4) {
    return false;
  }
  return !options.some((opt) => {
    const text = String(opt || '').trim();
    return POSITIONAL_OPTION_PATTERNS.some((pattern) => pattern.test(text));
  });
}

/**
 * When Option D (index 3) is "All/None of the above/these" and no option uses
 * letter references ("Part A", "Both A and B"), Options A-C (0..2) can still
 * be rotated safely while Option D remains pinned in slot 3.
 */
export function canShuffleFirstThreeKeepFourthFixed(options: readonly string[]): boolean {
  if (!Array.isArray(options) || options.length !== 4) {
    return false;
  }
  if (canSafelyShuffleOptions(options)) {
    return true;
  }
  const hasLetterRef = options.some((opt) => {
    const text = String(opt || '').trim();
    return LETTER_POSITIONAL_PATTERNS.some((pattern) => pattern.test(text));
  });
  if (hasLetterRef) {
    return false;
  }
  const firstThreeHaveAggregate = options.slice(0, 3).some((opt) => {
    const text = String(opt || '').trim();
    return AGGREGATE_OPTION_PATTERNS.some((pattern) => pattern.test(text));
  });
  if (firstThreeHaveAggregate) {
    return false;
  }
  const fourthText = String(options[3] || '').trim();
  return AGGREGATE_OPTION_PATTERNS.some((pattern) => pattern.test(fourthText));
}

/**
 * Permutes a single question's 4 options (and localized Telugu/Hindi options if present)
 * while updating `correctIndex` accurately to point to the exact same answer choice.
 */
export function shuffleQuestionOptions<
  T extends Pick<Question, 'id' | 'options' | 'correctIndex'> & {
    optionsTe?: [string, string, string, string];
    optionsHi?: [string, string, string, string];
  },
>(question: T, targetCorrectIndex?: number, seed?: string | number): T {
  const fullShuffle = canSafelyShuffleOptions(question.options);
  const keepFourthFixed = !fullShuffle && canShuffleFirstThreeKeepFourthFixed(question.options);

  if (
    !Array.isArray(question.options) ||
    question.options.length !== 4 ||
    !Number.isInteger(question.correctIndex) ||
    question.correctIndex < 0 ||
    question.correctIndex > 3 ||
    (!fullShuffle && !keepFourthFixed) ||
    (keepFourthFixed && question.correctIndex === 3)
  ) {
    return question;
  }

  const randState = {
    value: hashSeed(`${seed ?? 'coc_opt'}:${question.id}:${question.correctIndex}`),
  };

  let perm: [number, number, number, number];

  if (keepFourthFixed) {
    const allowedTarget =
      typeof targetCorrectIndex === 'number' &&
      Number.isInteger(targetCorrectIndex) &&
      targetCorrectIndex >= 0 &&
      targetCorrectIndex <= 2
        ? targetCorrectIndex
        : undefined;

    if (allowedTarget !== undefined) {
      const distractors = shuffleArray(
        [0, 1, 2].filter((idx) => idx !== question.correctIndex),
        randState
      );
      const slots = [0, 0, 0, 3];
      let dPtr = 0;
      for (let slot = 0; slot < 3; slot++) {
        slots[slot] = slot === allowedTarget ? question.correctIndex : distractors[dPtr++];
      }
      perm = slots as [number, number, number, number];
    } else {
      const shuffled3 = shuffleArray([0, 1, 2], randState);
      perm = [shuffled3[0], shuffled3[1], shuffled3[2], 3];
    }
  } else if (
    typeof targetCorrectIndex === 'number' &&
    Number.isInteger(targetCorrectIndex) &&
    targetCorrectIndex >= 0 &&
    targetCorrectIndex <= 3
  ) {
    const distractors = shuffleArray(
      [0, 1, 2, 3].filter((idx) => idx !== question.correctIndex),
      randState
    );
    const slots = [0, 0, 0, 0];
    let dPtr = 0;
    for (let slot = 0; slot < 4; slot++) {
      if (slot === targetCorrectIndex) {
        slots[slot] = question.correctIndex;
      } else {
        slots[slot] = distractors[dPtr++];
      }
    }
    perm = slots as [number, number, number, number];
  } else {
    perm = shuffleArray([0, 1, 2, 3], randState) as [number, number, number, number];
  }

  const newOptions = perm.map((oldIdx) => question.options[oldIdx]) as [
    string,
    string,
    string,
    string,
  ];
  const newCorrectIndex = perm.indexOf(question.correctIndex);

  const next: T = {
    ...question,
    options: newOptions,
    correctIndex: newCorrectIndex,
  };

  if (Array.isArray(question.optionsTe) && question.optionsTe.length === 4) {
    next.optionsTe = perm.map((oldIdx) => question.optionsTe![oldIdx]) as [
      string,
      string,
      string,
      string,
    ];
  }

  if (Array.isArray(question.optionsHi) && question.optionsHi.length === 4) {
    next.optionsHi = perm.map((oldIdx) => question.optionsHi![oldIdx]) as [
      string,
      string,
      string,
      string,
    ];
  }

  return next;
}

/**
 * Balances answer key slots evenly across Options A (0), B (1), C (2), and D (3)
 * across any set of questions using shuffled 4-slot cycles so answers never cluster
 * on Option A. Leaves locked keys (`correctIndex === -1`) and positional options untouched,
 * while safely rotating Options A-C when Option D is an aggregate ("None/All of the above") choice.
 */
export function balanceQuestionSetOptions<
  T extends Pick<Question, 'id' | 'options' | 'correctIndex'> & {
    optionsTe?: [string, string, string, string];
    optionsHi?: [string, string, string, string];
  },
>(questions: readonly T[], seed: string | number = 'coc_balanced_set'): T[] {
  if (!Array.isArray(questions) || questions.length === 0) {
    return [];
  }

  const randState = {
    value: hashSeed(`${seed}:${questions.length}:${questions[0]?.id || ''}`),
  };

  let slotCycle4: number[] = [];
  let lastAssigned4 = -1;
  let slotCycle3: number[] = [];
  let lastAssigned3 = -1;

  const drawNextSlot4 = (): number => {
    if (slotCycle4.length === 0) {
      slotCycle4 = shuffleArray([0, 1, 2, 3], randState);
      if (lastAssigned4 !== -1 && slotCycle4[0] === lastAssigned4) {
        const swapIdx = 1 + Math.floor(nextRand(randState) * 3);
        const tmp = slotCycle4[0];
        slotCycle4[0] = slotCycle4[swapIdx];
        slotCycle4[swapIdx] = tmp;
      }
    }
    const picked = slotCycle4.shift()!;
    lastAssigned4 = picked;
    return picked;
  };

  const drawNextSlot3 = (): number => {
    if (slotCycle3.length === 0) {
      slotCycle3 = shuffleArray([0, 1, 2], randState);
      if (lastAssigned3 !== -1 && slotCycle3[0] === lastAssigned3) {
        const swapIdx = 1 + Math.floor(nextRand(randState) * 2);
        const tmp = slotCycle3[0];
        slotCycle3[0] = slotCycle3[swapIdx];
        slotCycle3[swapIdx] = tmp;
      }
    }
    const picked = slotCycle3.shift()!;
    lastAssigned3 = picked;
    return picked;
  };

  return questions.map((q, idx) => {
    if (
      !Array.isArray(q.options) ||
      q.options.length !== 4 ||
      !Number.isInteger(q.correctIndex) ||
      q.correctIndex < 0 ||
      q.correctIndex > 3
    ) {
      return q;
    }

    if (canSafelyShuffleOptions(q.options)) {
      const targetSlot = drawNextSlot4();
      return shuffleQuestionOptions(q, targetSlot, `${seed}:${idx}`);
    }

    if (canShuffleFirstThreeKeepFourthFixed(q.options) && q.correctIndex !== 3) {
      const targetSlot = drawNextSlot3();
      return shuffleQuestionOptions(q, targetSlot, `${seed}:${idx}`);
    }

    return q;
  });
}
