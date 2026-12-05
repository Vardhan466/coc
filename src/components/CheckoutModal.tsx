import React, { useEffect, useState } from 'react';
import { GRAND_TEST_PLANS_FIXED, PlanCode } from '../types/grandTest';
import type { UserProfile } from '../types';
import {
  UserWalletState,
  hydrateWalletStateWithServer,
  loadAdminCouponsLocal,
  purchasePlanWithCoins,
} from '../utils/subscriptionStore';
import {
  isPlanEligibleForCoupon,
  normalizeCouponCode,
  validateCouponForPlan,
} from '../utils/grandTestEngine';
import {
  checkoutGrandTestPlanServer,
  validateGrandTestCoupon,
} from '../utils/aiApiClient';
import { Coins, CheckCircle2, X, ArrowRight, Lock, AlertCircle, Tag, Ticket } from 'lucide-react';
import confetti from 'canvas-confetti';

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  userId: string;
  user?: UserProfile;
  selectedPlanCode: PlanCode;
  walletState: UserWalletState;
  referredByCode?: string | null;
  onPurchaseSuccess: (updatedWallet: UserWalletState) => void;
  lang: 'en' | 'te';
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  isOpen,
  onClose,
  userId,
  user,
  selectedPlanCode,
  walletState,
  referredByCode,
  onPurchaseSuccess,
  lang,
}) => {
  const plan =
    GRAND_TEST_PLANS_FIXED.find((p) => p.code === selectedPlanCode) ||
    GRAND_TEST_PLANS_FIXED[0];

  const couponEligible = isPlanEligibleForCoupon(plan.code);

  const [coinsToApply, setCoinsToApply] = useState<number>(0);
  const [referralInput, setReferralInput] = useState<string>('');
  const [couponInput, setCouponInput] = useState<string>('');
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    discountInr: number;
    expiresAt: string;
    isLocalPreview?: boolean;
  } | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [isApplyingCoupon, setIsApplyingCoupon] = useState<boolean>(false);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isFirstPlanPurchase = (walletState.subscriptions || []).length === 0;

  useEffect(() => {
    if (isOpen) {
      setCoinsToApply(0);
      setReferralInput((referredByCode || walletState.referredByCode || '').trim().toUpperCase());
      setCouponInput('');
      setAppliedCoupon(null);
      setCouponError(null);
      setIsApplyingCoupon(false);
      setIsProcessing(false);
      setSuccessMessage(null);
      setErrorMessage(null);
    }
  }, [isOpen, selectedPlanCode, referredByCode, walletState.referredByCode]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const couponDiscount = couponEligible && appliedCoupon ? Math.min(appliedCoupon.discountInr, plan.priceInr) : 0;
  const remainingAfterCoupon = Math.max(0, plan.priceInr - couponDiscount);
  const maxCoinsUsable = Math.min(walletState.coinBalance, remainingAfterCoupon);
  const safeCoinsApplied = Math.max(0, Math.min(coinsToApply, maxCoinsUsable));
  const finalPayable = Math.max(0, remainingAfterCoupon - safeCoinsApplied);

  const handleCoinsChange = (rawVal: number) => {
    const clean = Number.isFinite(rawVal) ? Math.floor(rawVal) : 0;
    setCoinsToApply(Math.max(0, Math.min(clean, maxCoinsUsable)));
  };

  const handleApplyCoupon = async () => {
    if (!couponEligible) return;
    const clean = normalizeCouponCode(couponInput);
    if (!clean) {
      setCouponError('Enter an Admin coupon code to apply.');
      return;
    }

    setCouponError(null);
    setIsApplyingCoupon(true);
    try {
      const serverCheck = await validateGrandTestCoupon(clean, plan.code);
      if (serverCheck.valid && typeof serverCheck.discountInr === 'number') {
        const discountInr = Math.min(serverCheck.discountInr, plan.priceInr);
        setAppliedCoupon({
          code: serverCheck.code || clean,
          discountInr,
          expiresAt: serverCheck.expiresAt || '',
        });
        setCouponInput(serverCheck.code || clean);
        setIsApplyingCoupon(false);
        return;
      }

      // Only fall back to local Admin preview coupons if NOT_FOUND or unreachable
      // Never override server EXPIRED / INACTIVE / PLAN_NOT_ELIGIBLE / PLAN_MISMATCH rejections
      if (serverCheck.networkError || serverCheck.reasonCode === 'NOT_FOUND') {
        const localCheck = validateCouponForPlan({
          coupons: loadAdminCouponsLocal(),
          code: clean,
          planCode: plan.code,
        });
        if (localCheck.valid && localCheck.coupon) {
          setAppliedCoupon({
            code: localCheck.coupon.code,
            discountInr: localCheck.discountInr,
            expiresAt: localCheck.coupon.expiresAt,
            isLocalPreview: true,
          });
          setCouponInput(localCheck.coupon.code);
          setIsApplyingCoupon(false);
          return;
        }
        setCouponError(localCheck.error || serverCheck.error || 'Invalid or expired coupon code.');
      } else {
        setCouponError(serverCheck.error || 'Coupon code is not valid for this plan.');
      }
      setAppliedCoupon(null);
    } finally {
      setIsApplyingCoupon(false);
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setCouponError(null);
    setCouponInput('');
  };

  const handlePayNow = async () => {
    setErrorMessage(null);
    setIsProcessing(true);

    const idempotencyKey = `chk_${userId}_${plan.code}_${Date.now()}`;
    const cleanRef =
      isFirstPlanPurchase && referralInput.trim()
        ? referralInput.trim().toUpperCase()
        : null;
    const activeCouponCode = couponEligible && appliedCoupon ? appliedCoupon.code : null;

    try {
      let nextWallet: UserWalletState;
      if (appliedCoupon?.isLocalPreview && activeCouponCode) {
        const localRes = purchasePlanWithCoins(
          userId,
          plan.code,
          safeCoinsApplied,
          cleanRef,
          activeCouponCode
        );
        if (!localRes.success) {
          setIsProcessing(false);
          setErrorMessage(localRes.error || 'Payment failed. Please retry.');
          return;
        }
        nextWallet = localRes.wallet;
      } else {
        const serverRes = await checkoutGrandTestPlanServer({
          actor: {
            userId,
            studentId: user?.studentId || userId,
            fullName: user?.fullName || 'Student Candidate',
            email: user?.email || '',
            referralCode: walletState.referralCode || user?.referralCode || user?.studentId,
            referredByCode: cleanRef,
          },
          planCode: plan.code,
          coinsToApply: safeCoinsApplied,
          couponCode: activeCouponCode,
          referredByCode: cleanRef,
          idempotencyKey,
        });

        if (serverRes.ok && serverRes.wallet) {
          nextWallet = hydrateWalletStateWithServer(userId, serverRes.wallet);
        } else if (!serverRes.ok && serverRes.error) {
          setIsProcessing(false);
          setErrorMessage(serverRes.error);
          return;
        } else {
          const localRes = purchasePlanWithCoins(
            userId,
            plan.code,
            safeCoinsApplied,
            cleanRef,
            activeCouponCode
          );
          if (!localRes.success) {
            setIsProcessing(false);
            setErrorMessage(localRes.error || 'Payment failed. Please retry.');
            return;
          }
          nextWallet = localRes.wallet;
        }
      }

      setIsProcessing(false);
      try {
        confetti({ particleCount: 80, spread: 60, origin: { y: 0.6 } });
      } catch {}
      setSuccessMessage(
        lang === 'te'
          ? 'సబ్‌స్క్రిప్షన్ విజయవంతంగా సక్రియం చేయబడింది!'
          : 'Plan successfully purchased and activated!'
      );
      window.setTimeout(() => {
        onPurchaseSuccess(nextWallet);
        onClose();
        setSuccessMessage(null);
      }, 950);
    } catch {
      // Fallback to local wallet store when server unreachable
      const localRes = purchasePlanWithCoins(
        userId,
        plan.code,
        safeCoinsApplied,
        cleanRef,
        activeCouponCode
      );
      setIsProcessing(false);
      if (localRes.success) {
        setSuccessMessage(
          lang === 'te'
            ? 'సబ్‌స్క్రిప్షన్ విజయవంతంగా సక్రియం చేయబడింది!'
            : 'Plan successfully purchased and activated!'
        );
        window.setTimeout(() => {
          onPurchaseSuccess(localRes.wallet);
          onClose();
          setSuccessMessage(null);
        }, 950);
      } else {
        setErrorMessage(localRes.error || 'Payment failed. Please retry.');
      }
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'te' ? 'ప్లాన్ చెక్‌అవుట్' : 'Plan Checkout'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4 backdrop-blur-xs animate-smooth-in"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-2xl bg-white shadow-2xl border border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 bg-white border-b border-slate-100">
          <div>
            <span className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#6d28d9]">
              {lang === 'te' ? 'సురక్షిత చెల్లింపు' : 'Secure Checkout'}
            </span>
            <h2 className="font-display text-base sm:text-lg font-extrabold text-slate-900">
              {lang === 'te'
                ? 'ప్లాన్ చెక్‌అవుట్ & గోల్డ్ కాయిన్ డిస్కౌంట్'
                : 'Plan Checkout & Coin Discount'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'te' ? 'చెక్‌అవుట్ మూసివేయండి' : 'Close checkout'}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg p-2 text-slate-500 hover:bg-slate-100 transition cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="nexus-spectrum-bar" aria-hidden="true" />

        {successMessage ? (
          <div className="p-8 text-center space-y-4">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
              <CheckCircle2 className="h-10 w-10" />
            </div>
            <h3 className="font-display text-xl font-bold text-slate-900">{successMessage}</h3>
            <p className="text-xs text-slate-500">
              {lang === 'te' ? 'మీ టెస్ట్ పాస్ సిద్ధం అవుతోంది...' : 'Activating your Grand Test pass...'}
            </p>
          </div>
        ) : (
          <div className="p-4 sm:p-6 space-y-4 sm:space-y-5">
            {errorMessage && (
              <div
                role="alert"
                className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-semibold text-rose-800 flex items-start gap-2"
              >
                <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Plan Summary Card */}
            <div className="rounded-xl bg-slate-50 p-4 border border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display font-bold text-slate-900 text-base">
                  {lang === 'te' ? plan.nameTe : plan.nameEn}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {lang === 'te'
                    ? `${plan.totalTests} గ్రాండ్ టెస్ట్‌లు · ${plan.referralRewardCoins} కాయిన్లు/రిఫరల్ (గరిష్టం 5)`
                    : `${plan.totalTests} Grand Test ${plan.totalTests === 1 ? 'Attempt' : 'Attempts'} · ₹${plan.referralRewardCoins} Coins/referral (Max 5)`}
                </p>
              </div>
              <div className="text-right tabular-nums">
                <span className="font-display text-xl font-extrabold text-slate-900">
                  ₹{plan.priceInr}
                </span>
              </div>
            </div>

            {/* Admin Coupon Code Section (Strictly ₹100 & ₹150 Plans Only) */}
            {couponEligible ? (
              <div className="rounded-xl bg-violet-50/60 p-3.5 sm:p-4 border border-violet-200 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="checkout-coupon-input"
                    className="flex items-center gap-1.5 text-xs font-bold text-violet-950"
                  >
                    <Ticket className="h-4 w-4 text-[#6d28d9] shrink-0" />
                    <span>Admin Coupon Code (Optional)</span>
                  </label>
                  {appliedCoupon && (
                    <span className="text-[11px] font-extrabold text-emerald-700">
                      -₹{couponDiscount} Applied
                    </span>
                  )}
                </div>

                {appliedCoupon ? (
                  <div className="flex items-center justify-between gap-2 rounded-lg bg-white border border-emerald-300 px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-mono font-extrabold text-emerald-800 truncate">
                        {appliedCoupon.code}
                      </div>
                      <div className="text-[11px] text-emerald-700 font-semibold">
                        Flat ₹{couponDiscount} Admin discount applied
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid="checkout-coupon-remove-btn"
                      onClick={handleRemoveCoupon}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold cursor-pointer shrink-0"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <input
                      id="checkout-coupon-input"
                      data-testid="checkout-coupon-input"
                      type="text"
                      value={couponInput}
                      onChange={(e) => {
                        setCouponInput(e.target.value.toUpperCase());
                        if (couponError) setCouponError(null);
                      }}
                      placeholder="Enter Admin coupon code"
                      className="flex-1 min-w-0 min-h-[40px] px-3 py-2 rounded-lg border border-violet-200 bg-white font-mono text-xs font-bold text-slate-900 uppercase focus:outline-none focus:ring-2 focus:ring-[#6d28d9]/30"
                    />
                    <button
                      type="button"
                      data-testid="checkout-coupon-apply-btn"
                      onClick={() => void handleApplyCoupon()}
                      disabled={isApplyingCoupon}
                      className="btn-nexus min-h-[40px] px-4 py-2 text-xs font-extrabold cursor-pointer shrink-0 disabled:opacity-60"
                    >
                      {isApplyingCoupon ? 'Checking...' : 'Apply'}
                    </button>
                  </div>
                )}

                {couponError && (
                  <p
                    role="alert"
                    data-testid="checkout-coupon-error"
                    className="text-[11px] font-semibold text-rose-700"
                  >
                    {couponError}
                  </p>
                )}
              </div>
            ) : (
              <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 border border-slate-200 text-[11px] text-slate-600 flex items-center gap-2">
                <Ticket className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                <span>Coupon codes are valid on ₹100 (10 Tests) &amp; ₹150 (20 Tests) plans only.</span>
              </div>
            )}

            {/* Gold Coin Discount Section */}
            <div className="rounded-xl bg-amber-50/70 p-4 border border-amber-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-amber-900">
                  <Coins className="h-4 w-4 text-amber-600 shrink-0" />
                  <span>
                    {lang === 'te'
                      ? 'గోల్డ్ కాయిన్స్ డిస్కౌంట్ వాడండి'
                      : 'Apply Gold Coins Discount'}
                  </span>
                </div>
                <span className="text-xs font-semibold text-amber-800 tabular-nums">
                  {lang === 'te'
                    ? `అందుబాటులో: ${walletState.coinBalance} కాయిన్లు`
                    : `Available: ${walletState.coinBalance} Coins`}
                </span>
              </div>

              {maxCoinsUsable > 0 ? (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-3 text-xs text-slate-700 tabular-nums">
                    <label htmlFor="checkout-coins-input" className="font-semibold">
                      {lang === 'te' ? 'వాడే కాయిన్లు:' : 'Coins to apply:'}
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id="checkout-coins-input"
                        type="number"
                        min={0}
                        max={maxCoinsUsable}
                        value={safeCoinsApplied}
                        onChange={(e) => handleCoinsChange(Number(e.target.value))}
                        className="w-20 min-h-[36px] px-2.5 py-1 rounded-lg border border-amber-300 bg-white text-right font-mono font-bold text-xs text-slate-900"
                      />
                      <button
                        type="button"
                        onClick={() => setCoinsToApply(maxCoinsUsable)}
                        className="min-h-[36px] px-2.5 py-1 rounded-lg bg-amber-200/80 hover:bg-amber-300/80 text-amber-900 font-bold text-[11px] cursor-pointer"
                      >
                        {lang === 'te' ? 'గరిష్టం' : `Max (${maxCoinsUsable})`}
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    aria-label={lang === 'te' ? 'గోల్డ్ కాయిన్ల స్లైడర్' : 'Gold coins discount slider'}
                    min={0}
                    max={maxCoinsUsable}
                    value={safeCoinsApplied}
                    onChange={(e) => handleCoinsChange(Number(e.target.value))}
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                </div>
              ) : (
                <p className="text-xs text-slate-600">
                  {lang === 'te'
                    ? 'డిస్కౌంట్ కోసం వాలెట్‌లో కాయిన్లు లేవు (యాక్టివ్ ప్లాన్ తీసుకున్న తర్వాత స్నేహితులను రిఫర్ చేసి కాయిన్లు పొందండి).'
                    : 'No coins available in wallet yet. Refer friends on an active plan to earn discount coins!'}
                </p>
              )}
            </div>

            {/* Optional Referral Code for New or Existing Non-Plan Buyers */}
            {isFirstPlanPurchase && (
              <div className="rounded-xl bg-slate-50 p-3.5 border border-slate-200 space-y-1.5">
                <label
                  htmlFor="checkout-ref-input"
                  className="flex items-center gap-1.5 text-xs font-bold text-slate-700"
                >
                  <Tag className="h-3.5 w-3.5 text-[#0891b2] shrink-0" />
                  <span>
                    {lang === 'te'
                      ? 'స్నేహితుడి రిఫరల్ కోడ్ (కొత్త & ప్లాన్ లేని యూజర్లు)'
                      : "Friend's Referral Code (New & Non-Plan Users)"}
                  </span>
                </label>
                <input
                  id="checkout-ref-input"
                  type="text"
                  value={referralInput}
                  onChange={(e) => setReferralInput(e.target.value.toUpperCase())}
                  placeholder={lang === 'te' ? 'ఉదా: COC-2026-000123' : 'e.g. COC-2026-000123'}
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 bg-white font-mono text-xs text-slate-900"
                />
              </div>
            )}

            {/* Price Breakdown */}
            <div className="space-y-2 rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs text-slate-700 tabular-nums">
              <div className="flex justify-between">
                <span>{lang === 'te' ? 'ప్లాన్ ధర' : 'Plan Price'}</span>
                <span className="font-semibold">₹{plan.priceInr}</span>
              </div>
              {couponDiscount > 0 && appliedCoupon && (
                <div
                  data-testid="checkout-coupon-discount-row"
                  className="flex justify-between text-[#6d28d9] font-semibold"
                >
                  <span>Coupon Discount ({appliedCoupon.code})</span>
                  <span>-₹{couponDiscount}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>{lang === 'te' ? 'వాలెట్‌లో కాయిన్లు' : 'Available Gold Coins'}</span>
                <span className="font-semibold">{walletState.coinBalance} Coins</span>
              </div>
              {safeCoinsApplied > 0 && (
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>{lang === 'te' ? 'గోల్డ్ కాయిన్ డిస్కౌంట్' : 'Gold Coin Discount Applied'}</span>
                  <span>-₹{safeCoinsApplied}</span>
                </div>
              )}
              <div className="border-t border-slate-200 pt-2 flex justify-between text-sm font-bold text-slate-900">
                <span>{lang === 'te' ? 'చెల్లించవలసిన మొత్తం' : 'Final Payable Amount'}</span>
                <span data-testid="checkout-final-payable" className="font-display text-lg text-[#6d28d9]">
                  ₹{finalPayable}
                </span>
              </div>
            </div>

            {/* Pay Button */}
            <button
              type="button"
              data-testid="checkout-pay-btn"
              onClick={handlePayNow}
              disabled={isProcessing}
              className="btn-nexus w-full min-h-[46px] flex items-center justify-center gap-2 py-3.5 text-sm font-extrabold cursor-pointer disabled:opacity-60"
            >
              {isProcessing ? (
                <span className="animate-pulse">
                  {lang === 'te' ? 'చెల్లింపు ప్రాసెస్ అవుతోంది...' : 'Processing Payment...'}
                </span>
              ) : (
                <>
                  <Lock className="h-4 w-4 shrink-0" />
                  <span>
                    {finalPayable === 0
                      ? lang === 'te'
                        ? 'కాయిన్లతో ఉచితంగా యాక్టివేట్ చేయండి'
                        : 'Activate Free with Coins'
                      : lang === 'te'
                      ? `₹${finalPayable} చెల్లించి ప్లాన్ పొందండి`
                      : `Pay ₹${finalPayable} & Activate Pass`}
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
