import type { LanguageCode, SubjectTag } from './index.ts';

export type PlanCode = 'plan_1_single' | 'plan_10_pack' | 'plan_20_pack';

export type CouponEligiblePlanCode = 'plan_10_pack' | 'plan_20_pack';

export const COUPON_ELIGIBLE_PLAN_CODES: readonly CouponEligiblePlanCode[] = [
  'plan_10_pack',
  'plan_20_pack',
] as const;

export interface CouponCodeRecord {
  id: string;
  code: string;
  discountInr: number;
  applicablePlans: CouponEligiblePlanCode[];
  expiresAt: string;
  isActive: boolean;
  usageCount: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type SubscriptionStatus = 'active' | 'exhausted' | 'expired';

export type ReferralStatus = 'pending' | 'successful' | 'capped' | 'ineligible';

export type WalletTxType = 'earn' | 'use';

export type WalletRefType =
  | 'referral_reward'
  | 'plan_checkout_discount'
  | 'admin_adjustment';

export type GrandTestStatus = 'scheduled' | 'live' | 'closed' | 'published';

export type AttemptLifecycleStatus =
  | 'in_progress'
  | 'submitted'
  | 'auto_submitted'
  | 'expired';

export type SubmitReason =
  | 'face_absent'
  | 'multi_face'
  | 'fullscreen_exit'
  | 'tab_switch'
  | 'timeout'
  | 'manual'
  | 'camera_off';

export type ProctoringViolationType =
  | 'face_absent'
  | 'multi_face'
  | 'camera_off'
  | 'fullscreen_exit'
  | 'tab_switch'
  | 'blur'
  | 'shortcut_blocked'
  | 'low_light_warning';

export interface GrandTestPlan {
  id: PlanCode;
  code: PlanCode;
  nameEn: string;
  nameTe: string;
  descriptionEn: string;
  descriptionTe: string;
  priceInr: number;
  totalTests: number;
  referralRewardCoins: number;
  maxReferralsPerPurchase: number;
  validityDays: number;
  isActive: boolean;
  sortOrder: number;
  updatedAt: string;
}

/**
 * Fixed business rules catalog (non-negotiable prices, test credits, referral rewards, and cap = 5).
 */
export const GRAND_TEST_PLANS_FIXED: readonly GrandTestPlan[] = [
  {
    id: 'plan_1_single',
    code: 'plan_1_single',
    nameEn: 'Single Test Pass',
    nameTe: 'సింగిల్ టెస్ట్ పాస్',
    descriptionEn: 'Unlock 1 Grand Test + 1 Gold Coin/referral (max 5 = ₹5/mo)',
    descriptionTe: '1 గ్రాండ్ టెస్ట్ + ప్రతి రిఫరల్‌కు 1 గోల్డ్ కాయిన్ (నెలకు గరిష్టం 5 = ₹5)',
    priceInr: 15,
    totalTests: 1,
    referralRewardCoins: 1,
    maxReferralsPerPurchase: 5,
    validityDays: 180,
    isActive: true,
    sortOrder: 1,
    updatedAt: '2026-12-03T00:00:00Z',
  },
  {
    id: 'plan_10_pack',
    code: 'plan_10_pack',
    nameEn: '10 Tests Value Pack',
    nameTe: '10 పరీక్షల ప్యాక్',
    descriptionEn: 'Unlock 10 Grand Tests (carries over across months) + 3 Gold Coins/referral (max 5/mo)',
    descriptionTe: '10 గ్రాండ్ టెస్ట్‌లు (నెల మారినా మిగిలినవి ఉంటాయి) + 3 గోల్డ్ కాయిన్లు/రిఫరల్ (నెలకు గరిష్టం 5)',
    priceInr: 100,
    totalTests: 10,
    referralRewardCoins: 3,
    maxReferralsPerPurchase: 5,
    validityDays: 180,
    isActive: true,
    sortOrder: 2,
    updatedAt: '2026-12-03T00:00:00Z',
  },
  {
    id: 'plan_20_pack',
    code: 'plan_20_pack',
    nameEn: '20 Tests Monthly Grand Pack',
    nameTe: '20 పరీక్షల నెలవారీ గ్రాండ్ ప్యాక్',
    descriptionEn: 'Unlock full 20 Mon–Fri Grand Tests (even mid-month buys get all 20) + 10 Gold Coins/referral (max 5/mo)',
    descriptionTe: 'పూర్తి 20 సోమ–శుక్ర గ్రాండ్ టెస్ట్‌లు + ప్రతి రిఫరల్‌కు 10 గోల్డ్ కాయిన్లు (నెలకు గరిష్టం 5)',
    priceInr: 150,
    totalTests: 20,
    referralRewardCoins: 10,
    maxReferralsPerPurchase: 5,
    validityDays: 365,
    isActive: true,
    sortOrder: 3,
    updatedAt: '2026-12-03T00:00:00Z',
  },
] as const;

export interface UserSubscriptionRecord {
  id: string;
  userId: string;
  planId: PlanCode;
  planName: string;
  total: number;
  used: number;
  remaining: number;
  status: SubscriptionStatus;
  referralCount: number;
  referralCap: number;
  referralMonthKey?: string;
  referralRewardCoins: number;
  paymentId?: string;
  coinsUsed?: number;
  couponCode?: string;
  couponDiscountInr?: number;
  pricePaidInr?: number;
  purchasedAt: string;
  expiresAt?: string;
  updatedAt: string;
}

export interface ReferralRecord {
  id: string;
  referrerUid: string;
  referredUid: string;
  referredNameMasked: string;
  referralCode: string;
  deviceFingerprint?: string;
  status: ReferralStatus;
  rewardCoins: number;
  subscriptionId?: string;
  paymentId?: string;
  ineligibleReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface WalletTransactionRecord {
  id: string;
  userId: string;
  type: WalletTxType;
  coins: number;
  refType: WalletRefType;
  refId: string;
  descriptionEn?: string;
  descriptionTe?: string;
  balanceAfter?: number;
  createdAt: string;
}

export interface SanitizedGrandQuestion {
  id: string;
  qIndex: number;
  text: string;
  textTe?: string;
  options: [string, string, string, string];
  optionsTe?: [string, string, string, string];
  subject: SubjectTag;
  topic: string;
  difficulty: 'easy' | 'medium' | 'hard';
}

export interface GrandTestRecord {
  id: string;
  title: string;
  titleTe?: string;
  description?: string;
  descriptionTe?: string;
  scheduledDate: string; // YYYY-MM-DD (Mon-Fri only)
  dayOfWeek: 1 | 2 | 3 | 4 | 5; // 1=Mon .. 5=Fri (Sat/Sun forbidden)
  monthKey: string; // YYYY-MM
  monthlySlotNumber: number; // 1..20
  startTimeIST?: string;
  endTimeIST?: string;
  durationSeconds: number;
  totalQuestions: number;
  questionsCdnUrl?: string;
  questionsPreview?: SanitizedGrandQuestion[];
  status: GrandTestStatus;
  proctoringRequired: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface GrandTestAnswerEntry {
  questionId: string;
  qIndex: number;
  selectedIndex: number | null;
  timeSpentSec: number;
}

export interface GrandTestAttemptRecord {
  id: string;
  userId: string;
  testId: string;
  subscriptionId: string;
  status: AttemptLifecycleStatus;
  submitReason?: SubmitReason;
  answers?: GrandTestAnswerEntry[];
  score?: number;
  correctCount?: number;
  incorrectCount?: number;
  unattemptedCount?: number;
  rank?: number;
  percentile?: number;
  violationCount?: number;
  startedAt: string;
  endsAt: string;
  submittedAt?: string;
  updatedAt: string;
}

export interface ProctoringEventRecord {
  id: string;
  attemptId: string;
  userId: string;
  testId: string;
  eventType: ProctoringViolationType;
  severity: 'warning' | 'fatal';
  durationMs?: number;
  triggeredAutoSubmit: boolean;
  details?: string;
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  userId: string;
  planId: PlanCode;
  provider: 'dummy' | 'razorpay';
  providerOrderId?: string;
  providerPaymentId?: string;
  idempotencyKey: string;
  planPriceInr: number;
  coinsUsed: number;
  couponCode?: string;
  couponDiscountInr?: number;
  payableAmountInr: number;
  status: 'pending' | 'succeeded' | 'failed';
  subscriptionId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminLogRecord {
  id: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  targetType: 'test' | 'plan' | 'user' | 'subscription' | 'referral' | 'proctoring' | 'system';
  targetId: string;
  summary: string;
  createdAt: string;
}

export interface BlueprintPreferences {
  preferredLang: LanguageCode;
}
