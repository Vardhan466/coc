import { Attempt, SmartTriggerNotification, StudentProgressStats, UserProfile } from '../types';

export interface GenerateSmartTriggersInput {
  progress: StudentProgressStats;
  leaderboardAttempts: Attempt[];
  userAttempt?: Attempt;
  user: UserProfile;
  todayIsoDate: string;
  hasActivePlan?: boolean;
  remainingTests?: number;
  totalPlanTests?: number;
  activePlanName?: string;
}

/**
 * Pure event-driven notification generator implementing behavioral Smart Triggers:
 * 0. No Active Plan / Buy Plan Trigger (until user purchases a plan)
 * 0b. Low Remaining Tests Trigger (when <= 2 tests remain on active plan)
 * 1. Rank Shift Alert (e.g., dropped from #3 -> #4 or close gap to podium)
 * 2. Negative Mark Recovery Trigger
 * 3. Referral Reward / Challenger Badge Unlocked Trigger
 */
export function generateSmartTriggers({
  progress,
  leaderboardAttempts,
  userAttempt,
  user,
  hasActivePlan,
  remainingTests,
  totalPlanTests,
  activePlanName,
}: GenerateSmartTriggersInput): SmartTriggerNotification[] {
  const triggers: SmartTriggerNotification[] = [];
  const nowIso = new Date().toISOString();

  // 0. Buy Plan trigger for users without an active Grand Test subscription
  if (hasActivePlan === false) {
    triggers.push({
      id: 'trig_buy_plan_required',
      type: 'buy_plan',
      title: 'No Active Plan — Buy a Grand Test Plan',
      message:
        'Unlock Monday–Friday Grand Tests & Gold Coin referral rewards. Plans start at ₹15 (coupons accepted on ₹100 & ₹150).',
      actionLabel: 'Buy Plan',
      targetTab: 'plans',
      createdAt: nowIso,
      read: false,
    });
  } else if (
    hasActivePlan === true &&
    typeof remainingTests === 'number' &&
    remainingTests > 0 &&
    remainingTests <= 2
  ) {
    const label = activePlanName || 'your active plan';
    const totalLabel = typeof totalPlanTests === 'number' && totalPlanTests > 0 ? ` of ${totalPlanTests}` : '';
    triggers.push({
      id: `trig_low_tests_${remainingTests}`,
      type: 'low_tests',
      title: `Only ${remainingTests} test${remainingTests === 1 ? '' : 's'} left on ${label}`,
      message: `You have ${remainingTests}${totalLabel} remaining test credit${remainingTests === 1 ? '' : 's'}. Renew early so your Monday–Friday streak never pauses.`,
      actionLabel: 'Renew Plan',
      targetTab: 'plans',
      createdAt: nowIso,
      read: false,
    });
  }

  // 1. Rank drop / close podium trigger
  const myAttempt = userAttempt || leaderboardAttempts.find((a) => a.studentId === user.studentId);
  const currentRank = myAttempt?.rank;
  if (currentRank && currentRank > 1) {
    const spotAbove = currentRank - 1;
    const rival = leaderboardAttempts.find((a) => a.rank === spotAbove);
    const pointGap = rival && myAttempt ? Number(Math.max(0.25, rival.score - myAttempt.score).toFixed(2)) : 1.25;
    if (currentRank === 4) {
      triggers.push({
        id: 'trig_rank_drop_3_to_4',
        type: 'rank_drop',
        title: 'You just dropped to 4th place!',
        message: `You are ${pointGap} marks behind #3 (${rival?.studentName || 'Cohort Rival'}). Enter Today's Grand Test to reclaim your podium spot.`,
        actionLabel: 'Reclaim #3 Spot',
        targetTab: 'tests',
        createdAt: nowIso,
        read: false,
      });
    } else {
      triggers.push({
        id: `trig_rank_climb_${currentRank}`,
        type: 'rank_drop',
        title: `Rank #${currentRank} in your Skill Tier — #${spotAbove} is within reach`,
        message: `Close the ${pointGap}-mark gap to overtake #${spotAbove} on today's leaderboard.`,
        actionLabel: 'Open Exam Lobby',
        targetTab: 'tests',
        createdAt: nowIso,
        read: false,
      });
    }
  } else if (!myAttempt) {
    triggers.push({
      id: 'trig_entry_waiting',
      type: 'rank_drop',
      title: 'Daily All-India Leaderboard is open for contenders',
      message: 'Enter tonight’s 7:00 PM Live Grand Test to claim your rank bracket.',
      actionLabel: 'Go to Daily Test',
      targetTab: 'tests',
      createdAt: nowIso,
      read: false,
    });
  }

  // 2. Negative marking leak trigger
  if (progress.marksLostToNegatives >= 1.0) {
    triggers.push({
      id: 'trig_mistake_leak',
      type: 'mistake_leak',
      title: `${progress.marksLostToNegatives.toFixed(2)} marks lost to negative guesses`,
      message: 'Review your negative-mark diagnostics to convert -0.25 penalties into +1.0 gains.',
      actionLabel: 'View Negative Diagnostics',
      targetTab: 'progress',
      createdAt: nowIso,
      read: false,
    });
  }

  // 3. Referral reward unlock
  if ((progress.referralsCount ?? 0) > 0 || user.referredBy) {
    triggers.push({
      id: 'trig_referral_challenger',
      type: 'referral_unlock',
      title: 'Challenger Badge & Pro Analytics Active',
      message: `Referral reward unlocked (Pro 30-day rolling diagnostics). Keep challenging peers!`,
      actionLabel: 'View Profile & Link',
      targetTab: 'profile',
      createdAt: nowIso,
      read: true,
    });
  }

  return triggers;
}
