import {
  COUPON_ELIGIBLE_PLAN_CODES,
  GRAND_TEST_PLANS_FIXED,
  type CouponCodeRecord,
  type CouponEligiblePlanCode,
  type GrandTestPlan,
  type PaymentRecord,
  type PlanCode,
  type ReferralRecord,
  type UserSubscriptionRecord,
  type WalletTransactionRecord,
} from '../types/grandTest.ts';
import type { TestPaper } from '../types/index.ts';

export const MAX_MONTHLY_GRAND_TESTS = 20;
export const MAX_REFERRALS_PER_PLAN_PURCHASE = 5;

export interface GrandTestUserRecord {
  userId: string;
  studentId: string;
  fullName: string;
  email: string;
  referralCode: string;
  referredByCode?: string | null;
  coinBalance: number;
  createdAt: string;
  updatedAt: string;
}

export interface GrandTestAttemptSummary {
  id: string;
  userId: string;
  testId: string;
  testTitle: string;
  scheduledDate: string;
  subscriptionId: string;
  status: 'in_progress' | 'submitted' | 'auto_submitted';
  score?: number;
  correctCount?: number;
  incorrectCount?: number;
  unattemptedCount?: number;
  accuracy?: number;
  startedAt: string;
  submittedAt?: string;
}

export interface GrandTestLedgerState {
  users: Record<string, GrandTestUserRecord>;
  referralCodeIndex: Record<string, string>; // UPPERCASE code -> userId
  subscriptions: UserSubscriptionRecord[];
  referrals: ReferralRecord[];
  transactions: WalletTransactionRecord[];
  payments: PaymentRecord[];
  attempts: GrandTestAttemptSummary[];
  coupons: CouponCodeRecord[];
}

export function createEmptyGrandTestLedger(): GrandTestLedgerState {
  return {
    users: {},
    referralCodeIndex: {},
    subscriptions: [],
    referrals: [],
    transactions: [],
    payments: [],
    attempts: [],
    coupons: [],
  };
}

export function isPlanEligibleForCoupon(planCode: PlanCode): planCode is CouponEligiblePlanCode {
  return planCode === 'plan_10_pack' || planCode === 'plan_20_pack';
}

export function normalizeCouponCode(rawCode: string): string {
  return (rawCode || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '');
}

export function generateRandomCouponCode(prefix = 'COC'): string {
  const cleanPrefix = normalizeCouponCode(prefix).slice(0, 6) || 'COC';
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return `${cleanPrefix}-${suffix}`;
}

export interface CouponValidationResult {
  valid: boolean;
  reasonCode?:
    | 'EMPTY_CODE'
    | 'PLAN_NOT_ELIGIBLE'
    | 'NOT_FOUND'
    | 'INACTIVE'
    | 'EXPIRED'
    | 'PLAN_MISMATCH';
  error?: string;
  coupon?: CouponCodeRecord;
  discountInr: number;
}

export function validateCouponForPlan(params: {
  coupons: CouponCodeRecord[];
  code: string;
  planCode: PlanCode;
  nowMs?: number;
}): CouponValidationResult {
  const nowMs = params.nowMs ?? Date.now();
  const normalizedCode = normalizeCouponCode(params.code);

  if (!normalizedCode) {
    return {
      valid: false,
      reasonCode: 'EMPTY_CODE',
      error: 'Please enter a coupon code.',
      discountInr: 0,
    };
  }

  if (!isPlanEligibleForCoupon(params.planCode)) {
    return {
      valid: false,
      reasonCode: 'PLAN_NOT_ELIGIBLE',
      error: 'Coupon codes are valid only for the ₹100 (10 Tests) and ₹150 (20 Tests) plans.',
      discountInr: 0,
    };
  }

  const coupon = (params.coupons || []).find(
    (c) => c.code.trim().toUpperCase() === normalizedCode
  );
  if (!coupon) {
    return {
      valid: false,
      reasonCode: 'NOT_FOUND',
      error: 'Invalid coupon code. Only Admin-issued coupon codes are accepted.',
      discountInr: 0,
    };
  }

  if (!coupon.isActive) {
    return {
      valid: false,
      reasonCode: 'INACTIVE',
      error: 'This coupon code has been paused or disabled by Admin.',
      discountInr: 0,
    };
  }

  const expMs = Date.parse(coupon.expiresAt);
  if (!Number.isFinite(expMs) || nowMs > expMs) {
    return {
      valid: false,
      reasonCode: 'EXPIRED',
      error: 'This coupon code has expired.',
      discountInr: 0,
    };
  }

  if (!coupon.applicablePlans.includes(params.planCode)) {
    const allowedLabels = coupon.applicablePlans
      .map((p) => (p === 'plan_10_pack' ? '₹100 (10 Tests)' : '₹150 (20 Tests)'))
      .join(' & ');
    return {
      valid: false,
      reasonCode: 'PLAN_MISMATCH',
      error: `This coupon is only valid for: ${allowedLabels}.`,
      discountInr: 0,
    };
  }

  const plan = getPlanByCode(params.planCode);
  const maxAllowed = plan ? plan.priceInr : 150;
  const discountInr = Math.max(0, Math.min(Math.floor(Number(coupon.discountInr) || 0), maxAllowed));

  return {
    valid: true,
    coupon,
    discountInr,
  };
}

