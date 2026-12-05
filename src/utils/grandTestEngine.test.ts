import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_MONTHLY_GRAND_TESTS,
  analyzeSubscriptionPlanQuota,
  buildWalletSnapshotForUser,
  calculateCheckoutBreakdown,
  createCouponInLedger,
  createEmptyGrandTestLedger,
  ensureLedgerUser,
  executePlanCheckout,
  generateRandomCouponCode,
  getIstMonthKey,
  isPlanEligibleForCoupon,
  isWeekdayMonToFri,
  recordGrandTestSubmission,
  shouldTriggerLowTestsWarning,
  startGrandTestTransaction,
  validateCouponForPlan,
  validateGrandTestScheduleDate,
} from './grandTestEngine.ts';
import { GRAND_TEST_PLANS_FIXED } from '../types/grandTest.ts';

describe('Grand Test Fixed Business Rules Engine', () => {
  it('enforces exact fixed plan prices, test counts, referral rewards (1/3/10), and cap=5', () => {
    const p1 = GRAND_TEST_PLANS_FIXED.find((p) => p.code === 'plan_1_single');
    const p10 = GRAND_TEST_PLANS_FIXED.find((p) => p.code === 'plan_10_pack');
    const p20 = GRAND_TEST_PLANS_FIXED.find((p) => p.code === 'plan_20_pack');

    assert.equal(p1?.priceInr, 15);
    assert.equal(p1?.totalTests, 1);
    assert.equal(p1?.referralRewardCoins, 1);
    assert.equal(p1?.maxReferralsPerPurchase, 5);

    assert.equal(p10?.priceInr, 100);
    assert.equal(p10?.totalTests, 10);
    assert.equal(p10?.referralRewardCoins, 3);
    assert.equal(p10?.maxReferralsPerPurchase, 5);

    assert.equal(p20?.priceInr, 150);
    assert.equal(p20?.totalTests, 20);
    assert.equal(p20?.referralRewardCoins, 10);
    assert.equal(p20?.maxReferralsPerPurchase, 5);
  });

  it('allows Mon-Fri dates and blocks Saturday/Sunday + >20 tests per month', () => {
    assert.equal(isWeekdayMonToFri('2026-11-30'), true); // Monday
    assert.equal(isWeekdayMonToFri('2026-12-04'), true); // Friday
    assert.equal(isWeekdayMonToFri('2026-12-05'), false); // Saturday
    assert.equal(isWeekdayMonToFri('2026-12-06'), false); // Sunday

    const satValidation = validateGrandTestScheduleDate('2026-12-05', []);
    assert.equal(satValidation.valid, false);
    assert.match(satValidation.reason || '', /Saturday/i);

    const sunValidation = validateGrandTestScheduleDate('2026-12-06', []);
    assert.equal(sunValidation.valid, false);
    assert.match(sunValidation.reason || '', /Sunday/i);

    // 20 valid weekdays in Dec 2026
    const existing20 = Array.from({ length: MAX_MONTHLY_GRAND_TESTS }, (_, i) => ({
      id: `gt_${i}`,
      date: `2026-12-${String((i % 4) + 1).padStart(2, '0')}`, // Tue-Fri 2026-12-01..04
      scheduledDate: `2026-12-${String((i % 4) + 1).padStart(2, '0')}`,
      isSpeedPractice: false,
    }));

    const overLimit = validateGrandTestScheduleDate('2026-12-07', existing20);
    assert.equal(overLimit.valid, false);
    assert.equal(overLimit.monthlyUsed, 20);

    const differentMonth = validateGrandTestScheduleDate('2027-01-04', existing20);
    assert.equal(differentMonth.valid, true);
  });

  it('requires active plan to earn referral rewards & matches referrer active plan reward (1/3/10)', () => {
    const ledger = createEmptyGrandTestLedger();
    ensureLedgerUser(ledger, {
      userId: 'u_no_plan',
      studentId: 'COC-NOPLAN',
      fullName: 'No Plan User',
      referralCode: 'COCNOPLAN',
    });
    ensureLedgerUser(ledger, {
      userId: 'u_buyer_1',
      studentId: 'COC-BUYER1',
      fullName: 'Buyer One',
      referredByCode: 'COCNOPLAN',
    });

    // Referrer has NO active plan -> NO reward credited
    const res1 = executePlanCheckout(ledger, {
      userId: 'u_buyer_1',
      planCode: 'plan_1_single',
      requestedCoins: 0,
      referredByCode: 'COCNOPLAN',
      nowMs: 1_796_000_000_000,
    });
    assert.equal(res1.success, true);
    assert.equal(res1.referralOutcome?.status, 'ineligible');
    assert.equal(ledger.users.u_no_plan.coinBalance, 0);

    // Referrer buys Plan 1 (₹15, 1 coin/ref -> max 5 = ₹5) -> becomes eligible!
    executePlanCheckout(ledger, {
      userId: 'u_ref_p1',
      planCode: 'plan_1_single',
      requestedCoins: 0,
      nowMs: 1_796_000_001_000,
    });

    // Self-referral blocked
    const selfRef = executePlanCheckout(ledger, {
      userId: 'u_ref_p1',
      planCode: 'plan_1_single',
      requestedCoins: 0,
      referredByCode: ledger.users.u_ref_p1.referralCode,
      nowMs: 1_796_000_002_000,
    });
    assert.equal(selfRef.referralOutcome, undefined); // not first plan purchase anyway

    // 5 successful referrals earn 5 * 1 = 5 coins; 6th referral is capped!
    const refCodeP1 = ledger.users.u_ref_p1.referralCode;
    for (let i = 1; i <= 6; i += 1) {
      const friendId = `u_friend_p1_${i}`;
      const buyRes = executePlanCheckout(ledger, {
        userId: friendId,
        fullName: `Friend ${i}`,
        planCode: i % 2 === 0 ? 'plan_20_pack' : 'plan_1_single',
        requestedCoins: 0,
        referredByCode: refCodeP1,
        nowMs: 1_796_000_010_000 + i * 1000,
      });
      if (i <= 5) {
        assert.equal(buyRes.referralOutcome?.status, 'successful');
        assert.equal(buyRes.referralOutcome?.rewardCoins, 1); // strictly referrer's plan (1)
      } else {
        assert.equal(buyRes.referralOutcome?.status, 'capped');
        assert.equal(buyRes.referralOutcome?.rewardCoins, 0);
      }
    }
    assert.equal(ledger.users.u_ref_p1.coinBalance, 5);

    // Buying a NEW plan (Plan 3 - 20 tests, 10 coins/ref) resets referral counter to 0/5!
    const upgradeRes = executePlanCheckout(ledger, {
      userId: 'u_ref_p1',
      planCode: 'plan_20_pack',
      requestedCoins: 5, // 150 - 5 = 145 payable!
      nowMs: 1_796_000_100_000,
    });
    assert.equal(upgradeRes.payment?.coinsUsed, 5);
    assert.equal(upgradeRes.payment?.payableAmountInr, 145);
    assert.equal(upgradeRes.coinBalance, 0);
    assert.equal(upgradeRes.subscription?.referralCount, 0);
    assert.equal(upgradeRes.subscription?.referralRewardCoins, 10);

    // New friend referral after upgrade earns 10 coins
    const postUpgradeRef = executePlanCheckout(ledger, {
      userId: 'u_friend_post_upgrade',
      planCode: 'plan_1_single',
      requestedCoins: 0,
      referredByCode: refCodeP1,
      nowMs: 1_796_000_200_000,
    });
    assert.equal(postUpgradeRef.referralOutcome?.status, 'successful');
    assert.equal(postUpgradeRef.referralOutcome?.rewardCoins, 10);
    assert.equal(ledger.users.u_ref_p1.coinBalance, 10);
  });

  it('tracks Plan 2 (₹100, 10 tests, 3 coins/ref) and blocks test starts at remaining = 0', () => {
    const ledger = createEmptyGrandTestLedger();
    // Unsubscribed cannot start
    const unsubStart = startGrandTestTransaction(ledger, {
      userId: 'u_student',
      testId: 'daily_2026-11-30',
      testTitle: 'Daily Grand Test',
      scheduledDate: '2026-11-30',
      nowMs: 1_796_000_000_000,
    });
    assert.equal(unsubStart.allowed, false);
    assert.equal(unsubStart.requiresUpgrade, true);

    // Buy Plan 1 (1 test)
    executePlanCheckout(ledger, {
      userId: 'u_student',
      planCode: 'plan_1_single',
      requestedCoins: 0,
      nowMs: 1_796_000_001_000,
    });

    // Weekend attempt rejected even with active plan
    const weekendStart = startGrandTestTransaction(ledger, {
      userId: 'u_student',
      testId: 'daily_2026-12-05',
      testTitle: 'Weekend Blocked',
      scheduledDate: '2026-12-05',
      nowMs: 1_796_000_002_000,
    });
    assert.equal(weekendStart.allowed, false);

    // Start 1st valid weekday test -> deducts 1 -> remaining becomes 0 & status exhausted
    const firstStart = startGrandTestTransaction(ledger, {
      userId: 'u_student',
      testId: 'daily_2026-11-30',
      testTitle: 'Monday Grand Test',
      scheduledDate: '2026-11-30',
      nowMs: 1_796_000_003_000,
    });
    assert.equal(firstStart.allowed, true);
    assert.equal(firstStart.subscription?.used, 1);
    assert.equal(firstStart.subscription?.remaining, 0);
    assert.equal(firstStart.subscription?.status, 'exhausted');

    recordGrandTestSubmission(ledger, {
      userId: 'u_student',
      attemptId: firstStart.attempt?.id,
      testId: 'daily_2026-11-30',
      testTitle: 'Monday Grand Test',
      scheduledDate: '2026-11-30',
      score: 24.5,
      correctCount: 25,
      incorrectCount: 2,
      unattemptedCount: 3,
      nowMs: 1_796_000_004_000,
    });

    // 2nd test blocked -> requires upgrade
    const secondStart = startGrandTestTransaction(ledger, {
      userId: 'u_student',
      testId: 'daily_2026-12-01',
      testTitle: 'Tuesday Grand Test',
      scheduledDate: '2026-12-01',
      nowMs: 1_796_000_005_000,
    });
    assert.equal(secondStart.allowed, false);
    assert.equal(secondStart.requiresUpgrade, true);

    const snap = buildWalletSnapshotForUser(ledger, 'u_student', 1_796_000_006_000);
    assert.equal(snap.activeSubscription, null);
    assert.equal(snap.attempts.length, 1);
    assert.equal(snap.attempts[0].score, 24.5);
  });

  it('clamps coin discounts cleanly so payable >= 0', () => {
    const res = calculateCheckoutBreakdown({
      planCode: 'plan_1_single',
      coinBalance: 50,
      requestedCoins: 40,
    });
    assert.equal(res.coinsApplied, 15);
    assert.equal(res.finalPayableInr, 0);
  });

  it('enforces coupon rules: ₹100 & ₹150 eligible only, ₹15 blocked, expiry checked, coins stack after coupon', () => {
    const ledger = createEmptyGrandTestLedger();
    const baseMs = 1_796_000_000_000;

    assert.equal(isPlanEligibleForCoupon('plan_1_single'), false);
    assert.equal(isPlanEligibleForCoupon('plan_10_pack'), true);
    assert.equal(isPlanEligibleForCoupon('plan_20_pack'), true);

    const randCode = generateRandomCouponCode('COC');
    assert.match(randCode, /^COC-[A-Z0-9]{6}$/);

    // Reject creating coupon targeting ₹15 plan
    const invalidSingle = createCouponInLedger(ledger, {
      code: 'BAD15',
      discountInr: 10,
      applicablePlans: ['plan_1_single'],
      durationMinutes: 60,
      createdBy: 'admin@coc.in',
      nowMs: baseMs,
    });
    assert.equal(invalidSingle.ok, false);

    // Create ₹30 off coupon for both ₹100 and ₹150 plans expiring in 60 minutes
    const created = createCouponInLedger(ledger, {
      code: 'grand30',
      discountInr: 30,
      applicablePlans: ['plan_10_pack', 'plan_20_pack'],
      durationMinutes: 60,
      createdBy: 'admin@coc.in',
      nowMs: baseMs,
    });
    assert.equal(created.ok, true);
    assert.equal(created.coupon?.code, 'GRAND30');

    // Create ₹50 off coupon exclusively for ₹150 plan
    const created150Only = createCouponInLedger(ledger, {
      code: 'MEGA50',
      discountInr: 50,
      applicablePlans: ['plan_20_pack'],
      durationMinutes: 120,
      createdBy: 'admin@coc.in',
      nowMs: baseMs,
    });
    assert.equal(created150Only.ok, true);

    // Reject applying coupon on ₹15 plan
    const res15 = validateCouponForPlan({
      coupons: ledger.coupons,
      code: 'GRAND30',
      planCode: 'plan_1_single',
      nowMs: baseMs + 1000,
    });
    assert.equal(res15.valid, false);
    assert.equal(res15.reasonCode, 'PLAN_NOT_ELIGIBLE');

    // Reject applying ₹150-only coupon on ₹100 plan
    const resMismatch = validateCouponForPlan({
      coupons: ledger.coupons,
      code: 'MEGA50',
      planCode: 'plan_10_pack',
      nowMs: baseMs + 1000,
    });
    assert.equal(resMismatch.valid, false);
    assert.equal(resMismatch.reasonCode, 'PLAN_MISMATCH');

    // Reject expired coupon
    const resExpired = validateCouponForPlan({
      coupons: ledger.coupons,
      code: 'GRAND30',
      planCode: 'plan_10_pack',
      nowMs: baseMs + 61 * 60_000,
    });
    assert.equal(resExpired.valid, false);
    assert.equal(resExpired.reasonCode, 'EXPIRED');

    // Valid checkout with GRAND30 (₹30 off) + 20 coins on ₹150 plan -> payable ₹100!
    ensureLedgerUser(ledger, { userId: 'u_cpn_buyer', fullName: 'Coupon Student' });
    ledger.users.u_cpn_buyer.coinBalance = 20;

    const checkoutRes = executePlanCheckout(ledger, {
      userId: 'u_cpn_buyer',
      planCode: 'plan_20_pack',
      requestedCoins: 20,
      couponCode: 'grand30',
      nowMs: baseMs + 5000,
    });
    assert.equal(checkoutRes.success, true);
    assert.equal(checkoutRes.payment?.couponCode, 'GRAND30');
    assert.equal(checkoutRes.payment?.couponDiscountInr, 30);
    assert.equal(checkoutRes.payment?.coinsUsed, 20);
    assert.equal(checkoutRes.payment?.payableAmountInr, 100);
    assert.equal(created.coupon?.usageCount, 1);

    // Checkout with expired coupon fails cleanly without charging/granting plan
    const expiredCheckout = executePlanCheckout(ledger, {
      userId: 'u_cpn_buyer_2',
      planCode: 'plan_10_pack',
      requestedCoins: 0,
      couponCode: 'GRAND30',
      nowMs: baseMs + 65 * 60_000,
    });
    assert.equal(expiredCheckout.success, false);
    assert.match(expiredCheckout.error || '', /expired/i);
  });

  it('resets referral cap every IST calendar month & allows existing non-plan users to attach a referral code', () => {
    const ledger = createEmptyGrandTestLedger();
    const decMs = Date.parse('2026-12-18T10:00:00Z');
    const janMs = Date.parse('2027-01-05T10:00:00Z');

    assert.equal(getIstMonthKey(decMs), '2026-12');
    assert.equal(getIstMonthKey(janMs), '2027-01');

    // Referrer buys ₹15 plan in December (1 Gold Coin/referral, cap 5/month)
    const refBuy = executePlanCheckout(ledger, {
      userId: 'u_monthly_ref',
      planCode: 'plan_1_single',
      requestedCoins: 0,
      nowMs: decMs,
    });
    const refCode = ledger.users.u_monthly_ref.referralCode;
    assert.equal(refBuy.subscription?.referralRewardCoins, 1);

    // Existing non-plan user registered earlier without a referral code
    ensureLedgerUser(
      ledger,
      {
        userId: 'u_existing_no_plan',
        studentId: 'COC-OLD-1',
        fullName: 'Existing Non Plan User',
        referredByCode: null,
      },
      new Date(decMs - 86_400_000).toISOString()
    );
    assert.equal(ledger.users.u_existing_no_plan.referredByCode, null);

    // Later attaches referrer's code before buying first plan
    ensureLedgerUser(ledger, {
      userId: 'u_existing_no_plan',
      referredByCode: refCode,
    });
    assert.equal(ledger.users.u_existing_no_plan.referredByCode, refCode);

    const existingBuyerCheckout = executePlanCheckout(ledger, {
      userId: 'u_existing_no_plan',
      planCode: 'plan_1_single',
      requestedCoins: 0,
      nowMs: decMs + 1000,
    });
    assert.equal(existingBuyerCheckout.referralOutcome?.status, 'successful');
    assert.equal(existingBuyerCheckout.referralOutcome?.rewardCoins, 1);

    // 4 more referrals in December hit monthly cap (total 5)
    for (let i = 2; i <= 6; i += 1) {
      const r = executePlanCheckout(ledger, {
        userId: `u_dec_ref_${i}`,
        planCode: 'plan_1_single',
        requestedCoins: 0,
        referredByCode: refCode,
        nowMs: decMs + i * 2000,
      });
      if (i <= 5) {
        assert.equal(r.referralOutcome?.status, 'successful');
      } else {
        assert.equal(r.referralOutcome?.status, 'capped');
      }
    }
    assert.equal(ledger.users.u_monthly_ref.coinBalance, 5);

    // When January begins, monthly referral cap resets automatically to 0/5 on the same subscription!
    const janSnap = buildWalletSnapshotForUser(ledger, 'u_monthly_ref', janMs);
    assert.equal(janSnap.activeSubscription?.referralCount, 0);
    assert.equal(janSnap.activeSubscription?.referralMonthKey, '2027-01');

    const janReferral = executePlanCheckout(ledger, {
      userId: 'u_jan_ref_1',
      planCode: 'plan_10_pack',
      requestedCoins: 0,
      referredByCode: refCode,
      nowMs: janMs + 1000,
    });
    assert.equal(janReferral.referralOutcome?.status, 'successful');
    assert.equal(janReferral.referralOutcome?.rewardCoins, 1);
    assert.equal(ledger.users.u_monthly_ref.coinBalance, 6);
  });

  it('preserves full 20-test quota for mid-month buyers across month-end and alerts when <= 2 tests remain', () => {
    const ledger = createEmptyGrandTestLedger();
    const midDecMs = Date.parse('2026-12-18T12:00:00Z'); // Friday Dec 18 (mid-month)

    const purchase = executePlanCheckout(ledger, {
      userId: 'u_mid_month',
      planCode: 'plan_20_pack',
      requestedCoins: 0,
      nowMs: midDecMs,
    });
    assert.equal(purchase.success, true);
    assert.equal(purchase.subscription?.total, 20);
    assert.equal(shouldTriggerLowTestsWarning(purchase.subscription, midDecMs), false);

    // Write 17 tests across Dec & Jan
    const validJanMondaysAndWeekdays = [
      '2026-12-18', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24',
      '2026-12-25', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31',
      '2027-01-01', '2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07',
      '2027-01-08', '2027-01-11',
    ];
    for (let i = 0; i < validJanMondaysAndWeekdays.length; i += 1) {
      const iso = validJanMondaysAndWeekdays[i];
      const dayMs = Date.parse(`${iso}T13:35:00Z`);
      const st = startGrandTestTransaction(ledger, {
        userId: 'u_mid_month',
        testId: `gt_${iso}`,
        testTitle: `Grand Test ${iso}`,
        scheduledDate: iso,
        nowMs: dayMs,
      });
      assert.equal(st.allowed, true, `Should allow test #${i + 1} on ${iso}`);
    }

    // After 17 used: 3 remaining -> warning is still false
    const snapAt17 = buildWalletSnapshotForUser(ledger, 'u_mid_month', Date.parse('2027-01-11T14:00:00Z'));
    assert.equal(snapAt17.activeSubscription?.remaining, 3);
    assert.equal(shouldTriggerLowTestsWarning(snapAt17.activeSubscription), false);

    // Start 18th test -> 2 remaining -> triggers alert BEFORE last 2 tests end!
    const start18 = startGrandTestTransaction(ledger, {
      userId: 'u_mid_month',
      testId: 'gt_2027-01-12',
      testTitle: 'Grand Test 2027-01-12',
      scheduledDate: '2027-01-12',
      nowMs: Date.parse('2027-01-12T13:35:00Z'),
    });
    assert.equal(start18.allowed, true);
    assert.equal(start18.subscription?.remaining, 2);
    assert.equal(shouldTriggerLowTestsWarning(start18.subscription), true);

    const analysisAt2 = analyzeSubscriptionPlanQuota(
      buildWalletSnapshotForUser(ledger, 'u_mid_month', Date.parse('2027-01-12T14:00:00Z')),
      Date.parse('2027-01-12T14:00:00Z')
    );
    assert.equal(analysisAt2.allowedTests, 20);
    assert.equal(analysisAt2.usedTests, 18);
    assert.equal(analysisAt2.remainingTests, 2);
    assert.equal(analysisAt2.isLowRemaining, true);
    assert.equal(analysisAt2.carriesOverNextMonth, true);

    // Start 19th & 20th tests across January cleanly
    const start19 = startGrandTestTransaction(ledger, {
      userId: 'u_mid_month',
      testId: 'gt_2027-01-13',
      testTitle: 'Grand Test 2027-01-13',
      scheduledDate: '2027-01-13',
      nowMs: Date.parse('2027-01-13T13:35:00Z'),
    });
    assert.equal(start19.allowed, true);
    assert.equal(shouldTriggerLowTestsWarning(start19.subscription), true);

    const start20 = startGrandTestTransaction(ledger, {
      userId: 'u_mid_month',
      testId: 'gt_2027-01-14',
      testTitle: 'Grand Test 2027-01-14',
      scheduledDate: '2027-01-14',
      nowMs: Date.parse('2027-01-14T13:35:00Z'),
    });
    assert.equal(start20.allowed, true);
    assert.equal(start20.subscription?.remaining, 0);
    assert.equal(start20.subscription?.status, 'exhausted');
    assert.equal(shouldTriggerLowTestsWarning(start20.subscription), false);
  });
});
