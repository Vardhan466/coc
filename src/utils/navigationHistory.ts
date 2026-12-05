export const EXIT_CONFIRM_WINDOW_MS = 2000;

export interface NavHistoryEntry {
  tab: string;
  adminTab?: string;
}

export interface BackResolutionInput {
  isAuthenticated: boolean;
  isExamActive: boolean;
  isSettingsOpen: boolean;
  isMobileMenuOpen: boolean;
  hasPendingExamModal: boolean;
  hasCustomResultView: boolean;
  hasInlineDrillOpen: boolean;
  hasExtraOverlay?: boolean;
  currentEntry: NavHistoryEntry;
  backStack: NavHistoryEntry[];
  rootTab: string;
  lastRootBackAtMs: number | null;
  nowMs: number;
  exitWindowMs?: number;
}

export type BackOverlayType =
  | 'mobile_menu'
  | 'settings'
  | 'pending_exam'
  | 'custom_result'
  | 'inline_drill'
  | 'extra_overlay';

export type BackResolutionResult =
  | {
      action: 'blocked_in_exam';
      shouldReArmGuard: true;
      toastMessage: string;
    }
  | {
      action: 'close_overlay';
      overlay: BackOverlayType;
      shouldReArmGuard: true;
    }
  | {
      action: 'pop_view';
      nextEntry: NavHistoryEntry;
      nextStack: NavHistoryEntry[];
      shouldReArmGuard: true;
    }
  | {
      action: 'go_root';
      nextEntry: NavHistoryEntry;
      shouldReArmGuard: true;
    }
  | {
      action: 'prompt_exit';
      shouldReArmGuard: true;
      nextRootBackAtMs: number;
      toastMessage: string;
    }
  | {
      action: 'allow_exit';
      shouldReArmGuard: false;
    };

export function areNavEntriesEqual(a?: NavHistoryEntry | null, b?: NavHistoryEntry | null): boolean {
  if (!a || !b) return false;
  return a.tab === b.tab && a.adminTab === b.adminTab;
}

export function pushNavHistoryEntry(
  stack: NavHistoryEntry[],
  previousEntry: NavHistoryEntry,
  nextEntry: NavHistoryEntry,
  maxDepth = 25
): NavHistoryEntry[] {
  if (areNavEntriesEqual(previousEntry, nextEntry)) {
    return stack;
  }
  const last = stack[stack.length - 1];
  if (areNavEntriesEqual(last, previousEntry)) {
    return stack;
  }
  const updated = [...stack, previousEntry];
  if (updated.length > maxDepth) {
    return updated.slice(updated.length - maxDepth);
  }
  return updated;
}

export function resolveAppBackNavigation(input: BackResolutionInput): BackResolutionResult {
  const windowMs = input.exitWindowMs ?? EXIT_CONFIRM_WINDOW_MS;

  if (input.isExamActive) {
    return {
      action: 'blocked_in_exam',
      shouldReArmGuard: true,
      toastMessage: 'Use Exit Test inside the exam screen to leave this test.',
    };
  }

  if (input.isMobileMenuOpen) {
    return { action: 'close_overlay', overlay: 'mobile_menu', shouldReArmGuard: true };
  }
  if (input.isSettingsOpen) {
    return { action: 'close_overlay', overlay: 'settings', shouldReArmGuard: true };
  }
  if (input.hasPendingExamModal) {
    return { action: 'close_overlay', overlay: 'pending_exam', shouldReArmGuard: true };
  }
  if (input.hasExtraOverlay) {
    return { action: 'close_overlay', overlay: 'extra_overlay', shouldReArmGuard: true };
  }
  if (input.hasInlineDrillOpen) {
    return { action: 'close_overlay', overlay: 'inline_drill', shouldReArmGuard: true };
  }
  if (input.hasCustomResultView) {
    return { action: 'close_overlay', overlay: 'custom_result', shouldReArmGuard: true };
  }

  if (input.isAuthenticated && input.backStack.length > 0) {
    const nextStack = [...input.backStack];
    const nextEntry = nextStack.pop()!;
    if (!areNavEntriesEqual(nextEntry, input.currentEntry)) {
      return {
        action: 'pop_view',
        nextEntry,
        nextStack,
        shouldReArmGuard: true,
      };
    }
    if (nextStack.length > 0) {
      return {
        action: 'pop_view',
        nextEntry: nextStack.pop()!,
        nextStack,
        shouldReArmGuard: true,
      };
    }
  }

  if (input.isAuthenticated && input.currentEntry.tab !== input.rootTab) {
    return {
      action: 'go_root',
      nextEntry: {
        tab: input.rootTab,
        adminTab: input.currentEntry.adminTab,
      },
      shouldReArmGuard: true,
    };
  }

  if (
    input.lastRootBackAtMs !== null &&
    input.nowMs - input.lastRootBackAtMs >= 0 &&
    input.nowMs - input.lastRootBackAtMs <= windowMs
  ) {
    return {
      action: 'allow_exit',
      shouldReArmGuard: false,
    };
  }

  return {
    action: 'prompt_exit',
    shouldReArmGuard: true,
    nextRootBackAtMs: input.nowMs,
    toastMessage: 'Press back again to exit',
  };
}
