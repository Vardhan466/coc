import {
  COUPON_ELIGIBLE_PLAN_CODES,
  GRAND_TEST_PLANS_FIXED,
  type CouponCodeRecord,
  type CouponEligiblePlanCode,
  type PlanCode,
  type ReferralRecord,
  type UserSubscriptionRecord,
  type WalletTransactionRecord,
} from '../types/grandTest';
import {
  generateRandomCouponCode,
  getIstMonthKey,
  isPlanEligibleForCoupon,
  normalizeCouponCode,
  syncSubscriptionMonthlyReferralWindow,
  validateCouponForPlan,
  type GrandTestAttemptSummary,
} from './grandTestEngine';
import type { GrandTestWalletSnapshotPayload } from './aiApiClient';

export interface UserWalletState {
  coinBalance: number;
  referralCode?: string;
  referredByCode?: string | null;
  activeSubscription?: UserSubscriptionRecord | null;
  subscriptions: UserSubscriptionRecord[];
  referrals: ReferralRecord[];
  transactions: WalletTransactionRecord[];
  attempts?: GrandTestAttemptSummary[];
}

export const EMPTY_WALLET_STATE: UserWalletState = {
  coinBalance: 0,
  referralCode: '',
  referredByCode: null,
  activeSubscription: null,
  subscriptions: [],
  referrals: [],
  transactions: [],
  attempts: [],
};

const STORAGE_PREFIX = 'coc_wallet_sub_';

export function getUserWalletStorageKey(userId: string): string {
  return `${STORAGE_PREFIX}${userId}`;
}

export function normalizeWalletState(raw?: Partial<UserWalletState> | null): UserWalletState {
  const nowMs = Date.now();
  const subs = (Array.isArray(raw?.subscriptions) ? raw.subscriptions : []).map((s) =>
    syncSubscriptionMonthlyReferralWindow({ ...s }, nowMs)
  );
  const active = subs.find((s) => s.status === 'active' && s.remaining > 0) || null;
  return {
    coinBalance: typeof raw?.coinBalance === 'number' ? raw.coinBalance : 0,
    referralCode: raw?.referralCode || '',
    referredByCode: raw?.referredByCode ?? null,
    activeSubscription: active,
    subscriptions: subs,
    referrals: Array.isArray(raw?.referrals) ? raw.referrals : [],
    transactions: Array.isArray(raw?.transactions) ? raw.transactions : [],
    attempts: Array.isArray(raw?.attempts) ? raw.attempts : [],
  };
}

export function loadUserWalletState(userId: string): UserWalletState {
  if (typeof window === 'undefined') {
    return { ...EMPTY_WALLET_STATE };
  }
  try {
    const raw = localStorage.getItem(getUserWalletStorageKey(userId));
    if (raw) {
      return normalizeWalletState(JSON.parse(raw) as Partial<UserWalletState>);
    }
  } catch (err) {
    console.warn('Failed to load wallet state:', err);
  }
  return { ...EMPTY_WALLET_STATE };
}

export function saveUserWalletState(userId: string, state: UserWalletState): UserWalletState {
  const normalized = normalizeWalletState(state);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(getUserWalletStorageKey(userId), JSON.stringify(normalized));
    } catch (err) {
      console.warn('Failed to save wallet state:', err);
    }
  }
  return normalized;
}

export function hydrateWalletStateWithServer(
  userId: string,
  serverWallet: GrandTestWalletSnapshotPayload
): UserWalletState {
  const next = normalizeWalletState({
    coinBalance: serverWallet.coinBalance,
    referralCode: serverWallet.referralCode,
    referredByCode: serverWallet.referredByCode ?? null,
    activeSubscription: serverWallet.activeSubscription ?? null,
    subscriptions: serverWallet.subscriptions,
    referrals: serverWallet.referrals,
    transactions: serverWallet.transactions,
    attempts: serverWallet.attempts ?? [],
  });
  return saveUserWalletState(userId, next);
}

const ADMIN_COUPONS_STORAGE_KEY = 'coc_admin_coupons_v1';

export function loadAdminCouponsLocal(): CouponCodeRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(ADMIN_COUPONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CouponCodeRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveAdminCouponsLocal(coupons: CouponCodeRecord[]): CouponCodeRecord[] {
  const clean = Array.isArray(coupons) ? coupons : [];
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(ADMIN_COUPONS_STORAGE_KEY, JSON.stringify(clean));
    } catch (err) {
      console.warn('Failed to persist local admin coupons:', err);
    }
  }
  return clean;
}

