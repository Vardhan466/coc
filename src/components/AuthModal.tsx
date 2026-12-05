import React, { useState } from 'react';
import { UserProfile, ExamTarget } from '../types';
import { INDIAN_STATES_AND_DISTRICTS, generateRandomStudentId } from '../utils/scoring';
import { saveLocalActiveUser } from '../utils/localAuth';
import { NeuralNexusCanvas } from './NeuralNexusCanvas';
import {
  CheckCircle2,
  X,
  MapPin,
  Building,
  Loader2,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: 'login' | 'signup';
  onLoginSuccess: (user: UserProfile) => void;
  referralCode?: string | null;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  onLoginSuccess,
  referralCode,
}) => {
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [successNote, setSuccessNote] = useState<string | null>(null);

  const [fullName, setFullName] = useState('Aarav Student');
  const [email, setEmail] = useState('student@coc.local');
  const [state, setState] = useState('Andhra Pradesh');
  const [district, setDistrict] = useState('Visakhapatnam');
  const [examTarget, setExamTarget] = useState<ExamTarget>('SSC CGL / CHSL');
  const [dpdpConsent, setDpdpConsent] = useState(true);

  if (!isOpen) return null;

  const statesList = Object.keys(INDIAN_STATES_AND_DISTRICTS).sort();
  const availableDistricts = INDIAN_STATES_AND_DISTRICTS[state] || [];

  const handleStateChange = (newState: string) => {
    setState(newState);
    const districts = INDIAN_STATES_AND_DISTRICTS[newState] || [];
    setDistrict(districts[0] || '');
  };

  const handleLocalSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dpdpConsent) return;

    setIsLoading(true);
    setSuccessNote('Creating local profile & Student ID...');

    await new Promise((r) => setTimeout(r, 400));

    const studentId = generateRandomStudentId(2026);
    const userProfile: UserProfile = {
      uid: `local_${Date.now()}`,
      studentId,
      fullName: fullName.trim() || 'Student Candidate',
      email: email.trim().toLowerCase() || 'student@coc.local',
      phone: '+91 9876543210',
      address: {
        local: `${district}, ${state}`,
        district,
        state,
        country: 'India',
      },
      examTarget,
      language: 'en',
      profileComplete: true,
      role: 'student',
      createdAt: new Date().toISOString(),
      dpdpConsent: true,
      referralCode: referralCode || studentId,
      referredBy: referralCode || undefined,
      skillTier: 'Bronze',
      subscription: {
        isActive: true,
        plan: 'Pro Daily Pass',
        validUntil: '2026-12-31T23:59:59Z',
        consecutiveMissedDays: 0,
      },
    };

    saveLocalActiveUser(userProfile);
    setIsLoading(false);
    setSuccessNote(`Signed in successfully! Student ID: ${studentId}`);

    window.setTimeout(() => {
      onLoginSuccess(userProfile);
      onClose();
    }, 500);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 bg-slate-900/45 z-50 flex items-center justify-center p-3 sm:p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="relative overflow-hidden bg-white border border-slate-200 rounded-2xl max-w-md w-full p-5 sm:p-7 text-slate-900 animate-modal-pop max-h-[92vh] overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <NeuralNexusCanvas
          className="absolute inset-x-0 top-0 h-36 w-full pointer-events-none opacity-45"
          densityFactor={0.3}
          connectDistance={110}
          interactiveMouse={false}
          maxLineOpacity={0.16}
        />

        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close authentication modal"
          className="absolute top-4 right-4 z-20 text-slate-500 hover:text-slate-900 p-2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Brand Header */}
        <div className="relative z-10 text-center space-y-2 mb-5 pt-2">
          <div className="w-12 h-12 rounded-xl bg-linear-to-br from-[#6d28d9] to-[#0891b2] text-white flex items-center justify-center font-display font-extrabold text-base mx-auto shadow-md">
            COC
          </div>
          <h3 id="auth-modal-title" className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            Club Of Competition
          </h3>
          <p className="text-xs sm:text-sm text-slate-500">
            100% Standalone Local Exam Mode (No External Login Required)
          </p>
        </div>

        {referralCode && (
          <div className="relative z-10 mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 space-y-1">
            <div className="text-[11px] text-emerald-800">
              Invite Applied ({referralCode}) — Challenger Badge unlocked on sign in.
            </div>
          </div>
        )}

        <form onSubmit={handleLocalSignIn} className="relative z-10 space-y-3.5">
          <div className="space-y-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <UserCheck className="w-4 h-4 text-[#6d28d9]" />
              <span>Candidate Details &amp; Region Setup</span>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Full Name
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Enter your name"
                className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#6d28d9]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@coc.local"
                className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#6d28d9]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  State / UT
                </label>
                <div className="relative min-w-0">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    value={state}
                    onChange={(e) => handleStateChange(e.target.value)}
                    className="w-full min-h-[38px] pl-8 pr-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#6d28d9] cursor-pointer truncate"
                  >
                    {statesList.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  District
                </label>
                <div className="relative min-w-0">
                  <Building className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    className="w-full min-h-[38px] pl-8 pr-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#6d28d9] cursor-pointer truncate"
                  >
                    {availableDistricts.map((dist) => (
                      <option key={dist} value={dist}>
                        {dist}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="min-w-0">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Target Competitive Examination
              </label>
              <select
                value={examTarget}
                onChange={(e) => setExamTarget(e.target.value as ExamTarget)}
                className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#6d28d9] cursor-pointer truncate"
              >
                <option value="SSC CGL / CHSL">SSC CGL / CHSL</option>
                <option value="Banking (IBPS / SBI PO & Clerk)">Banking (IBPS / SBI PO &amp; Clerk)</option>
                <option value="Railways (RRB NTPC / Group D)">Railways (RRB NTPC / Group D)</option>
                <option value="State PSC (APPSC / TSPSC / UPPSC)">State PSC (APPSC / TSPSC / UPPSC)</option>
                <option value="UPSC Civil Services">UPSC Civil Services</option>
                <option value="Police SI & Constable">Police SI &amp; Constable</option>
              </select>
            </div>

            <div className="flex items-start gap-2 pt-0.5">
              <input
                type="checkbox"
                id="dpdp"
                checked={dpdpConsent}
                onChange={(e) => setDpdpConsent(e.target.checked)}
                className="mt-0.5 shrink-0 rounded border-slate-300 text-[#6d28d9] focus:ring-0 cursor-pointer"
              />
              <label htmlFor="dpdp" className="text-[11px] text-slate-600 leading-tight cursor-pointer">
                I agree to DPDP 2023 compliance. My unique Student ID will represent me on the All-India Leaderboard.
              </label>
            </div>
          </div>

          <button
            type="submit"
            disabled={!dpdpConsent || isLoading}
            className="w-full min-h-[48px] py-3 px-4 rounded-xl btn-nexus transition-all flex items-center justify-center gap-2 text-xs sm:text-sm font-bold text-white cursor-pointer shadow-md disabled:opacity-50 text-center"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>Initializing Student Profile...</span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-5 h-5" />
                <span>Start Practicing (Instant Standalone Access)</span>
              </>
            )}
          </button>

          {successNote && (
            <div
              role="status"
              className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2 animate-smooth-in"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{successNote}</span>
            </div>
          )}
        </form>
      </div>
    </div>
  );
};