export function createCouponInLedger(
  ledger: GrandTestLedgerState,
  params: {
    code?: string;
    discountInr: number;
    applicablePlans: PlanCode[];
    expiresAt?: string;
    durationMinutes?: number;
    createdBy: string;
    nowMs?: number;
  }
): { ok: boolean; error?: string; coupon?: CouponCodeRecord } {
  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const rawPlans = Array.isArray(params.applicablePlans) ? params.applicablePlans : [];
  if (rawPlans.some((p) => !isPlanEligibleForCoupon(p))) {
    return {
      ok: false,
      error: 'Coupons can only be configured for ₹100 (10 Tests) and ₹150 (20 Tests) plans.',
    };
  }
  const applicablePlans = Array.from(
    new Set(rawPlans.filter((p): p is CouponEligiblePlanCode => isPlanEligibleForCoupon(p)))
  );
  if (applicablePlans.length === 0) {
    return {
      ok: false,
      error: 'Select at least one eligible plan (₹100 or ₹150).',
    };
  }

  const discountInr = Math.floor(Number(params.discountInr));
  if (!Number.isFinite(discountInr) || discountInr < 1 || discountInr > 150) {
    return {
      ok: false,
      error: 'Discount amount must be a whole number between ₹1 and ₹150.',
    };
  }

  const maxPlanCap = applicablePlans.includes('plan_10_pack') ? 100 : 150;
  if (discountInr > maxPlanCap) {
    return {
      ok: false,
      error: `Discount (₹${discountInr}) cannot exceed the lowest selected plan price (₹${maxPlanCap}).`,
    };
  }

  let expiresIso = '';
  if (typeof params.durationMinutes === 'number' && Number.isFinite(params.durationMinutes) && params.durationMinutes > 0) {
    expiresIso = new Date(nowMs + Math.round(params.durationMinutes) * 60_000).toISOString();
  } else if (params.expiresAt) {
    const parsedExp = Date.parse(params.expiresAt);
    if (!Number.isFinite(parsedExp)) {
      return { ok: false, error: 'Invalid coupon expiration date/time.' };
    }
    expiresIso = new Date(parsedExp).toISOString();
  } else {
    expiresIso = new Date(nowMs + 24 * 60 * 60_000).toISOString();
  }

  if (Date.parse(expiresIso) <= nowMs) {
    return { ok: false, error: 'Coupon expiration time must be in the future.' };
  }

  const list = Array.isArray(ledger.coupons) ? ledger.coupons : (ledger.coupons = []);
  let normalizedCode = params.code ? normalizeCouponCode(params.code) : '';
  if (!normalizedCode) {
    const existingSet = new Set(list.map((c) => c.code.toUpperCase()));
    do {
      normalizedCode = generateRandomCouponCode('COC');
    } while (existingSet.has(normalizedCode));
  }

  if (!/^[A-Z0-9_-]{4,24}$/.test(normalizedCode)) {
    return {
      ok: false,
      error: 'Coupon code must be 4–24 characters using A–Z, 0–9, hyphen, or underscore.',
    };
  }

  if (list.some((c) => c.code.toUpperCase() === normalizedCode)) {
    return {
      ok: false,
      error: `Coupon code "${normalizedCode}" already exists.`,
    };
  }

  const coupon: CouponCodeRecord = {
    id: `cpn_${nowMs}_${Math.random().toString(36).slice(2, 7)}`,
    code: normalizedCode,
    discountInr,
    applicablePlans: applicablePlans.filter((p) => COUPON_ELIGIBLE_PLAN_CODES.includes(p)),
    expiresAt: expiresIso,
    isActive: true,
    usageCount: 0,
    createdBy: params.createdBy || 'admin',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  list.unshift(coupon);
  return { ok: true, coupon };
}

export function getPlanByCode(planCode: PlanCode): GrandTestPlan | undefined {
  return GRAND_TEST_PLANS_FIXED.find((p) => p.code === planCode);
}

const IST_OFFSET_MS = 19_800_000; // UTC+05:30

export function getIstMonthKey(nowMs: number = Date.now()): string {
  const safeMs = Number.isFinite(nowMs) ? nowMs : Date.now();
  return new Date(safeMs + IST_OFFSET_MS).toISOString().slice(0, 7);
}

export function getMonthlySuccessfulReferralCount(
  referrals: ReferralRecord[],
  referrerUid: string,
  monthKey: string
): number {
  return (referrals || []).filter((r) => {
    if (r.referrerUid !== referrerUid || r.status !== 'successful') return false;
    const createdMs = Date.parse(r.createdAt);
    const refMonth = Number.isFinite(createdMs)
      ? getIstMonthKey(createdMs)
      : (r.createdAt || '').slice(0, 7);
    return refMonth === monthKey;
  }).length;
}

export function syncSubscriptionMonthlyReferralWindow(
  sub: UserSubscriptionRecord,
  nowMs: number = Date.now()
): UserSubscriptionRecord {
  const currentMonthKey = getIstMonthKey(nowMs);
  const recordedMonth =
    sub.referralMonthKey ||
    (sub.purchasedAt && Number.isFinite(Date.parse(sub.purchasedAt))
      ? getIstMonthKey(Date.parse(sub.purchasedAt))
      : currentMonthKey);

  if (recordedMonth !== currentMonthKey) {
    sub.referralCount = 0;
    sub.referralMonthKey = currentMonthKey;
  } else if (!sub.referralMonthKey) {
    sub.referralMonthKey = currentMonthKey;
  }
  return sub;
}

export function shouldTriggerLowTestsWarning(
  sub: UserSubscriptionRecord | null | undefined,
  nowMs: number = Date.now()
): boolean {
  return Boolean(
    isSubscriptionCurrentlyActive(sub, nowMs) &&
      sub &&
      sub.remaining > 0 &&
      sub.remaining <= 2
  );
}

export interface PlanQuotaAnalysis {
  hasActivePlan: boolean;
  planCode: PlanCode | null;
  planName: string;
  allowedTests: number;
  usedTests: number;
  remainingTests: number;
  utilizationPercent: number;
  isLowRemaining: boolean;
  isExhausted: boolean;
  carriesOverNextMonth: boolean;
  monthlyReferralsUsed: number;
  monthlyReferralsCap: number;
  monthlyReferralMonthKey: string;
  lifetimeTestsWritten: number;
  estimatedWeekdaySessionsNeeded: number;
  expiresAt: string | null;
  statusHeadline: string;
  statusDetail: string;
}

export function analyzeSubscriptionPlanQuota(
  wallet: {
    activeSubscription?: UserSubscriptionRecord | null;
    subscriptions?: UserSubscriptionRecord[];
    referrals?: ReferralRecord[];
  } | null | undefined,
  nowMs: number = Date.now()
): PlanQuotaAnalysis {
  const monthKey = getIstMonthKey(nowMs);
  const subs = Array.isArray(wallet?.subscriptions) ? wallet!.subscriptions! : [];
  const rawActive =
    (wallet?.activeSubscription && isSubscriptionCurrentlyActive(wallet.activeSubscription, nowMs)
      ? wallet.activeSubscription
      : subs.find((s) => isSubscriptionCurrentlyActive(s, nowMs))) || null;

  const latestSub = rawActive || subs[0] || null;
  const activeWithSync = rawActive ? syncSubscriptionMonthlyReferralWindow({ ...rawActive }, nowMs) : null;

  const allowedTests = activeWithSync ? activeWithSync.total : latestSub?.total ?? 0;
  const usedTests = activeWithSync ? activeWithSync.used : latestSub?.used ?? 0;
  const remainingTests = activeWithSync ? activeWithSync.remaining : latestSub?.remaining ?? 0;
  const utilizationPercent =
    allowedTests > 0 ? Math.min(100, Math.round((usedTests / allowedTests) * 100)) : 0;

  const lifetimeTestsWritten = subs.reduce((sum, s) => sum + (s.used || 0), 0);
  const hasActivePlan = Boolean(activeWithSync && remainingTests > 0);
  const isLowRemaining = hasActivePlan && remainingTests > 0 && remainingTests <= 2;
  const isExhausted = Boolean(!hasActivePlan && latestSub && latestSub.remaining <= 0);

  const monthlyReferralsUsed = activeWithSync
    ? activeWithSync.referralCount
    : getMonthlySuccessfulReferralCount(wallet?.referrals || [], latestSub?.userId || '', monthKey);
  const monthlyReferralsCap = activeWithSync?.referralCap ?? MAX_REFERRALS_PER_PLAN_PURCHASE;

  let statusHeadline = 'No Active Plan';
  let statusDetail =
    'Activate a ₹15 (1 test), ₹100 (10 tests), or ₹150 (20 tests) plan. Mid-month buyers retain their full test quota across month-end.';

  if (hasActivePlan && activeWithSync) {
    statusHeadline = `${activeWithSync.planName} · ${remainingTests} of ${allowedTests} tests left`;
    statusDetail = isLowRemaining
      ? `Alert: Only ${remainingTests} test${remainingTests === 1 ? '' : 's'} remaining before your plan ends. Renew early to avoid interruption.`
      : `Mid-month purchases carry over across calendar months until all ${allowedTests} paid tests are completed.`;
  } else if (isExhausted && latestSub) {
    statusHeadline = `${latestSub.planName} Completed (${usedTests}/${allowedTests})`;
    statusDetail = 'All paid tests in your last pass have been written. Renew to unlock more Mon–Fri Grand Tests.';
  }

  return {
    hasActivePlan,
    planCode: activeWithSync?.planId ?? latestSub?.planId ?? null,
    planName: activeWithSync?.planName ?? latestSub?.planName ?? 'No Active Plan',
    allowedTests,
    usedTests,
    remainingTests,
    utilizationPercent,
    isLowRemaining,
    isExhausted,
    carriesOverNextMonth: true,
    monthlyReferralsUsed,
    monthlyReferralsCap,
    monthlyReferralMonthKey: monthKey,
    lifetimeTestsWritten,
    estimatedWeekdaySessionsNeeded: remainingTests,
    expiresAt: activeWithSync?.expiresAt ?? latestSub?.expiresAt ?? null,
    statusHeadline,
    statusDetail,
  };
}

/**
 * Returns UTC day-of-week (0=Sun, 1=Mon ... 5=Fri, 6=Sat) for an ISO YYYY-MM-DD calendar date.
 */
export function getIsoDateWeekday(isoDate: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate || '').trim());
  if (!match) return -1;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() + 1 !== m ||
    dt.getUTCDate() !== d
  ) {
    return -1;
  }
  return dt.getUTCDay();
}

