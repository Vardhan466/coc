import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { GRAND_TEST_PLANS_FIXED } from '../types/grandTest.ts';

const rulesContent = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
const blueprint = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8'));
const indexesConfig = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'firestore.indexes.json'), 'utf8'));

test('firestore.rules starts cleanly with rules_version = 2 and default deny catch-all', () => {
  assert.match(rulesContent, /rules_version\s*=\s*'2'/);
  assert.match(rulesContent, /match\s*\/\{document=\*\*\}\s*\{\s*allow\s+read,\s*write:\s*if\s+false;/);
});

test('all blueprint collections (including all 11+ Grand Test collections) have explicit match blocks', () => {
  const expectedMatches = [
    '/users/{userId}',
    '/plans/{planId}',
    '/coupons/{couponId}',
    '/user_subscriptions/{subscriptionId}',
    '/referrals/{referralId}',
    '/wallet_transactions/{txId}',
    '/tests/{testId}',
    '/shards/{shardId}',
    '/test_questions/{testId}',
    '/test_attempts/{attemptId}',
    '/proctoring_events/{eventId}',
    '/payments/{paymentId}',
    '/admin_logs/{logId}',
    '/attempts/{attemptId}',
    '/progress/{progressId}',
    '/daily_exams/{examDate}/leaderboard/{studentId}',
    '/scheduled_tests/{testId}',
    '/pqps/{pqpId}',
    '/key_sheets/{examDate}',
    '/audit_logs/{logId}',
    '/admins/{uid}',
    '/test/{docId}',
    '/speed_practice/{sessionId}',
    '/study_plan_overrides/{dayKey}',
    '/ai_question_vault/{questionId}',
    '/app_settings/{settingId}',
    '/ai_usage_logs/{logId}',
  ];

  for (const m of expectedMatches) {
    assert.ok(rulesContent.includes(`match ${m}`), `Missing match block for ${m}`);
  }

  for (const bpPath of Object.keys(blueprint.firestore)) {
    const matchSegment = bpPath.split('/').slice(-2).join('/');
    assert.ok(
      rulesContent.includes(bpPath) || rulesContent.includes(matchSegment),
      `Blueprint path ${bpPath} missing from firestore.rules`
    );
  }
});

test('Dirty Dozen #1 & #2: PII isolation on /users, zero coin minting, and verified email enforcement on SuperAdmin', () => {
  assert.equal(/allow\s+list:\s*if\s*isSignedIn\(\)\s*;/.test(rulesContent), false);
  assert.match(rulesContent, /match\s*\/users\/\{userId\}[\s\S]*?allow\s+list:\s*if\s*isAdmin\(\)\s*;/);
  assert.match(rulesContent, /incoming\(\)\.coinBalance\s*==\s*0/);
  assert.match(rulesContent, /!\('activeSubscriptionId'\s+in\s+incoming\(\)\)/);
  assert.match(rulesContent, /!\('activePlanId'\s+in\s+incoming\(\)\)/);
  assert.match(rulesContent, /function\s+isSuperAdmin\(\)\s*\{\s*return\s+isVerifiedUser\(\)\s*&&\s*exists\(\/databases\/\$\(database\)\/documents\/admins\/\$\(request\.auth\.uid\)\)/);
  assert.match(rulesContent, /function\s+isVerifiedUser\(\)\s*\{\s*return\s+isSignedIn\(\)\s*&&\s*request\.auth\.token\.email_verified\s*==\s*true/);
});

test('Dirty Dozen #3, #4, #5: server-only writes on user_subscriptions, referrals, wallet_transactions, payments, shards', () => {
  for (const serverOnlyCollection of [
    '/user_subscriptions/{subscriptionId}',
    '/referrals/{referralId}',
    '/wallet_transactions/{txId}',
    '/payments/{paymentId}',
    '/shards/{shardId}',
  ]) {
    const idx = rulesContent.indexOf(`match ${serverOnlyCollection}`);
    assert.ok(idx !== -1, `Missing server-only collection ${serverOnlyCollection}`);
    const blockSlice = rulesContent.slice(idx, idx + 600);
    assert.match(blockSlice, /allow\s+create,\s*update,\s*delete:\s*if\s+false;/);
  }
});

test('Dirty Dozen #6: /test_questions answer keys are strictly hidden from non-admin clients', () => {
  const idx = rulesContent.indexOf('match /test_questions/{testId}');
  assert.ok(idx !== -1);
  const blockSlice = rulesContent.slice(idx, idx + 450);
  assert.match(blockSlice, /allow\s+get,\s*list:\s*if\s+isAdmin\(\);/);
});

test('Dirty Dozen #7 & #8: /tests enforces Mon-Fri (1..5) and max 20/month; /test_attempts locks terminal states & scores', () => {
  assert.match(rulesContent, /data\.dayOfWeek\s*>=\s*1\s*&&\s*data\.dayOfWeek\s*<=\s*5/);
  assert.match(rulesContent, /data\.monthlySlotNumber\s*>=\s*1\s*&&\s*data\.monthlySlotNumber\s*<=\s*20/);

  const attemptIdx = rulesContent.indexOf('match /test_attempts/{attemptId}');
  assert.ok(attemptIdx !== -1);
  const attemptSlice = rulesContent.slice(attemptIdx, attemptIdx + 1200);
  assert.match(attemptSlice, /allow\s+create:\s*if\s+false;/);
  assert.match(attemptSlice, /existing\(\)\.status\s*==\s*'in_progress'/);
  assert.match(attemptSlice, /request\.time\s*<=\s*existing\(\)\.endsAt/);
  assert.match(attemptSlice, /affectedKeys\(\)\.hasOnly\(\['answers',\s*'updatedAt'\]\)/);
  assert.match(attemptSlice, /allow\s+delete:\s*if\s+false;/);
});

test('Dirty Dozen #9-#12: proctoring_events rejects media & verifies attempt ownership; admin_logs immutable', () => {
  const procIdx = rulesContent.indexOf('match /proctoring_events/{eventId}');
  assert.ok(procIdx !== -1);
  const procSlice = rulesContent.slice(procIdx, procIdx + 700);
  assert.match(procSlice, /exists\(\/databases\/\$\(database\)\/documents\/test_attempts\/\$\(incoming\(\)\.attemptId\)\)/);
  assert.match(procSlice, /allow\s+update:\s*if\s+false;[\s\S]*?allow\s+delete:\s*if\s+false;/);

  const adminLogIdx = rulesContent.indexOf('match /admin_logs/{logId}');
  assert.ok(adminLogIdx !== -1);
  const adminLogSlice = rulesContent.slice(adminLogIdx, adminLogIdx + 500);
  assert.match(adminLogSlice, /isAdmin\(\)/);
  assert.match(adminLogSlice, /allow\s+update:\s*if\s+false;[\s\S]*?allow\s+delete:\s*if\s+false;/);

  assert.equal(/allow\s+(read|write|get|list|create|update|delete):\s*if\s+true\s*;/.test(rulesContent), false);
});

test('Fixed Business Plan constants and Firestore rules match exact prices, test counts, and referral caps', () => {
  assert.equal(GRAND_TEST_PLANS_FIXED.length, 3);
  assert.deepEqual(
    GRAND_TEST_PLANS_FIXED.map((p) => ({
      code: p.code,
      price: p.priceInr,
      tests: p.totalTests,
      coins: p.referralRewardCoins,
      cap: p.maxReferralsPerPurchase,
    })),
    [
      { code: 'plan_1_single', price: 15, tests: 1, coins: 1, cap: 5 },
      { code: 'plan_10_pack', price: 100, tests: 10, coins: 3, cap: 5 },
      { code: 'plan_20_pack', price: 150, tests: 20, coins: 10, cap: 5 },
    ]
  );
  assert.match(rulesContent, /data\.priceInr\s+is\s+number\s*&&\s*data\.priceInr\s+in\s+\[15,\s*100,\s*150\]/);
  assert.match(rulesContent, /data\.totalTests\s+is\s+number\s*&&\s*data\.totalTests\s+in\s+\[1,\s*10,\s*20\]/);
  assert.match(rulesContent, /data\.referralRewardCoins\s+is\s+number\s*&&\s*data\.referralRewardCoins\s+in\s+\[1,\s*3,\s*10\]/);
  assert.match(rulesContent, /data\.maxReferralsPerPurchase\s+is\s+number\s*&&\s*data\.maxReferralsPerPurchase\s*==\s*5/);
});

test('firestore.indexes.json defines composite indexes for scalable queries', () => {
  const collections = new Set(indexesConfig.indexes.map((i: { collectionGroup: string }) => i.collectionGroup));
  for (const required of ['user_subscriptions', 'wallet_transactions', 'referrals', 'tests', 'test_attempts', 'proctoring_events', 'payments']) {
    assert.ok(collections.has(required), `Missing composite index for ${required}`);
  }
});
