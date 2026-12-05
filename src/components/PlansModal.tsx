import React, { useEffect } from 'react';
import { GRAND_TEST_PLANS_FIXED, PlanCode } from '../types/grandTest';
import { Check, X, Shield, ArrowRight, Coins } from 'lucide-react';

interface PlansModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectPlan: (planCode: PlanCode) => void;
  activePlanId?: PlanCode | null;
  remainingTests?: number;
  coinBalance?: number;
  lang: 'en' | 'te';
}

export const PlansModal: React.FC<PlansModalProps> = ({
  isOpen,
  onClose,
  onSelectPlan,
  activePlanId,
  remainingTests = 0,
  coinBalance = 0,
  lang,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'te' ? 'గ్రాండ్ టెస్ట్ సబ్‌స్క్రిప్షన్ ప్లాన్స్' : 'Grand Test Subscription Plans'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-3 sm:p-4 backdrop-blur-xs animate-smooth-in"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-4xl max-h-[92dvh] flex flex-col rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 bg-white border-b border-slate-200">
          <div className="min-w-0">
            <span className="text-[11px] font-bold tracking-wider uppercase text-[#6d28d9]">
              {lang === 'te' ? 'గ్రాండ్ టెస్ట్ సబ్‌స్క్రిప్షన్ ప్లాన్స్' : 'Grand Test Subscription Plans'}
            </span>
            <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 truncate">
              {lang === 'te' ? 'మీ విజయం కోసం సరైన ప్లాన్‌ను ఎంచుకోండి' : 'Choose Your Preparation Pass'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {lang === 'te'
                ? 'సోమవారం–శుక్రవారం మాత్రమే గ్రాండ్ టెస్ట్‌లు (నెలకు 20 టెస్ట్‌లు).'
                : 'Grand Tests run Monday–Friday only (20 per month). Active plan required to attempt.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'te' ? 'ప్లాన్స్ మూసివేయండి' : 'Close plans'}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg p-2 text-slate-500 hover:bg-slate-100 transition cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="nexus-spectrum-bar" aria-hidden="true" />

        {/* Plans Grid */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 grid grid-cols-1 md:grid-cols-3 gap-5 bg-slate-50">
          {GRAND_TEST_PLANS_FIXED.map((plan) => {
            const isPopular = plan.code === 'plan_20_pack';
            const isCurrentActive = activePlanId === plan.code && remainingTests > 0;
            return (
              <div
                key={plan.id}
                data-testid={`plan-card-${plan.code}`}
                className={`relative flex flex-col rounded-2xl bg-white p-5 sm:p-6 border transition-all duration-200 ${
                  isPopular
                    ? 'border-2 border-[#6d28d9] shadow-lg'
                    : 'border-slate-200 shadow-xs'
                }`}
              >
                {isPopular && (
                  <span className="self-start mb-2 text-[11px] font-bold uppercase tracking-wider text-[#6d28d9]">
                    {lang === 'te' ? 'నెలకు పూర్తి యాక్సెస్ · బెస్ట్ వాల్యూ' : 'Full Month Access · Best Value'}
                  </span>
                )}

                <div className="mb-4">
                  <h3 className="font-display text-lg font-bold text-slate-900">
                    {lang === 'te' ? plan.nameTe : plan.nameEn}
                  </h3>
                  <p className="text-xs text-slate-500 mt-1 min-h-[34px]">
                    {lang === 'te' ? plan.descriptionTe : plan.descriptionEn}
                  </p>
                </div>

                <div className="mb-5 flex items-baseline gap-1.5 tabular-nums">
                  <span className="font-display text-3xl font-extrabold text-slate-900">
                    ₹{plan.priceInr}
                  </span>
                  <span className="text-xs text-slate-500 font-medium">
                    / {plan.totalTests}{' '}
                    {lang === 'te'
                      ? 'టెస్ట్‌లు'
                      : plan.totalTests === 1
                      ? 'test'
                      : 'tests'}
                  </span>
                </div>

                <div className="flex-1 space-y-2.5 mb-6 text-xs text-slate-700 tabular-nums">
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600 shrink-0" />
                    <span>
                      {lang === 'te' ? (
                        <>
                          <strong>{plan.totalTests}</strong> గ్రాండ్ టెస్ట్{' '}
                          {plan.totalTests === 1 ? 'అవకాశం' : 'అవకాశాలు'}
                        </>
                      ) : (
                        <>
                          <strong>{plan.totalTests}</strong> Grand Test{' '}
                          {plan.totalTests === 1 ? 'Attempt' : 'Attempts'}
                        </>
                      )}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600 shrink-0" />
                    <span>
                      {lang === 'te'
                        ? 'నెల మధ్యలో కొన్నా మొత్తం టెస్ట్‌లు పూర్తయ్యే వరకు వర్తిస్తాయి'
                        : `Mid-month carry-over: all ${plan.totalTests} ${plan.totalTests === 1 ? 'test remains' : 'tests remain'} valid past month-end`}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-amber-500 shrink-0" />
                    <span>
                      {lang === 'te' ? (
                        <>
                          ప్రతి రిఫరల్‌కు <strong>₹{plan.referralRewardCoins}</strong> కాయిన్లు (నెలకు{' '}
                          {plan.maxReferralsPerPurchase} · ప్రతి నెల రీసెట్)
                        </>
                      ) : (
                        <>
                          <strong>₹{plan.referralRewardCoins}</strong> Gold {plan.referralRewardCoins === 1 ? 'Coin' : 'Coins'} / referral (Max {plan.maxReferralsPerPurchase}/month · Resets monthly)
                        </>
                      )}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-[#0891b2] shrink-0" />
                    <span>
                      {lang === 'te'
                        ? 'చెక్‌అవుట్‌లో గోల్డ్ కాయిన్ డిస్కౌంట్'
                        : 'Redeem Gold Coins monthly to discount tests (1 Coin = ₹1)'}
                    </span>
                  </div>
                  {(plan.code === 'plan_10_pack' || plan.code === 'plan_20_pack') && (
                    <div className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-[#6d28d9] shrink-0" />
                      <span className="font-semibold text-[#6d28d9]">
                        Admin coupon codes accepted at checkout
                      </span>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  data-testid={`select-plan-${plan.code}`}
                  onClick={() => {
                    onClose();
                    onSelectPlan(plan.code);
                  }}
                  className={`w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold transition cursor-pointer ${
                    isPopular
                      ? 'btn-nexus'
                      : 'bg-slate-900 hover:bg-slate-800 text-white shadow-xs'
                  }`}
                >
                  <span>
                    {isCurrentActive
                      ? lang === 'te'
                        ? `మళ్ళీ కొనండి (${remainingTests} మిగిలి ఉన్నాయి)`
                        : `Buy Again (${remainingTests} left)`
                      : lang === 'te'
                      ? 'ప్లాన్ ఎంచుకోండి'
                      : `Buy ₹${plan.priceInr} Plan`}
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </button>
              </div>
            );
          })}
        </div>

        {/* Footer info */}
        <div className="px-4 sm:px-6 py-3.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-1.5">
              <Shield className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>
                {lang === 'te' ? 'తక్షణ ప్లాన్ యాక్టివేషన్' : 'Instant pass activation'}
              </span>
            </div>
            {coinBalance > 0 && (
              <div className="flex items-center gap-1 font-bold text-amber-700 tabular-nums">
                <Coins className="h-3.5 w-3.5" />
                <span>
                  {lang === 'te'
                    ? `${coinBalance} కాయిన్లు డిస్కౌంట్‌కు సిద్ధం`
                    : `${coinBalance} Gold Coins available for discount`}
                </span>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] px-3 font-semibold text-slate-600 hover:underline cursor-pointer"
          >
            {lang === 'te' ? 'రద్దు చేయండి' : 'Cancel'}
          </button>
        </div>
      </div>
    </div>
  );
};
