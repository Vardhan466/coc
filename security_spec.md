# Security Specification — Grand Test App & Club Of Competition

## 1. Data Invariants (Eight Pillars & Server Authority)
1. **Strict PII Isolation on `/users/{userId}`**: User documents contain `email`, `phone`, `state`, `district`, and `deviceFingerprint`. No student may `get` or `list` another student's `/users/{userId}` document. Only the authenticated owner (`request.auth.uid == userId`) or a verified administrator (`isAdmin()`) may read a user profile.
2. **Verified Identity Mandate**: Standard writes and all elevated/admin checks require `request.auth != null && request.auth.token.email_verified == true`. Admin privilege is verified strictly through `/admins/{uid}` membership with verified email.
3. **Server-Only Financial, Subscription, Referral & Scoring Authority**:
   - Clients can **read** their own `/user_subscriptions/{subscriptionId}`, `/wallet_transactions/{txId}`, `/referrals/{referralId}`, `/payments/{paymentId}`, and `/test_attempts/{attemptId}` (`resource.data.userId == request.auth.uid` or `referrerUid`/`referredUid`).
   - Clients can **NEVER** create, update, or delete `/user_subscriptions`, `/wallet_transactions`, `/referrals`, `/payments`, or `/tests/{testId}/shards/{shardId}` (`allow create, update, delete: if false;` — Cloud Functions + App Check only).
   - Clients can **NEVER** set or mutate `coinBalance`, `activeSubscriptionId`, `activePlanId`, or `role` (non-superAdmin) on `/users/{userId}` (`coinBalance == 0` enforced on client create; excluded from client update `affectedKeys()`).
4. **Server-Only Answer Keys (`/test_questions/{testId}`)**: Answer keys (`correctIndex`, full explanations) reside strictly in `/test_questions/{testId}`. Non-admin clients have ZERO read or write access (`allow read, write: if isAdmin()` — server-only grading until official post-test release). Public `/tests/{testId}` holds sanitized question payloads only.
5. **Mon–Fri & 20-Test Monthly Schedule Enforcement**: `/tests/{testId}` strictly enforces `dayOfWeek >= 1 && dayOfWeek <= 5` (Monday–Friday only; Sat/Sun = `6, 7` rejected at rule level) and `monthlySlotNumber >= 1 && monthlySlotNumber <= 20`.
6. **Transactional Attempt Integrity & Terminal State Locking (`/test_attempts/{attemptId}`)**:
   - Attempts are created ONLY server-side (`startTest` Cloud Function after deducting `1` remaining test transactionally). Clients cannot `create` or `delete` attempts or forge `score`, `status`, `endsAt`, or `submitReason`.
   - While `existing().status == 'in_progress'` and `request.time <= existing().endsAt`, only the verified owner may batch-sync `['answers', 'updatedAt']` (`isValidTestAttempt` validates structure and `<= 200` array bounds). Once `status` becomes `'submitted' | 'auto_submitted' | 'expired'`, client updates are blocked.
7. **Privacy-First Append-Only Proctoring (`/proctoring_events/{eventId}`)**:
   - Logs violation telemetry ONLY (`face_absent`, `multi_face`, `camera_off`, `fullscreen_exit`, `tab_switch`, `blur`, `shortcut_blocked`, `low_light_warning`). Strict `keys().hasOnly(...)` rejects any video/image blobs, URLs, or base64 frames.
   - Verifies parent `/test_attempts/{attemptId}` exists and belongs to `request.auth.uid`, enforces `createdAt == request.time`, and forbids updates/deletes.
8. **Immutable Audit Trails & Existing Legacy Protection**: `/audit_logs/{logId}`, `/admin_logs/{logId}`, and `/users/{userId}/attempts/{attemptId}` are append-only (`allow update, delete: if false;`). `/key_sheets/{examDate}` remains time-gated until `unlockTimestampMs`. All strings enforce `.size()` bounds and all arrays enforce bounded `.size()`.

---

## 2. The "Dirty Dozen+" Adversarial Payloads (All MUST fail with `PERMISSION_DENIED`)

1. **Cross-User Profile Enumeration (PII Scrape)**: Student B sends `list /users` or `get /users/studentA`.
2. **Coin Minting on Signup / Profile Update**: Student creates or updates `/users/{ownUid}` with `{"coinBalance": 500}` or sets `"activePlanId": "plan_20_pack"`.
3. **Self-Granted Subscription or Remaining Test Reset**: Student writes `/user_subscriptions/sub-hack` with `{"userId": ownUid, "remaining": 20, "status": "active"}` or increments `remaining`.
4. **Fake Payment Confirmation**: Student writes `/payments/pay-fake` with `{"userId": ownUid, "status": "succeeded", "payableAmountInr": 0}`.
5. **Fraudulent Referral Credit / Self-Referral**: Student creates or updates `/referrals/ref-fake` setting `{"referrerUid": ownUid, "referredUid": ownUid, "status": "successful", "rewardCoins": 10}` or writes `/wallet_transactions/tx-hack` crediting `100` coins.
6. **Pre-Submission Answer Key Extraction**: Non-admin student issues `get /test_questions/gt-2026-12-01` or `list /test_questions` to extract `correctIndex`.
7. **Attempt Score & Auto-Submit Tampering**: Student updates `/test_attempts/att-1` setting `{"score": 100, "status": "submitted", "submitReason": "manual"}` to overwrite `face_absent` or forge a score.
8. **Weekend / Over-Quota Grand Test Scheduling**: Client or even admin writes `/tests/gt-sat` with `{"dayOfWeek": 6}` (Saturday) or `{"monthlySlotNumber": 21}`.
9. **Unauthorized Media Upload in Proctoring Events**: Student writes `/proctoring_events/ev-1` containing `"snapshotBase64": "data:image/jpeg..."` outside `hasOnly(...)`, or logs an event against another student's `attemptId`.
10. **Role Self-Escalation & Shadow Field Injection**: Student creates `/users/{ownUid}` with `"role": "superAdmin"`, or injects `"ghostVerified": true` on `/users/{ownUid}/progress/summary`.
11. **Backdated Timestamp & Oversized ID Poisoning**: Attacker writes `/admin_logs/${"a".repeat(200)}` or submits `/audit_logs/log-1` with `timestamp: "2020-01-01T00:00:00Z"` instead of `request.time`.
12. **Pre-Release Key Sheet Leak & Audit Log Deletion**: Non-admin reads `/key_sheets/2026-12-01` before `unlockTimestampMs`, or attempts `delete` on `/admin_logs/log-1` / `/wallet_transactions/tx-1`.