export function createAdminCouponLocal(params: {
  code?: string;
  discountInr: number;
  applicablePlans: PlanCode[];
  expiresAt?: string;
  durationMinutes?: number;
  createdBy?: string;
}): { ok: boolean; error?: string; coupon?: CouponCodeRecord; coupons: CouponCodeRecord[] } {
  const existing = loadAdminCouponsLocal();
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const rawPlans = Array.isArray(params.applicablePlans) ? params.applicablePlans : [];
  if (rawPlans.some((p) => !isPlanEligibleForCoupon(p))) {
    return {
      ok: false,
      error: 'Coupons can only be created for ₹100 (10 Tests) and ₹150 (20 Tests) plans.',
      coupons: existing,
    };
  }
  const applicablePlans = Array.from(
    new Set(rawPlans.filter((p): p is CouponEligiblePlanCode => isPlanEligibleForCoupon(p)))
  );
  if (applicablePlans.length === 0) {
    return {
      ok: false,
      error: 'Select at least one eligible plan (₹100 or ₹150).',
      coupons: existing,
    };
  }

  const discountInr = Math.floor(Number(params.discountInr));
  if (!Number.isFinite(discountInr) || discountInr < 1 || discountInr > 150) {
    return {
      ok: false,
      error: 'Discount amount must be between ₹1 and ₹150.',
      coupons: existing,
    };
  }

  const maxCap = applicablePlans.includes('plan_10_pack') ? 100 : 150;
  if (discountInr > maxCap) {
    return {
      ok: false,
      error: `Discount (₹${discountInr}) cannot exceed ₹${maxCap} for the selected plan(s).`,
      coupons: existing,
    };
  }

  let expiresIso = '';
  if (typeof params.durationMinutes === 'number' && params.durationMinutes > 0) {
    expiresIso = new Date(nowMs + Math.round(params.durationMinutes) * 60_000).toISOString();
  } else if (params.expiresAt) {
    const parsed = Date.parse(params.expiresAt);
    if (!Number.isFinite(parsed) || parsed <= nowMs) {
      return {
        ok: false,
        error: 'Expiration time must be a valid future date/time.',
        coupons: existing,
      };
    }
    expiresIso = new Date(parsed).toISOString();
  } else {
    expiresIso = new Date(nowMs + 24 * 60 * 60_000).toISOString();
  }

  let normalizedCode = params.code ? normalizeCouponCode(params.code) : '';
  if (!normalizedCode) {
    const used = new Set(existing.map((c) => c.code.toUpperCase()));
    do {
      normalizedCode = generateRandomCouponCode('COC');
    } while (used.has(normalizedCode));
  }

  if (!/^[A-Z0-9_-]{4,24}$/.test(normalizedCode)) {
    return {
      ok: false,
      error: 'Coupon code must be 4–24 characters using A–Z, 0–9, hyphen, or underscore.',
      coupons: existing,
    };
  }

  if (existing.some((c) => c.code.toUpperCase() === normalizedCode)) {
    return {
      ok: false,
      error: `Coupon code "${normalizedCode}" already exists.`,
      coupons: existing,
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

  const next = saveAdminCouponsLocal([coupon, ...existing]);
  return { ok: true, coupon, coupons: next };
}

export function toggleAdminCouponLocal(
  couponId: string,
  isActive: boolean,
  expiresAt?: string
): CouponCodeRecord[] {
  const existing = loadAdminCouponsLocal();
  const nowIso = new Date().toISOString();
  const next = existing.map((c) =>
    c.id === couponId
      ? {
          ...c,
          isActive,
          ...(expiresAt ? { expiresAt } : {}),
          updatedAt: nowIso,
        }
      : c
  );
  return saveAdminCouponsLocal(next);
}

export function deleteAdminCouponLocal(couponId: string): CouponCodeRecord[] {
  const existing = loadAdminCouponsLocal();
  return saveAdminCouponsLocal(existing.filter((c) => c.id !== couponId));
}

export function incrementLocalCouponUsage(code: string): void {
  const clean = normalizeCouponCode(code);
  if (!clean) return;
  const existing = loadAdminCouponsLocal();
  const nowIso = new Date().toISOString();
  const next = existing.map((c) =>
    c.code.toUpperCase() === clean
      ? { ...c, usageCount: (c.usageCount || 0) + 1, updatedAt: nowIso }
      : c
  );
  saveAdminCouponsLocal(next);
}

/**
 * Purchases a plan with optional coupon + coin discount (local offline fallback).
 * Enforces business rules:
 * - Admin coupon codes apply strictly to ₹100 & ₹150 plans only
 * - 1 Coin = ₹1
 * - Max coins applied <= (plan price - coupon discount)
 * - Resets referral count for the new subscription (max 5 per plan purchase)
 * - Deducts coins from wallet balance
 */
export function purchasePlanWithCoins(
  userId: string,
  planCode: PlanCode,
  coinsToApply: number,
  referredByCode?: string | null,
  couponCode?: string | null
): {
  success: boolean;
  error?: string;
  subscription?: UserSubscriptionRecord;
  wallet: UserWalletState;
} {
  const plan = GRAND_TEST_PLANS_FIXED.find((p) => p.code === planCode);
  const wallet = loadUserWalletState(userId);
  if (!plan) {
    return { success: false, error: 'Invalid subscription plan selected.', wallet };
  }

  let appliedCouponCode: string | undefined;
  let couponDiscountInr = 0;
  if (couponCode && couponCode.trim().length > 0) {
    const check = validateCouponForPlan({
      coupons: loadAdminCouponsLocal(),
      code: couponCode,
      planCode: plan.code,
    });
    if (!check.valid || !check.coupon) {
      return {
        success: false,
        error: check.error || 'Coupon code is invalid or expired.',
        wallet,
      };
    }
    appliedCouponCode = check.coupon.code;
    couponDiscountInr = check.discountInr;
  }

  const remainingAfterCoupon = Math.max(0, plan.priceInr - couponDiscountInr);
  const safeCoins = Math.max(
    0,
    Math.min(Math.floor(coinsToApply || 0), wallet.coinBalance, remainingAfterCoupon)
  );
  const payableAmount = Math.max(0, remainingAfterCoupon - safeCoins);

  const nowIso = new Date().toISOString();
  const subId = `sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const expiresAt = new Date(Date.now() + plan.validityDays * 86400000).toISOString();

  if (appliedCouponCode) {
    incrementLocalCouponUsage(appliedCouponCode);
  }

  // Create new active subscription (resets referral counter to 0 for this plan purchase & current IST month)
  const newSub: UserSubscriptionRecord = {
    id: subId,
    userId,
    planId: plan.code,
    planName: plan.nameEn,
    total: plan.totalTests,
    used: 0,
    remaining: plan.totalTests,
    status: 'active',
    referralCount: 0,
    referralCap: plan.maxReferralsPerPurchase,
    referralMonthKey: getIstMonthKey(),
    referralRewardCoins: plan.referralRewardCoins,
    coinsUsed: safeCoins,
    ...(appliedCouponCode ? { couponCode: appliedCouponCode, couponDiscountInr } : {}),
    pricePaidInr: payableAmount,
    purchasedAt: nowIso,
    expiresAt,
    updatedAt: nowIso,
  };

  const nextCoinBalance = wallet.coinBalance - safeCoins;
  const nextTransactions = [...wallet.transactions];

  if (safeCoins > 0) {
    nextTransactions.unshift({
      id: `tx_${Date.now()}_use`,
      userId,
      type: 'use',
      coins: safeCoins,
      refType: 'plan_checkout_discount',
      refId: subId,
      descriptionEn: `Redeemed ${safeCoins} Gold Coins on ${plan.nameEn} (Paid ₹${payableAmount})`,
      descriptionTe: `${plan.nameTe} పై ${safeCoins} గోల్డ్ కాయిన్లు ఉపయోగించబడ్డాయి (చెల్లింపు ₹${payableAmount})`,
      balanceAfter: nextCoinBalance,
      createdAt: nowIso,
    });
  }

  // Mark all previous active subscriptions as exhausted when replaced
  const updatedSubs = wallet.subscriptions.map((s) =>
    s.status === 'active' ? { ...s, status: 'exhausted' as const, updatedAt: nowIso } : s
  );
  updatedSubs.unshift(newSub);

  const updatedWallet = saveUserWalletState(userId, {
    ...wallet,
    coinBalance: nextCoinBalance,
    referredByCode: referredByCode || wallet.referredByCode || null,
    activeSubscription: newSub,
    subscriptions: updatedSubs,
    referrals: [...wallet.referrals],
    transactions: nextTransactions,
  });

  return { success: true, subscription: newSub, wallet: updatedWallet };
}

/**
 * Consumes 1 test from the active subscription when starting a Grand Test (local fallback).
 */
export function consumeTestFromActiveSubscription(userId: string): {
  success: boolean;
  remaining?: number;
  error?: string;
  wallet: UserWalletState;
} {
  const wallet = loadUserWalletState(userId);
  const activeSub = wallet.subscriptions.find((s) => s.status === 'active' && s.remaining > 0);

  if (!activeSub || activeSub.remaining <= 0) {
    return {
      success: false,
      error: 'No active subscription or remaining test credits. Please buy a plan.',
      wallet,
    };
  }

  const nowIso = new Date().toISOString();
  const nextUsed = activeSub.used + 1;
  const nextRemaining = activeSub.remaining - 1;
  const nextStatus = nextRemaining === 0 ? ('exhausted' as const) : ('active' as const);

  const updatedSubs = wallet.subscriptions.map((s) =>
    s.id === activeSub.id
      ? {
          ...s,
          used: nextUsed,
          remaining: nextRemaining,
          status: nextStatus,
          updatedAt: nowIso,
        }
      : s
  );

  const updatedWallet = saveUserWalletState(userId, {
    ...wallet,
    subscriptions: updatedSubs,
  });

  return { success: true, remaining: nextRemaining, wallet: updatedWallet };
}
