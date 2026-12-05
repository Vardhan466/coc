import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EXIT_CONFIRM_WINDOW_MS,
  pushNavHistoryEntry,
  resolveAppBackNavigation,
  type BackResolutionInput,
} from './navigationHistory';

function makeInput(overrides: Partial<BackResolutionInput> = {}): BackResolutionInput {
  return {
    isAuthenticated: true,
    isExamActive: false,
    isSettingsOpen: false,
    isMobileMenuOpen: false,
    hasPendingExamModal: false,
    hasCustomResultView: false,
    hasInlineDrillOpen: false,
    hasExtraOverlay: false,
    currentEntry: { tab: 'dashboard' },
    backStack: [],
    rootTab: 'dashboard',
    lastRootBackAtMs: null,
    nowMs: 10_000,
    ...overrides,
  };
}

test('pushNavHistoryEntry skips duplicates and caps stack depth', () => {
  let stack = pushNavHistoryEntry([], { tab: 'dashboard' }, { tab: 'dashboard' });
  assert.equal(stack.length, 0);

  stack = pushNavHistoryEntry(stack, { tab: 'dashboard' }, { tab: 'tests' });
  assert.deepEqual(stack, [{ tab: 'dashboard' }]);

  stack = pushNavHistoryEntry(stack, { tab: 'dashboard' }, { tab: 'tests' });
  assert.equal(stack.length, 1);

  stack = pushNavHistoryEntry(stack, { tab: 'tests' }, { tab: 'results' }, 2);
  stack = pushNavHistoryEntry(stack, { tab: 'results' }, { tab: 'profile' }, 2);
  assert.equal(stack.length, 2);
  assert.deepEqual(stack, [{ tab: 'tests' }, { tab: 'results' }]);
});

test('single back closes active overlays before touching navigation stack', () => {
  const resMenu = resolveAppBackNavigation(
    makeInput({ isMobileMenuOpen: true, backStack: [{ tab: 'tests' }], currentEntry: { tab: 'results' } })
  );
  assert.equal(resMenu.action, 'close_overlay');
  if (resMenu.action === 'close_overlay') {
    assert.equal(resMenu.overlay, 'mobile_menu');
    assert.equal(resMenu.shouldReArmGuard, true);
  }

  const resDrill = resolveAppBackNavigation(
    makeInput({ hasInlineDrillOpen: true, currentEntry: { tab: 'tests' } })
  );
  assert.equal(resDrill.action, 'close_overlay');
  if (resDrill.action === 'close_overlay') {
    assert.equal(resDrill.overlay, 'inline_drill');
  }
});

test('single back pops internal tab stack and keeps user inside app', () => {
  const res = resolveAppBackNavigation(
    makeInput({
      currentEntry: { tab: 'results' },
      backStack: [{ tab: 'dashboard' }, { tab: 'tests' }],
    })
  );
  assert.equal(res.action, 'pop_view');
  if (res.action === 'pop_view') {
    assert.equal(res.nextEntry.tab, 'tests');
    assert.deepEqual(res.nextStack, [{ tab: 'dashboard' }]);
    assert.equal(res.shouldReArmGuard, true);
  }
});

test('single back on non-root screen with empty stack returns to root screen', () => {
  const res = resolveAppBackNavigation(
    makeInput({
      currentEntry: { tab: 'progress' },
      backStack: [],
      rootTab: 'dashboard',
    })
  );
  assert.equal(res.action, 'go_root');
  if (res.action === 'go_root') {
    assert.equal(res.nextEntry.tab, 'dashboard');
    assert.equal(res.shouldReArmGuard, true);
  }
});

test('single back at root stays in app and prompts double-back confirmation; second back within window allows exit', () => {
  const first = resolveAppBackNavigation(makeInput({ nowMs: 50_000, lastRootBackAtMs: null }));
  assert.equal(first.action, 'prompt_exit');
  if (first.action === 'prompt_exit') {
    assert.equal(first.shouldReArmGuard, true);
    assert.equal(first.nextRootBackAtMs, 50_000);
    assert.match(first.toastMessage, /back again/i);
  }

  const secondQuick = resolveAppBackNavigation(
    makeInput({
      nowMs: 50_000 + EXIT_CONFIRM_WINDOW_MS - 300,
      lastRootBackAtMs: 50_000,
    })
  );
  assert.equal(secondQuick.action, 'allow_exit');
  assert.equal(secondQuick.shouldReArmGuard, false);

  const secondExpired = resolveAppBackNavigation(
    makeInput({
      nowMs: 50_000 + EXIT_CONFIRM_WINDOW_MS + 500,
      lastRootBackAtMs: 50_000,
    })
  );
  assert.equal(secondExpired.action, 'prompt_exit');
  if (secondExpired.action === 'prompt_exit') {
    assert.equal(secondExpired.shouldReArmGuard, true);
  }
});

test('active exam blocks accidental browser back navigation', () => {
  const res = resolveAppBackNavigation(makeInput({ isExamActive: true }));
  assert.equal(res.action, 'blocked_in_exam');
  assert.equal(res.shouldReArmGuard, true);
});