export function isWeekdayMonToFri(isoDate: string): boolean {
  const dow = getIsoDateWeekday(isoDate);
  return dow >= 1 && dow <= 5;
}

export function getWeekdayName(isoDate: string): string {
  const dow = getIsoDateWeekday(isoDate);
  return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][dow] || 'Invalid';
}

export function getNextMonFriIsoDate(startIsoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((startIsoDate || '').trim());
  if (!match) return startIsoDate;
  const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  for (let i = 0; i < 7; i += 1) {
    const dow = dt.getUTCDay();
    if (dow >= 1 && dow <= 5) {
      return dt.toISOString().slice(0, 10);
    }
    dt.setUTCDate(dt.getUTCDate() + 1);
  }
  return startIsoDate;
}

export interface MonthlyGrandTestQuota {
  monthKey: string;
  scheduledCount: number;
  maxLimit: number;
  remainingSlots: number;
  datesUsed: string[];
}

export function getMonthlyGrandTestQuota(
  monthKey: string,
  tests: Array<Pick<TestPaper, 'id' | 'date' | 'scheduledDate' | 'isSpeedPractice'>>
): MonthlyGrandTestQuota {
  const normalizedMonth = monthKey.slice(0, 7);
  const grandTestsInMonth = tests.filter((t) => {
    if (t.isSpeedPractice) return false;
    const dt = (t.scheduledDate || t.date || '').slice(0, 10);
    return dt.startsWith(normalizedMonth) && isWeekdayMonToFri(dt);
  });

  const uniqueDates = Array.from(
    new Set(grandTestsInMonth.map((t) => (t.scheduledDate || t.date || '').slice(0, 10)))
  ).sort();

  const count = grandTestsInMonth.length;
  return {
    monthKey: normalizedMonth,
    scheduledCount: count,
    maxLimit: MAX_MONTHLY_GRAND_TESTS,
    remainingSlots: Math.max(0, MAX_MONTHLY_GRAND_TESTS - count),
    datesUsed: uniqueDates,
  };
}

