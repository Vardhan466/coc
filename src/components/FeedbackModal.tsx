import React, { useState, useRef, useEffect } from 'react';
import { Attempt, LanguageCode } from '../types';
import { getTranslation } from '../utils/i18n';
import {
  Star,
  CheckCircle2,
  ArrowRight,
  Loader2,
  Trophy,
} from 'lucide-react';
import confetti from 'canvas-confetti';

interface FeedbackModalProps {
  attempt: Attempt;
  language: LanguageCode;
  onSubmitAndProceed: (feedback: { rating: number; tags: string[]; note: string }) => void;
}

export const FeedbackModal: React.FC<FeedbackModalProps> = ({
  attempt,
  language,
  onSubmitAndProceed,
}) => {
  const t = getTranslation(language);
  const [rating, setRating] = useState(5);
  const [selectedChips, setSelectedChips] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [isComputingRanks, setIsComputingRanks] = useState(false);
  const [computeStep, setComputeStep] = useState(0);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
    };
  }, []);

  const chips = [
    t.chipBalanced,
    t.chipHighYield,
    t.chipTooFast,
    t.chipMathTough,
    t.chipGreatUi,
  ];

  const toggleChip = (chip: string) => {
    setSelectedChips((prev) =>
      prev.includes(chip) ? prev.filter((c) => c !== chip) : [...prev, chip]
    );
  };

  const handleSubmit = () => {
    setIsComputingRanks(true);

    try {
      confetti({
        particleCount: 50,
        spread: 60,
        origin: { y: 0.5 },
      });
    } catch {
      // Ignore
    }

    timersRef.current.push(
      window.setTimeout(() => setComputeStep(1), 500),
      window.setTimeout(() => setComputeStep(2), 1000),
      window.setTimeout(() => {
        onSubmitAndProceed({
          rating,
          tags: selectedChips,
          note,
        });
      }, 1500)
    );
  };

  if (isComputingRanks) {
    return (
      <div className="fixed inset-0 bg-[#17324D]/45 z-50 flex items-center justify-center p-2.5 sm:p-4 backdrop-blur-sm">
        <div className="coc-app-shell coc-clay-card rounded-[24px] sm:rounded-[28px] max-w-md w-full p-5 sm:p-7 text-center text-[#253448] dark:text-white space-y-5 animate-modal-pop">
          <div className="w-16 h-16 rounded-2xl coc-grad-yellow coc-clay-card flex items-center justify-center mx-auto text-[#17324D] dark:text-amber-200">
            <Trophy className="w-8 h-8 text-amber-600 dark:text-amber-300" />
          </div>

          <div>
            <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              {t.calculatingRankTitle}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
              {t.calculatingRankDesc}
            </p>
          </div>

          {/* Step progression */}
          <div className="space-y-2 text-xs text-left max-w-xs mx-auto border-t border-slate-100 dark:border-slate-800 pt-4">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="text-slate-700 dark:text-slate-300">
                Vault scoring verified ({attempt.answers?.length || attempt.correctCount + attempt.incorrectCount + attempt.unattemptedCount || 30} items)
              </span>
            </div>
            <div className="flex items-center gap-2">
              {computeStep >= 1 ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <Loader2 className="w-4 h-4 text-slate-400 animate-spin shrink-0" />
              )}
              <span className={computeStep >= 1 ? 'text-slate-700 dark:text-slate-300' : 'text-slate-500 dark:text-slate-400'}>
                Applying tie-breakers (Score &gt; Accuracy &gt; Time)
              </span>
            </div>
            <div className="flex items-center gap-2">
              {computeStep >= 2 ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <div className="w-4 h-4 rounded-full border border-slate-300 dark:border-slate-600 shrink-0" />
              )}
              <span className={computeStep >= 2 ? 'text-slate-700 dark:text-slate-300' : 'text-slate-400 dark:text-slate-500'}>
                Finalizing State & All-India Rankcard
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-[#17324D]/45 z-50 flex items-center justify-center p-2.5 sm:p-4 backdrop-blur-sm overflow-y-auto">
      <div className="coc-app-shell coc-clay-card rounded-[24px] sm:rounded-[28px] max-w-lg w-full p-4 sm:p-7 text-[#253448] dark:text-white relative my-auto animate-modal-pop">
        <div className="text-center mb-5">
          <div className="w-12 h-12 coc-grad-mint coc-clay-card text-emerald-700 dark:text-emerald-300 rounded-2xl mx-auto flex items-center justify-center mb-2.5">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-extrabold tracking-tight text-[#17324D] dark:text-white">
            {t.feedbackTitle}
          </h2>
          <p className="text-xs text-[#758398] dark:text-slate-300 mt-1 max-w-sm mx-auto">
            {t.feedbackSubtitle}
          </p>
        </div>

        {/* 5-Star Rating */}
        <div className="coc-clay-tile rounded-2xl p-4 text-center mb-4">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
            {t.rateDifficulty}
          </div>
          <div className="flex items-center justify-center gap-2">
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                aria-label={`Rate ${star} out of 5`}
                onClick={() => setRating(star)}
                className="p-1 transition-transform hover:scale-110 active:scale-95"
              >
                <Star
                  className={`w-6 h-6 ${
                    star <= rating
                      ? 'text-amber-500 fill-amber-500'
                      : 'text-slate-300 dark:text-slate-600'
                  }`}
                />
              </button>
            ))}
          </div>
        </div>

        {/* Quick Tag Chips */}
        <div className="space-y-2 mb-4">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">Quick Impressions</div>
          <div className="flex flex-wrap gap-2">
            {chips.map((chip) => {
              const isSelected = selectedChips.includes(chip);
              return (
                <button
                  key={chip}
                  type="button"
                  onClick={() => toggleChip(chip)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[#17324D] dark:bg-[#3978B9] text-white shadow-xs'
                      : 'coc-clay-tile text-[#253448] dark:text-slate-200 hover:scale-[1.02]'
                  }`}
                >
                  {chip}
                </button>
              );
            })}
          </div>
        </div>

        {/* Optional Note */}
        <div className="mb-5">
          <label
            htmlFor="exam-feedback-note"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
          >
            {t.feedbackNotePlaceholder}
          </label>
          <textarea
            id="exam-feedback-note"
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Any specific questions that felt tricky or ambiguous?"
            className="w-full coc-clay-tile rounded-xl p-3 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#3978B9]"
          />
        </div>

        <button
          type="button"
          onClick={handleSubmit}
          className="w-full bg-[#17324D] dark:bg-[#3978B9] hover:bg-[#23486d] dark:hover:bg-sky-500 text-white font-bold py-3 rounded-xl text-xs transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer"
        >
          <span>{t.submitFeedbackBtn}</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
