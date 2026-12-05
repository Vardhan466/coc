import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  getAdminSalesAndUsersSnapshot,
  getOrCreateUserWalletSnapshot,
  performCheckoutInLedger,
  performStartGrandTestInLedger,
  performSubmitGrandTestInLedger,
  resetGrandTestLedgerForTests,
} from './grandTestStore';

test('grandTestStore persists checkout, referral reward, credit deduction, submission, and admin sales', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'coc-gt-store-'));
  const ledgerPath = path.join(tmpDir, 'ledger.json');
  process.env.GRAND_TEST_STORE_PATH = ledgerPath;
  resetGrandTestLedgerForTests();

  try {
    // 1. Create referrer & purchase Plan 3 (₹150, 20 tests, 10 coins per referral)
    const refInit = getOrCreateUserWalletSnapshot({
      userId: 'stu_ref_1',
      studentId: 'COC-2026-9001',
      fullName: 'Ananya Sharma',
    });
    assert.ok(refInit.referralCode);

    const refBuy = performCheckoutInLedger({
      userId: 'stu_ref_1',
      studentId: 'COC-2026-9001',
      fullName: 'Ananya Sharma',
      planCode: 'plan_20_pack',
      requestedCoins: 0,
    });
    assert.equal(refBuy.result.success, true);
    assert.equal(refBuy.snapshot.activeSubscription?.remaining, 20);

    // 2. Referred student buys Plan 1 (₹15, 1 test) using referrer code
    const buyerBuy = performCheckoutInLedger({
      userId: 'stu_buyer_2',
      studentId: 'COC-2026-9002',
      fullName: 'Vikram Rao',
      planCode: 'plan_1_single',
      requestedCoins: 0,
      referredByCode: refBuy.snapshot.referralCode,
    });
    assert.equal(buyerBuy.result.success, true);
    assert.equal(buyerBuy.result.referralOutcome?.status, 'successful');
    assert.equal(buyerBuy.result.referralOutcome?.rewardCoins, 10);

    // 3. Reload from disk by resetting in-memory cache and verifying persistence
    resetGrandTestLedgerForTests();
    const refReloaded = getOrCreateUserWalletSnapshot({ userId: 'stu_ref_1' });
    assert.equal(refReloaded.coinBalance, 10);
    assert.equal(refReloaded.activeSubscription?.referralCount, 1);

    // 4. Buyer starts a Monday Grand Test -> deducts 1 credit -> exhausted
    const startMon = performStartGrandTestInLedger({
      userId: 'stu_buyer_2',
      testId: 'daily_2026-11-30',
      testTitle: 'All-India Daily Exam',
      scheduledDate: '2026-11-30', // Monday
    });
    assert.equal(startMon.result.allowed, true);
    assert.equal(startMon.snapshot.activeSubscription, null);
    assert.equal(startMon.snapshot.subscriptions[0]?.status, 'exhausted');

    // 5. Submit test score
    const submitRes = performSubmitGrandTestInLedger({
      userId: 'stu_buyer_2',
      attemptId: startMon.result.attempt?.id,
      testId: 'daily_2026-11-30',
      testTitle: 'All-India Daily Exam',
      scheduledDate: '2026-11-30',
      score: 22.5,
      correctCount: 24,
      incorrectCount: 6,
      unattemptedCount: 0,
    });
    assert.equal(submitRes.attempt.score, 22.5);
    assert.equal(submitRes.snapshot.attempts.length, 1);

    // 6. Second start fails with requiresUpgrade: true
    const blockedStart = performStartGrandTestInLedger({
      userId: 'stu_buyer_2',
      testId: 'daily_2026-12-01',
      testTitle: 'Tuesday Grand Test',
      scheduledDate: '2026-12-01',
    });
    assert.equal(blockedStart.result.allowed, false);
    assert.equal(blockedStart.result.requiresUpgrade, true);

    // 7. Admin sales summary matches exact numbers
    const sales = getAdminSalesAndUsersSnapshot();
    assert.equal(sales.summary.totalSalesCount, 2);
    assert.equal(sales.summary.totalRevenueInr, 165);
    assert.equal(sales.summary.totalCoinsIssued, 10);
    assert.equal(sales.summary.successfulReferrals, 1);
  } finally {
    delete process.env.GRAND_TEST_STORE_PATH;
    resetGrandTestLedgerForTests();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