export interface ScheduleValidationResult {
  valid: boolean;
  reason?: string;
  reasonTe?: string;
  monthKey: string;
  dayOfWeek: number;
  monthlyUsed: number;
  monthlyLimit: number;
}

export function validateGrandTestScheduleDate(
  isoDate: string,
  existingTests: Array<Pick<TestPaper, 'id' | 'date' | 'scheduledDate' | 'isSpeedPractice'>>,
  editingTestId?: string
): ScheduleValidationResult {
  const cleanDate = (isoDate || '').trim().slice(0, 10);
  const dow = getIsoDateWeekday(cleanDate);
  const monthKey = cleanDate.slice(0, 7);

  if (dow === -1) {
    return {
      valid: false,
      reason: 'Invalid date format. Expected YYYY-MM-DD.',
      reasonTe: 'చెల్లని తేదీ ఫార్మాట్. YYYY-MM-DD ఎంచుకోండి.',
      monthKey,
      dayOfWeek: dow,
      monthlyUsed: 0,
      monthlyLimit: MAX_MONTHLY_GRAND_TESTS,
    };
  }

  if (dow === 0 || dow === 6) {
    const dayLabel = dow === 6 ? 'Saturday' : 'Sunday';
    return {
      valid: false,
      reason: `Grand Tests run Monday–Friday only. ${dayLabel} (${cleanDate}) is blocked.`,
      reasonTe: `గ్రాండ్ టెస్ట్‌లు సోమవారం–శుక్రవారం మాత్రమే జరుగుతాయి. ${dayLabel} (${cleanDate}) అనుమతించబడదు.`,
      monthKey,
      dayOfWeek: dow,
      monthlyUsed: 0,
      monthlyLimit: MAX_MONTHLY_GRAND_TESTS,
    };
  }

  const filteredExisting = editingTestId
    ? existingTests.filter((t) => t.id !== editingTestId)
    : existingTests;

  const quota = getMonthlyGrandTestQuota(monthKey, filteredExisting);
  if (quota.scheduledCount >= MAX_MONTHLY_GRAND_TESTS) {
    return {
      valid: false,
      reason: `Monthly Grand Test limit reached (${quota.scheduledCount}/${MAX_MONTHLY_GRAND_TESTS} for ${monthKey}).`,
      reasonTe: `ఈ నెల గరిష్ట 20 గ్రాండ్ టెస్ట్‌ల పరిమితి పూర్తయింది (${quota.scheduledCount}/20).`,
      monthKey,
      dayOfWeek: dow,
      monthlyUsed: quota.scheduledCount,
      monthlyLimit: MAX_MONTHLY_GRAND_TESTS,
    };
  }

  return {
    valid: true,
    monthKey,
    dayOfWeek: dow,
    monthlyUsed: quota.scheduledCount,
    monthlyLimit: MAX_MONTHLY_GRAND_TESTS,
  };
}

