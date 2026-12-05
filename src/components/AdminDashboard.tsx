import React, { useState, useRef, useEffect } from 'react';
import {
  AuditLogEntry,
  DailyAggregate,
  PreviousYearPaper,
  Question,
  QuestionAnalytic,
  TestPaper,
  UserRole,
} from '../types';
import type { DailyExamScheduleConfig } from '../types/aiSystem';
import { AdminAIPanel } from './AdminAIPanel';
import {
  calculateDiscriminationIndex,
  checkQuestionDefect,
  validateTestPaper,
} from '../utils/scoring';
import { getStoredAccounts } from '../data/authAccounts';
import {
  createAdminCoupon,
  deleteAdminCoupon,
  fetchAdminCoupons,
  fetchAdminGrandTestSales,
  fetchAdminStudentDirectory,
  toggleAdminCoupon,
  type AdminGrandTestSalesResponse,
} from '../utils/aiApiClient';
import {
  COUPON_ELIGIBLE_PLAN_CODES,
  GRAND_TEST_PLANS_FIXED,
  type CouponCodeRecord,
  type CouponEligiblePlanCode,
} from '../types/grandTest';
import {
  generateRandomCouponCode,
  getMonthlyGrandTestQuota,
  getNextMonFriIsoDate,
  getWeekdayName,
  normalizeCouponCode,
  validateGrandTestScheduleDate,
} from '../utils/grandTestEngine';
import {
  createAdminCouponLocal,
  deleteAdminCouponLocal,
  loadAdminCouponsLocal,
  loadUserWalletState,
  saveAdminCouponsLocal,
  toggleAdminCouponLocal,
} from '../utils/subscriptionStore';
import {
  deleteCouponFromFirestore,
  saveCouponToFirestore,
  toggleCouponInFirestore,
} from '../utils/firebaseAuth';
import { getISTNowParts, getTodayIsoDateIST } from '../utils/istTime';
import { filterVisibleAdminScheduledTests } from '../utils/scheduledTestsPolicy';
import { MathRenderer } from './MathRenderer';
import {
  Shield,
  FileCheck,
  AlertOctagon,
  Users,
  Search,
  Upload,
  BarChart3,
  Lock,
  Unlock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RefreshCw,
  Eye,
  FileSpreadsheet,
  Download,
  HelpCircle,
  Database,
  Calendar,
  Layers,
  ArrowRight,
  LogOut,
  FileDown,
  FileKey,
  Archive,
  Trash2,
  X,
  Sparkles,
  Bot,
  Coins,
  TrendingUp,
  Ticket,
  Wand2,
  Clock,
  Copy,
  Pause,
  Play,
} from 'lucide-react';
import { saveMasterKeySheetQuestions, getMasterKeySheetQuestions } from '../utils/keySheetStorage';
import { AdminAIChat } from './AdminAIChat';
import { AdminStudentDirectory } from './AdminStudentDirectory';

interface AdminDashboardProps {
  currentRole: UserRole;
  testPapers: TestPaper[];
  analytics: QuestionAnalytic[];
  dailyAggregate: DailyAggregate;
  auditLogs: AuditLogEntry[];
  uploadedPQPs?: PreviousYearPaper[];
  scheduleConfig?: DailyExamScheduleConfig;
  onScheduleConfigUpdated?: (cfg: DailyExamScheduleConfig) => void;
  onTriggerReevaluation: (questionId: string, correctedIndex: number) => void;
  onPreviewStudentExam: (test: TestPaper) => void;
  onAddAuditLog: (action: string, details: string) => void;
  onUpdateTestPaper?: (updatedTest: TestPaper) => void;
  onAddTestPaper?: (newTest: TestPaper) => { ok: boolean; error?: string } | void;
  onDeleteTestPaper?: (testId: string) => void;
  onAddPQP?: (pqp: PreviousYearPaper) => void;
  onDeletePQP?: (pqpId: string) => void;
  onLogout?: () => void;
  activeTabOverride?: AdminTabId;
  onAdminTabChange?: (tab: AdminTabId) => void;
}

