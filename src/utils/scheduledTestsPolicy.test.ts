import test from 'node:test';
import assert from 'node:assert/strict';
import type { TestPaper } from '../types';
import {
  filterVisibleAdminScheduledTests,
  isAdminAuthorizedForScheduledTests,
  isValidAdminScheduledTest,
  reconcileAdminScheduledTests,
  stampAdminScheduledTestMetadata,
} from './scheduledTestsPolicy';

function makeBaseTest(overrides: Partial<TestPaper> = {}): TestPaper {
  return {
    id: 'sched_test_001',
    testCode: 'COC-SCHED-001',
    title: 'Evening Quant Sprint',
    description: 'Admin scheduled mock',
    date: '2026-11-20',
    windowStart: '20:30',
    windowEnd: '21:00',
    answerKeyReleaseTime: '21:00',
    totalQuestions: 30,
    totalDurationSeconds: 300,
    questionDurationSeconds: 10,
    status: 'scheduled',
    questions: [],
    lockedForEditing: false,
    totalSubscribers: 0,
    isCustomScheduled: true,
    ...overrides,
  };
}

test('only superAdmin and contentAdmin are authorized to manage scheduled exams', () => {
  assert.equal(isAdminAuthorizedForScheduledTests(null), false);
  assert.equal(isAdminAuthorizedForScheduledTests(undefined), false);
  assert.equal(
    isAdminAuthorizedForScheduledTests({ role: 'student', email: 'student@example.com' }),
    false
  );
  // Even if someone spoofed email locally while role is student, student role is denied
  assert.equal(
    isAdminAuthorizedForScheduledTests({ role: 'student', email: 'admin@coc.in' }),
    false
  );
  assert.equal(
    isAdminAuthorizedForScheduledTests({ role: 'analyst', email: 'analyst@coc.in' }),
    false
  );
  assert.equal(
    isAdminAuthorizedForScheduledTests({ role: 'superAdmin', email: 'admin@coc.in' }),
    true
  );
  assert.equal(
    isAdminAuthorizedForScheduledTests({ role: 'contentAdmin', email: 'content@coc.in' }),
    true
  );
});

test('rejects legacy hardcoded scheduled test, unsigned entries, daily papers, and speed sprints', () => {
  // Legacy hardcoded seed must NEVER pass even if stamped
  assert.equal(
    isValidAdminScheduledTest(
      makeBaseTest({
        id: 'custom_test_2026_evening',
        creatorEmail: 'admin@coc.in',
        createdByRole: 'superAdmin',
      })
    ),
    false
  );

  // Unsigned test without creator provenance must fail
  assert.equal(isValidAdminScheduledTest(makeBaseTest()), false);

  // Daily 7 PM exam must not show up in scheduled custom tests
  assert.equal(
    isValidAdminScheduledTest(
      makeBaseTest({
        id: 'daily_2026-11-20',
        isCustomScheduled: false,
        creatorEmail: 'admin@coc.in',
        createdByRole: 'superAdmin',
      })
    ),
    false
  );

  // Ephemeral speed practice sprint must fail
  assert.equal(
    isValidAdminScheduledTest(
      makeBaseTest({
        id: 'practice_1234',
        isSpeedPractice: true,
        creatorEmail: 'admin@coc.in',
        createdByRole: 'superAdmin',
      })
    ),
    false
  );

  // Valid admin-authored test passes
  assert.equal(
    isValidAdminScheduledTest(
      makeBaseTest({
        creatorEmail: 'admin@coc.in',
        createdByRole: 'superAdmin',
      })
    ),
    true
  );

  // Firestore-sourced scheduled test passes (protected by Firestore isAdmin() rules)
  assert.equal(
    isValidAdminScheduledTest(
      makeBaseTest({
        id: 'fs_sched_1',
        dataSource: 'firestore',
      })
    ),
    true
  );
});

test('stampAdminScheduledTestMetadata blocks non-admins and stamps valid metadata for admins', () => {
  const base = makeBaseTest({ id: 'sched_999' });

  assert.throws(
    () => stampAdminScheduledTestMetadata(base, { role: 'student', email: 'a@b.com' }),
    /Unauthorized/
  );
  assert.throws(
    () => stampAdminScheduledTestMetadata(base, { role: 'analyst', email: 'analyst@coc.in' }),
    /Unauthorized/
  );

  const stamped = stampAdminScheduledTestMetadata(base, {
    role: 'superAdmin',
    email: 'admin@coc.in',
  });
  assert.equal(stamped.isCustomScheduled, true);
  assert.equal(stamped.isSpeedPractice, false);
  assert.equal(stamped.creatorEmail, 'admin@coc.in');
  assert.equal(stamped.createdByRole, 'superAdmin');
  assert.ok(stamped.createdAt);
  assert.equal(isValidAdminScheduledTest(stamped), true);
});

test('reconcileAdminScheduledTests returns empty when no admin scheduled tests exist and prevents deleted test resurrection', () => {
  // Fresh state with legacy seed -> empty array
  const legacyOnly = filterVisibleAdminScheduledTests([
    makeBaseTest({ id: 'custom_test_2026_evening' }),
  ]);
  assert.equal(legacyOnly.length, 0);

  // Server deleted a synced test -> must NOT resurrect from local cache
  const deletedOnServer = makeBaseTest({
    id: 'sched_deleted_by_admin',
    creatorEmail: 'admin@coc.in',
    createdByRole: 'superAdmin',
    syncedToServer: true,
  });
  const afterServerDelete = reconcileAdminScheduledTests({
    localTests: [deletedOnServer],
    serverTests: [],
    serverFetchOk: true,
  });
  assert.equal(afterServerDelete.length, 0);

  // Firestore deleted a cloud test -> must NOT resurrect from local cache
  const deletedInCloud = makeBaseTest({
    id: 'fs_deleted_by_admin',
    dataSource: 'firestore',
  });
  const afterCloudDelete = reconcileAdminScheduledTests({
    localTests: [deletedInCloud],
    serverTests: [],
    serverFetchOk: true,
    firestoreTests: [],
    firestoreActive: true,
  });
  assert.equal(afterCloudDelete.length, 0);

  // Local built-in admin offline test is preserved when server returns [] cleanly
  const localBuiltInAdminTest = makeBaseTest({
    id: 'sched_local_admin_1',
    creatorEmail: 'admin@coc.in',
    createdByRole: 'superAdmin',
    syncedToServer: false,
  });
  const preserved = reconcileAdminScheduledTests({
    localTests: [localBuiltInAdminTest],
    serverTests: [],
    serverFetchOk: true,
  });
  assert.equal(preserved.length, 1);
  assert.equal(preserved[0].id, 'sched_local_admin_1');
});