export function generateUniqueReferralCode(seed: string, existingCodes?: Set<string>): string {
  const normalizedSeed = (seed || 'COC')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  let base = normalizedSeed.startsWith('COC') ? normalizedSeed : `COC${normalizedSeed}`;
  if (base.length < 6) {
    base = `${base}2026`;
  }
  let candidate = base.slice(0, 16);
  if (!existingCodes || !existingCodes.has(candidate)) {
    return candidate;
  }
  for (let i = 1; i <= 999; i += 1) {
    const suffixed = `${candidate.slice(0, 12)}${i}`;
    if (!existingCodes.has(suffixed)) {
      return suffixed;
    }
  }
  return `${candidate.slice(0, 10)}${Date.now().toString(36).toUpperCase().slice(-4)}`;
}

export function ensureLedgerUser(
  ledger: GrandTestLedgerState,
  profile: {
    userId: string;
    studentId?: string;
    fullName?: string;
    email?: string;
    referralCode?: string;
    referredByCode?: string | null;
  },
  nowIso: string = new Date().toISOString()
): GrandTestUserRecord {
  const existing = ledger.users[profile.userId];
  const existingCodes = new Set(Object.keys(ledger.referralCodeIndex));

  if (existing) {
    let changed = false;
    if (profile.fullName && profile.fullName !== existing.fullName) {
      existing.fullName = profile.fullName;
      changed = true;
    }
    if (profile.email && profile.email !== existing.email) {
      existing.email = profile.email;
      changed = true;
    }
    if (profile.studentId && profile.studentId !== existing.studentId) {
      existing.studentId = profile.studentId;
      changed = true;
    }
    const hasAnyPlanPurchase = ledger.subscriptions.some((s) => s.userId === existing.userId);
    if (profile.referredByCode && (!existing.referredByCode || !hasAnyPlanPurchase)) {
      const cleanRef = profile.referredByCode.trim().toUpperCase();
      if (cleanRef && cleanRef !== existing.referralCode.toUpperCase() && cleanRef !== existing.referredByCode) {
        existing.referredByCode = cleanRef;
        changed = true;
      }
    }
    if (existing.referralCode && !ledger.referralCodeIndex[existing.referralCode.toUpperCase()]) {
      ledger.referralCodeIndex[existing.referralCode.toUpperCase()] = existing.userId;
    }
    if (changed) existing.updatedAt = nowIso;
    return existing;
  }

  const rawCode = (profile.referralCode || profile.studentId || profile.userId).trim().toUpperCase();
  const code = existingCodes.has(rawCode) && ledger.referralCodeIndex[rawCode] !== profile.userId
    ? generateUniqueReferralCode(rawCode, existingCodes)
    : rawCode || generateUniqueReferralCode(profile.userId, existingCodes);

  const created: GrandTestUserRecord = {
    userId: profile.userId,
    studentId: profile.studentId || profile.userId,
    fullName: profile.fullName || 'Student Candidate',
    email: profile.email || '',
    referralCode: code,
    referredByCode: profile.referredByCode ? profile.referredByCode.trim().toUpperCase() : null,
    coinBalance: 0,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  ledger.users[profile.userId] = created;
  ledger.referralCodeIndex[code] = profile.userId;
  if (created.studentId) {
    ledger.referralCodeIndex[created.studentId.trim().toUpperCase()] = profile.userId;
  }
  return created;
}

export function isSubscriptionCurrentlyActive(
  sub: UserSubscriptionRecord | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!sub) return false;
  if (sub.status !== 'active' || sub.remaining <= 0) return false;
  if (sub.expiresAt) {
    const exp = Date.parse(sub.expiresAt);
    if (Number.isFinite(exp) && exp < nowMs) {
      return false;
    }
  }
  return true;
}

export function getActiveSubscriptionForUser(
  ledger: GrandTestLedgerState,
  userId: string,
  nowMs: number = Date.now()
): UserSubscriptionRecord | null {
  const active =
    ledger.subscriptions.find(
      (s) => s.userId === userId && isSubscriptionCurrentlyActive(s, nowMs)
    ) || null;
  if (active) {
    syncSubscriptionMonthlyReferralWindow(active, nowMs);
  }
  return active;
}

export function calculateCheckoutBreakdown(params: {
  planCode: PlanCode;
  coinBalance: number;
  requestedCoins: number;
  couponDiscountInr?: number;
}): {
  plan: GrandTestPlan;
  planPriceInr: number;
  couponDiscountInr: number;
  availableCoins: number;
  coinsApplied: number;
  finalPayableInr: number;
} {
  const plan = getPlanByCode(params.planCode);
  if (!plan) {
    throw new Error(`Invalid plan code: ${params.planCode}`);
  }
  const couponDiscountInr = isPlanEligibleForCoupon(plan.code)
    ? Math.max(0, Math.min(Math.floor(Number(params.couponDiscountInr) || 0), plan.priceInr))
    : 0;
  const remainingAfterCoupon = Math.max(0, plan.priceInr - couponDiscountInr);
  const availableCoins = Math.max(0, Math.floor(Number(params.coinBalance) || 0));
  const rawRequested = Math.max(0, Math.floor(Number(params.requestedCoins) || 0));
  const coinsApplied = Math.min(rawRequested, availableCoins, remainingAfterCoupon);
  const finalPayableInr = Math.max(0, remainingAfterCoupon - coinsApplied);

  return {
    plan,
    planPriceInr: plan.priceInr,
    couponDiscountInr,
    availableCoins,
    coinsApplied,
    finalPayableInr,
  };
}

