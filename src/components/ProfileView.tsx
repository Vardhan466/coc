import React, { useState, useEffect } from 'react';
import { UserProfile, ExamTarget } from '../types';
import { INDIAN_STATES_AND_DISTRICTS } from '../utils/scoring';
import {
  User,
  Phone,
  Mail,
  MapPin,
  CheckCircle2,
  AlertCircle,
  Lock,
  Save,
  Settings,
  Award,
  Copy,
  Check,
  Share2,
  Coins,
} from 'lucide-react';
import { StudentProgressStats } from '../types';
import type { UserWalletState } from '../utils/subscriptionStore';

interface ProfileViewProps {
  user: UserProfile;
  progress?: StudentProgressStats;
  walletState?: UserWalletState;
  onOpenPlans?: () => void;
  onOpenWallet?: () => void;
  onUpdateProfile: (updated: Partial<UserProfile>) => void;
  onOpenSettings?: () => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  user,
  progress,
  walletState,
  onOpenPlans,
  onOpenWallet,
  onUpdateProfile,
  onOpenSettings,
}) => {
  const activeSub = walletState?.activeSubscription || null;
  const hasActivePlan = Boolean(activeSub && activeSub.remaining > 0 && activeSub.status === 'active');
  const [fullName, setFullName] = useState(user.fullName);
  const [phone, setPhone] = useState(user.phone);
  const [localAddress, setLocalAddress] = useState(user.address.local);
  const [state, setState] = useState(user.address.state || 'Andhra Pradesh');
  const [district, setDistrict] = useState(user.address.district || 'Visakhapatnam');
  const [examTarget, setExamTarget] = useState<ExamTarget>(user.examTarget);
  const [dpdpConsent, setDpdpConsent] = useState(user.dpdpConsent);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [copiedReferral, setCopiedReferral] = useState(false);
  const [friendReferralInput, setFriendReferralInput] = useState(
    (walletState?.referredByCode || user.referredBy || '').trim().toUpperCase()
  );
  const [referralLinkStatus, setReferralLinkStatus] = useState<string | null>(null);
  const hasPriorPlanPurchase = (walletState?.subscriptions || []).length > 0;

  useEffect(() => {
    setFullName(user.fullName);
    setPhone(user.phone);
    setLocalAddress(user.address?.local || '');
    setState(user.address?.state || 'Andhra Pradesh');
    setDistrict(user.address?.district || 'Visakhapatnam');
    setExamTarget(user.examTarget);
    setDpdpConsent(user.dpdpConsent);
    setFriendReferralInput((walletState?.referredByCode || user.referredBy || '').trim().toUpperCase());
  }, [user, walletState?.referredByCode]);

  const referralUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?ref=${encodeURIComponent(user.referralCode || user.studentId)}`
      : `https://clubofcompetition.in/?ref=${encodeURIComponent(user.referralCode || user.studentId)}`;

  const handleCopyReferral = async () => {
    try {
      await navigator.clipboard.writeText(referralUrl);
      setCopiedReferral(true);
      setTimeout(() => setCopiedReferral(false), 2500);
    } catch {}
  };

  const availableDistricts = INDIAN_STATES_AND_DISTRICTS[state] || [];

  const handleStateChange = (newState: string) => {
    setState(newState);
    const districts = INDIAN_STATES_AND_DISTRICTS[newState] || [];
    setDistrict(districts[0] || '');
  };

  const trimmedPhone = phone.trim();
  const isPhoneValid = trimmedPhone.length === 0 || trimmedPhone.length >= 10;
  const isFormValid = Boolean(
    fullName.trim().length >= 2 && isPhoneValid && state && district
  );

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isFormValid) return;

    onUpdateProfile({
      fullName: fullName.trim(),
      phone: trimmedPhone,
      address: {
        local: localAddress,
        district,
        state,
        country: 'India',
      },
      examTarget,
      dpdpConsent,
      profileComplete: Boolean(isFormValid && dpdpConsent),
    });

    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 3000);
  };

  const handleApplyFriendReferral = () => {
    if (hasPriorPlanPurchase) return;
    const clean = friendReferralInput.trim().toUpperCase();
    const myCode = (walletState?.referralCode || user.referralCode || user.studentId || '').trim().toUpperCase();
    if (!clean) {
      setReferralLinkStatus('Enter a valid referral code from a friend.');
      return;
    }
    if (clean === myCode) {
      setReferralLinkStatus('Self-referral code cannot be applied.');
      return;
    }
    onUpdateProfile({ referredBy: clean });
    setReferralLinkStatus(`Referral code ${clean} linked for your first plan purchase!`);
  };

  return (
    <div className="max-w-3xl mx-auto px-0 sm:px-4 py-1.5 sm:py-5 space-y-3 sm:space-y-5 text-[#253448] dark:text-slate-100 transition-colors animate-smooth-in">
      {/* Official Student Digital ID Card */}
      <div className="coc-grad-hero coc-clay-card border border-white/75 dark:border-slate-700/80 rounded-[20px] sm:rounded-[28px] p-3 sm:p-6 text-[#17324D] dark:text-slate-100 space-y-3 sm:space-y-5">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 sm:gap-4 border-b border-[#17324D]/10 dark:border-slate-700/80 pb-3 sm:pb-4">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-linear-to-br from-[#6d28d9] to-[#0891b2] text-white flex items-center justify-center font-display font-extrabold text-xs sm:text-sm tracking-tight shadow-md shrink-0">
              COC
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-display font-extrabold text-sm sm:text-base tracking-tight text-slate-900">
                  Club Of Competition
                </span>
                <span className="text-[11px] font-bold text-[#3978B9] dark:text-sky-300">
                  · Aspirant Identity
                </span>
              </div>
              <p className="text-[11px] text-[#758398] dark:text-slate-300 font-medium">
                National Daily Competitive Exam Board
              </p>
            </div>
          </div>

          <div className="text-left sm:text-right coc-clay-tile rounded-xl sm:rounded-2xl px-3 py-1.5 sm:px-3.5 sm:py-2">
            <div className="text-[10px] text-[#758398] dark:text-slate-400 uppercase tracking-wider font-bold">Student ID</div>
            <div className="text-sm sm:text-base font-mono font-extrabold text-[#17324D] dark:text-amber-400">
              {user.studentId}
            </div>
          </div>
        </div>

        {/* Card Body */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-3">
          <div className="p-2.5 sm:p-3.5 coc-clay-tile rounded-xl sm:rounded-2xl min-w-0">
            <div className="text-[10px] sm:text-[11px] font-bold text-[#758398] dark:text-slate-400 uppercase tracking-wider">Candidate Name</div>
            <div className="text-xs sm:text-sm font-extrabold text-[#17324D] dark:text-white mt-0.5 truncate">{user.fullName}</div>
          </div>
          <div className="p-2.5 sm:p-3.5 coc-clay-tile rounded-xl sm:rounded-2xl min-w-0">
            <div className="text-[10px] sm:text-[11px] font-bold text-[#758398] dark:text-slate-400 uppercase tracking-wider">Jurisdiction</div>
            <div className="text-xs sm:text-sm font-extrabold text-[#17324D] dark:text-white mt-0.5 truncate">
              {user.address.district}, {user.address.state}
            </div>
          </div>
          <div className="col-span-2 sm:col-span-1 p-2.5 sm:p-3.5 coc-clay-tile rounded-xl sm:rounded-2xl min-w-0">
            <div className="text-[10px] sm:text-[11px] font-bold text-[#758398] dark:text-slate-400 uppercase tracking-wider">Target Examination</div>
            <div className="text-xs sm:text-sm font-extrabold text-[#17324D] dark:text-white mt-0.5 truncate">{user.examTarget}</div>
          </div>
        </div>

        {/* Card Footer */}
        <div className="border-t border-[#17324D]/10 dark:border-slate-700/80 pt-3 flex flex-wrap items-center justify-between text-xs text-[#253448]/80 dark:text-slate-300 gap-2">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="flex items-center gap-1.5 font-bold text-[#17324D]">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>{progress?.skillTier || user.skillTier || 'Bronze'} Tier</span>
            </span>
          </div>

          <div className="flex items-center gap-3">
            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="coc-clay-tile coc-clay-lift px-3 py-1.5 rounded-xl text-[#17324D] dark:text-slate-200 flex items-center gap-1.5 text-xs font-bold cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5 text-[#3978B9] dark:text-sky-400" />
                <span>App Settings</span>
              </button>
            )}
            <div className="flex items-center gap-1 text-[11px] text-[#758398] dark:text-slate-400 font-mono">
              <Lock className="w-3 h-3" />
              <span>Immutable ID</span>
            </div>
          </div>
        </div>
      </div>

      {/* Gold Coin Referral Engine & Earned Badges Card */}
      <div className="coc-grad-yellow coc-clay-card border border-white/75 dark:border-amber-800/60 rounded-[20px] sm:rounded-[26px] p-3 sm:p-6 space-y-3 sm:space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-extrabold text-[#17324D] dark:text-white flex items-center gap-2">
              {hasActivePlan ? (
                <Award className="w-4 h-4 text-[#F5A623] shrink-0" />
              ) : (
                <Lock className="w-4 h-4 text-slate-600 shrink-0" />
              )}
              <span>Refer &amp; Earn Gold Coins</span>
            </h3>
            <p className="text-xs text-[#253448]/80 mt-0.5">
              {hasActivePlan
                ? `Share your code with new or non-plan students. Earn ₹${activeSub?.referralRewardCoins} Gold ${activeSub?.referralRewardCoins === 1 ? 'Coin' : 'Coins'} per signup purchase (Max ${activeSub?.referralCap}/month · Resets every month).`
                : 'Buy a plan to earn monthly referral coins (resets 1st of month). Both new and existing users without a plan yet can attach a friend’s code below.'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
            <span className="text-xs font-mono font-extrabold text-[#17324D] coc-clay-tile px-3 py-1 rounded-xl whitespace-nowrap tabular-nums">
              {hasActivePlan
                ? `${activeSub?.referralCount ?? 0} / ${activeSub?.referralCap ?? 5} Referrals / Mo`
                : 'Locked'}
            </span>
            {onOpenWallet && (
              <button
                type="button"
                onClick={onOpenWallet}
                className="min-h-[34px] px-3 py-1 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Coins className="w-3.5 h-3.5" />
                <span>{walletState?.coinBalance ?? 0} Coins</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <input
            type="text"
            readOnly
            value={referralUrl}
            aria-label="Personal Referral Challenge Link"
            className="flex-1 min-w-0 min-h-[40px] sm:min-h-0 w-full coc-clay-tile rounded-xl px-3 py-2 text-xs font-mono text-[#17324D] focus:outline-none"
          />
          {hasActivePlan ? (
            <>
              <button
                type="button"
                onClick={handleCopyReferral}
                className="btn-nexus w-full sm:w-auto px-4 py-2 min-h-[40px] sm:min-h-[38px] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer text-center shrink-0"
              >
                {copiedReferral ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Link Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Referral Link</span>
                  </>
                )}
              </button>
              <a
                href={`https://api.whatsapp.com/send?text=${encodeURIComponent(
                  `Join me on Club Of Competition Grand Tests! Use my referral code ${user.referralCode || user.studentId}: ${referralUrl}`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full sm:w-auto px-4 py-2 min-h-[38px] rounded-xl bg-white hover:bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center justify-center gap-1.5 text-center shrink-0 transition-colors"
              >
                <Share2 className="w-3.5 h-3.5 shrink-0" />
                <span>WhatsApp Invite</span>
              </a>
            </>
          ) : (
            onOpenPlans && (
              <button
                type="button"
                onClick={onOpenPlans}
                className="btn-nexus w-full sm:w-auto px-4 py-2 min-h-[40px] sm:min-h-[38px] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Buy Plan to Unlock</span>
              </button>
            )
          )}
        </div>

        {!hasPriorPlanPurchase && (
          <div
            data-testid="profile-apply-referral-box"
            className="rounded-2xl bg-white/85 border border-amber-200 p-3 space-y-2"
          >
            <div className="text-xs font-extrabold text-[#17324D]">
              Apply a Friend&apos;s Referral Code (New or Existing Non-Plan Users)
            </div>
            <p className="text-[11px] text-slate-600">
              Have not purchased a plan yet? Link a friend&apos;s code so your first pass credits them Gold Coins, then share yours to earn monthly test discounts.
            </p>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <input
                type="text"
                data-testid="profile-friend-referral-input"
                aria-label="Friend's Referral Code"
                value={friendReferralInput}
                onChange={(e) => {
                  setFriendReferralInput(e.target.value.toUpperCase());
                  if (referralLinkStatus) setReferralLinkStatus(null);
                }}
                placeholder="e.g. COC-2026-000123"
                className="flex-1 min-w-0 min-h-[38px] rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 uppercase"
              />
              <button
                type="button"
                data-testid="profile-friend-referral-save-btn"
                onClick={handleApplyFriendReferral}
                className="btn-nexus min-h-[38px] px-4 py-1.5 text-xs font-bold cursor-pointer shrink-0"
              >
                Apply Code
              </button>
            </div>
            {referralLinkStatus && (
              <p className="text-[11px] font-semibold text-[#17324D]">{referralLinkStatus}</p>
            )}
          </div>
        )}

        {(progress?.badges?.length || user.badges?.length) ? (
          <div className="pt-2 border-t border-[#17324D]/10 dark:border-amber-800/40 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[11px] font-bold text-[#758398] dark:text-slate-300 uppercase tracking-wider">
              Unlocked Badges:
            </span>
            {(progress?.badges || user.badges || []).map((badge) => (
              <span
                key={badge}
                className="text-xs font-bold text-[#17324D] dark:text-amber-300 coc-clay-tile px-2.5 py-0.5 rounded-xl"
              >
                {badge}
              </span>
            ))}
          </div>
        ) : null}
      </div>


      {/* Profile Form */}
      <div className="bg-white/95 dark:bg-slate-900/95 border border-white/80 dark:border-slate-800 rounded-[20px] sm:rounded-[26px] p-3 sm:p-6 coc-clay-card">
        <div className="flex items-center justify-between mb-3.5 sm:mb-5 border-b border-slate-100 dark:border-slate-800 pb-2.5 sm:pb-3">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              Candidate Information &amp; Regional Placement
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              State and district data are required for normalized All-India and state leaderboards.
            </p>
          </div>

          {user.profileComplete ? (
            <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
              <CheckCircle2 className="w-4 h-4" />
              <span>Verified</span>
            </span>
          ) : (
            <span className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400 shrink-0">
              <AlertCircle className="w-4 h-4" />
              <span>Incomplete</span>
            </span>
          )}
        </div>

        {savedSuccess && (
          <div className="bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-300 text-xs font-semibold p-2.5 sm:p-3 rounded-lg mb-3 sm:mb-4 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Profile and jurisdiction saved successfully.</span>
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-3 sm:space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Full Name <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full min-h-[40px] sm:min-h-0 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-medium focus:outline-none focus:ring-1 focus:ring-slate-900 dark:focus:ring-emerald-500"
                />
                <User className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Registered Email
              </label>
              <div className="relative">
                <input
                  type="email"
                  disabled
                  value={user.email}
                  className="w-full min-h-[40px] sm:min-h-0 bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-xs font-medium text-slate-500 dark:text-slate-400 cursor-not-allowed"
                />
                <Mail className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              </div>
              <span className="text-[10px] text-slate-400 mt-0.5 block">Locked to verified identity</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Mobile Number <span className="text-[10px] font-normal text-slate-400">(Optional for Google sign-in)</span>
              </label>
              <div className="relative">
                <input
                  type="tel"
                  placeholder="+91 98765 43210"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full min-h-[40px] sm:min-h-0 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-medium focus:outline-none focus:ring-1 focus:ring-slate-900 dark:focus:ring-emerald-500"
                />
                <Phone className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              </div>
              {!isPhoneValid && (
                <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">
                  Enter at least 10 digits or leave blank.
                </p>
              )}
            </div>

            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Primary Target Exam
              </label>
              <select
                value={examTarget}
                onChange={(e) => setExamTarget(e.target.value as ExamTarget)}
                className="w-full min-w-0 max-w-full min-h-[40px] sm:min-h-0 truncate bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-medium focus:outline-none focus:ring-1 focus:ring-slate-900 dark:focus:ring-emerald-500"
              >
                <option value="SSC CGL / CHSL" className="dark:bg-slate-900">SSC CGL / CHSL</option>
                <option value="Banking (IBPS / SBI PO &amp; Clerk)" className="dark:bg-slate-900">Banking (IBPS / SBI PO &amp; Clerk)</option>
                <option value="Railways (RRB NTPC / Group D)" className="dark:bg-slate-900">Railways (RRB NTPC / Group D)</option>
                <option value="State PSC (APPSC / TSPSC / UPPSC)" className="dark:bg-slate-900">State PSC (APPSC / TSPSC / UPPSC)</option>
                <option value="UPSC Civil Services" className="dark:bg-slate-900">UPSC Civil Services</option>
                <option value="Police SI &amp; Constable" className="dark:bg-slate-900">Police SI &amp; Constable</option>
              </select>
            </div>
          </div>

          {/* Regional Jurisdiction Selection */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                State <span className="text-rose-500">*</span>
              </label>
              <select
                value={state}
                onChange={(e) => handleStateChange(e.target.value)}
                className="w-full min-w-0 max-w-full min-h-[40px] sm:min-h-0 truncate bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-medium focus:outline-none focus:ring-1 focus:ring-slate-900 dark:focus:ring-emerald-500"
              >
                {Object.keys(INDIAN_STATES_AND_DISTRICTS).map((st) => (
                  <option key={st} value={st} className="dark:bg-slate-900">
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                District <span className="text-rose-500">*</span>
              </label>
              <select
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                className="w-full min-w-0 max-w-full min-h-[40px] sm:min-h-0 truncate bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-medium focus:outline-none focus:ring-1 focus:ring-slate-900 dark:focus:ring-emerald-500"
              >
                {availableDistricts.map((dist) => (
                  <option key={dist} value={dist} className="dark:bg-slate-900">
                    {dist}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Town / Locality Address
            </label>
            <div className="relative">
              <input
                type="text"
                value={localAddress}
                onChange={(e) => setLocalAddress(e.target.value)}
                placeholder="Village, town or residential sector"
                className="w-full min-h-[40px] sm:min-h-0 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-medium focus:outline-none focus:ring-1 focus:ring-slate-900 dark:focus:ring-emerald-500"
              />
              <MapPin className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            </div>
          </div>

          {/* DPDP Act 2023 Consent Checkbox */}
          <div className="bg-slate-50 dark:bg-slate-800/60 p-3 sm:p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={dpdpConsent}
                onChange={(e) => setDpdpConsent(e.target.checked)}
                className="mt-0.5 w-4 h-4 text-slate-900 dark:text-emerald-500 rounded"
              />
              <div className="text-xs text-slate-600 dark:text-slate-300 leading-tight">
                <span className="font-semibold text-slate-900 dark:text-white">DPDP Act 2023 Consent: </span>
                I consent to the collection and processing of my phone and geographical location strictly for state and district percentile ranking normalization.
              </div>
            </label>
          </div>

          <div className="pt-1 sm:pt-2">
            <button
              type="submit"
              disabled={!isFormValid || !dpdpConsent}
              className="btn-nexus w-full sm:w-auto min-h-[42px] justify-center disabled:opacity-45 disabled:cursor-not-allowed font-bold px-5 py-2.5 text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save &amp; Update Profile</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
