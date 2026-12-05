import React, { useState } from 'react';
import { UserProfile } from '../types';
import { UserWalletState } from '../utils/subscriptionStore';
import {
  Coins,
  Copy,
  Check,
  Share2,
  ArrowUpRight,
  ShieldCheck,
  History,
  Gift,
  Users,
  X,
  Lock,
} from 'lucide-react';

interface WalletModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: UserProfile;
  walletState: UserWalletState;
  onOpenPlans: () => void;
  lang: 'en' | 'te';
}

export const WalletModal: React.FC<WalletModalProps> = ({
  isOpen,
  onClose,
  user,
  walletState,
  onOpenPlans,
  lang,
}) => {
  const [activeTab, setActiveTab] = useState<'balance' | 'earned' | 'used' | 'referral'>('balance');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  if (!isOpen) return null;

  const referralCode =
    walletState.referralCode || user.referralCode || user.studentId || 'COC2026';
  const referralLink = `${window.location.origin}?ref=${encodeURIComponent(referralCode)}`;

  const activeSub = walletState.activeSubscription;
  const hasActivePlan = Boolean(activeSub && activeSub.remaining > 0 && activeSub.status === 'active');

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(referralCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2500);
    } catch {}
  };

  const handleCopyLink = async () => {
    if (!hasActivePlan) return;
    try {
      await navigator.clipboard.writeText(referralLink);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {}
  };

  const earnedTx = walletState.transactions.filter((t) => t.type === 'earn');
  const usedTx = walletState.transactions.filter((t) => t.type === 'use');
  const referrals = walletState.referrals;

  const totalEarnedCoins = earnedTx.reduce((sum, t) => sum + t.coins, 0);
  const currentPlanReward = activeSub?.referralRewardCoins ?? 0;
  const referralCount = activeSub?.referralCount ?? 0;
  const referralCap = activeSub?.referralCap ?? 5;
  const maxEarningCoins = currentPlanReward * referralCap;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'te' ? 'గోల్డ్ కాయిన్ వాలెట్ & రిఫరల్స్' : 'Gold Coin Wallet & Referrals'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4 backdrop-blur-sm animate-smooth-in"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-2xl max-h-[92dvh] flex flex-col rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 bg-white border-b border-slate-100">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500 text-white shadow-xs shrink-0">
              <Coins className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 truncate">
                {lang === 'te' ? 'గోల్డ్ కాయిన్ వాలెట్ & రిఫరల్స్' : 'Gold Coin Wallet & Referrals'}
              </h2>
              <p className="text-xs text-slate-500 truncate">
                {lang === 'te'
                  ? '1 గోల్డ్ కాయిన్ = ₹1 • ఎప్పటికీ కాలం చెల్లవు • డిస్కౌంట్ మాత్రమే'
                  : '1 Gold Coin = ₹1 • Never expires • Checkout discount only'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'te' ? 'వాలెట్ మూసివేయండి' : 'Close wallet'}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg p-2 text-slate-500 hover:bg-slate-100 transition cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="nexus-spectrum-bar" aria-hidden="true" />

        {/* Balance Banner & Refer & Earn Box */}
        <div className="p-4 sm:p-6 bg-slate-50/70 border-b border-slate-200 space-y-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-2xl bg-linear-to-br from-amber-500 to-amber-600 p-4 sm:p-5 text-white shadow-md">
            <div>
              <span className="text-xs font-semibold tracking-wider uppercase opacity-90">
                {lang === 'te' ? 'అందుబాటులో ఉన్న కాయిన్లు' : 'Available Gold Coins'}
              </span>
              <div className="flex items-baseline gap-2 mt-1 tabular-nums">
                <span data-testid="wallet-coin-balance" className="font-display text-3xl font-extrabold tracking-tight">
                  {walletState.coinBalance} Coins
                </span>
                <span className="text-sm opacity-90">
                  (₹{walletState.coinBalance} {lang === 'te' ? 'విలువ' : 'discount value'})
                </span>
              </div>
              <div className="text-[11px] opacity-90 mt-1 tabular-nums">
                {lang === 'te'
                  ? `మొత్తం సంపాదించినవి: ${totalEarnedCoins} కాయిన్లు`
                  : `Lifetime Earned: ${totalEarnedCoins} Gold Coins`}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenPlans();
              }}
              className="w-full sm:w-auto min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-amber-800 shadow-sm hover:bg-amber-50 transition active:scale-95 cursor-pointer"
            >
              <span>{lang === 'te' ? 'ప్లాన్ కొనండి / డిస్కౌంట్ వాడండి' : 'Buy Plan & Use Discount'}</span>
              <ArrowUpRight className="h-4 w-4 shrink-0" />
            </button>
          </div>

          {/* Refer & Earn Box — Locked unless user has an ACTIVE plan */}
          <div
            data-testid="wallet-referral-box"
            className={`rounded-xl p-4 border shadow-2xs space-y-3 ${
              hasActivePlan
                ? 'bg-white border-slate-200'
                : 'bg-white border-slate-200'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                {hasActivePlan ? (
                  <Gift className="h-4 w-4 text-amber-500 shrink-0" />
                ) : (
                  <Lock className="h-4 w-4 text-slate-500 shrink-0" />
                )}
                <span>
                  {lang === 'te'
                    ? 'స్నేహితుడిని ఆహ్వానించి సంపాదించండి'
                    : 'Refer & Earn Gold Coins'}
                </span>
              </div>
              {hasActivePlan ? (
                <span className="text-xs font-bold text-amber-700 tabular-nums">
                  {referralCount} / {referralCap}{' '}
                  {lang === 'te' ? 'ఈ నెల రిఫరల్స్' : 'referrals this month · Resets monthly'}
                </span>
              ) : (
                <span className="text-xs font-bold text-rose-700">
                  {lang === 'te' ? 'లాక్ చేయబడింది · ప్లాన్ అవసరం' : 'Locked · Active Plan Required'}
                </span>
              )}
            </div>

            {/* Referral code stays visible even when locked */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex-1 min-w-[200px] min-h-[42px] flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 border border-slate-200">
                <span data-testid="wallet-referral-code" className="font-mono text-sm font-bold text-slate-900">
                  {referralCode}
                </span>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="flex items-center gap-1 text-xs font-semibold text-[#6d28d9] hover:underline cursor-pointer min-h-[32px] px-1.5"
                >
                  {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>
                    {copiedCode
                      ? lang === 'te'
                        ? 'కాపీ అయింది'
                        : 'Copied'
                      : lang === 'te'
                      ? 'కోడ్ కాపీ'
                      : 'Copy Code'}
                  </span>
                </button>
              </div>

              {hasActivePlan ? (
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="btn-nexus min-h-[42px] flex items-center gap-1.5 px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  {copiedLink ? <Check className="h-4 w-4" /> : <Share2 className="h-4 w-4" />}
                  <span>
                    {copiedLink
                      ? lang === 'te'
                        ? 'లింక్ కాపీ అయింది!'
                        : 'Link Copied!'
                      : lang === 'te'
                      ? 'లింక్ షేర్ చేయండి'
                      : 'Share Link'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenPlans();
                  }}
                  className="btn-nexus min-h-[42px] flex items-center gap-1.5 px-4 py-2 text-xs font-bold cursor-pointer"
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>
                    {lang === 'te' ? 'సంపాదన అన్‌లాక్ చేయండి' : 'Buy Plan to Unlock'}
                  </span>
                </button>
              )}
            </div>

            {hasActivePlan ? (
              <p className="text-[11px] text-slate-600 leading-relaxed tabular-nums">
                {lang === 'te'
                  ? `మీ యాక్టివ్ ప్లాన్ (${activeSub?.planName}) ప్రకారం ప్రతి విజయవంతమైన రిఫరల్‌కు ₹${currentPlanReward} గోల్డ్ కాయిన్లు వస్తాయి (నెలకు గరిష్టం ${referralCap} రిఫరల్స్ = ₹${maxEarningCoins}, ప్రతి నెల రీసెట్ అవుతుంది). కొత్త మరియు ప్లాన్ లేని ప్రస్తుత యూజర్లిద్దరూ రిఫరల్ కోడ్ వాడవచ్చు.`
                  : `Your active plan (${activeSub?.planName}) earns ₹${currentPlanReward} in Gold Coins per referral (Max ${referralCap}/month = ₹${maxEarningCoins}, resets monthly). Both new and existing non-plan users can enter your code to earn coins toward tests.`}
              </p>
            ) : (
              <div
                data-testid="wallet-referral-locked-msg"
                className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 flex items-center gap-2"
              >
                <Lock className="h-4 w-4 shrink-0" />
                <span>
                  {lang === 'te'
                    ? 'రివార్డులు పొందడానికి ప్లాన్ కొనండి. ప్లాన్ కొనే ముందు కొత్త లేదా పాత యూజర్లు స్నేహితుడి రిఫరల్ కోడ్ జత చేయవచ్చు.'
                    : 'Buy a plan to earn monthly referral coins (resets 1st of month). Users without any plan yet can still attach a friend’s referral code before purchasing.'}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Tabs */}
        <div
          role="tablist"
          aria-label={lang === 'te' ? 'వాలెట్ విభాగాలు' : 'Wallet Sections'}
          className="flex overflow-x-auto border-b border-slate-200 bg-slate-50 px-4 sm:px-6 gap-1 sm:gap-2"
        >
          {[
            { id: 'balance', label: lang === 'te' ? 'బ్యాలెన్స్ & నియమాలు' : 'Balance', icon: Coins },
            { id: 'earned', label: lang === 'te' ? 'సంపాదించినవి' : 'Earned History', icon: History },
            { id: 'used', label: lang === 'te' ? 'ఉపయోగించినవి' : 'Used History', icon: ShieldCheck },
            { id: 'referral', label: lang === 'te' ? 'రిఫరల్స్' : 'Referral History', icon: Users },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center gap-1.5 py-3 px-3 sm:px-4 min-h-[44px] text-xs font-bold border-b-2 whitespace-nowrap transition cursor-pointer ${
                  isActive
                    ? 'border-[#6d28d9] text-[#6d28d9] bg-white rounded-t-lg shadow-2xs'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Tab Content Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 min-h-[180px] max-h-[320px] space-y-3 bg-white">
          {activeTab === 'balance' && (
            <div className="space-y-4">
              <div className="rounded-xl bg-slate-50 p-4 border border-slate-200">
                <h3 className="text-sm font-bold text-slate-900 mb-2">
                  {lang === 'te' ? 'వాలెట్ & రిఫరల్ నియమాలు' : 'Wallet & Referral Rules'}
                </h3>
                <ul className="text-xs text-slate-600 space-y-1.5 list-disc pl-4 leading-relaxed">
                  <li>
                    {lang === 'te'
                      ? '1 గోల్డ్ కాయిన్ విలువ ₹1. చెక్‌అవుట్‌లో ప్లాన్ ధరపై డిస్కౌంట్‌గా వాడుకోవచ్చు.'
                      : '1 Gold Coin = ₹1 discount value applied at subscription plan checkout.'}
                  </li>
                  <li>
                    {lang === 'te'
                      ? 'కాయిన్లకు కాలపరిమితి లేదు మరియు నగదు రూపంలో వెనక్కి తీసుకోలేరు.'
                      : 'Coins never expire, cannot be withdrawn as cash, and are never used for leaderboard ranking.'}
                  </li>
                  <li>
                    {lang === 'te'
                      ? 'మీ ప్లాన్ ప్రకారం రిఫరల్ రివార్డ్ (₹1 / ₹3 / ₹10) నెలకు గరిష్టం 5 రిఫరల్స్ వరకు లభిస్తుంది మరియు ప్రతి నెల రీసెట్ అవుతుంది.'
                      : 'Referral reward depends on your current active plan (₹1 / ₹3 / ₹10) up to 5 referrals per calendar month (resets every month).'}
                  </li>
                  <li>
                    {lang === 'te'
                      ? 'ఇంకా ప్లాన్ కొనని కొత్త లేదా ప్రస్తుత యూజర్లు రిఫరల్ కోడ్ ద్వారా కాయిన్లను సంపాదించి నెలవారీ టెస్ట్‌లపై డిస్కౌంట్ పొందవచ్చు.'
                      : 'Both new and existing users without any prior plan purchase can apply a referral code and earn coins monthly to discount Grand Tests.'}
                  </li>
                </ul>
              </div>
            </div>
          )}

          {activeTab === 'earned' && (
            <div className="space-y-2">
              {earnedTx.length === 0 ? (
                <div className="text-center py-8 text-slate-500 text-sm">
                  {lang === 'te'
                    ? 'సంపాదన చరిత్ర ఏదీ లేదు. యాక్టివ్ ప్లాన్‌తో స్నేహితులను రిఫర్ చేయండి!'
                    : 'No coin earnings recorded yet. Refer friends while your plan is active to earn!'}
                </div>
              ) : (
                earnedTx.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900">
                        {lang === 'te' ? tx.descriptionTe || tx.descriptionEn : tx.descriptionEn}
                      </p>
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        {new Date(tx.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <span className="text-sm font-extrabold text-emerald-600 tabular-nums shrink-0">
                      +{tx.coins} Coins
                    </span>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'used' && (
            <div className="space-y-2">
              {usedTx.length === 0 ? (
                <div className="text-center py-8 text-slate-500 text-sm">
                  {lang === 'te' ? 'ఎటువంటి కాయిన్లు ఉపయోగించలేదు.' : 'No coin redemptions recorded yet.'}
                </div>
              ) : (
                usedTx.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900">
                        {lang === 'te' ? tx.descriptionTe || tx.descriptionEn : tx.descriptionEn}
                      </p>
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        {new Date(tx.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <span className="text-sm font-extrabold text-rose-600 tabular-nums shrink-0">
                      -{tx.coins} Coins
                    </span>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'referral' && (
            <div className="space-y-2">
              {referrals.length === 0 ? (
                <div className="text-center py-8 text-slate-500 text-sm">
                  {lang === 'te'
                    ? 'ఇంకా ఎటువంటి రిఫరల్స్ లేవు.'
                    : 'No referrals yet. Share your link once you have an active plan!'}
                </div>
              ) : (
                referrals.map((ref) => (
                  <div
                    key={ref.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">
                          {ref.referredNameMasked}
                        </span>
                        <span
                          className={`text-[11px] font-bold ${
                            ref.status === 'successful'
                              ? 'text-emerald-700'
                              : 'text-amber-700'
                          }`}
                        >
                          · {ref.status}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        {new Date(ref.createdAt).toLocaleDateString()}
                      </span>
                      {ref.ineligibleReason && (
                        <p className="text-[11px] text-slate-500 mt-0.5">{ref.ineligibleReason}</p>
                      )}
                    </div>
                    <span className="text-sm font-extrabold text-amber-600 tabular-nums shrink-0">
                      +{ref.rewardCoins} Coins
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-xl bg-white border border-slate-200 px-5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
          >
            {lang === 'te' ? 'మూసివేయి' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