export function maskCandidateName(fullName: string, userId: string): string {
  const clean = (fullName || '').trim();
  if (!clean) return `Aspirant_${userId.slice(-4)}`;
  const first = clean.split(/\s+/)[0];
  if (first.length <= 2) return `${first}***`;
  return `${first.slice(0, 3)}***${userId.slice(-3)}`;
}

export interface CheckoutExecutionResult {
  success: boolean;
  error?: string;
  payment?: PaymentRecord;
  subscription?: UserSubscriptionRecord;
  coinBalance: number;
  referralOutcome?: {
    processed: boolean;
    status: ReferralRecord['status'];
    rewardCoins: number;
    referrerUid?: string;
    reason?: string;
  };
}

export function executePlanCheckout(
  ledger: GrandTestLedgerState,
  params: {
    userId: string;
    studentId?: string;
    fullName?: string;
    email?: string;
    referralCodeOwn?: string;
    planCode: PlanCode;
    requestedCoins: number;
    couponCode?: string | null;
    referredByCode?: string | null;
    idempotencyKey?: string;
    nowMs?: number;
  }
): CheckoutExecutionResult {
  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const plan = getPlanByCode(params.planCode);
  if (!plan) {
    return {
      success: false,
      error: 'Selected subscription plan does not exist.',
      coinBalance: ledger.users[params.userId]?.coinBalance ?? 0,
    };
  }

  // Idempotency guard against double-click / network retry
  if (params.idempotencyKey) {
    const existingPay = ledger.payments.find(
      (p) => p.idempotencyKey === params.idempotencyKey && p.userId === params.userId
    );
    if (existingPay) {
      const existingSub = ledger.subscriptions.find((s) => s.id === existingPay.subscriptionId);
      return {
        success: true,
        payment: existingPay,
        subscription: existingSub,
        coinBalance: ledger.users[params.userId]?.coinBalance ?? 0,
      };
    }
  }

  const buyer = ensureLedgerUser(
    ledger,
    {
      userId: params.userId,
      studentId: params.studentId,
      fullName: params.fullName,
      email: params.email,
      referralCode: params.referralCodeOwn,
      referredByCode: params.referredByCode,
    },
    nowIso
  );

  const priorSubs = ledger.subscriptions.filter((s) => s.userId === buyer.userId);
  const isFirstPlanPurchase = priorSubs.length === 0;

  let appliedCoupon: CouponCodeRecord | undefined;
  let couponDiscountInr = 0;
  if (params.couponCode && params.couponCode.trim().length > 0) {
    const couponCheck = validateCouponForPlan({
      coupons: ledger.coupons || [],
      code: params.couponCode,
      planCode: plan.code,
      nowMs,
    });
    if (!couponCheck.valid || !couponCheck.coupon) {
      return {
        success: false,
        error: couponCheck.error || 'Coupon code is invalid or expired.',
        coinBalance: buyer.coinBalance,
      };
    }
    appliedCoupon = couponCheck.coupon;
    couponDiscountInr = couponCheck.discountInr;
  }

  const { coinsApplied, finalPayableInr } = calculateCheckoutBreakdown({
    planCode: plan.code,
    coinBalance: buyer.coinBalance,
    requestedCoins: params.requestedCoins,
    couponDiscountInr,
  });

  const subId = `sub_${nowMs}_${Math.random().toString(36).slice(2, 7)}`;
  const payId = `pay_${nowMs}_${Math.random().toString(36).slice(2, 7)}`;
  const expiresAt = new Date(nowMs + plan.validityDays * 86_400_000).toISOString();

  // Payment succeeded -> deduct applied coins
  if (coinsApplied > 0) {
    buyer.coinBalance = Math.max(0, buyer.coinBalance - coinsApplied);
    buyer.updatedAt = nowIso;
    ledger.transactions.unshift({
      id: `tx_${nowMs}_${Math.random().toString(36).slice(2, 6)}_use`,
      userId: buyer.userId,
      type: 'use',
      coins: coinsApplied,
      refType: 'plan_checkout_discount',
      refId: payId,
      descriptionEn: `Redeemed ${coinsApplied} Gold Coins on ${plan.nameEn} (Paid ₹${finalPayableInr})`,
      descriptionTe: `${plan.nameTe} పై ${coinsApplied} గోల్డ్ కాయిన్లు ఉపయోగించబడ్డాయి (చెల్లింపు ₹${finalPayableInr})`,
      balanceAfter: buyer.coinBalance,
      createdAt: nowIso,
    });
  }

  // Mark any previous active subscription as replaced/exhausted; new purchase resets referral counter (0/5)
  for (const existingSub of ledger.subscriptions) {
    if (existingSub.userId === buyer.userId && existingSub.status === 'active') {
      existingSub.status = 'exhausted';
      existingSub.updatedAt = nowIso;
    }
  }

  if (appliedCoupon) {
    appliedCoupon.usageCount = (appliedCoupon.usageCount || 0) + 1;
    appliedCoupon.updatedAt = nowIso;
  }

  const newSub: UserSubscriptionRecord = {
    id: subId,
    userId: buyer.userId,
    planId: plan.code,
    planName: plan.nameEn,
    total: plan.totalTests,
    used: 0,
    remaining: plan.totalTests,
    status: 'active',
    referralCount: 0,
    referralCap: plan.maxReferralsPerPurchase,
    referralMonthKey: getIstMonthKey(nowMs),
    referralRewardCoins: plan.referralRewardCoins,
    paymentId: payId,
    coinsUsed: coinsApplied,
    ...(appliedCoupon ? { couponCode: appliedCoupon.code, couponDiscountInr } : {}),
    pricePaidInr: finalPayableInr,
    purchasedAt: nowIso,
    expiresAt,
    updatedAt: nowIso,
  };
  ledger.subscriptions.unshift(newSub);

  const payment: PaymentRecord = {
    id: payId,
    userId: buyer.userId,
    planId: plan.code,
    provider: 'dummy',
    idempotencyKey: params.idempotencyKey || payId,
    planPriceInr: plan.priceInr,
    coinsUsed: coinsApplied,
    ...(appliedCoupon ? { couponCode: appliedCoupon.code, couponDiscountInr } : {}),
    payableAmountInr: finalPayableInr,
    status: 'succeeded',
    subscriptionId: subId,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  ledger.payments.unshift(payment);

  // Process referral reward strictly per business rules
  let referralOutcome: CheckoutExecutionResult['referralOutcome'];
  const rawRefCode = (params.referredByCode || buyer.referredByCode || '').trim().toUpperCase();

  if (rawRefCode && isFirstPlanPurchase) {
    const referrerUid = ledger.referralCodeIndex[rawRefCode];
    const alreadyCreditedForReferred = ledger.referrals.some(
      (r) => r.referredUid === buyer.userId && r.status === 'successful'
    );

    if (!referrerUid || referrerUid === buyer.userId || alreadyCreditedForReferred) {
      referralOutcome = {
        processed: false,
        status: 'ineligible',
        rewardCoins: 0,
        reason:
          referrerUid === buyer.userId
            ? 'Self-referral is not eligible.'
            : 'Invalid or already processed referral code.',
      };
    } else {
      const referrerUser = ledger.users[referrerUid];
      const referrerActiveSub = getActiveSubscriptionForUser(ledger, referrerUid, nowMs);

      if (!referrerUser || !referrerActiveSub) {
        const ineligibleRecord: ReferralRecord = {
          id: `ref_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
          referrerUid,
          referredUid: buyer.userId,
          referredNameMasked: maskCandidateName(buyer.fullName, buyer.userId),
          referralCode: rawRefCode,
          status: 'ineligible',
          rewardCoins: 0,
          subscriptionId: subId,
          paymentId: payId,
          ineligibleReason: 'Referrer did not have an active plan at time of purchase.',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        ledger.referrals.unshift(ineligibleRecord);
        referralOutcome = {
          processed: true,
          status: 'ineligible',
          rewardCoins: 0,
          referrerUid,
          reason: ineligibleRecord.ineligibleReason,
        };
      } else if (referrerActiveSub.referralCount >= referrerActiveSub.referralCap) {
        const cappedRecord: ReferralRecord = {
          id: `ref_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
          referrerUid,
          referredUid: buyer.userId,
          referredNameMasked: maskCandidateName(buyer.fullName, buyer.userId),
          referralCode: rawRefCode,
          status: 'capped',
          rewardCoins: 0,
          subscriptionId: subId,
          paymentId: payId,
          ineligibleReason: `Referrer reached maximum limit of ${referrerActiveSub.referralCap} referrals on current plan.`,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        ledger.referrals.unshift(cappedRecord);
        referralOutcome = {
          processed: true,
          status: 'capped',
          rewardCoins: 0,
          referrerUid,
          reason: cappedRecord.ineligibleReason,
        };
      } else {
        // Reward depends STRICTLY on REFERRER'S CURRENT ACTIVE PLAN; monthly referral count synced by IST month
        syncSubscriptionMonthlyReferralWindow(referrerActiveSub, nowMs);
        const referrerPlan = getPlanByCode(referrerActiveSub.planId);
        const rewardCoins = referrerPlan
          ? referrerPlan.referralRewardCoins
          : referrerActiveSub.referralRewardCoins;

        referrerActiveSub.referralCount += 1;
        referrerActiveSub.referralMonthKey = getIstMonthKey(nowMs);
        referrerActiveSub.updatedAt = nowIso;
        referrerUser.coinBalance += rewardCoins;
        referrerUser.updatedAt = nowIso;

        const refId = `ref_${nowMs}_${Math.random().toString(36).slice(2, 6)}`;
        const refRecord: ReferralRecord = {
          id: refId,
          referrerUid,
          referredUid: buyer.userId,
          referredNameMasked: maskCandidateName(buyer.fullName, buyer.userId),
          referralCode: rawRefCode,
          status: 'successful',
          rewardCoins,
          subscriptionId: subId,
          paymentId: payId,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        ledger.referrals.unshift(refRecord);

        ledger.transactions.unshift({
          id: `tx_${nowMs}_${Math.random().toString(36).slice(2, 6)}_earn`,
          userId: referrerUid,
          type: 'earn',
          coins: rewardCoins,
          refType: 'referral_reward',
          refId,
          descriptionEn: `Earned ${rewardCoins} Gold Coins for referring ${refRecord.referredNameMasked} (${referrerActiveSub.planName} · ${referrerActiveSub.referralCount}/${referrerActiveSub.referralCap})`,
          descriptionTe: `${refRecord.referredNameMasked} ప్లాన్ కొనుగోలు రిఫరల్ ద్వారా ${rewardCoins} గోల్డ్ కాయిన్లు వచ్చాయి (${referrerActiveSub.referralCount}/${referrerActiveSub.referralCap})`,
          balanceAfter: referrerUser.coinBalance,
          createdAt: nowIso,
        });

        referralOutcome = {
          processed: true,
          status: 'successful',
          rewardCoins,
          referrerUid,
        };
      }
    }
  }

  return {
    success: true,
    payment,
    subscription: newSub,
    coinBalance: buyer.coinBalance,
    referralOutcome,
  };
}

export interface StartGrandTestResult {
  allowed: boolean;
  reason?: string;
  requiresUpgrade?: boolean;
  attempt?: GrandTestAttemptSummary;
  subscription?: UserSubscriptionRecord | null;
}

export function startGrandTestTransaction(
  ledger: GrandTestLedgerState,
  params: {
    userId: string;
    testId: string;
    testTitle: string;
    scheduledDate: string;
    enforceMonFri?: boolean;
    nowMs?: number;
  }
): StartGrandTestResult {
  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();

  if (params.enforceMonFri !== false && !isWeekdayMonToFri(params.scheduledDate)) {
    return {
      allowed: false,
      requiresUpgrade: false,
      reason: `Grand Tests run Monday–Friday only. ${params.scheduledDate} (${getWeekdayName(params.scheduledDate)}) is closed.`,
    };
  }

  const activeSub = getActiveSubscriptionForUser(ledger, params.userId, nowMs);
  if (!activeSub || activeSub.remaining <= 0) {
    return {
      allowed: false,
      requiresUpgrade: true,
      reason: 'Active subscription with remaining Grand Test credits is required. Please buy or upgrade a plan.',
      subscription: activeSub,
    };
  }

  // Deduct 1 test credit transactionally
  activeSub.used += 1;
  activeSub.remaining = Math.max(0, activeSub.remaining - 1);
  activeSub.status = activeSub.remaining === 0 ? 'exhausted' : 'active';
  activeSub.updatedAt = nowIso;

  const attempt: GrandTestAttemptSummary = {
    id: `att_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
    userId: params.userId,
    testId: params.testId,
    testTitle: params.testTitle,
    scheduledDate: params.scheduledDate,
    subscriptionId: activeSub.id,
    status: 'in_progress',
    startedAt: nowIso,
  };
  ledger.attempts.unshift(attempt);

  return {
    allowed: true,
    attempt,
    subscription: activeSub,
  };
}

export function recordGrandTestSubmission(
  ledger: GrandTestLedgerState,
  params: {
    userId: string;
    attemptId?: string;
    testId: string;
    testTitle: string;
    scheduledDate: string;
    score: number;
    correctCount: number;
    incorrectCount: number;
    unattemptedCount: number;
    nowMs?: number;
  }
): GrandTestAttemptSummary {
  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const totalAnswered = params.correctCount + params.incorrectCount;
  const accuracy = totalAnswered > 0 ? Math.round((params.correctCount / totalAnswered) * 100) : 0;

  const existing = ledger.attempts.find(
    (a) =>
      a.userId === params.userId &&
      ((params.attemptId && a.id === params.attemptId) ||
        (a.testId === params.testId && a.status === 'in_progress'))
  );

  if (existing) {
    existing.status = 'submitted';
    existing.score = params.score;
    existing.correctCount = params.correctCount;
    existing.incorrectCount = params.incorrectCount;
    existing.unattemptedCount = params.unattemptedCount;
    existing.accuracy = accuracy;
    existing.submittedAt = nowIso;
    return existing;
  }

  const fallbackRecord: GrandTestAttemptSummary = {
    id: params.attemptId || `att_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
    userId: params.userId,
    testId: params.testId,
    testTitle: params.testTitle,
    scheduledDate: params.scheduledDate,
    subscriptionId: 'direct',
    status: 'submitted',
    score: params.score,
    correctCount: params.correctCount,
    incorrectCount: params.incorrectCount,
    unattemptedCount: params.unattemptedCount,
    accuracy,
    startedAt: nowIso,
    submittedAt: nowIso,
  };
  ledger.attempts.unshift(fallbackRecord);
  return fallbackRecord;
}

export function buildWalletSnapshotForUser(
  ledger: GrandTestLedgerState,
  userId: string,
  nowMs: number = Date.now()
) {
  const userRecord = ledger.users[userId] || null;
  const subscriptions = ledger.subscriptions.filter((s) => s.userId === userId);
  const activeSubscription = getActiveSubscriptionForUser(ledger, userId, nowMs);
  const referrals = ledger.referrals.filter((r) => r.referrerUid === userId);
  const transactions = ledger.transactions.filter((t) => t.userId === userId);
  const payments = ledger.payments.filter((p) => p.userId === userId);
  const attempts = ledger.attempts.filter((a) => a.userId === userId);

  return {
    userId,
    referralCode: userRecord?.referralCode || '',
    referredByCode: userRecord?.referredByCode || null,
    coinBalance: userRecord?.coinBalance ?? 0,
    activeSubscription,
    subscriptions,
    referrals,
    transactions,
    payments,
    attempts,
  };
}
