import type { TestPaper, UserProfile } from '../types/index.ts';

export const SUPER_ADMIN_EMAIL = 'admin@coc.in';

export const LEGACY_HARDCODED_SCHEDULED_TEST_IDS = new Set<string>([
  'custom_test_2026_evening',
]);

/**
 * Only SuperAdmin or ContentAdmin is authorized to create, modify, or delete scheduled exams.
 * Students and read-only Analysts are strictly denied.
 */
export function isAdminAuthorizedForScheduledTests(
  user?: Pick<UserProfile, 'role' | 'email'> | null
): boolean {
  if (!user) return false;
  return user.role === 'superAdmin' || user.role === 'contentAdmin';
}

/**
 * Validates whether a TestPaper record is a legitimate admin-scheduled exam.
 * Rejects:
 * - non-custom / daily 7 PM exams
 * - ephemeral speed practice sprints / PQP runners
 * - legacy hardcoded sample scheduled test IDs (`custom_test_2026_evening`)
 * - unattributed/unsigned entries lacking admin provenance
 */
export function isValidAdminScheduledTest(
  paper?: Partial<TestPaper> | null
): paper is TestPaper {
  if (!paper || typeof paper !== 'object') return false;
  if (typeof paper.id !== 'string' || paper.id.trim().length === 0) return false;
  if (typeof paper.title !== 'string' || paper.title.trim().length === 0) return false;
  if (paper.isCustomScheduled !== true) return false;
  if (paper.isSpeedPractice === true) return false;
  if (LEGACY_HARDCODED_SCHEDULED_TEST_IDS.has(paper.id)) return false;

  const hasCreatorEmail =
    typeof paper.creatorEmail === 'string' && paper.creatorEmail.trim().length > 0;
  const hasAdminRole =
    paper.createdByRole === 'superAdmin' || paper.createdByRole === 'contentAdmin';
  const fromFirestore = paper.dataSource === 'firestore';

  return hasCreatorEmail || hasAdminRole || fromFirestore;
}

/**
 * Filters a list of candidate papers to unique, valid admin-scheduled exams.
 */
export function filterVisibleAdminScheduledTests(
  papers: Array<Partial<TestPaper> | null | undefined>
): TestPaper[] {
  const map = new Map<string, TestPaper>();
  for (const item of papers) {
    if (isValidAdminScheduledTest(item)) {
      map.set(item.id, item);
    }
  }
  return Array.from(map.values());
}

/**
 * Stamps authoritative admin provenance metadata onto a scheduled test.
 * Throws if invoked by a non-admin user (student/analyst/null).
 */
export function stampAdminScheduledTestMetadata(
  paper: TestPaper,
  adminUser?: Pick<UserProfile, 'role' | 'email'> | null
): TestPaper {
  if (!isAdminAuthorizedForScheduledTests(adminUser)) {
    throw new Error('Unauthorized: Only administrators may create scheduled exams.');
  }

  const normalizedRole: 'superAdmin' | 'contentAdmin' =
    adminUser?.role === 'contentAdmin' ? 'contentAdmin' : 'superAdmin';
  const creatorEmail =
    (adminUser?.email || '').trim() ||
    (normalizedRole === 'superAdmin' ? SUPER_ADMIN_EMAIL : 'content@coc.in');

  return {
    ...paper,
    isCustomScheduled: true,
    isSpeedPractice: false,
    creatorEmail: paper.creatorEmail?.trim() || creatorEmail,
    createdByRole: normalizedRole,
    createdAt: paper.createdAt || new Date().toISOString(),
  };
}

export interface ReconcileScheduledTestsInput {
  localTests: Array<Partial<TestPaper> | null | undefined>;
  serverTests: Array<Partial<TestPaper> | null | undefined>;
  serverFetchOk: boolean;
  firestoreTests?: Array<Partial<TestPaper> | null | undefined>;
  firestoreActive?: boolean;
}

/**
 * Authoritatively reconciles local, backend API, and Firestore scheduled tests.
 * - Prevents deleted server/Firestore exams from resurrecting out of localStorage.
 * - Preserves locally created built-in admin tests that are offline/not yet synced.
 * - Never admits fake hardcoded or non-admin entries.
 */
export function reconcileAdminScheduledTests({
  localTests,
  serverTests,
  serverFetchOk,
  firestoreTests = [],
  firestoreActive = false,
}: ReconcileScheduledTestsInput): TestPaper[] {
  const validLocal = filterVisibleAdminScheduledTests(localTests);
  const validServer = filterVisibleAdminScheduledTests(serverTests).map((t) => ({
    ...t,
    syncedToServer: true,
  }));
  const validFirestore = filterVisibleAdminScheduledTests(firestoreTests).map((t) => ({
    ...t,
    dataSource: 'firestore' as const,
  }));

  const map = new Map<string, TestPaper>();

  // 1. Retain local-only admin tests if they weren't superseded or deleted from their authoritative source
  for (const localItem of validLocal) {
    if (serverFetchOk && localItem.syncedToServer) {
      // Authoritative server list will re-add if still present
      continue;
    }
    if (firestoreActive && localItem.dataSource === 'firestore') {
      // Authoritative Firestore listener will re-add if still present
      continue;
    }
    map.set(localItem.id, localItem);
  }

  // 2. Merge authoritative server scheduled tests
  for (const srvItem of validServer) {
    const existing = map.get(srvItem.id);
    map.set(srvItem.id, existing ? { ...existing, ...srvItem } : srvItem);
  }

  // 3. Merge authoritative Firestore scheduled tests
  for (const fsItem of validFirestore) {
    const existing = map.get(fsItem.id);
    map.set(fsItem.id, existing ? { ...existing, ...fsItem } : fsItem);
  }

  return Array.from(map.values());
}
