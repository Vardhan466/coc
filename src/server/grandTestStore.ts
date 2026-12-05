import fs from 'node:fs';
import path from 'node:path';
import {
  GRAND_TEST_PLANS_FIXED,
  type CouponCodeRecord,
  type PlanCode,
} from '../types/grandTest.ts';
import {
  buildWalletSnapshotForUser,
  createCouponInLedger,
  createEmptyGrandTestLedger,
  ensureLedgerUser,
  executePlanCheckout,
  recordGrandTestSubmission,
  startGrandTestTransaction,
  validateCouponForPlan,
  type GrandTestLedgerState,
} from '../utils/grandTestEngine.ts';

const STORE_DIR = path.join(process.cwd(), '.data');

function getLedgerFilePath(): string {
  return process.env.GRAND_TEST_STORE_PATH || path.join(STORE_DIR, 'grand-test-ledger.json');
}

let memoryLedger: GrandTestLedgerState | null = null;
let loadedLedgerPath: string | null = null;

export function resetGrandTestLedgerForTests(): void {
  memoryLedger = null;
  loadedLedgerPath = null;
}

export function loadGrandTestLedger(): GrandTestLedgerState {
  const filePath = getLedgerFilePath();
  if (memoryLedger && loadedLedgerPath === filePath) return memoryLedger;

  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<GrandTestLedgerState>;
      memoryLedger = {
        users: parsed.users && typeof parsed.users === 'object' ? parsed.users : {},
        referralCodeIndex:
          parsed.referralCodeIndex && typeof parsed.referralCodeIndex === 'object'
            ? parsed.referralCodeIndex
            : {},
        subscriptions: Array.isArray(parsed.subscriptions) ? parsed.subscriptions : [],
        referrals: Array.isArray(parsed.referrals) ? parsed.referrals : [],
        transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
        payments: Array.isArray(parsed.payments) ? parsed.payments : [],
        attempts: Array.isArray(parsed.attempts) ? parsed.attempts : [],
        coupons: Array.isArray(parsed.coupons) ? parsed.coupons : [],
      };
      loadedLedgerPath = filePath;
      return memoryLedger;
    }
  } catch (err) {
    console.warn('Initializing fresh Grand Test ledger:', err);
  }

  memoryLedger = createEmptyGrandTestLedger();
  loadedLedgerPath = filePath;
  saveGrandTestLedger(memoryLedger);
  return memoryLedger;
}