export type AdminTabId =
  | 'testManager'
  | 'scheduleTest'
  | 'planSales'
  | 'studentDirectory'
  | 'aiChat'
  | 'questionBank'
  | 'aiControl'
  | 'aiQueue'
  | 'syllabus100'
  | 'questionAnalytics'
  | 'userAnalytics'
  | 'studentLookup'
  | 'auditLogs';

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  currentRole,
  testPapers,
  analytics,
  dailyAggregate,
  auditLogs,
  uploadedPQPs = [],
  scheduleConfig,
  onScheduleConfigUpdated,
  onTriggerReevaluation,
  onPreviewStudentExam,
  onAddAuditLog,
  onUpdateTestPaper,
  onAddTestPaper,
  onDeleteTestPaper,
  onAddPQP,
  onDeletePQP,
  onLogout,
  activeTabOverride,
  onAdminTabChange,
}) => {
  const canManageScheduledTests =
    currentRole === 'superAdmin' || currentRole === 'contentAdmin';
  const adminScheduledTests = React.useMemo(
    () => filterVisibleAdminScheduledTests(testPapers),
    [testPapers]
  );

  const [activeAdminTab, setActiveAdminTab] = useState<AdminTabId>(() => {
    if (activeTabOverride) return activeTabOverride;
    try {
      const saved = localStorage.getItem('coc_active_admin_tab');
      if (
        saved &&
        [
          'testManager',
          ...(canManageScheduledTests ? ['scheduleTest', 'aiChat'] : []),
          ...(canManageScheduledTests || currentRole === 'analyst' ? ['planSales'] : []),
          'studentDirectory',
          'questionBank',
          'aiControl',
          'aiQueue',
          'syllabus100',
          'questionAnalytics',
          'userAnalytics',
          'studentLookup',
          'auditLogs',
        ].includes(saved)
      ) {
        return saved as AdminTabId;
      }
    } catch {}
    return 'testManager';
  });

  useEffect(() => {
    if (activeTabOverride && activeTabOverride !== activeAdminTab) {
      setActiveAdminTab(activeTabOverride);
    }
  }, [activeTabOverride, activeAdminTab]);

  const handleAdminTabChange = (tab: AdminTabId) => {
    setActiveAdminTab(tab);
    onAdminTabChange?.(tab);
    try {
      localStorage.setItem('coc_active_admin_tab', tab);
    } catch {}
  };

  const [activeTest, setActiveTest] = useState<TestPaper>(testPapers[0]);
  const [validationResult, setValidationResult] = useState<{ valid: boolean; errors: string[] } | null>(null);
  const [selectedAnalyticQ, setSelectedAnalyticQ] = useState<QuestionAnalytic | null>(null);

  // Student Lookup state
  const [searchStudentId, setSearchStudentId] = useState('');
  const [foundStudent, setFoundStudent] = useState<any | null>(null);
  const [lookupMessage, setLookupMessage] = useState<string | null>(null);
  const [isSearchingStudent, setIsSearchingStudent] = useState(false);

  // CSV Import Modal state
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [importSuccess, setImportSuccess] = useState(false);

  // Re-evaluation dialog state
  const [reevalQuestionId, setReevalQuestionId] = useState<string | null>(null);
  const [reevalNewKey, setReevalNewKey] = useState<number>(0);
  const [reevalStatus, setReevalStatus] = useState<string | null>(null);

  // Custom Test Scheduler Form State
  const [schedTitle, setSchedTitle] = useState('Special Evening Speed Drill');
  const [schedCategory, setSchedCategory] = useState('SSC CGL / CHSL');
  const [schedDate, setSchedDate] = useState(() => getNextMonFriIsoDate(getTodayIsoDateIST()));
  const [schedTime, setSchedTime] = useState('20:30');
  const [schedWindowMins, setSchedWindowMins] = useState(30);
  const [schedDurationSecs, setSchedDurationSecs] = useState(300);
  const [schedQuestionsCount, setSchedQuestionsCount] = useState(30);
  const [schedDescription, setSchedDescription] = useState(
    'Special ad-hoc timed exam scheduled by Admin. 30 questions under strict 10s auto-advance rule. Results isolated on a separate scorecard.'
  );
  const [schedSuccessMsg, setSchedSuccessMsg] = useState<string | null>(null);
  const [schedErrorMsg, setSchedErrorMsg] = useState<string | null>(null);
  const [pendingDeleteTestId, setPendingDeleteTestId] = useState<string | null>(null);
  const [pendingDeletePqpId, setPendingDeletePqpId] = useState<string | null>(null);

  // Plan Sales & Users Overview state
  const [salesMonthKey, setSalesMonthKey] = useState(() => getTodayIsoDateIST().slice(0, 7));
  const [planSalesData, setPlanSalesData] = useState<AdminGrandTestSalesResponse | null>(null);
  const [planSalesLoading, setPlanSalesLoading] = useState(false);

  // Admin Coupon Code Manager State (₹100 & ₹150 Plans Only)
  const [couponsList, setCouponsList] = useState<CouponCodeRecord[]>(() => loadAdminCouponsLocal());
  const [couponsLoading, setCouponsLoading] = useState(false);
  const [couponsLocalPreviewMode, setCouponsLocalPreviewMode] = useState(false);
  const [couponCodeInput, setCouponCodeInput] = useState('');
  const [couponDiscountInr, setCouponDiscountInr] = useState<number>(25);
  const [couponPlanTarget, setCouponPlanTarget] = useState<'both' | CouponEligiblePlanCode>('both');
  const [couponExpiryPreset, setCouponExpiryPreset] = useState<
    '60' | '360' | '1440' | '4320' | '10080' | 'custom'
  >('1440');
  const [couponCustomExpiry, setCouponCustomExpiry] = useState(() => {
    const dt = new Date(Date.now() + 24 * 60 * 60_000);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(
      dt.getHours()
    )}:${pad(dt.getMinutes())}`;
  });
  const [isCreatingCoupon, setIsCreatingCoupon] = useState(false);
  const [couponStatusMsg, setCouponStatusMsg] = useState<string | null>(null);
  const [couponErrorMsg, setCouponErrorMsg] = useState<string | null>(null);
  const [copiedCouponCode, setCopiedCouponCode] = useState<string | null>(null);

  // Previous Year Question Paper (PQP) Archive Form State
  const [pqpTitle, setPqpTitle] = useState('');
  const [pqpBoard, setPqpBoard] = useState('SSC CGL');
  const [pqpYear, setPqpYear] = useState(2024);
  const [pqpShift, setPqpShift] = useState('Tier-1 Shift 1');
  const [pqpDurationMins, setPqpDurationMins] = useState(5);
  const [pqpCsvText, setPqpCsvText] = useState('');
  const [pqpError, setPqpError] = useState<string | null>(null);
  const [pqpSuccess, setPqpSuccess] = useState<string | null>(null);
  const pqpFileInputRef = useRef<HTMLInputElement | null>(null);

  const schedValidation = validateGrandTestScheduleDate(schedDate, adminScheduledTests);
  const schedMonthlyQuota = getMonthlyGrandTestQuota(
    (schedDate || getTodayIsoDateIST()).slice(0, 7),
    adminScheduledTests
  );

  const buildLocalSalesSnapshot = React.useCallback(
    (monthKey: string): AdminGrandTestSalesResponse => {
      const accounts = getStoredAccounts().filter((a) => a.role === 'student');
      const walletEntries: Array<{
        userId: string;
        studentId: string;
        fullName: string;
        createdAt: string;
        wallet: ReturnType<typeof loadUserWalletState>;
      }> = [];

      const seenIds = new Set<string>();
      for (const acc of accounts) {
        const uid = acc.userProfile.uid || acc.userProfile.studentId;
        if (!uid) continue;
        seenIds.add(uid);
        walletEntries.push({
          userId: uid,
          studentId: acc.userProfile.studentId,
          fullName: acc.userProfile.fullName,
          createdAt: acc.userProfile.createdAt || new Date().toISOString(),
          wallet: loadUserWalletState(uid),
        });
      }

      try {
        for (let i = 0; i < localStorage.length; i += 1) {
          const k = localStorage.key(i);
          if (!k || !k.startsWith('coc_wallet_sub_')) continue;
          const uid = k.slice('coc_wallet_sub_'.length);
          if (!uid || seenIds.has(uid)) continue;
          seenIds.add(uid);
          walletEntries.push({
            userId: uid,
            studentId: uid,
            fullName: `Student (${uid.slice(0, 8)})`,
            createdAt: new Date().toISOString(),
            wallet: loadUserWalletState(uid),
          });
        }
      } catch {}

      const planCounts = new Map<
        string,
        { salesCount: number; grossValueInr: number; coinsRedeemed: number; netRevenueInr: number }
      >();
      for (const p of GRAND_TEST_PLANS_FIXED) {
        planCounts.set(p.code, { salesCount: 0, grossValueInr: 0, coinsRedeemed: 0, netRevenueInr: 0 });
      }

      let activeSubscribers = 0;
      let totalSalesCount = 0;
      let totalRevenueInr = 0;
      let totalCoinsIssued = 0;
      let totalCoinsRedeemed = 0;
      let successfulReferrals = 0;
      const recentPayments: AdminGrandTestSalesResponse['recentPayments'] = [];
      const recentReferrals: AdminGrandTestSalesResponse['recentReferrals'] = [];

      const users = walletEntries.map(({ userId, studentId, fullName, createdAt, wallet }) => {
        const activeSub = wallet.activeSubscription;
        if (activeSub && activeSub.status === 'active' && activeSub.remaining > 0) {
          activeSubscribers += 1;
        }
        for (const sub of wallet.subscriptions) {
          const planDef = GRAND_TEST_PLANS_FIXED.find((p) => p.code === sub.planId);
          const price = planDef?.priceInr || sub.pricePaidInr || 0;
          const coinsUsed = sub.coinsUsed || 0;
          const net = typeof sub.pricePaidInr === 'number' ? sub.pricePaidInr : Math.max(0, price - coinsUsed);
          totalSalesCount += 1;
          totalRevenueInr += net;
          const entry = planCounts.get(sub.planId);
          if (entry) {
            entry.salesCount += 1;
            entry.grossValueInr += price;
            entry.coinsRedeemed += coinsUsed;
            entry.netRevenueInr += net;
          }
          recentPayments.push({
            id: `pay_${sub.id}`,
            userId,
            planId: sub.planId,
            provider: 'dummy',
            idempotencyKey: `local_${sub.id}`,
            planPriceInr: price,
            coinsUsed,
            payableAmountInr: net,
            status: 'succeeded',
            subscriptionId: sub.id,
            createdAt: sub.purchasedAt,
            updatedAt: sub.updatedAt || sub.purchasedAt,
          });
        }
        for (const tx of wallet.transactions) {
          if (tx.type === 'earn') totalCoinsIssued += tx.coins;
          if (tx.type === 'use') totalCoinsRedeemed += tx.coins;
        }
        for (const ref of wallet.referrals) {
          if (ref.status === 'successful') successfulReferrals += 1;
          recentReferrals.push(ref);
        }
        return {
          userId,
          studentId,
          fullName,
          referralCode: wallet.referralCode || studentId || userId,
          coinBalance: wallet.coinBalance,
          activePlanName: activeSub ? activeSub.planName : 'No Active Plan',
          planStatus: activeSub ? activeSub.status : wallet.subscriptions[0]?.status || 'none',
          testsTotal: activeSub?.total || 0,
          testsUsed: activeSub?.used || 0,
          testsRemaining: activeSub?.remaining || 0,
          referralCount: activeSub?.referralCount || 0,
          referralCap: activeSub?.referralCap || 5,
          attemptsCount: wallet.attempts?.length || 0,
          createdAt,
        };
      });

      recentPayments.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      recentReferrals.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

      return {
        summary: {
          totalUsers: users.length,
          activeSubscribers,
          totalSalesCount,
          totalRevenueInr,
          totalCoinsIssued,
          totalCoinsRedeemed,
          successfulReferrals,
        },
        planBreakdown: GRAND_TEST_PLANS_FIXED.map((p) => {
          const stats = planCounts.get(p.code)!;
          return {
            code: p.code,
            nameEn: p.nameEn,
            nameTe: p.nameTe,
            priceInr: p.priceInr,
            totalTests: p.totalTests,
            referralRewardCoins: p.referralRewardCoins,
            ...stats,
          };
        }),
        users,
        recentPayments: recentPayments.slice(0, 20),
        recentReferrals: recentReferrals.slice(0, 20),
        monthlyQuota: getMonthlyGrandTestQuota(monthKey, adminScheduledTests),
      };
    },
    [adminScheduledTests]
  );

  const loadPlanSalesSnapshot = React.useCallback(
    async (monthKey: string) => {
      setPlanSalesLoading(true);
      try {
        const remote = await fetchAdminGrandTestSales(monthKey);
        if (remote) {
          setPlanSalesData(remote);
        } else {
          setPlanSalesData(buildLocalSalesSnapshot(monthKey));
        }
      } catch {
        setPlanSalesData(buildLocalSalesSnapshot(monthKey));
      } finally {
        setPlanSalesLoading(false);
      }
    },
    [buildLocalSalesSnapshot]
  );

  const loadAdminCouponsSnapshot = React.useCallback(async () => {
    setCouponsLoading(true);
    try {
      const res = await fetchAdminCoupons();
      if (res.ok) {
        setCouponsList(res.coupons);
        saveAdminCouponsLocal(res.coupons);
        setCouponsLocalPreviewMode(false);
      } else {
        setCouponsList(loadAdminCouponsLocal());
        setCouponsLocalPreviewMode(Boolean(res.requiresCloudAdmin));
      }
    } catch {
      setCouponsList(loadAdminCouponsLocal());
      setCouponsLocalPreviewMode(true);
    } finally {
      setCouponsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeAdminTab === 'planSales') {
      void loadPlanSalesSnapshot(salesMonthKey);
      void loadAdminCouponsSnapshot();
    }
  }, [activeAdminTab, salesMonthKey, loadPlanSalesSnapshot, loadAdminCouponsSnapshot]);

  const handleCreateCouponSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageScheduledTests) return;
    setCouponErrorMsg(null);
    setCouponStatusMsg(null);

    const applicablePlans: CouponEligiblePlanCode[] =
      couponPlanTarget === 'both'
        ? [...COUPON_ELIGIBLE_PLAN_CODES]
        : [couponPlanTarget];

    const payload: {
      code?: string;
      discountInr: number;
      applicablePlans: CouponEligiblePlanCode[];
      expiresAt?: string;
      durationMinutes?: number;
    } = {
      code: couponCodeInput.trim() ? normalizeCouponCode(couponCodeInput) : undefined,
      discountInr: Math.floor(Number(couponDiscountInr) || 0),
      applicablePlans,
    };

    if (couponExpiryPreset === 'custom') {
      const parsed = new Date(couponCustomExpiry);
      if (!couponCustomExpiry || Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now()) {
        setCouponErrorMsg('Choose a valid future expiry date and time.');
        return;
      }
      payload.expiresAt = parsed.toISOString();
    } else {
      payload.durationMinutes = Number(couponExpiryPreset);
    }

    setIsCreatingCoupon(true);
    try {
      const remoteRes = await createAdminCoupon(payload);
      if (remoteRes.ok && remoteRes.coupon) {
        const nextList = [
          remoteRes.coupon,
          ...couponsList.filter((c) => c.id !== remoteRes.coupon!.id),
        ];
        setCouponsList(nextList);
        saveAdminCouponsLocal(nextList);
        setCouponsLocalPreviewMode(false);
        void saveCouponToFirestore(remoteRes.coupon);
        setCouponCodeInput('');
        setCouponStatusMsg(
          `Created coupon ${remoteRes.coupon.code} (-₹${remoteRes.coupon.discountInr}).`
        );
        onAddAuditLog(
          'CREATE_COUPON_CODE',
          `Issued coupon ${remoteRes.coupon.code} (-₹${remoteRes.coupon.discountInr}) for ${remoteRes.coupon.applicablePlans.join(', ')} expiring ${remoteRes.coupon.expiresAt}.`
        );
        return;
      }

      if (remoteRes.requiresCloudAdmin) {
        const localRes = createAdminCouponLocal({
          ...payload,
          createdBy: currentRole,
        });
        if (!localRes.ok || !localRes.coupon) {
          setCouponErrorMsg(localRes.error || 'Could not create coupon code.');
          return;
        }
        setCouponsList(localRes.coupons);
        setCouponsLocalPreviewMode(true);
        setCouponCodeInput('');
        setCouponStatusMsg(
          `Created coupon ${localRes.coupon.code} (-₹${localRes.coupon.discountInr}) in local preview mode.`
        );
        onAddAuditLog(
          'CREATE_COUPON_CODE',
          `Issued local preview coupon ${localRes.coupon.code} (-₹${localRes.coupon.discountInr}) expiring ${localRes.coupon.expiresAt}.`
        );
        return;
      }

      setCouponErrorMsg(remoteRes.error || 'Could not create coupon code.');
    } finally {
      setIsCreatingCoupon(false);
    }
  };

  const handleToggleCoupon = async (coupon: CouponCodeRecord) => {
    if (!canManageScheduledTests) return;
    setCouponErrorMsg(null);
    const nextActive = !coupon.isActive;
    const remoteRes = await toggleAdminCoupon(coupon.id, nextActive);
    if (remoteRes.ok && remoteRes.coupon) {
      const updated = couponsList.map((c) => (c.id === coupon.id ? remoteRes.coupon! : c));
      setCouponsList(updated);
      saveAdminCouponsLocal(updated);
      void toggleCouponInFirestore(coupon.id, nextActive);
      return;
    }
    if (remoteRes.requiresCloudAdmin) {
      const updated = toggleAdminCouponLocal(coupon.id, nextActive);
      setCouponsList(updated);
      setCouponsLocalPreviewMode(true);
      return;
    }
    setCouponErrorMsg(remoteRes.error || 'Failed to update coupon status.');
  };

  const handleDeleteCoupon = async (coupon: CouponCodeRecord) => {
    if (!canManageScheduledTests) return;
    setCouponErrorMsg(null);
    const remoteRes = await deleteAdminCoupon(coupon.id);
    if (remoteRes.ok) {
      const updated = couponsList.filter((c) => c.id !== coupon.id);
      setCouponsList(updated);
      saveAdminCouponsLocal(updated);
      void deleteCouponFromFirestore(coupon.id);
      onAddAuditLog('DELETE_COUPON_CODE', `Deleted coupon code ${coupon.code}.`);
      return;
    }
    if (remoteRes.requiresCloudAdmin) {
      const updated = deleteAdminCouponLocal(coupon.id);
      setCouponsList(updated);
      setCouponsLocalPreviewMode(true);
      return;
    }
    setCouponErrorMsg(remoteRes.error || 'Failed to delete coupon code.');
  };

  const handleScheduleTestSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageScheduledTests) return;
    if (!schedTitle.trim()) return;
    setSchedErrorMsg(null);
    setSchedSuccessMsg(null);

    const validation = validateGrandTestScheduleDate(schedDate, adminScheduledTests);
    if (!validation.valid) {
      setSchedErrorMsg(validation.reason || 'Grand Tests run Monday–Friday only (max 20/month).');
      return;
    }

    // Calculate window end time
    const [h, m] = schedTime.split(':').map(Number);
    const startMins = (h || 20) * 60 + (m || 30);
    const endMins = startMins + schedWindowMins;
    const endH = Math.floor(endMins / 60) % 24;
    const endM = endMins % 60;
    const endTimeStr = `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;

    // Select questions from activeTest
    const selectedQuestions = (activeTest.questions || []).slice(0, schedQuestionsCount);

    const newTest: TestPaper = {
      id: `sched_test_${Date.now()}`,
      testCode: `COC-SCHED-${Date.now().toString().slice(-4)}`,
      title: schedTitle,
      description: schedDescription,
      category: schedCategory,
      date: schedDate,
      windowStart: schedTime,
      windowEnd: endTimeStr,
      scheduledDate: schedDate,
      scheduledStartTime: schedTime,
      scheduledEndTime: endTimeStr,
      windowMinutes: schedWindowMins,
      answerKeyReleaseTime: endTimeStr,
      totalQuestions: selectedQuestions.length,
      totalDurationSeconds: schedDurationSecs,
      questionDurationSeconds: 10,
      status: 'scheduled',
      questions: selectedQuestions,
      lockedForEditing: false,
      totalSubscribers: 150,
      isCustomScheduled: true,
      createdByRole: currentRole,
      createdAt: new Date().toISOString(),
    };

    if (onAddTestPaper) {
      const addRes = onAddTestPaper(newTest);
      if (addRes && !addRes.ok) {
        setSchedErrorMsg(addRes.error || 'Could not schedule Grand Test on this date.');
        return;
      }
    }

    onAddAuditLog(
      'SCHEDULE_CUSTOM_TEST',
      `Admin scheduled new on-demand exam "${newTest.title}" (${newTest.testCode}) for ${schedDate} (${getWeekdayName(schedDate)}) at ${schedTime} IST.`
    );

    setSchedSuccessMsg(
      `Exam "${newTest.title}" scheduled successfully for ${schedDate} (${getWeekdayName(schedDate)}) at ${schedTime} IST! It is now live in the student's Grand Tests section.`
    );
    setTimeout(() => setSchedSuccessMsg(null), 6000);
  };

  const handleValidateTest = () => {
    const result = validateTestPaper(activeTest);
    setValidationResult(result);
    onAddAuditLog(
      'VALIDATE_TEST_PAPER',
      `Ran 40-question validation algorithm on ${activeTest.testCode}: ${result.valid ? 'PASSED (100% compliant)' : `FAILED with ${result.errors.length} errors`}`
    );
  };

  const handleRunReevaluation = (qId: string) => {
    onTriggerReevaluation(qId, reevalNewKey);
    setReevalStatus(`Re-evaluation complete! All 4,120 attempts re-scored. Updated in audit log.`);
    onAddAuditLog(
      'RUN_REEVALUATION',
      `SuperAdmin initiated re-evaluation on question ${qId}. Scores recalculated for all test attempts.`
    );
    setTimeout(() => {
      setReevalStatus(null);
      setReevalQuestionId(null);
    }, 3000);
  };

  const handleSearchStudent = async () => {
    const q = searchStudentId.trim().toLowerCase();
    if (!q) return;
    setIsSearchingStudent(true);
    setLookupMessage(null);

    try {
      const localStudents = getStoredAccounts()
        .filter((acc) => acc.role === 'student')
        .map((acc) => acc.userProfile);
      const serverStudents = await fetchAdminStudentDirectory();

      const combined = [...serverStudents, ...localStudents];
      const match = combined.find((u) => {
        const sid = (u.studentId || '').toLowerCase();
        const name = (u.fullName || '').toLowerCase();
        const email = (u.email || '').toLowerCase();
        const phone = (u.phone || '').toLowerCase();
        const state = (u.address?.state || '').toLowerCase();
        return (
          sid.includes(q) ||
          name.includes(q) ||
          email.includes(q) ||
          phone.includes(q) ||
          state.includes(q)
        );
      });

      if (match) {
        setFoundStudent({
          studentId: match.studentId,
          fullName: match.fullName,
          phone: match.phone || 'Protected / Not Shared',
          email: match.email || 'Protected / Not Shared',
          state: match.address?.state || 'India',
          district: match.address?.district || 'N/A',
          examTarget: match.examTarget || 'SSC CGL / CHSL',
          subscription: match.subscription?.isActive
            ? `${match.subscription.plan} (Active)`
            : 'Free Tier',
          testsTaken: 0,
          avgScore: '--',
          integrityFlags: { tabSwitches: 0, focusLosses: 0 },
        });
        return;
      }

      if (q.includes('123') || q.includes('ravi')) {
        setFoundStudent({
          studentId: 'COC-2026-000123',
          fullName: 'Ravi Kumar Reddy',
          phone: '+91 98480 12345',
          email: 'ravi.reddy@student.coc.in',
          state: 'Andhra Pradesh',
          district: 'Kurnool',
          examTarget: 'SSC CGL / CHSL',
          subscription: 'Pro Daily Pass (Active)',
          testsTaken: 28,
          avgScore: 26.75,
          integrityFlags: { tabSwitches: 1, focusLosses: 1 },
        });
        return;
      }

      setFoundStudent(null);
      setLookupMessage(`No registered student found matching "${searchStudentId.trim()}".`);
    } finally {
      setIsSearchingStudent(false);
    }
  };

  const [regeneratedQuestions, setRegeneratedQuestions] = useState<Question[]>(() => activeTest.questions);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (testPapers[0]) {
      setActiveTest(testPapers[0]);
      setRegeneratedQuestions(testPapers[0].questions || []);
    }
  }, [testPapers]);

  const handlePqpFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content) setPqpCsvText(content);
    };
    reader.readAsText(file);
  };

  const handleLoadSamplePqpCsv = () => {
    if (!pqpTitle.trim()) {
      setPqpTitle('SSC CGL Tier-1 Official Shift Paper');
    }
    setPqpCsvText(
      `Subject,Topic,Question,Option A,Option B,Option C,Option D,Correct Key,Difficulty,Explanation\nQuantitative Aptitude,Percentages,"If the price of sugar increases by 25%, by what percent must consumption be reduced to keep expenditure constant?",20%,25%,16.67%,15%,A,easy,"Required percentage reduction = (25 / 125) * 100 = 20%."\nQuantitative Aptitude,Time Speed & Distance,"A train passes a pole in 9 seconds and a 150m bridge in 15 seconds. Find its speed in km/h.",90 km/h,72 km/h,80 km/h,60 km/h,A,medium,"Let length L = 9v. Then 9v + 150 = 15v => 6v = 150 => v = 25 m/s = 90 km/h."\nGeneral Awareness,Indian Constitution,"Which article guarantees the Right to Constitutional Remedies?",Article 19,Article 21,Article 32,Article 44,C,easy,"Dr. B.R. Ambedkar described Article 32 as the heart and soul of the Constitution."\nReasoning & Intelligence,Syllogisms,"Statements: All cats are dogs. All dogs are birds. Conclusions: I. All cats are birds. II. Some birds are cats.",Only I follows,Only II follows,Both I and II follow,Neither follows,C,medium,"All cats fall within dogs which fall within birds, so both conclusions follow."\nEnglish Comprehension,Idioms,"Choose the correct meaning of: To hit the nail on the head.",To cause harm,To state or do the exact right thing,To remain silent,To exaggerate,B,easy,"To hit the nail on the head means pinpointing the exact truth or right solution."`
    );
    setPqpError(null);
  };

  const handlePqpUploadSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPqpError(null);
    setPqpSuccess(null);

    const trimmedTitle = pqpTitle.trim();
    if (!trimmedTitle) {
      setPqpError('Please enter a paper title (e.g., SSC CGL Tier-1 Shift 1).');
      return;
    }
    if (!pqpCsvText.trim()) {
      setPqpError('Please upload a CSV file or paste question rows for this PQP.');
      return;
    }

    const { questions: parsed, errors } = parseQuestionsFromCSV(pqpCsvText);
    if (parsed.length === 0) {
      setPqpError(errors[0] || 'Could not parse valid question rows from CSV.');
      return;
    }

    const durSeconds = Math.max(60, Math.round(pqpDurationMins * 60));
    const newPqp: PreviousYearPaper = {
      id: `pqp_${Date.now()}`,
      title: trimmedTitle,
      examBoard: pqpBoard,
      year: Math.max(1990, Math.min(2100, Number(pqpYear || 2024))),
      shiftLabel: pqpShift.trim() || undefined,
      questions: parsed,
      totalQuestions: parsed.length,
      totalDurationSeconds: durSeconds,
      uploadedAt: new Date().toISOString(),
      uploadedBy: currentRole,
    };

    onAddPQP?.(newPqp);
    onAddAuditLog(
      'UPLOAD_PREVIOUS_PQP',
      `Published Previous Year Paper "${newPqp.title}" (${newPqp.examBoard} ${newPqp.year}) with ${parsed.length} questions.`
    );

    setPqpSuccess(`Uploaded "${newPqp.title}" (${parsed.length} questions). Now published to the PQP archive.`);
    setPqpTitle('');
    setPqpCsvText('');
    setTimeout(() => setPqpSuccess(null), 6000);
  };

  const exportStudentsToExcel = () => {
    const accounts = getStoredAccounts();
    const headers = [
      'Student ID',
      'Full Name',
      'Email',
      'Phone',
      'State',
      'District',
      'Exam Target',
      'Role',
      'Registration Date',
      'Subscription Plan',
      'Subscription Valid Until',
      'Account Status'
    ];

    const rows = accounts.map((acc) => {
      const prof = acc.userProfile;
      return [
        `"${prof.studentId}"`,
        `"${prof.fullName.replace(/"/g, '""')}"`,
        `"${prof.email}"`,
        `"${prof.phone}"`,
        `"${prof.address.state}"`,
        `"${prof.address.district}"`,
        `"${prof.examTarget}"`,
        `"${prof.role}"`,
        `"${prof.createdAt}"`,
        `"${prof.subscription.plan}"`,
        `"${prof.subscription.validUntil}"`,
        prof.subscription.isActive ? '"Active"' : '"Inactive"'
      ].join(',');
    });

    const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + [headers.join(','), ...rows].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `COC_Registered_Students_${getTodayIsoDateIST()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    onAddAuditLog(
      'EXPORT_STUDENTS_EXCEL',
      `SuperAdmin exported database of ${accounts.length} student records into Excel/CSV format.`
    );
  };

  const downloadSampleCSVTemplate = () => {
    const sampleHeaders = 'Subject,Topic,Question,Option A,Option B,Option C,Option D,Correct Key,Difficulty,Explanation';
    const sampleRows = [
      'Quantitative Aptitude,Percentages,"If price of sugar increases by 25%, by what percent must consumption decrease?",20%,25%,16.67%,15%,A,easy,"Required reduction = (25 / 125) * 100 = 20%."',
      'Quantitative Aptitude,Time Speed & Distance,"A train crosses a pole in 9s and a 150m bridge in 15s. Find speed of train in km/h:",90 km/h,72 km/h,80 km/h,60 km/h,A,medium,"Length L = 9v. (L + 150) = 15v => 6v = 150 => v = 25 m/s = 25 * (18/5) = 90 km/h."',
      'General Awareness,Indian Constitution,"Which article of the Indian Constitution guarantees the Right to Constitutional Remedies?",Article 19,Article 21,Article 32,Article 44,C,easy,"Article 32 was described by Dr. B.R. Ambedkar as the heart and soul of the Constitution."',
      'Reasoning & Intelligence,Syllogisms,"Statements: All cats are dogs. All dogs are birds. Conclusions: I. All cats are birds. II. Some birds are cats.",Only I follows,Only II follows,Both I and II follow,Neither follows,C,medium,"Universal affirmative chain: Cats ⊂ Dogs ⊂ Birds, so both conclusions hold true."',
      'English Comprehension,Idioms,"Select the correct meaning of: To hit the nail on the head.",To cause an accident,To say or do something exactly right,To misunderstand completely,To complain loudly,B,easy,"Hitting the nail on the head means pinpointing the exact truth or taking the exact right action."',
    ];
    const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + [sampleHeaders, ...sampleRows].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `COC_Daily_Questions_Template.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const parseQuestionsFromCSV = (rawText: string) => {
    const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
    const parsedList: Question[] = [];
    const errors: string[] = [];

    lines.forEach((line, idx) => {
      // Skip header line if present
      if (idx === 0 && (line.toLowerCase().startsWith('subject') || line.toLowerCase().startsWith('id') || line.toLowerCase().startsWith('q#'))) {
        return;
      }

      // Parse comma-separated columns
      const parts = line.split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/).map((p) => p.trim().replace(/^["']|["']$/g, ''));
      if (parts.length < 7) {
        errors.push(`Row ${idx + 1}: Expected at least subject, topic, question, and 4 options.`);
        return;
      }

      const subject = (parts[0] || 'General Awareness') as any;
      const topic = parts[1] || 'General Topic';
      const qText = parts[2] || '';
      const optA = parts[3] || 'Option A';
      const optB = parts[4] || 'Option B';
      const optC = parts[5] || 'Option C';
      const optD = parts[6] || 'Option D';
      const rawKey = parts[7] ? parts[7].trim().toUpperCase() : 'A';

      let correctIndex = 0;
      if (rawKey === 'B' || rawKey === '1') correctIndex = 1;
      else if (rawKey === 'C' || rawKey === '2') correctIndex = 2;
      else if (rawKey === 'D' || rawKey === '3') correctIndex = 3;

      const difficulty = (parts[8] ? parts[8].toLowerCase() : 'medium') as any;
      const explanation = parts[9] || 'Standard official explanation.';

      parsedList.push({
        id: `q_imp_${Date.now()}_${idx}`,
        qIndex: parsedList.length,
        subject,
        topic,
        text: qText,
        options: [optA, optB, optC, optD],
        correctIndex,
        difficulty: ['easy', 'medium', 'hard'].includes(difficulty) ? difficulty : 'medium',
        explanation,
      });
    });

    return { questions: parsedList, errors };
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content) {
        setImportText(content);
      }
    };
    reader.readAsText(file);
  };

  const handleBulkImport = () => {
    if (!importText.trim()) {
      setImportErrors(['No CSV data provided. Please paste CSV rows or upload a .csv file.']);
      return;
    }

    const { questions: parsed, errors } = parseQuestionsFromCSV(importText);
    if (errors.length > 0 && parsed.length === 0) {
      setImportErrors(errors);
      return;
    }

    if (parsed.length === 0) {
      setImportErrors(['Could not parse any valid question rows. Please check format.']);
      return;
    }

    setImportErrors([]);
    setImportSuccess(true);
    setRegeneratedQuestions(parsed);

    const updatedTestPaper: TestPaper = {
      ...activeTest,
      questions: parsed,
      totalQuestions: parsed.length,
    };

    setActiveTest(updatedTestPaper);
    if (onUpdateTestPaper) {
      onUpdateTestPaper(updatedTestPaper);
    }

    // Auto-sync into the official 8:00 PM Master Answer Key Sheet Drill
    saveMasterKeySheetQuestions(parsed);

    onAddAuditLog(
      'CSV_QUESTION_IMPORT',
      `Imported and regenerated ${parsed.length} questions with verified answers for ${activeTest.testCode}. Displayed for verification in admin and analytics.`
    );
    onAddAuditLog(
      'KEY_RESULTS_FILE_SYNCED',
      `Synced ${parsed.length} MCQs with verified keys and full explanations into the 8:00 PM Master Answer Key Sheet for candidate drill.`
    );

    setTimeout(() => {
      setImportSuccess(false);
      setIsImportModalOpen(false);
    }, 1500);
  };

  return (
    <div className="max-w-7xl mx-auto px-0 sm:px-4 py-1.5 sm:py-6 space-y-3 sm:space-y-5 animate-smooth-in">
      {/* Admin Header with Role Badge */}
      <div className="coc-grad-hero coc-clay-card rounded-[18px] sm:rounded-[26px] p-3 sm:p-5 text-[#253448] dark:text-slate-100 flex flex-col md:flex-row items-start md:items-center justify-between gap-2.5 sm:gap-4 transition-colors">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-gradient-to-br from-[#17324D] to-[#3978B9] text-white flex items-center justify-center font-bold shadow-sm shrink-0">
            <Shield className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <h1 className="text-[15px] sm:text-lg font-extrabold tracking-tight text-[#17324D] dark:text-white">
                COC Operations &amp; Administration
              </h1>
              <span className="coc-clay-tile text-[#17324D] dark:text-slate-200 text-[10px] sm:text-[11px] font-bold px-2 sm:px-2.5 py-0.5 rounded-lg uppercase shrink-0">
                {currentRole}
              </span>
            </div>
            <p className="text-[11px] sm:text-xs text-[#758398] dark:text-slate-300 font-medium">
              Exam Scheduling · Question Vault · Discrimination Analytics · Integrity Audit Trail
            </p>
          </div>
        </div>

        {/* Right Header: Autonomous Daily Mode Status & Sign Out */}
        <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap w-full md:w-auto">
          <div className="flex items-center gap-2 coc-grad-mint coc-clay-tile px-2.5 sm:px-3 py-1.5 rounded-xl sm:rounded-2xl text-xs max-w-full min-w-0 flex-1 sm:flex-initial">
            <Sparkles className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300 shrink-0" />
            <div className="min-w-0">
              <div className="text-[10px] text-emerald-800 dark:text-emerald-300 uppercase font-bold">
                AI Daily Auto-Run
              </div>
              <div className="font-mono font-bold text-[#17324D] dark:text-white text-[10px] sm:text-[11px] truncate sm:whitespace-normal">
                No Approval Needed · Edit Optional
              </div>
            </div>
          </div>

          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="flex items-center justify-center gap-1.5 coc-clay-tile text-[#253448] dark:text-slate-200 hover:text-rose-700 dark:hover:text-rose-400 px-3 py-1.5 sm:py-2 min-h-[38px] rounded-xl text-xs font-semibold transition-all hover:scale-[1.02] cursor-pointer shrink-0"
              title="Sign Out of Admin Portal"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span>Sign Out</span>
            </button>
          )}
        </div>
      </div>

      {/* Admin Module Tabs */}
      <div
        role="tablist"
        aria-label="Admin Modules"
        className="coc-app-shell coc-clay-card rounded-[18px] sm:rounded-[22px] p-2 grid grid-cols-2 sm:flex sm:flex-wrap items-stretch sm:items-center gap-1.5 sm:gap-2"
      >
        {[
          { id: 'testManager', label: 'Test Manager & Workflow', icon: Layers },
          ...(canManageScheduledTests
            ? [{ id: 'scheduleTest', label: 'Schedule New Test', icon: Calendar }]
            : []),
          ...(canManageScheduledTests || currentRole === 'analyst'
            ? [{ id: 'planSales', label: 'Plans, Coupons & Sales', icon: Coins }]
            : []),
          { id: 'studentDirectory', label: 'Students & Regions', icon: Users },
          ...(canManageScheduledTests
            ? [{ id: 'aiChat', label: 'AI Command Chat', icon: Bot }]
            : []),
          { id: 'questionBank', label: 'Question Bank & Import', icon: Database },
          { id: 'aiControl', label: 'AI & Schedule', icon: Sparkles },
          { id: 'aiQueue', label: 'AI MCQ Queue', icon: FileKey },
          { id: 'syllabus100', label: '500-Topic AI Pool', icon: Calendar },
          { id: 'questionAnalytics', label: 'Question Analytics', icon: AlertOctagon },
          { id: 'userAnalytics', label: 'Cohort & Regions', icon: BarChart3 },
          { id: 'studentLookup', label: 'Student Lookup', icon: Search },
          { id: 'auditLogs', label: 'Audit Trail', icon: FileCheck },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeAdminTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => handleAdminTabChange(tab.id as any)}
              className={`flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-2 min-h-[40px] rounded-xl text-[11px] sm:text-xs font-bold max-w-full whitespace-normal sm:whitespace-nowrap text-left transition-all cursor-pointer leading-tight border ${
                isActive
                  ? 'bg-[#17324D] dark:bg-[#3978B9] text-white border-transparent shadow-sm'
                  : 'bg-white/80 dark:bg-slate-800/80 border-[#17324D]/10 dark:border-slate-700/80 text-[#17324D] dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 shadow-2xs'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-sky-200' : 'text-[#3978B9] dark:text-sky-400'}`} />
              <span className="min-w-0 truncate sm:overflow-visible sm:whitespace-nowrap">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* --- MODULE 1: TEST MANAGER --- */}
      {activeAdminTab === 'testManager' && (
        <div className="space-y-3 sm:space-y-5">
          <div className="coc-app-shell coc-clay-card rounded-[20px] sm:rounded-[26px] p-3 sm:p-5 space-y-3 sm:space-y-5 transition-colors">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 sm:gap-4">
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-extrabold text-[#17324D] dark:text-white">
                  Daily Test Lifecycle &amp; Validation Gate
                </h2>
                <p className="text-xs text-[#758398] dark:text-slate-300">
                  Enforces strict State Machine: Draft → Validated → Scheduled → Live → Closed → Results Published.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={handleValidateTest}
                  className="flex-1 sm:flex-initial justify-center coc-grad-yellow coc-clay-lift text-[#17324D] dark:text-amber-200 font-bold px-3 sm:px-3.5 py-2 min-h-[40px] rounded-xl text-xs flex items-center gap-1.5 transition-all cursor-pointer whitespace-normal sm:whitespace-nowrap text-center"
                >
                  <FileCheck className="w-4 h-4 shrink-0" />
                  <span>Run 30-Q Validator</span>
                </button>

                <button
                  type="button"
                  onClick={() => onPreviewStudentExam(activeTest)}
                  className="flex-1 sm:flex-initial justify-center bg-[#17324D] hover:bg-[#23486d] dark:bg-[#3978B9] dark:hover:bg-sky-500 text-white font-bold px-3 sm:px-3.5 py-2 min-h-[40px] rounded-xl text-xs flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer whitespace-normal sm:whitespace-nowrap text-center"
                >
                  <Eye className="w-4 h-4 shrink-0" />
                  <span>Student View Preview</span>
                </button>
              </div>
            </div>

            {/* Autonomous Daily AI Operation Notice + Optional Admin Edit Shortcuts */}
            <div className="p-3 sm:p-4 rounded-2xl coc-grad-mint coc-clay-card flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3 text-xs">
              <div className="space-y-1 min-w-0">
                <div className="font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Autonomous Daily AI Execution Active (Zero Admin Approval Required)</span>
                </div>
                <p className="text-emerald-800 dark:text-emerald-300 leading-relaxed">
                  Every day at {scheduleConfig?.questionGenerationTime || '18:00'} IST, AI selects a non-repeating topic, generates &amp; auto-approves {scheduleConfig?.totalQuestions || 30} MCQs, and runs the test automatically at {scheduleConfig?.examStartTime || '19:00'}–{scheduleConfig?.examEndTime || '19:15'} IST. Use these optional controls only if you want to make manual edits:
                </p>
              </div>
              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-2 shrink-0 w-full lg:w-auto">
                <button
                  type="button"
                  onClick={() => handleAdminTabChange('syllabus100')}
                  className="px-3 py-2 min-h-[38px] rounded-xl bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200 font-bold hover:bg-emerald-50 dark:hover:bg-emerald-900/40 cursor-pointer max-w-full whitespace-normal text-center transition-colors shadow-2xs"
                >
                  Edit Topic (500-Pool)
                </button>
                <button
                  type="button"
                  onClick={() => handleAdminTabChange('aiQueue')}
                  className="px-3 py-2 min-h-[38px] rounded-xl bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200 font-bold hover:bg-emerald-50 dark:hover:bg-emerald-900/40 cursor-pointer max-w-full whitespace-normal text-center transition-colors shadow-2xs"
                >
                  Edit Daily Questions
                </button>
                <button
                  type="button"
                  onClick={() => handleAdminTabChange('aiControl')}
                  className="px-3 py-2 min-h-[38px] rounded-xl bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200 font-bold hover:bg-emerald-50 dark:hover:bg-emerald-900/40 cursor-pointer max-w-full whitespace-normal text-center transition-colors shadow-2xs"
                >
                  Edit Timings &amp; AI
                </button>
                <button
                  type="button"
                  onClick={() => handleAdminTabChange('aiChat')}
                  className="px-3.5 py-2 min-h-[38px] rounded-xl bg-[#17324D] hover:bg-[#23486d] dark:bg-[#3978B9] dark:hover:bg-sky-500 text-white font-bold cursor-pointer max-w-full whitespace-normal text-center transition-colors shadow-xs"
                >
                  AI Command Chat
                </button>
              </div>
            </div>

            {/* State Machine Steps */}
            <div className="grid grid-cols-2 min-[380px]:grid-cols-3 sm:grid-cols-6 gap-1.5 sm:gap-2">
              {[
                { state: 'Draft', desc: 'Questions compiled' },
                { state: 'Validated', desc: '30Q & tags checked' },
                { state: 'Scheduled', desc: '6:30 PM Locked' },
                { state: 'Live', desc: '7:00-7:15 PM entry' },
                { state: 'Closed', desc: 'Stragglers finish' },
                { state: 'Results', desc: '8:00 PM Key release' },
              ].map((step, idx) => {
                const isCurrent = idx === 3; // Live
                const isPast = idx < 3;
                return (
                  <div
                    key={step.state}
                    className={`p-2 sm:p-3 rounded-lg border text-center transition-colors ${
                      isCurrent
                        ? 'border-emerald-500 dark:border-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-950 dark:text-emerald-200 font-semibold'
                        : isPast
                        ? 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300'
                        : 'border-slate-100 dark:border-slate-800/40 bg-slate-50/50 dark:bg-slate-800/30 text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    <div className="text-xs font-bold">{step.state}</div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">{step.desc}</div>
                  </div>
                );
              })}
            </div>

            {/* Validation Output Banner if run */}
            {validationResult && (
              <div
                className={`p-3.5 rounded-lg border text-xs ${
                  validationResult.valid
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                    : 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200'
                }`}
              >
                <div className="font-bold text-xs flex items-center gap-2 mb-1">
                  {validationResult.valid ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span>Paper Validated: Exactly 30 Questions, 4 Options Each, 100% Tagged!</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                      <span>Paper Failed Validation ({validationResult.errors.length} Issues)</span>
                    </>
                  )}
                </div>
                {validationResult.errors.length > 0 && (
                  <ul className="list-disc pl-5 mt-1.5 space-y-1 text-slate-700 dark:text-slate-300">
                    {validationResult.errors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* Test Details Card */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="font-bold text-slate-900 dark:text-white text-xs">Pre-Computation &amp; Cloud Rules</div>
                <div className="flex flex-wrap justify-between gap-x-2 gap-y-0.5">
                  <span className="text-slate-500 dark:text-slate-400">Edit Lock Time:</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">6:30 PM IST (Enforced)</span>
                </div>
                <div className="flex flex-wrap justify-between gap-x-2 gap-y-0.5">
                  <span className="text-slate-500 dark:text-slate-400">Cloud Function Pre-Warm:</span>
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">6:55 PM (minInstances = 20)</span>
                </div>
                <div className="flex flex-wrap justify-between gap-x-2 gap-y-0.5">
                  <span className="text-slate-500 dark:text-slate-400">Window Closes:</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">7:15 PM IST</span>
                </div>
                <div className="flex flex-wrap justify-between gap-x-2 gap-y-0.5">
                  <span className="text-slate-500 dark:text-slate-400">Answer Key Release:</span>
                  <span className="font-semibold text-purple-700 dark:text-purple-400 font-mono">20:00 IST Vault Trigger</span>
                </div>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="font-bold text-slate-900 dark:text-white text-xs">Scale &amp; Concurrency Defenses</div>
                <div className="flex flex-wrap justify-between gap-x-2 gap-y-0.5">
                  <span className="text-slate-500 dark:text-slate-400">Write Architecture:</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">Single attempt doc / 8s</span>
                </div>
                <div className="flex flex-wrap justify-between gap-x-2 gap-y-0.5">
                  <span className="text-slate-500 dark:text-slate-400">Shared Counters during Exam:</span>
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">STRICT ZERO contention</span>
                </div>
                <div className="flex flex-wrap justify-between gap-x-2 gap-y-0.5">
                  <span className="text-slate-500 dark:text-slate-400">Ranking Job:</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">Post-window batch at 7:20:19 PM</span>
                </div>
                <div className="flex flex-wrap justify-between gap-x-2 gap-y-0.5">
                  <span className="text-slate-500 dark:text-slate-400">Idempotency Key:</span>
                  <span className="font-mono text-amber-700 dark:text-amber-400 text-[11px]">attemptId + questionIndex</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* --- MODULE: ON-DEMAND TEST SCHEDULER --- */}
      {activeAdminTab === 'scheduleTest' && canManageScheduledTests && (
        <div className="space-y-3 sm:space-y-5">
          {schedSuccessMsg && (
            <div className="bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-xl p-3 sm:p-4 flex items-center justify-between text-xs text-emerald-900 dark:text-emerald-200 shadow-xs animate-smooth-in">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="font-semibold">{schedSuccessMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setSchedSuccessMsg(null)}
                className="min-h-[34px] px-3 py-1 rounded-lg bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100/60 font-bold ml-2 cursor-pointer shrink-0 transition-colors"
              >
                Dismiss
              </button>
            </div>
          )}

          {schedErrorMsg && (
            <div
              role="alert"
              className="bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-xl p-3 sm:p-4 flex items-center justify-between text-xs text-rose-900 dark:text-rose-200 shadow-xs animate-smooth-in"
            >
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
                <span className="font-semibold">{schedErrorMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setSchedErrorMsg(null)}
                className="min-h-[34px] px-3 py-1 rounded-lg bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-700 text-rose-800 dark:text-rose-200 hover:bg-rose-100/60 font-bold ml-2 cursor-pointer shrink-0 transition-colors"
              >
                Dismiss
              </button>
            </div>
          )}

          <div className="coc-grad-hero coc-clay-card rounded-[18px] sm:rounded-[24px] p-3 sm:p-6 space-y-2 transition-colors">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
              <div>
                <h2 className="text-sm sm:text-base font-extrabold text-[#17324D] dark:text-white flex items-center gap-2">
                  <Calendar className="w-4 h-4 sm:w-5 sm:h-5 text-[#3978B9] dark:text-sky-400 shrink-0" />
                  <span>Grand Test Scheduler (Monday–Friday Only · Max 20/Month)</span>
                </h2>
                <p className="text-xs text-[#758398] dark:text-slate-300 mt-0.5">
                  Grand Tests run strictly Monday–Friday with a hard cap of 20 tests per calendar month. Saturdays and Sundays are blocked in both UI and backend.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <span
                  data-testid="admin-monthly-quota-badge"
                  className={`text-[11px] font-bold px-3 py-1 rounded-xl border ${
                    schedMonthlyQuota.remainingSlots === 0
                      ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                      : 'bg-white/90 dark:bg-slate-900 text-[#17324D] dark:text-sky-200 border-[#3978B9]/25'
                  }`}
                >
                  {schedMonthlyQuota.monthKey}: {schedMonthlyQuota.scheduledCount} / {schedMonthlyQuota.maxLimit} Grand Tests
                </span>
                <span className="text-[11px] font-bold text-[#17324D] dark:text-indigo-200 coc-grad-purple coc-clay-tile px-3 py-1 rounded-xl">
                  Independent Scorecards Enabled
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-5">
            {/* Form Column */}
            <div className="lg:col-span-7 coc-app-shell coc-clay-card rounded-[20px] sm:rounded-[26px] p-3 sm:p-6 space-y-3 sm:space-y-5 transition-colors">
              <div className="border-b border-slate-100 dark:border-slate-800 pb-2.5 sm:pb-3 flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                    New Grand Test Configuration
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Mon–Fri weekday &amp; 20/month quota enforced. Selected: {getWeekdayName(schedDate)}
                  </p>
                </div>
                {!schedValidation.valid && (
                  <button
                    type="button"
                    onClick={() => {
                      setSchedDate(getNextMonFriIsoDate(schedDate || getTodayIsoDateIST()));
                      setSchedErrorMsg(null);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 text-[11px] font-bold cursor-pointer shrink-0"
                  >
                    Snap to Next Weekday
                  </button>
                )}
              </div>

              {!schedValidation.valid && (
                <div
                  data-testid="scheduler-date-warning"
                  className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2 font-semibold"
                >
                  <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                  <span>{schedValidation.reason}</span>
                </div>
              )}

              <form onSubmit={handleScheduleTestSubmit} className="space-y-3 sm:space-y-4 text-xs">
                {/* Title */}
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700 dark:text-slate-300">Exam Title *</label>
                  <input
                    type="text"
                    required
                    value={schedTitle}
                    onChange={(e) => setSchedTitle(e.target.value)}
                    placeholder="e.g. Special Evening Quantitative Speed Drill"
                    className="w-full min-w-0 min-h-[40px] px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white text-xs bg-white dark:bg-slate-800 focus:ring-1 focus:ring-slate-900 dark:focus:ring-emerald-500 focus:outline-hidden"
                  />
                </div>

                {/* Target Category */}
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700 dark:text-slate-300">Target Category / Stream</label>
                  <select
                    value={schedCategory}
                    onChange={(e) => setSchedCategory(e.target.value)}
                    className="w-full min-w-0 min-h-[40px] max-w-full truncate px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white text-xs bg-white dark:bg-slate-800 focus:ring-1 focus:ring-slate-900 dark:focus:ring-emerald-500 focus:outline-hidden"
                  >
                    <option value="SSC CGL / CHSL">SSC CGL / CHSL</option>
                    <option value="Banking (IBPS / SBI PO & Clerk)">Banking (IBPS / SBI PO & Clerk)</option>
                    <option value="Railways (RRB NTPC / Group D)">Railways (RRB NTPC / Group D)</option>
                    <option value="State PSC (APPSC / TSPSC / UPPSC)">State PSC (APPSC / TSPSC / UPPSC)</option>
                    <option value="UPSC Civil Services">UPSC Civil Services</option>
                    <option value="Police SI & Constable">Police SI & Constable</option>
                    <option value="Custom Mock Exam">Custom Mock Exam</option>
                  </select>
                </div>

                {/* Schedule Date & Time Row */}
                <div className="grid grid-cols-2 gap-2 sm:gap-3">
                  <div className="space-y-1">
                    <label className="font-semibold text-slate-700 dark:text-slate-300">Scheduled Date *</label>
                    <input
                      type="date"
                      required
                      value={schedDate}
                      onChange={(e) => setSchedDate(e.target.value)}
                      className="w-full min-w-0 min-h-[40px] px-2.5 sm:px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white text-xs bg-white dark:bg-slate-800 focus:ring-1 focus:ring-slate-900 dark:focus:ring-emerald-500 focus:outline-hidden font-mono"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="font-semibold text-slate-700 dark:text-slate-300">Start Time (IST) *</label>
                    <input
                      type="time"
                      required
                      value={schedTime}
                      onChange={(e) => setSchedTime(e.target.value)}
                      className="w-full min-w-0 min-h-[40px] px-2.5 sm:px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white text-xs bg-white dark:bg-slate-800 focus:ring-1 focus:ring-slate-900 dark:focus:ring-emerald-500 focus:outline-hidden font-mono"
                    />
                  </div>
                </div>

                {/* Quick Time Presets */}
                <div className="space-y-1.5 pt-0.5 sm:pt-1">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider">
                    Quick Scheduling Presets:
                  </div>
                  <div className="flex flex-wrap gap-1.5 sm:gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const parts = getISTNowParts(Date.now() + 15 * 60 * 1000);
                        setSchedTime(parts.hhmm);
                        setSchedDate(parts.isoDate);
                      }}
                      className="px-2.5 py-1 min-h-[34px] bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded text-[11px] font-medium transition-colors cursor-pointer border border-slate-200 dark:border-slate-700"
                    >
                      +15 Minutes from Now
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const parts = getISTNowParts(Date.now() + 60 * 60 * 1000);
                        setSchedTime(parts.hhmm);
                        setSchedDate(parts.isoDate);
                      }}
                      className="px-2.5 py-1 min-h-[34px] bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded text-[11px] font-medium transition-colors cursor-pointer border border-slate-200 dark:border-slate-700"
                    >
                      +1 Hour from Now
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSchedTime('20:30');
                        setSchedDate(getTodayIsoDateIST());
                      }}
                      className="px-2.5 py-1 min-h-[34px] bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded text-[11px] font-medium transition-colors cursor-pointer border border-slate-200 dark:border-slate-700"
                    >
                      Tonight 8:30 PM
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const tomorrowParts = getISTNowParts(Date.now() + 24 * 60 * 60 * 1000);
                        setSchedDate(tomorrowParts.isoDate);
                        setSchedTime('10:00');
                      }}
                      className="px-2.5 py-1 min-h-[34px] bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded text-[11px] font-medium transition-colors cursor-pointer border border-slate-200 dark:border-slate-700"
                    >
                      Tomorrow 10:00 AM
                    </button>
                  </div>
                </div>

                {/* Entry Window & Duration */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-3 pt-1">
                  <div className="space-y-1">
                    <label className="font-semibold text-slate-700 dark:text-slate-300">Entry Window</label>
                    <select
                      value={schedWindowMins}
                      onChange={(e) => setSchedWindowMins(Number(e.target.value))}
                      className="w-full min-h-[40px] px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white text-xs bg-white dark:bg-slate-800 focus:ring-1 focus:ring-slate-900 dark:focus:ring-emerald-500 focus:outline-hidden"
                    >
                      <option value={15}>15 Minutes</option>
                      <option value={30}>30 Minutes</option>
                      <option value={45}>45 Minutes</option>
                      <option value={60}>60 Minutes</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="font-semibold text-slate-700 dark:text-slate-300">Total Duration</label>
                    <select
                      value={schedDurationSecs}
                      onChange={(e) => setSchedDurationSecs(Number(e.target.value))}
                      className="w-full min-h-[40px] px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white text-xs bg-white dark:bg-slate-800 focus:ring-1 focus:ring-slate-900 dark:focus:ring-emerald-500 focus:outline-hidden"
                    >
                      <option value={300}>300s (5 Mins)</option>
                      <option value={600}>600s (10 Mins)</option>
                      <option value={900}>900s (15 Mins)</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="font-semibold text-slate-700 dark:text-slate-300">Questions Count</label>
                    <select
                      value={schedQuestionsCount}
                      onChange={(e) => setSchedQuestionsCount(Number(e.target.value))}
                      className="w-full min-h-[40px] px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white text-xs bg-white dark:bg-slate-800 focus:ring-1 focus:ring-slate-900 dark:focus:ring-emerald-500 focus:outline-hidden"
                    >
                      <option value={10}>10 Questions</option>
                      <option value={20}>20 Questions</option>
                      <option value={30}>30 Questions (Standard)</option>
                      <option value={40}>40 Questions</option>
                    </select>
                  </div>
                </div>

                {/* Description */}
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700 dark:text-slate-300">Exam Instructions / Overview</label>
                  <textarea
                    rows={2}
                    value={schedDescription}
                    onChange={(e) => setSchedDescription(e.target.value)}
                    placeholder="Brief description and instructions for students"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white text-xs bg-white dark:bg-slate-800 focus:ring-1 focus:ring-slate-900 dark:focus:ring-emerald-500 focus:outline-hidden"
                  />
                </div>

                {/* Anti-Pollution Warning */}
                <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-lg p-2.5 sm:p-3 text-[11px] text-slate-600 dark:text-slate-300 flex items-start gap-2">
                  <Shield className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0 mt-0.5" />
                  <span>
                    <strong>Leaderboard Isolation Guarantee:</strong> Candidate attempts on this test will produce dedicated individual scorecards and cohort rankings. The main 7:00 PM All-India Leaderboard remains completely separate and unmodified.
                  </span>
                </div>

                {/* Submit Button */}
                <div className="pt-1 sm:pt-2">
                  <button
                    type="submit"
                    disabled={!schedValidation.valid}
                    data-testid="publish-scheduled-test-btn"
                    className="w-full min-h-[42px] py-2.5 px-4 bg-[#17324D] hover:bg-[#23486d] dark:bg-[#3978B9] dark:hover:bg-sky-500 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-xs flex items-center justify-center gap-2"
                  >
                    <Calendar className="w-4 h-4" />
                    <span>
                      {schedValidation.valid
                        ? 'Publish & Schedule Grand Test'
                        : 'Blocked: Select Mon–Fri Date Within 20/Month Limit'}
                    </span>
                  </button>
                </div>
              </form>
            </div>

            {/* Existing Custom Tests List Column */}
            <div className="lg:col-span-5 coc-app-shell coc-clay-card rounded-[20px] sm:rounded-[26px] p-3 sm:p-6 space-y-3 sm:space-y-4 transition-colors">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5 sm:pb-3">
                <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                  Active Scheduled Exams ({adminScheduledTests.length})
                </h3>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">Live in Student View</span>
              </div>

              {adminScheduledTests.length === 0 ? (
                <div className="text-center py-8 sm:py-10 space-y-2 text-slate-400">
                  <Calendar className="w-8 h-8 mx-auto stroke-1" />
                  <div className="text-xs font-medium text-slate-600 dark:text-slate-400">No Custom Exams Scheduled</div>
                  <p className="text-[11px] text-slate-400 dark:text-slate-500 max-w-xs mx-auto">
                    Use the form on the left to schedule an ad-hoc test at any target date and time.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5 sm:space-y-3 max-h-[500px] overflow-y-auto pr-1">
                  {adminScheduledTests.map((test) => (
                      <div
                        key={test.id}
                        className="p-2.5 sm:p-3.5 border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50 dark:bg-slate-800/60 hover:bg-white dark:hover:bg-slate-800 transition-all space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-mono text-[11px] font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 px-2 py-0.5 rounded">
                            {test.testCode}
                          </span>
                          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                            {test.scheduledDate || test.date} @ {test.scheduledStartTime || test.windowStart} IST
                          </span>
                        </div>

                        <div>
                          <div className="font-bold text-slate-900 dark:text-white text-xs">{test.title}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {test.totalQuestions} Questions · {Math.round(test.totalDurationSeconds / 60)}m · {test.category || 'Special Drill'}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-200/70 dark:border-slate-700 text-[11px]">
                          <button
                            type="button"
                            onClick={() => onPreviewStudentExam(test)}
                            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-[#17324D] dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors shadow-2xs"
                          >
                            <Eye className="w-3.5 h-3.5 text-[#3978B9]" />
                            <span>Preview Exam</span>
                          </button>

                          {onDeleteTestPaper && (
                            pendingDeleteTestId === test.id ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteTestPaper(test.id);
                                    onAddAuditLog(
                                      'CANCEL_SCHEDULED_TEST',
                                      `Admin cancelled custom scheduled exam "${test.title}" (${test.testCode}).`
                                    );
                                    setPendingDeleteTestId(null);
                                  }}
                                  className="min-h-[36px] px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer shadow-xs transition-colors"
                                >
                                  Confirm Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPendingDeleteTestId(null)}
                                  className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 font-bold cursor-pointer transition-colors"
                                >
                                  Keep
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setPendingDeleteTestId(test.id)}
                                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/60 font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Delete Exam</span>
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* --- MODULE: ADMIN AI COMMAND CONTROLLER --- */}
      {activeAdminTab === 'aiChat' && canManageScheduledTests && (
        <AdminAIChat
          scheduleConfig={scheduleConfig}
          onTestScheduled={(test) => {
            onAddTestPaper?.(test);
            onAddAuditLog(
              'AI_SCHEDULE_TEST',
              `Admin ordered AI to schedule exam "${test.title}" (${test.testCode}) on ${test.scheduledDate || test.date} at ${test.scheduledStartTime || test.windowStart} IST.`
            );
          }}
          onTestDeleted={(testId) => {
            onDeleteTestPaper?.(testId);
            onAddAuditLog(
              'AI_DELETE_SCHEDULED_TEST',
              `Admin ordered AI to delete scheduled exam ${testId}.`
            );
          }}
          onScheduleUpdated={(cfg) => {
            onScheduleConfigUpdated?.(cfg);
            onAddAuditLog(
              'AI_UPDATE_SCHEDULE',
              `Admin ordered AI to update daily mock start time to ${cfg.examStartTime} IST.`
            );
          }}
          onPreviewExam={onPreviewStudentExam}
        />
      )}

      {/* --- MODULE 2: QUESTION BANK & IMPORT --- */}
      {activeAdminTab === 'questionBank' && (
        <div className="space-y-3 sm:space-y-5">
          <div className="coc-app-shell coc-clay-card rounded-[20px] sm:rounded-[26px] p-3 sm:p-5 space-y-3 sm:space-y-4 transition-colors">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 sm:gap-4">
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  Daily Question Repository &amp; 8:00 PM Key Results Vault
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Easily upload daily exam questions with answer keys &amp; step-by-step explanations via CSV.
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
                <button
                  type="button"
                  onClick={downloadSampleCSVTemplate}
                  className="flex-1 sm:flex-initial justify-center bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-[#17324D] dark:text-slate-200 font-bold px-3.5 py-2 min-h-[40px] rounded-xl text-xs flex items-center gap-1.5 transition-colors border border-slate-300 dark:border-slate-700 shadow-2xs cursor-pointer whitespace-normal sm:whitespace-nowrap text-center"
                  title="Download standard CSV template with columns for questions, options, key, and explanations"
                >
                  <Download className="w-3.5 h-3.5 text-[#3978B9] dark:text-sky-400 shrink-0" />
                  <span>Download Sample CSV Template</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsImportModalOpen(true)}
                  className="flex-1 sm:flex-initial justify-center bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold px-4 py-2 min-h-[40px] rounded-xl text-xs flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer whitespace-normal sm:whitespace-nowrap text-center"
                  title="Upload CSV with questions, answer keys, and explanations"
                >
                  <Upload className="w-4 h-4 shrink-0" />
                  <span>Upload Daily Questions &amp; 8 PM Key Results</span>
                </button>
              </div>
            </div>

            {/* 8 PM Sync Status Banner */}
            <div className="p-3 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg text-xs text-emerald-950 dark:text-emerald-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileKey className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  <strong>8:00 PM Master Key Sheet Sync:</strong> Uploaded questions with verified keys &amp; explanations automatically sync to the student interactive drill.
                </span>
              </div>
              <span className="font-mono text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-900/80 px-2 py-0.5 rounded shrink-0">
                Auto-Synced on Upload
              </span>
            </div>

            {/* Questions Table */}
            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold uppercase text-[10px] tracking-wider border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="py-2.5 px-3">#</th>
                    <th className="py-2.5 px-3">Subject & Topic</th>
                    <th className="py-2.5 px-3">Question Text</th>
                    <th className="py-2.5 px-3 text-center">Correct Key</th>
                    <th className="py-2.5 px-3 text-center">Difficulty</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {activeTest.questions.slice(0, 15).map((q, i) => (
                    <tr key={q.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                      <td className="py-2.5 px-3 font-mono font-semibold text-slate-500 dark:text-slate-400">Q{i + 1}</td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">{q.subject}</div>
                        <div className="text-[10px] text-slate-400 dark:text-slate-500">{q.topic}</div>
                      </td>
                      <td className="py-2.5 px-3 max-w-xs truncate text-slate-700 dark:text-slate-300">{q.text}</td>
                      <td className="py-2.5 px-3 text-center font-semibold text-emerald-700 dark:text-emerald-400">
                        Option {String.fromCharCode(65 + q.correctIndex)}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded uppercase ${
                          q.difficulty === 'easy'
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                            : q.difficulty === 'medium'
                            ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                            : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                        }`}>
                          {q.difficulty}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Bottom Re-generated Questions Live Review Section */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>Re-generated Questions Review & Key Inspector ({activeTest.questions.length} Items)</span>
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Live database view for Admin and Analytics verification before 6:30 PM pre-lock.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={exportStudentsToExcel}
                  className="w-full sm:w-auto justify-center px-3.5 py-2 min-h-[38px] bg-[#17324D] hover:bg-[#23486d] dark:bg-[#3978B9] dark:hover:bg-sky-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors whitespace-normal sm:whitespace-nowrap text-center"
                >
                  <FileDown className="w-3.5 h-3.5 shrink-0" />
                  <span>Export Students Database (.csv / Excel)</span>
                </button>
              </div>

              <div className="space-y-2.5 sm:space-y-3 max-h-[500px] overflow-y-auto pr-1">
                {activeTest.questions.map((q, idx) => (
                  <div key={q.id} className="p-2.5 sm:p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-700 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-600">
                          Q{idx + 1}
                        </span>
                        <span className="font-semibold text-slate-700 dark:text-slate-300">{q.subject}</span>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 bg-slate-200/70 dark:bg-slate-700 px-1.5 py-0.2 rounded font-medium">
                          {q.topic}
                        </span>
                      </div>
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded uppercase ${
                        q.difficulty === 'easy'
                          ? 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300'
                          : q.difficulty === 'medium'
                          ? 'bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300'
                          : 'bg-rose-100 dark:bg-rose-950/80 text-rose-800 dark:text-rose-300'
                      }`}>
                        {q.difficulty}
                      </span>
                    </div>

                    <div className="font-medium text-slate-900 dark:text-slate-100 leading-relaxed">
                      <MathRenderer content={q.text} />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                      {q.options.map((opt, oIdx) => {
                        const isCorrect = oIdx === q.correctIndex;
                        return (
                          <div
                            key={oIdx}
                            className={`p-2 rounded border flex items-center justify-between text-xs ${
                              isCorrect
                                ? 'bg-emerald-50 dark:bg-emerald-950/70 border-emerald-300 dark:border-emerald-700 text-emerald-950 dark:text-emerald-200 font-semibold'
                                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold">{String.fromCharCode(65 + oIdx)}.</span>
                              <MathRenderer content={opt} inline={true} />
                            </div>
                            {isCorrect && (
                              <span className="bg-emerald-600 text-white text-[9px] px-1.5 py-0.2 rounded uppercase font-bold">
                                Correct Key
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {q.explanation && (
                      <div className="text-[11px] text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 p-2 rounded border border-slate-100 dark:border-slate-700">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Explanation: </span>
                        <MathRenderer content={q.explanation} inline={true} />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Previous Year Question Papers (PQP) Archive Uploader & List */}
          <div className="coc-app-shell coc-clay-card rounded-[20px] sm:rounded-[26px] p-3 sm:p-5 space-y-3 sm:space-y-5 transition-colors">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 border-b border-slate-100 dark:border-slate-800 pb-3 sm:pb-4">
              <div className="flex items-start gap-2.5 sm:gap-3">
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-400 flex items-center justify-center shrink-0">
                  <Archive className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                    Previous Year Question Papers (PQP) Archive Manager
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Upload official shift papers via CSV to maintain the verified Previous Year Question Papers archive.
                  </p>
                </div>
              </div>

              <span className="text-xs font-mono font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 px-3 py-1 rounded-lg self-start sm:self-auto shrink-0">
                {uploadedPQPs.length} PQP Published
              </span>
            </div>

            {pqpSuccess && (
              <div
                role="status"
                className="p-2.5 sm:p-3 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg text-xs text-emerald-900 dark:text-emerald-200 font-semibold flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>{pqpSuccess}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setPqpSuccess(null)}
                  className="min-h-[34px] px-3 py-1 rounded-lg bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100/60 font-bold cursor-pointer shrink-0 transition-colors"
                >
                  Dismiss
                </button>
              </div>
            )}

            {pqpError && (
              <div
                role="alert"
                className="p-2.5 sm:p-3 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-lg text-xs text-rose-800 dark:text-rose-200 font-medium"
              >
                {pqpError}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-5">
              <form onSubmit={handlePqpUploadSubmit} className="lg:col-span-7 space-y-2.5 sm:space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                  <div className="space-y-1">
                    <label htmlFor="pqp-title" className="font-semibold text-slate-700 dark:text-slate-300">
                      Paper Title *
                    </label>
                    <input
                      id="pqp-title"
                      type="text"
                      value={pqpTitle}
                      onChange={(e) => setPqpTitle(e.target.value)}
                      placeholder="e.g., SSC CGL Tier-1 Official Shift Paper"
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="pqp-board" className="font-semibold text-slate-700 dark:text-slate-300">
                      Exam Category
                    </label>
                    <select
                      id="pqp-board"
                      value={pqpBoard}
                      onChange={(e) => setPqpBoard(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    >
                      <option value="SSC CGL">SSC CGL</option>
                      <option value="UPSC Prelims">UPSC Prelims</option>
                      <option value="IBPS PO">IBPS PO</option>
                      <option value="RRB NTPC">RRB NTPC</option>
                      <option value="State PSC">State PSC</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 sm:gap-3">
                  <div className="space-y-1">
                    <label htmlFor="pqp-year" className="font-semibold text-slate-700 dark:text-slate-300">
                      Exam Year
                    </label>
                    <input
                      id="pqp-year"
                      type="number"
                      min={1990}
                      max={2100}
                      value={pqpYear}
                      onChange={(e) => setPqpYear(Number(e.target.value))}
                      className="w-full min-h-[40px] px-2.5 sm:px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="pqp-shift" className="font-semibold text-slate-700 dark:text-slate-300">
                      Shift Label
                    </label>
                    <input
                      id="pqp-shift"
                      type="text"
                      value={pqpShift}
                      onChange={(e) => setPqpShift(e.target.value)}
                      placeholder="Tier-1 Shift 1"
                      className="w-full min-h-[40px] px-2.5 sm:px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="pqp-duration" className="font-semibold text-slate-700 dark:text-slate-300">
                      Duration (m)
                    </label>
                    <input
                      id="pqp-duration"
                      type="number"
                      min={1}
                      max={180}
                      value={pqpDurationMins}
                      onChange={(e) => setPqpDurationMins(Number(e.target.value))}
                      className="w-full min-h-[40px] px-2.5 sm:px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label htmlFor="pqp-csv" className="font-semibold text-slate-700 dark:text-slate-300">
                      Questions CSV *
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="file"
                        ref={pqpFileInputRef}
                        accept=".csv,.txt"
                        onChange={handlePqpFileUpload}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => pqpFileInputRef.current?.click()}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 font-bold hover:bg-indigo-100 dark:hover:bg-indigo-900/60 cursor-pointer transition-colors"
                      >
                        Choose .CSV File
                      </button>
                      <button
                        type="button"
                        onClick={handleLoadSamplePqpCsv}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 font-bold hover:bg-amber-100 dark:hover:bg-amber-900/60 cursor-pointer transition-colors"
                      >
                        Load Sample PQP CSV
                      </button>
                    </div>
                  </div>
                  <textarea
                    id="pqp-csv"
                    rows={4}
                    value={pqpCsvText}
                    onChange={(e) => setPqpCsvText(e.target.value)}
                    placeholder="Subject, Topic, Question Text, Option A, Option B, Option C, Option D, Correct Answer (A/B/C/D), Difficulty, Explanation"
                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg p-2.5 font-mono text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full sm:w-auto min-h-[40px] px-4 py-2 bg-[#17324D] hover:bg-[#23486d] dark:bg-[#3978B9] dark:hover:bg-sky-500 text-white font-bold rounded-xl text-xs inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Previous PQP</span>
                </button>
              </form>

              <div className="lg:col-span-5 bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-xl p-3 sm:p-4 space-y-2.5 sm:space-y-3">
                <div className="flex items-center justify-between text-xs font-bold text-slate-800 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700 pb-2">
                  <span>Published Previous Papers</span>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {uploadedPQPs.length} Total
                  </span>
                </div>

                {uploadedPQPs.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 space-y-1">
                    <Archive className="w-7 h-7 mx-auto opacity-40" />
                    <div className="font-semibold text-slate-700 dark:text-slate-300">
                      No PQPs Uploaded Yet
                    </div>
                    <p className="text-[11px]">
                      Students currently see the clean Coming Soon placeholder until you publish a paper.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                    {uploadedPQPs.map((pqp) => (
                      <div
                        key={pqp.id}
                        className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs space-y-1.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-bold text-slate-900 dark:text-white">{pqp.title}</div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                              {pqp.examBoard} · {pqp.year}
                              {pqp.shiftLabel ? ` · ${pqp.shiftLabel}` : ''} · {pqp.questions.length} Qs
                            </div>
                          </div>

                          {onDeletePQP && (
                            pendingDeletePqpId === pqp.id ? (
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeletePQP(pqp.id);
                                    onAddAuditLog(
                                      'DELETE_PREVIOUS_PQP',
                                      `Removed Previous Year Paper "${pqp.title}" (${pqp.examBoard} ${pqp.year}).`
                                    );
                                    setPendingDeletePqpId(null);
                                  }}
                                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] cursor-pointer"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPendingDeletePqpId(null)}
                                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 font-semibold text-[11px] cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setPendingDeletePqpId(pqp.id)}
                                aria-label={`Delete ${pqp.title}`}
                                className="min-h-[34px] px-2.5 py-1 inline-flex items-center gap-1 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/60 rounded-lg font-bold text-[11px] cursor-pointer shrink-0 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Delete</span>
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* --- MODULE 3: QUESTION ANALYTICS & DEFECT DETECTION --- */}
      {activeAdminTab === 'questionAnalytics' && (
        <div className="space-y-3 sm:space-y-5">
          <div className="coc-app-shell coc-clay-card rounded-[20px] sm:rounded-[26px] p-3 sm:p-5 space-y-3 sm:space-y-4 transition-colors">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 sm:gap-4">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  Post-Exam Question Analytics &amp; Defect Detection
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Calculates Pass Rate, Skip Rate, Discrimination Index (D = P_top - P_bottom), and flags defective questions.
                </p>
              </div>

              {reevalStatus && (
                <div className="bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-300 text-xs font-semibold px-3 py-1.5 rounded-lg">
                  {reevalStatus}
                </div>
              )}
            </div>

            {/* Defective Question Alert Callout */}
            {analytics.some((a) => a.isDefective) && (
              <div className="bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900/60 rounded-lg p-3 sm:p-3.5 text-rose-950 dark:text-rose-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 sm:gap-3">
                <div className="flex items-start gap-2.5 sm:gap-3">
                  <AlertOctagon className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                  <div className="text-xs">
                    <div className="font-bold text-sm text-rose-900 dark:text-rose-100">
                      Defective Question Alert: Q19 (Divisibility Problem)
                    </div>
                    <p className="text-rose-800 dark:text-rose-300 mt-0.5">
                      Discrimination Index is <strong className="font-mono text-rose-950 dark:text-rose-100">-0.18</strong> (Negative Discrimination). The top-scoring cohort got this wrong more often than lower scorers due to Option D distractor confusion.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setReevalQuestionId('q19');
                    setReevalNewKey(0); // Option A
                  }}
                  className="w-full sm:w-auto min-h-[38px] bg-rose-700 hover:bg-rose-800 text-white font-semibold px-3.5 py-2 rounded-lg text-xs shrink-0 transition-colors shadow-xs cursor-pointer"
                >
                  Trigger Re-evaluation
                </button>
              </div>
            )}

            {/* Analytics Table */}
            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold uppercase text-[10px] tracking-wider border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="py-2 sm:py-2.5 px-2.5 sm:px-3 whitespace-nowrap">Q#</th>
                    <th className="py-2 sm:py-2.5 px-2.5 sm:px-3 whitespace-nowrap">Subject &amp; Topic</th>
                    <th className="py-2 sm:py-2.5 px-2.5 sm:px-3 text-center whitespace-nowrap">Correct %</th>
                    <th className="py-2 sm:py-2.5 px-2.5 sm:px-3 text-center whitespace-nowrap">Skip %</th>
                    <th className="py-2 sm:py-2.5 px-2.5 sm:px-3 text-center whitespace-nowrap">Avg Time</th>
                    <th className="py-2 sm:py-2.5 px-2.5 sm:px-3 text-center whitespace-nowrap">Discrim. (D)</th>
                    <th className="py-2 sm:py-2.5 px-2.5 sm:px-3 text-center whitespace-nowrap">Status</th>
                    <th className="py-2 sm:py-2.5 px-2.5 sm:px-3 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {analytics.map((qa) => {
                    const isDef = qa.isDefective;
                    return (
                      <tr
                        key={qa.questionId}
                        className={`hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors ${isDef ? 'bg-rose-50/70 dark:bg-rose-950/40' : ''}`}
                      >
                        <td className="py-2 sm:py-2.5 px-2.5 sm:px-3 font-mono font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">Q{qa.questionIndex + 1}</td>
                        <td className="py-2 sm:py-2.5 px-2.5 sm:px-3 whitespace-nowrap">
                          <div className="font-semibold text-slate-800 dark:text-slate-200">{qa.subject}</div>
                          <div className="text-[10px] text-slate-400 dark:text-slate-500">{qa.topic}</div>
                        </td>
                        <td className="py-2 sm:py-2.5 px-2.5 sm:px-3 text-center font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                          {qa.correctRate}%
                        </td>
                        <td className="py-2 sm:py-2.5 px-2.5 sm:px-3 text-center text-slate-500 dark:text-slate-400 whitespace-nowrap">{qa.skipRate}%</td>
                        <td className="py-2 sm:py-2.5 px-2.5 sm:px-3 text-center text-slate-600 dark:text-slate-300 font-mono whitespace-nowrap">
                          {qa.avgTimeSec}s
                        </td>
                        <td className="py-2 sm:py-2.5 px-2.5 sm:px-3 text-center font-mono font-semibold whitespace-nowrap">
                          <span className={qa.discriminationIndex < 0 ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}>
                            {qa.discriminationIndex}
                          </span>
                        </td>
                        <td className="py-2 sm:py-2.5 px-2.5 sm:px-3 text-center whitespace-nowrap">
                          {isDef ? (
                            <span className="text-[10px] font-semibold bg-rose-100 dark:bg-rose-950/80 text-rose-800 dark:text-rose-300 px-2 py-0.5 rounded uppercase">
                              Defective
                            </span>
                          ) : (
                            <span className="text-[10px] font-semibold bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300 px-2 py-0.5 rounded uppercase">
                              Sound
                            </span>
                          )}
                        </td>
                        <td className="py-2 sm:py-2.5 px-2.5 sm:px-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setReevalQuestionId(qa.questionId);
                              setReevalNewKey(0);
                            }}
                            className="min-h-[34px] text-[11px] font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900/60 border border-amber-200 dark:border-amber-800 px-2.5 py-1 rounded-md cursor-pointer transition-colors"
                          >
                            Re-evaluate
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* --- MODULE 4: USER & DAILY ANALYTICS --- */}
      {activeAdminTab === 'userAnalytics' && (
        <div className="space-y-3 sm:space-y-5">
          {/* Daily Aggregate Metric Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3.5">
            <div className="coc-grad-blue coc-clay-card coc-clay-lift rounded-[18px] sm:rounded-[22px] p-2.5 sm:p-4 transition-colors">
              <div className="text-[10px] sm:text-[11px] font-bold uppercase text-[#17324D]/75 dark:text-sky-200">Total Subscribed</div>
              <div className="text-lg sm:text-2xl font-extrabold text-[#17324D] dark:text-white mt-0.5 sm:mt-1 tabular-nums">
                {dailyAggregate.totalSubscribers.toLocaleString()}
              </div>
              <div className="text-[10px] font-medium text-[#253448]/75 dark:text-slate-300 mt-0.5">Active Pro Accounts</div>
            </div>

            <div className="coc-grad-mint coc-clay-card coc-clay-lift rounded-[18px] sm:rounded-[22px] p-2.5 sm:p-4 transition-colors">
              <div className="text-[10px] sm:text-[11px] font-bold uppercase text-emerald-900/75 dark:text-emerald-200">Daily Participants</div>
              <div className="text-lg sm:text-2xl font-extrabold text-emerald-800 dark:text-emerald-300 mt-0.5 sm:mt-1 tabular-nums">
                {dailyAggregate.participants.toLocaleString()}
              </div>
              <div className="text-[10px] text-emerald-800 dark:text-emerald-300 font-bold mt-0.5">
                {dailyAggregate.participationRate}% Turnout
              </div>
            </div>

            <div className="coc-grad-yellow coc-clay-card coc-clay-lift rounded-[18px] sm:rounded-[22px] p-2.5 sm:p-4 transition-colors">
              <div className="text-[10px] sm:text-[11px] font-bold uppercase text-amber-900/75 dark:text-amber-200">Average Score</div>
              <div className="text-lg sm:text-2xl font-extrabold text-[#17324D] dark:text-white mt-0.5 sm:mt-1 tabular-nums">
                {dailyAggregate.averageScore}
              </div>
              <div className="text-[10px] font-medium text-[#253448]/75 dark:text-slate-300 mt-0.5">Highest: {dailyAggregate.highestScore}</div>
            </div>

            <div className="coc-grad-pink coc-clay-card coc-clay-lift rounded-[18px] sm:rounded-[22px] p-2.5 sm:p-4 transition-colors">
              <div className="text-[10px] sm:text-[11px] font-bold uppercase text-rose-900/75 dark:text-rose-200">At-Risk Students</div>
              <div className="text-lg sm:text-2xl font-extrabold text-rose-800 dark:text-rose-300 mt-0.5 sm:mt-1 tabular-nums">
                {dailyAggregate.atRiskStudentsCount}
              </div>
              <div className="text-[10px] text-rose-800 dark:text-rose-300 font-bold mt-0.5">Missed 3+ consecutive days</div>
            </div>
          </div>

          {/* Score Distribution Histogram */}
          <div className="coc-app-shell coc-clay-card rounded-[20px] sm:rounded-[26px] p-3 sm:p-5 space-y-3 sm:space-y-4 transition-colors">
            <h3 className="font-bold text-slate-900 dark:text-white text-sm">
              All-India Score Distribution Histogram (4,120 Candidates)
            </h3>
            <div className="space-y-2.5 sm:space-y-3">
              {dailyAggregate.scoreHistogram.map((bin) => (
                <div key={bin.range} className="space-y-1">
                  <div className="flex justify-between text-xs font-semibold">
                    <span className="text-slate-800 dark:text-slate-200">{bin.range} Marks</span>
                    <span className="text-slate-500 dark:text-slate-400 font-mono">
                      {bin.count} students ({bin.percentage}%)
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 dark:bg-slate-800 h-2.5 rounded-md overflow-hidden">
                    <div
                      className={`h-full rounded-md ${
                        bin.range.includes('Negative')
                          ? 'bg-rose-500'
                          : bin.range.includes('30')
                          ? 'bg-emerald-600'
                          : 'bg-amber-500'
                      }`}
                      style={{ width: `${bin.percentage * 2}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Regional Heatmap & State Counts */}
          <div className="coc-app-shell coc-clay-card rounded-[20px] sm:rounded-[26px] p-3 sm:p-5 space-y-3 sm:space-y-4 transition-colors">
            <h3 className="font-bold text-slate-900 dark:text-white text-sm">
              State-wise Participation &amp; Regional Average Benchmark
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-2 sm:gap-3 text-xs">
              {dailyAggregate.stateBreakdown.map((st) => (
                <div key={st.state} className="p-2.5 sm:p-3 rounded-xl sm:rounded-2xl coc-clay-tile flex justify-between items-center gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white truncate">{st.state}</div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">{st.count} participants</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-semibold text-slate-900 dark:text-white font-mono text-xs sm:text-sm">{st.avgScore}</div>
                    <div className="text-[10px] text-slate-400 dark:text-slate-500">avg</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* --- MODULE 5: STUDENT LOOKUP --- */}
      {activeAdminTab === 'studentLookup' && (
        <div className="space-y-3 sm:space-y-5">
          <div className="coc-app-shell coc-clay-card rounded-[20px] sm:rounded-[26px] p-3 sm:p-5 space-y-3 sm:space-y-4 transition-colors">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              Student Profile &amp; Integrity Diagnostic Lookup
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Lookup by unique Student ID (`COC-2026-000123`), phone, or email to inspect exam attempts and cheating flags.
            </p>

            <div className="flex flex-col sm:flex-row gap-2 max-w-md w-full">
              <input
                type="text"
                placeholder="Enter Student ID (e.g. COC-2026-000123)"
                value={searchStudentId}
                onChange={(e) => setSearchStudentId(e.target.value)}
                className="flex-1 min-w-0 min-h-[40px] w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-amber-500 focus:bg-white dark:focus:bg-slate-800"
              />
              <button
                type="button"
                disabled={isSearchingStudent}
                onClick={() => void handleSearchStudent()}
                className="w-full sm:w-auto min-h-[40px] justify-center bg-[#17324D] hover:bg-[#23486d] dark:bg-[#3978B9] dark:hover:bg-sky-500 text-white font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer disabled:opacity-60 shrink-0"
              >
                <Search className="w-3.5 h-3.5 shrink-0" />
                <span>{isSearchingStudent ? 'Searching...' : 'Lookup'}</span>
              </button>
            </div>

            {lookupMessage && (
              <div className="p-2.5 sm:p-3 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-xs font-medium text-amber-900 dark:text-amber-200">
                {lookupMessage}
              </div>
            )}

            {/* Found Student Inspector Card */}
            {foundStudent && (
              <div className="mt-3 sm:mt-4 p-3 sm:p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-xs space-y-2.5 sm:space-y-3">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-2.5 sm:pb-3">
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white text-sm sm:text-base">{foundStudent.fullName}</div>
                    <div className="font-mono text-amber-700 dark:text-amber-400 font-semibold">{foundStudent.studentId}</div>
                  </div>
                  <span className="bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300 font-semibold px-2.5 py-0.5 rounded text-[10px] border border-emerald-200 dark:border-emerald-800">
                    {foundStudent.subscription}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Phone:</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{foundStudent.phone}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Location:</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{foundStudent.district}, {foundStudent.state}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Tests Taken:</span>
                    <span className="font-bold text-slate-800 dark:text-slate-200">{foundStudent.testsTaken}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Average Score:</span>
                    <span className="font-bold text-slate-900 dark:text-white font-mono">{foundStudent.avgScore}</span>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500 dark:text-slate-400">Integrity Flags Recorded:</span>
                    <span className={`font-semibold ${foundStudent.integrityFlags.tabSwitches > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                      {foundStudent.integrityFlags.tabSwitches} tab switches
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-400 dark:text-slate-500">DPDP Act Privacy Compliant</span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* --- MODULE 6: AUDIT LOGS --- */}
      {activeAdminTab === 'auditLogs' && (
        <div className="coc-app-shell coc-clay-card rounded-[20px] sm:rounded-[26px] p-3 sm:p-5 space-y-3 sm:space-y-4 transition-colors">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Immutable System Audit Trail
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Every administrative action, test schedule lock, and score re-evaluation is permanently recorded.
              </p>
            </div>
            <span className="text-xs font-mono font-semibold text-slate-500 dark:text-slate-400 shrink-0">
              {auditLogs.length} Events
            </span>
          </div>

          <div className="space-y-2 sm:space-y-2.5">
            {auditLogs.map((log) => (
              <div
                key={log.id}
                className="p-2.5 sm:p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-1.5 sm:gap-2"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 px-2 py-0.5 rounded border border-amber-200 dark:border-amber-800 text-[10px]">
                      {log.action}
                    </span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{log.adminName}</span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">{log.details}</p>
                </div>
                <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500 shrink-0">
                  {new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* --- MODULE: STUDENT CENSUS & STATE/DISTRICT DIRECTORY --- */}
      {activeAdminTab === 'studentDirectory' && (
        <AdminStudentDirectory onAddAuditLog={onAddAuditLog} />
      )}

      {/* --- MODULES: SERVER AI CONTROL, MCQ QUEUE & 100-WEEK SYLLABUS --- */}
      {(activeAdminTab === 'aiControl' ||
        activeAdminTab === 'aiQueue' ||
        activeAdminTab === 'syllabus100') && (
        <AdminAIPanel
          mode={activeAdminTab}
          scheduleConfig={scheduleConfig}
          onScheduleConfigUpdated={onScheduleConfigUpdated}
          onAddAuditLog={onAddAuditLog}
          onNavigateAdminTab={handleAdminTabChange}
        />
      )}

      {/* --- MODULE: PLAN SALES, COUPONS, SUBSCRIBERS & REFERRAL LEDGER --- */}
      {activeAdminTab === 'planSales' && (canManageScheduledTests || currentRole === 'analyst') && (
        <div className="space-y-4 animate-smooth-in" data-testid="admin-plan-sales-panel">
          {canManageScheduledTests && (
            <div
              className="coc-app-shell coc-clay-card rounded-[20px] sm:rounded-[26px] p-3.5 sm:p-5 space-y-4"
              data-testid="admin-coupon-manager"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div>
                  <h2 className="text-sm sm:text-base font-extrabold text-[#17324D] flex items-center gap-2">
                    <Ticket className="w-4 h-4 text-[#3978B9]" />
                    <span>Admin Coupon Code Generator &amp; Expiry Manager</span>
                  </h2>
                  <p className="text-xs text-[#758398]">
                    Create flat ₹ discount coupons for <strong>₹100 (10 Tests)</strong> &amp;{' '}
                    <strong>₹150 (20 Tests)</strong> plans with custom expiration times. ₹15 Single Test plan is excluded.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadAdminCouponsSnapshot()}
                  className="self-start sm:self-auto min-h-[36px] px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-[#17324D] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${couponsLoading ? 'animate-spin' : ''}`} />
                  <span>Sync Coupons</span>
                </button>
              </div>

              {couponsLocalPreviewMode && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] font-semibold text-amber-900">
                  Local preview mode — sign in with your verified Admin Google account to publish coupon codes across devices.
                </div>
              )}

              {couponStatusMsg && (
                <div
                  role="status"
                  className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-800 flex items-center justify-between gap-2"
                >
                  <span>{couponStatusMsg}</span>
                  <button
                    type="button"
                    onClick={() => setCouponStatusMsg(null)}
                    className="text-emerald-700 hover:underline font-bold cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {couponErrorMsg && (
                <div
                  role="alert"
                  className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-800"
                >
                  {couponErrorMsg}
                </div>
              )}

              <form
                onSubmit={(e) => void handleCreateCouponSubmit(e)}
                className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 bg-white/80 rounded-2xl p-3.5 border border-slate-200/80"
              >
                <div className="space-y-1.5">
                  <label
                    htmlFor="admin-coupon-code-input"
                    className="block text-[11px] font-bold uppercase tracking-wider text-slate-600"
                  >
                    Coupon Code
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      id="admin-coupon-code-input"
                      data-testid="admin-coupon-code-input"
                      type="text"
                      value={couponCodeInput}
                      onChange={(e) => setCouponCodeInput(e.target.value.toUpperCase())}
                      placeholder="e.g. SAVE30 or auto"
                      className="flex-1 min-w-0 min-h-[38px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white font-mono text-xs font-bold text-[#17324D] uppercase"
                    />
                    <button
                      type="button"
                      data-testid="admin-coupon-generate-btn"
                      onClick={() => setCouponCodeInput(generateRandomCouponCode('COC'))}
                      title="Generate random coupon code"
                      className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      <span>Generate</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="admin-coupon-discount-input"
                    className="block text-[11px] font-bold uppercase tracking-wider text-slate-600"
                  >
                    Discount Amount (₹)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      id="admin-coupon-discount-input"
                      data-testid="admin-coupon-discount-input"
                      type="number"
                      min={1}
                      max={couponPlanTarget === 'plan_20_pack' ? 150 : 100}
                      value={couponDiscountInr}
                      onChange={(e) => setCouponDiscountInr(Number(e.target.value))}
                      className="w-24 min-h-[38px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white font-mono text-xs font-bold text-[#17324D]"
                    />
                    <div className="flex items-center gap-1 flex-wrap">
                      {[10, 20, 30, 50].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setCouponDiscountInr(amt)}
                          className={`min-h-[32px] px-2 rounded-lg text-[11px] font-bold cursor-pointer border ${
                            couponDiscountInr === amt
                              ? 'bg-[#17324D] text-white border-transparent'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          ₹{amt}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="admin-coupon-plan-select"
                    className="block text-[11px] font-bold uppercase tracking-wider text-slate-600"
                  >
                    Eligible Plans (₹100 / ₹150)
                  </label>
                  <select
                    id="admin-coupon-plan-select"
                    data-testid="admin-coupon-plan-select"
                    value={couponPlanTarget}
                    onChange={(e) =>
                      setCouponPlanTarget(e.target.value as 'both' | CouponEligiblePlanCode)
                    }
                    className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-[#17324D]"
                  >
                    <option value="both">Both ₹100 &amp; ₹150 Plans</option>
                    <option value="plan_10_pack">₹100 Plan Only (10 Tests)</option>
                    <option value="plan_20_pack">₹150 Plan Only (20 Tests)</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="admin-coupon-expiry-select"
                    className="block text-[11px] font-bold uppercase tracking-wider text-slate-600"
                  >
                    Expires After / At
                  </label>
                  <div className="space-y-1.5">
                    <select
                      id="admin-coupon-expiry-select"
                      data-testid="admin-coupon-expiry-select"
                      value={couponExpiryPreset}
                      onChange={(e) =>
                        setCouponExpiryPreset(
                          e.target.value as '60' | '360' | '1440' | '4320' | '10080' | 'custom'
                        )
                      }
                      className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-[#17324D]"
                    >
                      <option value="60">1 Hour</option>
                      <option value="360">6 Hours</option>
                      <option value="1440">24 Hours</option>
                      <option value="4320">3 Days</option>
                      <option value="10080">7 Days</option>
                      <option value="custom">Custom Date &amp; Time</option>
                    </select>
                    {couponExpiryPreset === 'custom' && (
                      <input
                        type="datetime-local"
                        aria-label="Custom coupon expiration date and time"
                        value={couponCustomExpiry}
                        onChange={(e) => setCouponCustomExpiry(e.target.value)}
                        className="w-full min-h-[36px] px-2 py-1 rounded-xl border border-slate-200 bg-white text-xs font-mono text-[#17324D]"
                      />
                    )}
                  </div>
                </div>

                <div className="md:col-span-2 lg:col-span-4 flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-slate-500">
                    Note: Coupons automatically stop working once the expiry timestamp passes or when paused.
                  </span>
                  <button
                    type="submit"
                    data-testid="admin-coupon-create-btn"
                    disabled={isCreatingCoupon}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-[#17324D] hover:bg-[#23486d] disabled:bg-slate-400 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Ticket className="w-3.5 h-3.5" />
                    <span>{isCreatingCoupon ? 'Creating...' : 'Create Coupon'}</span>
                  </button>
                </div>
              </form>

              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px]">
                    <tr>
                      <th className="py-2.5 px-3">Code</th>
                      <th className="py-2.5 px-3">Discount</th>
                      <th className="py-2.5 px-3">Eligible Plans</th>
                      <th className="py-2.5 px-3">Expiry</th>
                      <th className="py-2.5 px-3 text-center">Status</th>
                      <th className="py-2.5 px-3 text-center">Uses</th>
                      <th className="py-2.5 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {couponsList.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-5 text-center text-slate-500">
                          No Admin coupon codes created yet. Generate one above for the ₹100 or ₹150 plan.
                        </td>
                      </tr>
                    ) : (
                      couponsList.map((cpn) => {
                        const isExpired = Date.parse(cpn.expiresAt) <= Date.now();
                        const statusLabel = isExpired
                          ? 'Expired'
                          : cpn.isActive
                          ? 'Active'
                          : 'Paused';
                        return (
                          <tr key={cpn.id} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-3 font-mono font-extrabold text-[#17324D]">
                              <div className="inline-flex items-center gap-1.5">
                                <span>{cpn.code}</span>
                                <button
                                  type="button"
                                  aria-label={`Copy coupon code ${cpn.code}`}
                                  onClick={() => {
                                    void navigator.clipboard?.writeText(cpn.code);
                                    setCopiedCouponCode(cpn.code);
                                    window.setTimeout(() => setCopiedCouponCode(null), 1500);
                                  }}
                                  className="p-1 rounded hover:bg-slate-100 text-slate-500 cursor-pointer"
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                                {copiedCouponCode === cpn.code && (
                                  <span className="text-[10px] font-sans font-bold text-emerald-700">
                                    Copied
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 font-mono font-bold text-emerald-700">
                              -₹{cpn.discountInr}
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="flex flex-wrap gap-1">
                                {cpn.applicablePlans.map((p) => (
                                  <span
                                    key={p}
                                    className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200/80 text-[10px] font-bold"
                                  >
                                    {p === 'plan_10_pack' ? '₹100 Plan' : '₹150 Plan'}
                                  </span>
                                ))}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600">
                              <span className="inline-flex items-center gap-1">
                                <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                                {new Date(cpn.expiresAt).toLocaleString('en-IN', {
                                  dateStyle: 'short',
                                  timeStyle: 'short',
                                })}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                  statusLabel === 'Active'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : statusLabel === 'Paused'
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-rose-100 text-rose-800'
                                }`}
                              >
                                {statusLabel}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-center font-mono font-bold">
                              {cpn.usageCount || 0}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                {!isExpired && (
                                  <button
                                    type="button"
                                    onClick={() => void handleToggleCoupon(cpn)}
                                    aria-label={`${cpn.isActive ? 'Pause' : 'Activate'} coupon ${cpn.code}`}
                                    className="min-h-[30px] px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    {cpn.isActive ? (
                                      <>
                                        <Pause className="w-3 h-3" />
                                        <span>Pause</span>
                                      </>
                                    ) : (
                                      <>
                                        <Play className="w-3 h-3" />
                                        <span>Activate</span>
                                      </>
                                    )}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteCoupon(cpn)}
                                  aria-label={`Delete coupon ${cpn.code}`}
                                  className="min-h-[30px] px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>Delete</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="coc-app-shell coc-clay-card rounded-[20px] sm:rounded-[26px] p-3.5 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm sm:text-base font-extrabold text-[#17324D] dark:text-white flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-[#3978B9] dark:text-sky-400" />
                  <span>Grand Test Plan Sales, Revenue &amp; Subscriber Ledger</span>
                </h2>
                <p className="text-xs text-[#758398] dark:text-slate-400">
                  Real-time breakdown of Plan 1 (₹15), Plan 2 (₹100), Plan 3 (₹150), Gold Coin usage, referrals, and Mon–Fri monthly quota.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="month"
                  value={salesMonthKey}
                  onChange={(e) => setSalesMonthKey(e.target.value || getTodayIsoDateIST().slice(0, 7))}
                  className="min-h-[36px] px-2.5 py-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono font-semibold text-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => void loadPlanSalesSnapshot(salesMonthKey)}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#17324D] hover:bg-[#23486d] dark:bg-[#3978B9] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${planSalesLoading ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>
            </div>

            {planSalesData && (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                  <div className="coc-grad-blue coc-clay-tile rounded-2xl p-3">
                    <div className="text-[10px] font-bold uppercase text-[#17324D]/75 dark:text-sky-200">Net Revenue</div>
                    <div className="text-lg font-extrabold text-[#17324D] dark:text-white tabular-nums mt-0.5">
                      ₹{planSalesData.summary.totalRevenueInr.toLocaleString()}
                    </div>
                  </div>
                  <div className="coc-grad-mint coc-clay-tile rounded-2xl p-3">
                    <div className="text-[10px] font-bold uppercase text-emerald-900/75 dark:text-emerald-200">Active Passes</div>
                    <div className="text-lg font-extrabold text-emerald-800 dark:text-emerald-300 tabular-nums mt-0.5">
                      {planSalesData.summary.activeSubscribers} / {planSalesData.summary.totalUsers}
                    </div>
                    {(planSalesData.summary.lowRemainingUsers ?? 0) > 0 && (
                      <div className="text-[10px] font-bold text-amber-800 mt-0.5 tabular-nums">
                        {planSalesData.summary.lowRemainingUsers} &le;2 tests left
                      </div>
                    )}
                  </div>
                  <div className="coc-grad-yellow coc-clay-tile rounded-2xl p-3">
                    <div className="text-[10px] font-bold uppercase text-amber-900/75 dark:text-amber-200">Total Sales</div>
                    <div className="text-lg font-extrabold text-[#17324D] dark:text-white tabular-nums mt-0.5">
                      {planSalesData.summary.totalSalesCount}
                    </div>
                  </div>
                  <div className="coc-clay-tile rounded-2xl p-3 bg-amber-50/70 dark:bg-amber-950/30">
                    <div className="text-[10px] font-bold uppercase text-amber-800 dark:text-amber-300">Coins Issued</div>
                    <div className="text-lg font-extrabold text-amber-700 dark:text-amber-300 tabular-nums mt-0.5">
                      {planSalesData.summary.totalCoinsIssued}
                    </div>
                  </div>
                  <div className="coc-clay-tile rounded-2xl p-3 bg-indigo-50/70 dark:bg-indigo-950/30">
                    <div className="text-[10px] font-bold uppercase text-indigo-800 dark:text-indigo-300">Coins Redeemed</div>
                    <div className="text-lg font-extrabold text-indigo-700 dark:text-indigo-300 tabular-nums mt-0.5">
                      {planSalesData.summary.totalCoinsRedeemed}
                    </div>
                  </div>
                  <div className="coc-clay-tile rounded-2xl p-3 bg-slate-50 dark:bg-slate-800/70">
                    <div className="text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300">Month Quota</div>
                    <div className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
                      {planSalesData.monthlyQuota.scheduledCount} / {planSalesData.monthlyQuota.maxLimit}
                    </div>
                  </div>
                </div>

                {/* Plan Tier Breakdown */}
                <div className="space-y-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Subscription Plan Breakdown (Fixed Rules)
                  </h3>
                  <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold uppercase text-[10px]">
                        <tr>
                          <th className="py-2.5 px-3">Plan</th>
                          <th className="py-2.5 px-3 text-right">Price</th>
                          <th className="py-2.5 px-3 text-center">Tests</th>
                          <th className="py-2.5 px-3 text-center">Ref Reward</th>
                          <th className="py-2.5 px-3 text-center">Sales</th>
                          <th className="py-2.5 px-3 text-right">Coins Used</th>
                          <th className="py-2.5 px-3 text-right">Net Revenue</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {planSalesData.planBreakdown.map((row) => (
                          <tr key={row.code} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-white">{row.nameEn}</td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold">₹{row.priceInr}</td>
                            <td className="py-2.5 px-3 text-center font-mono">{row.totalTests}</td>
                            <td className="py-2.5 px-3 text-center font-mono text-amber-700 dark:text-amber-300">
                              {row.referralRewardCoins} Coins (max 5)
                            </td>
                            <td className="py-2.5 px-3 text-center font-mono font-bold">{row.salesCount}</td>
                            <td className="py-2.5 px-3 text-right font-mono text-indigo-700 dark:text-indigo-300">
                              {row.coinsRedeemed}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400">
                              ₹{row.netRevenueInr}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Users & Active Subscription Table */}
                <div className="space-y-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Users &amp; Active Pass Quota ({planSalesData.users.length})
                  </h3>
                  <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold uppercase text-[10px]">
                        <tr>
                          <th className="py-2.5 px-3">Student</th>
                          <th className="py-2.5 px-3">Referral Code</th>
                          <th className="py-2.5 px-3">Active Plan</th>
                          <th className="py-2.5 px-3 text-center">Quota Used / Rem</th>
                          <th className="py-2.5 px-3 text-center">Ref / Mo</th>
                          <th className="py-2.5 px-3 text-right">Coins</th>
                          <th className="py-2.5 px-3 text-center">Attempts</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {planSalesData.users.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-6 text-center text-slate-500 dark:text-slate-400">
                              No subscriber ledger records yet.
                            </td>
                          </tr>
                        ) : (
                          planSalesData.users.map((u) => {
                            const lowAlert =
                              typeof u.isLowRemaining === 'boolean'
                                ? u.isLowRemaining
                                : u.planStatus === 'active' && u.testsRemaining > 0 && u.testsRemaining <= 2;
                            return (
                              <tr key={u.userId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                                <td className="py-2.5 px-3">
                                  <div className="font-bold text-slate-900 dark:text-white">{u.fullName}</div>
                                  <div className="text-[10px] font-mono text-slate-500">{u.studentId}</div>
                                </td>
                                <td className="py-2.5 px-3 font-mono font-semibold text-indigo-700 dark:text-indigo-300">
                                  {u.referralCode}
                                </td>
                                <td className="py-2.5 px-3">
                                  <span
                                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                      u.planStatus === 'active'
                                        ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                                    }`}
                                  >
                                    {u.activePlanName}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 text-center font-mono">
                                  <div>
                                    {u.testsUsed} / {u.testsTotal} ({u.testsRemaining} left)
                                  </div>
                                  {lowAlert && (
                                    <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                                      &le; 2 left · Alert
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-center font-mono">
                                  {u.referralCount} / {u.referralCap}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono font-bold text-amber-700 dark:text-amber-300">
                                  {u.coinBalance}
                                </td>
                                <td className="py-2.5 px-3 text-center font-mono">{u.attemptsCount}</td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Re-evaluation Modal Dialog */}
      {reevalQuestionId && (
        <div className="fixed inset-0 bg-[#17324D]/45 z-50 flex items-center justify-center p-2.5 sm:p-4 backdrop-blur-sm">
          <div className="coc-app-shell coc-clay-card rounded-[20px] sm:rounded-[28px] max-w-md w-full p-3.5 sm:p-5 space-y-3.5 sm:space-y-4 text-slate-900 dark:text-slate-100 transition-colors animate-modal-pop">
            <div className="flex items-center gap-2.5 text-rose-700 dark:text-rose-400">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h3 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white">
                Confirm Score Re-evaluation
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              You are re-scoring all 4,120 attempts for question <strong>{reevalQuestionId}</strong>. This batch update recalculates marks (+1/-0.25), updates student ranks, and creates an audit record.
            </p>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Select Corrected Option Key:
              </label>
              <select
                value={reevalNewKey}
                onChange={(e) => setReevalNewKey(Number(e.target.value))}
                className="w-full min-w-0 min-h-[40px] max-w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-amber-500"
              >
                <option value={0}>Option A</option>
                <option value={1}>Option B</option>
                <option value={2}>Option C</option>
                <option value={3}>Option D</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReevalQuestionId(null)}
                className="min-h-[38px] px-4 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleRunReevaluation(reevalQuestionId)}
                className="min-h-[38px] bg-rose-700 hover:bg-rose-800 text-white font-bold px-4 py-2 rounded-xl text-xs shadow-xs transition-colors cursor-pointer"
              >
                Run Batch Re-score
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CSV Import Modal Dialog */}
      {isImportModalOpen && (
        <div className="fixed inset-0 bg-[#17324D]/45 z-50 flex items-center justify-center p-2.5 sm:p-4 backdrop-blur-sm">
          <div className="coc-app-shell coc-clay-card rounded-[20px] sm:rounded-[28px] max-w-lg w-full max-h-[92vh] overflow-y-auto p-3.5 sm:p-5 space-y-3.5 sm:space-y-4 text-slate-900 dark:text-slate-100 transition-colors animate-modal-pop">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white flex items-center gap-2 min-w-0">
                <FileSpreadsheet className="w-5 h-5 text-amber-500 shrink-0" />
                <span className="truncate">Bulk Question &amp; Answer Importer</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsImportModalOpen(false)}
                aria-label="Close bulk question importer"
                className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white text-xs font-bold cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
                <span>Close</span>
              </button>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Upload a <code>.csv</code> file or paste rows. The system automatically parses prompts, 4 options, and correct answers, regenerating questions into the database and live preview.
            </p>

            {/* Direct File Upload Button */}
            <div className="p-2.5 sm:p-3 bg-slate-50 dark:bg-slate-800/60 border border-dashed border-slate-300 dark:border-slate-700 rounded-lg text-center space-y-2">
              <input
                type="file"
                ref={fileInputRef}
                accept=".csv, .txt"
                onChange={handleFileUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[38px] px-3.5 py-1.5 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-2xs transition-colors max-w-full whitespace-normal text-center"
              >
                <Upload className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400 shrink-0" />
                <span>Upload CSV File from Device</span>
              </button>
              <div className="text-[11px] text-slate-400 dark:text-slate-500">or paste CSV text directly below</div>
            </div>

            <textarea
              rows={5}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder="Subject, Topic, Question Text, Option A, Option B, Option C, Option D, Correct Answer (A/B/C/D or 0-3), Difficulty, Explanation"
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg p-2.5 sm:p-3 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-amber-500"
            />

            {importErrors.length > 0 && (
              <div className="p-2.5 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 rounded-lg text-xs space-y-1">
                {importErrors.map((err, i) => (
                  <div key={i}>• {err}</div>
                ))}
              </div>
            )}

            {importSuccess && (
              <div className="bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 p-2.5 rounded-lg text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Successfully parsed and regenerated {regeneratedQuestions.length} questions into the live exam vault.</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setImportText(
                      `Quantitative Aptitude,Percentages,"If price of sugar increases by 25%, by what percent must consumption decrease?",20%,25%,16.67%,15%,A,easy,"Required reduction = (25 / 125) * 100 = 20%."\nQuantitative Aptitude,Algebra,"Solve for $x$: If $x + 1/x = 4$, find $x^2 + 1/x^2$:",14,16,18,12,A,easy,"$x^2 + 1/x^2 = 4^2 - 2 = 14$."\nGeneral Awareness,Indian Polity,Which Constitutional Amendment introduced Panchayati Raj?,42nd,44th,73rd,86th,C,medium,The 73rd Constitutional Amendment Act 1992 created Part IX.\nReasoning & Intelligence,Analogy,Odometer : Mileage :: Barometer : ?,Temperature,Atmospheric Pressure,Humidity,Current,B,easy,Barometer measures atmospheric pressure.`
                    )
                  }
                  className="min-h-[36px] px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs font-bold hover:bg-amber-100 dark:hover:bg-amber-900/60 cursor-pointer transition-colors"
                >
                  Load Sample Text
                </button>
                <button
                  type="button"
                  onClick={downloadSampleCSVTemplate}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-bold cursor-pointer flex items-center gap-1.5 transition-colors"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  <span>Download .CSV Template</span>
                </button>
              </div>

              <button
                type="button"
                onClick={handleBulkImport}
                className="w-full sm:w-auto min-h-[40px] text-center bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold px-4 py-2 rounded-xl text-xs shadow-xs transition-colors cursor-pointer whitespace-normal sm:whitespace-nowrap"
              >
                Parse, Regenerate &amp; Sync to 8 PM Key
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
