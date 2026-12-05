import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  ChevronDown,
  Coins,
  ShieldCheck,
  Clock,
  Lock,
  Award,
  BarChart3,
  Camera,
} from 'lucide-react';
import { NeuralNexusCanvas } from './NeuralNexusCanvas';

interface LandingPageProps {
  onOpenAuth: (mode: 'login' | 'signup') => void;
  referralCode?: string | null;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  onOpenAuth,
  referralCode,
}) => {
  const shouldReduceMotion = useReducedMotion();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: shouldReduceMotion ? 'auto' : 'smooth' });
    }
  };

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col font-sans">
      {/* Zone-Based Sticky Top Navigation Bar (Enginuvity Nexus Clean 3-Zone Contract) */}
      <header
        className={`sticky top-0 z-40 transition-all duration-200 border-b ${
          scrolled
            ? 'bg-white/95 backdrop-blur-md border-slate-200/80 shadow-xs'
            : 'bg-white/90 backdrop-blur-xs border-slate-100'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
          {/* Zone 1: Single Wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: shouldReduceMotion ? 'auto' : 'smooth' });
            }}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 group"
          >
            <span className="w-8 h-8 rounded-lg bg-linear-to-br from-[#6d28d9] to-[#0891b2] text-white flex items-center justify-center font-display font-extrabold text-xs tracking-tight shadow-xs">
              COC
            </span>
            <span className="font-display font-bold text-base sm:text-lg tracking-tight text-slate-900">
              Club Of Competition
            </span>
          </a>

          {/* Zone 2: Clean Single-Line Nav Links with Spectrum Underline */}
          <nav aria-label="Landing navigation" className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => scrollToSection('architecture')}
              className="nexus-nav-link hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer py-1"
            >
              Exam System
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="btn-nexus px-4 py-2 text-xs sm:text-sm whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
            >
              <span>Sign In with Google</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* HERO SECTION — Pure White Canvas + Interactive Neural Nexus Particle Mesh */}
        <section className="relative overflow-hidden bg-white min-h-[78vh] sm:min-h-[82vh] flex flex-col justify-center">
          <NeuralNexusCanvas
            className="absolute inset-0 w-full h-full pointer-events-none"
            densityFactor={1.35}
            connectDistance={165}
            mouseDistance={220}
            speed={0.45}
            maxLineOpacity={0.32}
            interactiveMouse={true}
          />

          <div className="relative z-10 max-w-4xl mx-auto px-4 sm:px-6 py-16 sm:py-24 text-center space-y-6">
            {referralCode && (
              <motion.div
                initial={shouldReduceMotion ? false : { opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                className="max-w-lg mx-auto px-4 py-2 rounded-lg bg-violet-50 border border-violet-200 text-xs font-semibold text-violet-900"
              >
                Referral Invite Active (<span className="font-mono font-bold">{referralCode}</span>) — Sign in with Google &amp; activate a plan to earn Gold Coins.
              </motion.div>
            )}

            {/* Eyebrow Kicker matching reference screenshot */}
            <motion.div
              initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="flex justify-center"
            >
              <span className="nexus-eyebrow inline-flex items-center px-3.5 py-1.5 rounded-full text-[11px] sm:text-xs font-bold tracking-[0.14em] uppercase text-[#6d28d9]">
                Club Of Competition · Mon–Fri 7:00 PM IST
              </span>
            </motion.div>

            {/* Two-Tone Split Display Headline matching Screenshot_20261202-172742_ccea4a95.png */}
            <motion.h1
              initial={shouldReduceMotion ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: shouldReduceMotion ? 0 : 0.06 }}
              className="font-display text-4xl sm:text-6xl lg:text-[68px] tracking-tight leading-[1.06] text-balance"
            >
              <span className="block font-extrabold text-slate-900">
                Competitive Intelligence
              </span>
              <span className="block font-light text-slate-400 mt-1">
                for Daily Grand Tests
              </span>
            </motion.h1>

            {/* Crisp Editorial Subtitle */}
            <motion.p
              initial={shouldReduceMotion ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: shouldReduceMotion ? 0 : 0.12 }}
              className="text-base sm:text-xl text-slate-600 max-w-2xl mx-auto leading-relaxed font-normal"
            >
              Redefining Exam Speed &amp; Integrity: 30 questions in 5 minutes, camera-proctored Monday through Friday.
            </motion.p>

            {/* Primary Google Auth CTA */}
            <motion.div
              initial={shouldReduceMotion ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: shouldReduceMotion ? 0 : 0.18 }}
              className="flex flex-wrap items-center justify-center gap-4 pt-2"
            >
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="btn-nexus px-7 py-3.5 text-sm sm:text-base cursor-pointer whitespace-nowrap"
              >
                Continue with Google
              </button>
            </motion.div>
          </div>

          {/* Subtle Down Scroll Cue */}
          <div className="relative z-10 pb-6 flex justify-center">
            <button
              type="button"
              onClick={() => scrollToSection('metrics-strip')}
              aria-label="Scroll to exam specifications"
              className="p-2 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
            >
              <ChevronDown className="w-5 h-5" />
            </button>
          </div>
        </section>

        {/* Spectrum Accent Divider Line (exact Enginuvity Nexus visual separator) */}
        <div className="nexus-spectrum-bar" aria-hidden="true" />

        {/* 4-Column Quantitative Specification Strip */}
        <section id="metrics-strip" className="bg-slate-50/80 border-b border-slate-200/80">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10 grid grid-cols-2 md:grid-cols-4 gap-6 sm:gap-8">
            <div className="space-y-1">
              <div className="text-xs font-semibold text-slate-500">Live Schedule</div>
              <div className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                7:00 – 7:15 PM
              </div>
              <div className="text-xs text-slate-600">Monday to Friday (20/month)</div>
            </div>
            <div className="space-y-1">
              <div className="text-xs font-semibold text-slate-500">Reflex Clock</div>
              <div className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                10 Seconds
              </div>
              <div className="text-xs text-slate-600">Auto-advance per MCQ</div>
            </div>
            <div className="space-y-1">
              <div className="text-xs font-semibold text-slate-500">Scoring Protocol</div>
              <div className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                +1.0 / -0.25
              </div>
              <div className="text-xs text-slate-600">Negative mark diagnostics</div>
            </div>
            <div className="space-y-1">
              <div className="text-xs font-semibold text-slate-500">Gold Coin Rewards</div>
              <div className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                1 Coin = ₹1
              </div>
              <div className="text-xs text-slate-600">Never expires · Checkout discount</div>
            </div>
          </div>
        </section>

        {/* Core Exam Architecture Pillars (Editorial Numbering 01-06) */}
        <section id="architecture" className="bg-slate-50/70 py-14 sm:py-20 border-b border-slate-200/80">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-10">
            <div className="text-center max-w-2xl mx-auto space-y-2">
              <div className="text-xs font-bold tracking-[0.12em] uppercase text-[#0891b2]">
                Platform Architecture
              </div>
              <h2 className="font-display text-2xl sm:text-4xl font-bold text-slate-900 tracking-tight text-balance">
                Engineered for Fair &amp; Unbiased Competition
              </h2>
              <p className="text-sm sm:text-base text-slate-600">
                Built from first principles with deterministic ranking, strict camera verification, and transparent pass accounting.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {[
                {
                  num: '01.',
                  icon: Clock,
                  title: 'Monday–Friday 7 PM Window',
                  desc: 'Exactly 20 Grand Tests per month, scheduled Monday to Friday only. Guaranteed 5-minute timed completion.',
                },
                {
                  num: '02.',
                  icon: Camera,
                  title: 'Mandatory Camera Proctoring',
                  desc: 'On-device camera check opens before test start alongside tab-switch and window-focus integrity enforcement.',
                },
                {
                  num: '03.',
                  icon: Lock,
                  title: '8:00 PM Vault Key Release',
                  desc: 'Official answer keys unlock simultaneously at 8:00 PM IST with complete percentile breakdown and rank cards.',
                },
                {
                  num: '04.',
                  icon: Award,
                  title: 'Google-Verified Student ID',
                  desc: 'Instant 1-click Google Firebase registration assigns an immutable Student ID with state and district ranking.',
                },
                {
                  num: '05.',
                  icon: Coins,
                  title: 'Gold Coins & Referral Engine',
                  desc: 'Earn ₹1–₹10 in Gold Coins per paid referral (up to 5/month, resets monthly) for both new and existing non-plan buyers.',
                },
                {
                  num: '06.',
                  icon: BarChart3,
                  title: 'Negative Mark Diagnostics',
                  desc: 'Analyze marks forfeited to -0.25 penalties and review topic-wise accuracy across Quantitative, Reasoning, GA, and English.',
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.num}
                    className="nexus-card rounded-2xl p-6 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-sm font-bold text-[#6d28d9]">
                          {item.num}
                        </span>
                        <Icon className="w-4 h-4 text-slate-400" />
                      </div>
                      <h3 className="font-display text-lg font-bold text-slate-900">
                        {item.title}
                      </h3>
                      <p className="text-sm text-slate-600 leading-relaxed">
                        {item.desc}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

      </main>

      {/* Clean Enginuvity Nexus Style Multi-Column Footer */}
      <div className="nexus-spectrum-bar" aria-hidden="true" />
      <footer className="bg-white text-slate-600 py-12">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 grid grid-cols-1 md:grid-cols-4 gap-8 pb-10 border-b border-slate-100">
          <div className="md:col-span-2 space-y-3">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-lg bg-linear-to-br from-[#6d28d9] to-[#0891b2] text-white flex items-center justify-center font-display font-extrabold text-xs">
                COC
              </span>
              <span className="font-display font-bold text-base text-slate-900">
                Club Of Competition
              </span>
            </div>
            <div className="nexus-footer-bar" aria-hidden="true" />
            <p className="text-sm text-slate-600 max-w-sm leading-relaxed">
              Where speed meets fairness. Daily 7:00 PM IST competitive examinations engineered with camera verification and deterministic ranking.
            </p>
          </div>

          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900">
              Navigation
            </h4>
            <ul className="space-y-2 text-xs">
              <li>
                <button type="button" onClick={() => scrollToSection('architecture')} className="hover:text-slate-900 cursor-pointer">
                  Exam System
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onOpenAuth('login')} className="hover:text-slate-900 cursor-pointer">
                  Google Sign In
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900">
              Compliance
            </h4>
            <ul className="space-y-2 text-xs text-slate-500">
              <li className="flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#0891b2] shrink-0" />
                <span>DPDP Act 2023 Compliant</span>
              </li>
              <li>Server-Authoritative Vault</li>
              <li>Monday–Friday 7:00 PM IST</li>
              <li>Google Firebase Auth</li>
            </ul>
          </div>
        </div>

        <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <span>© 2026 Club Of Competition. All rights reserved.</span>
          <span>Deterministic Tie-Breaker Ranking · 1 Gold Coin = ₹1</span>
        </div>
      </footer>
    </div>
  );
};