export function saveGrandTestLedger(ledger: GrandTestLedgerState): void {
  const filePath = getLedgerFilePath();
  memoryLedger = ledger;
  loadedLedgerPath = filePath;
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmpFile = `${filePath}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(ledger, null, 2), 'utf8');
    fs.renameSync(tmpFile, filePath);
  } catch (err) {
    console.warn('Failed to persist Grand Test ledger:', err);
  }
}

export function getOrCreateUserWalletSnapshot(profile: {
  userId: string;
  studentId?: string;
  fullName?: string;
  email?: string;
  referralCode?: string;
  referredByCode?: string | null;
}) {
  const ledger = loadGrandTestLedger();
  ensureLedgerUser(ledger, profile);
  saveGrandTestLedger(ledger);
  return buildWalletSnapshotForUser(ledger, profile.userId);
}

export function performCheckoutInLedger(params: {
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
}) {
  const ledger = loadGrandTestLedger();
  const result = executePlanCheckout(ledger, params);
  if (result.success) {
    saveGrandTestLedger(ledger);
  }
  return {
    result,
    snapshot: buildWalletSnapshotForUser(ledger, params.userId),
  };
}

export function listCouponsInLedger(): CouponCodeRecord[] {
  const ledger = loadGrandTestLedger();
  return [...(ledger.coupons || [])];
}

export function createCouponInLedgerStore(params: {
  code?: string;
  discountInr: number;
  applicablePlans: PlanCode[];
  expiresAt?: string;
  durationMinutes?: number;
  createdBy: string;
}) {
  const ledger = loadGrandTestLedger();
  const res = createCouponInLedger(ledger, params);
  if (res.ok) {
    saveGrandTestLedger(ledger);
  }
  return res;
}

export function updateCouponInLedgerStore(
  couponId: string,
  patch: { isActive?: boolean; expiresAt?: string }
): { ok: boolean; error?: string; coupon?: CouponCodeRecord } {
  const ledger = loadGrandTestLedger();
  const target = (ledger.coupons || []).find((c) => c.id === couponId);
  if (!target) {
    return { ok: false, error: 'Coupon not found.' };
  }
  const nowIso = new Date().toISOString();
  if (typeof patch.isActive === 'boolean') {
    target.isActive = patch.isActive;
  }
  if (patch.expiresAt) {
    const parsedExp = Date.parse(patch.expiresAt);
    if (!Number.isFinite(parsedExp) || parsedExp <= Date.now()) {
      return { ok: false, error: 'Updated coupon expiration time must be in the future.' };
    }
    target.expiresAt = new Date(parsedExp).toISOString();
  }
  target.updatedAt = nowIso;
  saveGrandTestLedger(ledger);
  return { ok: true, coupon: target };
}

export function deleteCouponFromLedgerStore(couponId: string): boolean {
  const ledger = loadGrandTestLedger();
  const prevLen = (ledger.coupons || []).length;
  ledger.coupons = (ledger.coupons || []).filter((c) => c.id !== couponId);
  if (ledger.coupons.length !== prevLen) {
    saveGrandTestLedger(ledger);
    return true;
  }
  return false;
}

export function validateCouponInLedgerStore(code: string, planCode: PlanCode) {
  const ledger = loadGrandTestLedger();
  return validateCouponForPlan({
    coupons: ledger.coupons || [],
    code,
    planCode,
  });
}

export function performStartGrandTestInLedger(params: {
  userId: string;
  studentId?: string;
  fullName?: string;
  email?: string;
  testId: string;
  testTitle: string;
  scheduledDate: string;
  enforceMonFri?: boolean;
}) {
  const ledger = loadGrandTestLedger();
  ensureLedgerUser(ledger, {
    userId: params.userId,
    studentId: params.studentId,
    fullName: params.fullName,
    email: params.email,
  });
  const result = startGrandTestTransaction(ledger, params);
  if (result.allowed) {
    saveGrandTestLedger(ledger);
  }
  return {
    result,
    snapshot: buildWalletSnapshotForUser(ledger, params.userId),
  };
}

export function performSubmitGrandTestInLedger(params: {
  userId: string;
  attemptId?: string;
  testId: string;
  testTitle: string;
  scheduledDate: string;
  score: number;
  correctCount: number;
  incorrectCount: number;
  unattemptedCount: number;
}) {
  const ledger = loadGrandTestLedger();
  const attempt = recordGrandTestSubmission(ledger, params);
  saveGrandTestLedger(ledger);
  return {
    attempt,
    snapshot: buildWalletSnapshotForUser(ledger, params.userId),
  };
}

export function getAdminSalesAndUsersSnapshot(nowMs: number = Date.now()) {
  const ledger = loadGrandTestLedger();
  const planBreakdown = GRAND_TEST_PLANS_FIXED.map((plan) => {
    const planPayments = ledger.payments.filter(
      (p) => p.planId === plan.code && p.status === 'succeeded'
    );
    return {
      code: plan.code,
      nameEn: plan.nameEn,
      nameTe: plan.nameTe,
      priceInr: plan.priceInr,
      totalTests: plan.totalTests,
      referralRewardCoins: plan.referralRewardCoins,
      salesCount: planPayments.length,
      grossValueInr: planPayments.reduce((s, p) => s + p.planPriceInr, 0),
      coinsRedeemed: planPayments.reduce((s, p) => s + p.coinsUsed, 0),
      netRevenueInr: planPayments.reduce((s, p) => s + p.payableAmountInr, 0),
    };
  });

  const totalRevenueInr = planBreakdown.reduce((s, b) => s + b.netRevenueInr, 0);
  const totalSalesCount = planBreakdown.reduce((s, b) => s + b.salesCount, 0);
  const totalCoinsRedeemed = planBreakdown.reduce((s, b) => s + b.coinsRedeemed, 0);
  const totalCoinsIssued = ledger.transactions
    .filter((t) => t.type === 'earn')
    .reduce((s, t) => s + t.coins, 0);

  const users = Object.values(ledger.users).map((u) => {
    const snap = buildWalletSnapshotForUser(ledger, u.userId, nowMs);
    const latestSub = snap.activeSubscription || snap.subscriptions[0] || null;
    const testsRemaining = latestSub?.remaining ?? 0;
    const isLowRemaining = Boolean(
      latestSub && latestSub.status === 'active' && testsRemaining > 0 && testsRemaining <= 2
    );
    return {
      userId: u.userId,
      studentId: u.studentId,
      fullName: u.fullName,
      referralCode: u.referralCode,
      coinBalance: u.coinBalance,
      activePlanName: latestSub ? latestSub.planName : 'No Plan',
      planStatus: latestSub ? latestSub.status : 'none',
      testsTotal: latestSub?.total ?? 0,
      testsUsed: latestSub?.used ?? 0,
      testsRemaining,
      isLowRemaining,
      referralCount: latestSub?.referralCount ?? 0,
      referralCap: latestSub?.referralCap ?? 5,
      attemptsCount: snap.attempts.length,
      createdAt: u.createdAt,
    };
  });

  return {
    summary: {
      totalUsers: users.length,
      activeSubscribers: users.filter((u) => u.planStatus === 'active' && u.testsRemaining > 0).length,
      lowRemainingUsers: users.filter((u) => u.isLowRemaining).length,
      totalSalesCount,
      totalRevenueInr,
      totalCoinsIssued,
      totalCoinsRedeemed,
      successfulReferrals: ledger.referrals.filter((r) => r.status === 'successful').length,
    },
    planBreakdown,
    users,
    recentPayments: ledger.payments.slice(0, 50),
    recentReferrals: ledger.referrals.slice(0, 50),
  };
}
