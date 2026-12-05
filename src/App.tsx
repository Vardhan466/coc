/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Attempt,
  AuditLogEntry,
  PreviousYearPaper,
  QuestionAnalytic,
  SmartTriggerNotification,
  StudentProgressStats,
  SubjectTag,
  TestPaper,
  UserProfile,
  UserRole,
} from './types';
import {
  INITIAL_AUDIT_LOGS,
  INITIAL_DAILY_AGGREGATE,
  INITIAL_QUESTION_ANALYTICS,
  INITIAL_TEST_PAPERS,
  INITIAL_USER_PROFILE,
  SAMPLE_40_QUESTIONS,
} from './data/mockExamData';
import {
  TARGET_LEADERBOARD_COHORT_SIZE,
  buildDynamicDailyLeaderboard,
  loadLocalRealLeaderboardAttempts,
  mergeLiveLeaderboardAttempts,
  saveLocalRealLeaderboardAttempt,
} from './utils/dailyLeaderboard';
import { addMistakesFromAttempt } from './utils/errorBookStorage';
import { recordDemoPracticeAttempt } from './utils/demoTestEngine';
import { balanceQuestionSetOptions } from './utils/questionOptions';
import { getISTNowParts, getTodayIsoDateIST, isDailyExamWindowLive } from './utils/istTime';
import { getUploadedPQPs, saveUploadedPQPs } from './utils/keySheetStorage';
import {
  saveAttemptToFirestore,
  syncUserProfileToFirestore,
  syncUserProgressToFirestore,
  getUserProgressFromFirestore,
  subscribeToPQPs,
  savePQPToFirestore,
  deletePQPFromFirestore,
  subscribeToAuthChanges,
  signOutFirebase,
  completeGoogleRedirectSignIn,
  hydrateProfileForSignedInFirebaseUser,
  isInteractiveFirebaseAuthActive,
  publishLeaderboardEntry,
  subscribeToDailyLeaderboard,
  subscribeToScheduledTests,
  saveScheduledTestToFirestore,
  deleteScheduledTestFromFirestore,
} from './utils/firebaseAuth';
import { isBuiltInLocalAccountUid } from './utils/googleAuthHelpers';
import { auth } from './firebase';
import { applyReferralReward } from './utils/gamification';
import { generateSmartTriggers } from './utils/smartTriggers';
import {
  applyReadStateToNotifications,
  loadReadNotificationIds,
  markNotificationIdsRead,
} from './utils/notificationState';
import { stopMediaStreamTracks } from './utils/proctoring';
import {
  fetchPublicSystemConfig,
  fetchCurrentDailyExamPaper,
  gradeDailyExamServer,
  fetchScheduledTestsResult,
  createAdminScheduledTest,
  deleteAdminScheduledTest,
  syncStudentDirectoryRecord,
  fetchGrandTestWalletState,
  startGrandTestServer,
  submitGrandTestServer,
  type PublicSystemConfigResponse,
} from './utils/aiApiClient';
import {
  isWeekdayMonToFri,
  validateGrandTestScheduleDate,
} from './utils/grandTestEngine';
import {
  EMPTY_WALLET_STATE,
  consumeTestFromActiveSubscription,
  hydrateWalletStateWithServer,
  loadUserWalletState,
  saveUserWalletState,
  type UserWalletState,
} from './utils/subscriptionStore';
import type { PlanCode } from './types/grandTest';
import {
  filterVisibleAdminScheduledTests,
  isAdminAuthorizedForScheduledTests,
  reconcileAdminScheduledTests,
  stampAdminScheduledTestMetadata,
} from './utils/scheduledTestsPolicy';
import { evaluateDueNotifications } from './utils/notificationScheduler';
import {
  dispatchAppNotification,
  dismissAppNotificationsByPrefix,
  getNotificationPrefs,
  getSentNotificationLog,
  markNotificationSent,
} from './utils/notifications';
import {
  getSpeedPracticeSessions,
} from './utils/speedPracticeStorage';
import type {
  DailyExamScheduleConfig,
  SpeedPracticeSessionRecord,
} from './types/aiSystem';
import {
  getStudentProgressForUser,
  saveStudentProgressForUser,
  recordTestAttemptInProgress,
  EMPTY_STUDENT_PROGRESS,
} from './utils/studentProgressStorage';

import { Header } from './components/Header';
import { BottomNav } from './components/BottomNav';
import { Sidebar, type StudentNavTab } from './components/Sidebar';
import { DashboardHeader } from './components/DashboardHeader';
import { StudentBentoDashboard } from './components/StudentBentoDashboard';
import {
  SubjectsExplorerView,
  AchievementsHubView,
} from './components/SubjectsAndAchievementsView';
import { TestsView } from './components/TestsView';
import { ResultsView } from './components/ResultsView';
import { ProgressView } from './components/ProgressView';
import { ProfileView } from './components/ProfileView';
import { ExamRunner } from './components/ExamRunner';
import { AdminDashboard, type AdminTabId } from './components/AdminDashboard';
import { SettingsModal } from './components/SettingsModal';
import { LandingPage } from './components/LandingPage';
import { AuthModal } from './components/AuthModal';
import { CustomTestResultsView } from './components/CustomTestResultsView';
import { NotificationBanner } from './components/NotificationBanner';
import { CameraProctoringModal } from './components/CameraProctoringModal';
import { PlansModal } from './components/PlansModal';
import { CheckoutModal } from './components/CheckoutModal';
import { WalletModal } from './components/WalletModal';
import {
  EXIT_CONFIRM_WINDOW_MS,
  pushNavHistoryEntry,
  resolveAppBackNavigation,
  type NavHistoryEntry,
} from './utils/navigationHistory';
import { X, LayoutDashboard, Clock, BookOpen, Trophy, Award, BarChart3, Settings, LogOut } from 'lucide-react';

const getUserStorageId = (u?: UserProfile | null): string =>
  u?.uid || u?.studentId || 'guest';

const readCustomAttemptsForUser = (userKey: string): Record<string, Attempt> => {
  try {
    const stored = localStorage.getItem(`coc_custom_attempts_${userKey}`);
    if (stored) {
      return JSON.parse(stored);
    }
  } catch {}
  return {};
};

export default function App() {
  // Authentication & Session Persistence
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    try {
      return localStorage.getItem('coc_is_authenticated') === 'true';
    } catch {
      return false;
    }
  });

  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'signup'>('login');
  const [incomingReferralCode] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('ref') || params.get('challenge');
    } catch {
      return null;
    }
  });

  const [user, setUser] = useState<UserProfile>(() => {
    try {
      const stored = localStorage.getItem('coc_auth_user');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && typeof parsed === 'object') {
          return {
            ...INITIAL_USER_PROFILE,
            ...parsed,
            address: {
              ...INITIAL_USER_PROFILE.address,
              ...(parsed.address && typeof parsed.address === 'object' ? parsed.address : {}),
            },
            language: 'en',
          };
        }
      }
    } catch {}
    return { ...INITIAL_USER_PROFILE, language: 'en' };
  });

  const isAuthenticatedRef = useRef(isAuthenticated);
  const userRef = useRef(user);
  useEffect(() => {
    isAuthenticatedRef.current = isAuthenticated;
    userRef.current = user;
  }, [isAuthenticated, user]);

  // Current role is derived 100% strictly from user profile (no out-of-sync simulation state)
  const currentRole: UserRole = user?.role || 'student';
  const isAdminRole = currentRole !== 'student';
  const activeUserId = getUserStorageId(user);
  const [readTriggerIds, setReadTriggerIds] = useState<string[]>(() =>
    loadReadNotificationIds(getUserStorageId(user))
  );
  const [walletState, setWalletState] = useState<UserWalletState>(() =>
    loadUserWalletState(getUserStorageId(user))
  );
  const [isPlansOpen, setIsPlansOpen] = useState<boolean>(false);
  const [isWalletOpen, setIsWalletOpen] = useState<boolean>(false);
  const [checkoutPlanCode, setCheckoutPlanCode] = useState<PlanCode | null>(null);
  const [walletHydratedUid, setWalletHydratedUid] = useState<string | null>(null);
  const notifiedBuyPlanKeyRef = useRef<string | null>(null);
  const notifiedLowTestsKeyRef = useRef<string | null>(null);
  const activeGrandTestAttemptIdRef = useRef<string | null>(null);

  useEffect(() => {
    setReadTriggerIds(loadReadNotificationIds(activeUserId));
    setWalletState(loadUserWalletState(activeUserId));
  }, [activeUserId]);

  useEffect(() => {
    if (!isAuthenticated || isAdminRole || !activeUserId || activeUserId === 'guest') return;
    let cancelled = false;
    void fetchGrandTestWalletState({
      userId: activeUserId,
      studentId: user.studentId,
      fullName: user.fullName,
      email: user.email,
      referralCode: user.referralCode || user.studentId,
      referredByCode: user.referredBy || incomingReferralCode || null,
    })
      .then((serverWallet) => {
        if (!cancelled && serverWallet) {
          setWalletState(hydrateWalletStateWithServer(activeUserId, serverWallet));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setWalletHydratedUid(activeUserId);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [
    isAuthenticated,
    isAdminRole,
    activeUserId,
    user.studentId,
    user.fullName,
    user.email,
    user.referralCode,
    user.referredBy,
    incomingReferralCode,
  ]);

  const [currentSimulatedTime, setCurrentSimulatedTime] = useState<string>(
    () => getISTNowParts().hhmm
  );

  useEffect(() => {
    const syncClock = () => setCurrentSimulatedTime(getISTNowParts().hhmm);
    syncClock();
    const timer = window.setInterval(syncClock, 15000);
    return () => window.clearInterval(timer);
  }, []);

  const [activeTab, setActiveTab] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('coc_active_tab');
      if (!saved || saved === 'practice') {
        localStorage.removeItem('coc_practice_subtab');
        localStorage.removeItem('coc_practice_topic');
        if (saved === 'practice') localStorage.setItem('coc_active_tab', 'dashboard');
        return 'dashboard';
      }
      return saved;
    } catch {
      return 'dashboard';
    }
  });
  const [adminActiveTab, setAdminActiveTab] = useState<AdminTabId>(() => {
    try {
      return (localStorage.getItem('coc_active_admin_tab') as AdminTabId) || 'testManager';
    } catch {
      return 'testManager';
    }
  });
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);
  const [isDashboardModalOpen, setIsDashboardModalOpen] = useState<boolean>(false);
  const [closeDashboardModalSignal, setCloseDashboardModalSignal] = useState<number>(0);
  const [backToastMessage, setBackToastMessage] = useState<string | null>(null);
  const [publicConfig, setPublicConfig] = useState<PublicSystemConfigResponse | null>(null);
  const [speedSessions, setSpeedSessions] = useState<SpeedPracticeSessionRecord[]>(() =>
    getSpeedPracticeSessions(activeUserId)
  );

  const navBackStackRef = useRef<NavHistoryEntry[]>([]);
  const lastRootBackAtRef = useRef<number | null>(null);
  const backToastTimerRef = useRef<number | null>(null);
  const isAllowingExitRef = useRef<boolean>(false);

  const showBackToast = useCallback((msg: string) => {
    setBackToastMessage(msg);
    if (backToastTimerRef.current !== null) {
      window.clearTimeout(backToastTimerRef.current);
    }
    backToastTimerRef.current = window.setTimeout(() => {
      setBackToastMessage(null);
      backToastTimerRef.current = null;
    }, EXIT_CONFIRM_WINDOW_MS);
  }, []);

  const clearBackToast = useCallback(() => {
    if (backToastTimerRef.current !== null) {
      window.clearTimeout(backToastTimerRef.current);
      backToastTimerRef.current = null;
    }
    setBackToastMessage(null);
  }, []);

  const scrollToTop = () => {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  const persistAdminTab = useCallback((tab: AdminTabId) => {
    setAdminActiveTab(tab);
    try {
      localStorage.setItem('coc_active_admin_tab', tab);
    } catch {}
  }, []);

  const handleSetActiveTab = (tab: string) => {
    const prevEntry: NavHistoryEntry = {
      tab: activeTab,
      adminTab: isAdminRole ? adminActiveTab : undefined,
    };
    const nextEntry: NavHistoryEntry = {
      tab,
      adminTab: isAdminRole ? adminActiveTab : undefined,
    };
    navBackStackRef.current = pushNavHistoryEntry(navBackStackRef.current, prevEntry, nextEntry);
    lastRootBackAtRef.current = null;
    clearBackToast();

    setViewingCustomResultTest(null);
    setActiveTab(tab);
    scrollToTop();
    try {
      localStorage.setItem('coc_active_tab', tab);
    } catch {}
  };

  const handleAdminTabSelect = (nextAdminTab: AdminTabId) => {
    if (nextAdminTab !== adminActiveTab) {
      const prevEntry: NavHistoryEntry = {
        tab: activeTab,
        adminTab: adminActiveTab,
      };
      const nextEntry: NavHistoryEntry = {
        tab: activeTab,
        adminTab: nextAdminTab,
      };
      navBackStackRef.current = pushNavHistoryEntry(navBackStackRef.current, prevEntry, nextEntry);
      lastRootBackAtRef.current = null;
      clearBackToast();
    }
    persistAdminTab(nextAdminTab);
  };

  // Settings modal state
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  // Enforce Light Mode only
  useEffect(() => {
    document.documentElement.classList.remove('dark');
    try {
      localStorage.removeItem('coc_theme');
    } catch {}
  }, []);

  const serverSchedStateRef = useRef<{ ok: boolean; tests: TestPaper[] }>({
    ok: false,
    tests: [],
  });
  const firestoreSchedStateRef = useRef<{ active: boolean; tests: TestPaper[] }>({
    active: false,
    tests: [],
  });

  const persistLocalCustomTests = (tests: TestPaper[]) => {
    try {
      const validCustom = filterVisibleAdminScheduledTests(tests);
      if (validCustom.length === 0) {
        localStorage.removeItem('coc_custom_tests');
      } else {
        localStorage.setItem('coc_custom_tests', JSON.stringify(validCustom));
      }
    } catch {}
  };

  // Start strictly with Daily Exam only; custom scheduled exams appear ONLY when admin creates them.
  const [testPapers, setTestPapers] = useState<TestPaper[]>(() => {
    try {
      const stored = localStorage.getItem('coc_custom_tests');
      if (stored) {
        const parsed = JSON.parse(stored);
        const validStored = Array.isArray(parsed)
          ? filterVisibleAdminScheduledTests(parsed)
          : [];
        if (validStored.length > 0) {
          return [INITIAL_TEST_PAPERS[0], ...validStored];
        }
        localStorage.removeItem('coc_custom_tests');
      }
    } catch {}
    return [INITIAL_TEST_PAPERS[0]];
  });

  const refreshServerExamState = useCallback(async () => {
    try {
      const [pubCfg, dailyPaper, schedRes] = await Promise.all([
        fetchPublicSystemConfig().catch(() => null),
        fetchCurrentDailyExamPaper().catch(() => null),
        fetchScheduledTestsResult(),
      ]);
      if (pubCfg) {
        setPublicConfig(pubCfg);
      }
      serverSchedStateRef.current = schedRes;

      setTestPapers((prev) => {
        const combinedCustom = reconcileAdminScheduledTests({
          localTests: prev,
          serverTests: schedRes.tests,
          serverFetchOk: schedRes.ok,
          firestoreTests: firestoreSchedStateRef.current.tests,
          firestoreActive: firestoreSchedStateRef.current.active,
        });
        persistLocalCustomTests(combinedCustom);

        const basePrimary: TestPaper =
          dailyPaper && Array.isArray(dailyPaper.questions) && dailyPaper.questions.length > 0
            ? { ...INITIAL_TEST_PAPERS[0], ...dailyPaper, isCustomScheduled: false }
            : prev[0];

        return [basePrimary, ...combinedCustom];
      });
    } catch {
      // Offline paper fallback active
    }
  }, []);

  useEffect(() => {
    void refreshServerExamState();
  }, [refreshServerExamState]);

  useEffect(() => {
    setSpeedSessions(getSpeedPracticeSessions(activeUserId));
  }, [activeUserId]);

  const handleScheduleConfigUpdated = useCallback(
    (cfg: DailyExamScheduleConfig) => {
      setPublicConfig((prev) => (prev ? { ...prev, scheduleConfig: cfg } : prev));
      void refreshServerExamState();
    },
    [refreshServerExamState]
  );

  // Uploaded Previous Year Question Papers (PQP) Archive
  const [uploadedPQPs, setUploadedPQPs] = useState<PreviousYearPaper[]>(() => getUploadedPQPs());

  useEffect(() => {
    if (!isAuthenticated || !auth.currentUser) return;
    const unsubscribe = subscribeToPQPs(
      (cloudPqps) => {
        if (cloudPqps.length > 0) {
          setUploadedPQPs(cloudPqps);
          saveUploadedPQPs(cloudPqps);
        }
      },
      (err) => {
        console.warn('PQP Firestore sync skipped:', err);
      }
    );
    return () => unsubscribe();
  }, [isAuthenticated, user.uid]);

  // Real-time Admin Scheduled Tests Firestore Sync
  useEffect(() => {
    if (!isAuthenticated || !auth.currentUser) {
      firestoreSchedStateRef.current = { active: false, tests: [] };
      return;
    }
    const unsubscribe = subscribeToScheduledTests(
      (cloudSchedTests) => {
        firestoreSchedStateRef.current = { active: true, tests: cloudSchedTests };
        setTestPapers((prev) => {
          const combinedCustom = reconcileAdminScheduledTests({
            localTests: prev,
            serverTests: serverSchedStateRef.current.tests,
            serverFetchOk: serverSchedStateRef.current.ok,
            firestoreTests: cloudSchedTests,
            firestoreActive: true,
          });
          persistLocalCustomTests(combinedCustom);
          return [prev[0], ...combinedCustom];
        });
      },
      (err) => {
        console.warn('Scheduled Tests Firestore sync skipped:', err);
      }
    );
    return () => unsubscribe();
  }, [isAuthenticated, user.uid]);

  const handleAddPQP = (newPqp: PreviousYearPaper) => {
    setUploadedPQPs((prev) => {
      const next = [newPqp, ...prev.filter((p) => p.id !== newPqp.id)];
      saveUploadedPQPs(next);
      return next;
    });
    if (auth.currentUser) {
      savePQPToFirestore(newPqp, auth.currentUser.uid).catch((err) => {
        console.warn('Firestore PQP save skipped:', err);
      });
    }
  };

  const handleDeletePQP = (pqpId: string) => {
    setUploadedPQPs((prev) => {
      const next = prev.filter((p) => p.id !== pqpId);
      saveUploadedPQPs(next);
      return next;
    });
    if (auth.currentUser) {
      deletePQPFromFirestore(pqpId).catch((err) => {
        console.warn('Firestore PQP delete skipped:', err);
      });
    }
  };

  // Isolated attempts for custom scheduled exams (scoped per user, does NOT mix with main 7 PM leaderboard)
  const [customTestAttempts, setCustomTestAttempts] = useState<Record<string, Attempt>>(() =>
    readCustomAttemptsForUser(activeUserId)
  );

  // Dedicated custom test results page active state
  const [viewingCustomResultTest, setViewingCustomResultTest] = useState<TestPaper | null>(null);

  const todayIsoDate = getTodayIsoDateIST();
  const [realLeaderboardAttempts, setRealLeaderboardAttempts] = useState<Attempt[]>(() =>
    loadLocalRealLeaderboardAttempts(getTodayIsoDateIST())
  );
  const leaderboardAttempts = useMemo<Attempt[]>(
    () =>
      buildDynamicDailyLeaderboard(
        realLeaderboardAttempts,
        todayIsoDate,
        TARGET_LEADERBOARD_COHORT_SIZE
      ),
    [realLeaderboardAttempts, todayIsoDate]
  );
  const [userAttempt, setUserAttempt] = useState<Attempt | undefined>(undefined);
  const [studentProgress, setStudentProgress] = useState<StudentProgressStats>(() =>
    getStudentProgressForUser(user)
  );
  const [analytics, setAnalytics] = useState<QuestionAnalytic[]>(INITIAL_QUESTION_ANALYTICS);
  const [dailyAggregate, setDailyAggregate] = useState(INITIAL_DAILY_AGGREGATE);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(INITIAL_AUDIT_LOGS);

  // Dedicated Exam Screen & Pre-Exam Camera Proctoring Gate State
  const [pendingExamTest, setPendingExamTest] = useState<TestPaper | null>(null);
  const [isExamActive, setIsExamActive] = useState<boolean>(false);
  const [activeExamTest, setActiveExamTest] = useState<TestPaper>(testPapers[0]);
  const [activeExamCameraStream, setActiveExamCameraStream] = useState<MediaStream | null>(null);
  const [activeExamCameraEnabled, setActiveExamCameraEnabled] = useState<boolean>(false);

  const handleAddNewTestPaper = (
    newTest: TestPaper
  ): { ok: boolean; error?: string } => {
    const actingUser = userRef.current;
    if (!isAdminAuthorizedForScheduledTests(actingUser)) {
      console.warn('Unauthorized attempt to schedule an exam was blocked.');
      return { ok: false, error: 'Only admins can schedule Grand Tests.' };
    }

    const targetDate = (newTest.scheduledDate || newTest.date || getTodayIsoDateIST()).slice(0, 10);
    if (!newTest.isSpeedPractice) {
      const existingScheduled = filterVisibleAdminScheduledTests(testPapers);
      const check = validateGrandTestScheduleDate(targetDate, existingScheduled, newTest.id);
      if (!check.valid) {
        return {
          ok: false,
          error: check.reason || 'Grand Tests run Monday–Friday only (max 20/month).',
        };
      }
    }

    const stampedTest = stampAdminScheduledTestMetadata(newTest, actingUser);

    setTestPapers((prev) => {
      const updated = [
        prev[0],
        stampedTest,
        ...prev.slice(1).filter((t) => t.id !== stampedTest.id),
      ];
      persistLocalCustomTests(updated);
      return updated;
    });

    if (auth.currentUser?.emailVerified) {
      createAdminScheduledTest(stampedTest)
        .then((saved) => {
          setTestPapers((prev) => {
            const updated = prev.map((t) =>
              t.id === saved.id ? { ...t, ...saved, syncedToServer: true } : t
            );
            persistLocalCustomTests(updated);
            return updated;
          });
        })
        .catch((err) => {
          console.warn('Backend scheduled test sync skipped:', err);
        });

      saveScheduledTestToFirestore(stampedTest, auth.currentUser.uid).catch((err) => {
        console.warn('Firestore scheduled test save skipped:', err);
      });
    }

    return { ok: true };
  };

  const handleDeleteTestPaper = (testId: string) => {
    const actingUser = userRef.current;
    if (!isAdminAuthorizedForScheduledTests(actingUser)) {
      console.warn('Unauthorized attempt to delete a scheduled exam was blocked.');
      return;
    }

    serverSchedStateRef.current = {
      ...serverSchedStateRef.current,
      tests: serverSchedStateRef.current.tests.filter(
        (t) => t.id !== testId && t.testCode !== testId
      ),
    };
    firestoreSchedStateRef.current = {
      ...firestoreSchedStateRef.current,
      tests: firestoreSchedStateRef.current.tests.filter(
        (t) => t.id !== testId && t.testCode !== testId
      ),
    };

    setTestPapers((prev) => {
      const updated = prev.filter((t) => t.id !== testId && t.testCode !== testId);
      persistLocalCustomTests(updated);
      return updated;
    });

    if (auth.currentUser?.emailVerified) {
      deleteAdminScheduledTest(testId).catch((err) => {
        console.warn('Backend scheduled test delete skipped:', err);
      });
      deleteScheduledTestFromFirestore(testId).catch((err) => {
        console.warn('Firestore scheduled test delete skipped:', err);
      });
    }
  };

  const handleOpenAuth = (mode: 'login' | 'signup') => {
    setAuthModalMode(mode);
    setIsAuthModalOpen(true);
  };

  useEffect(() => {
    setRealLeaderboardAttempts(loadLocalRealLeaderboardAttempts(todayIsoDate));
  }, [todayIsoDate]);

  useEffect(() => {
    if (!isAuthenticated || !auth.currentUser) return;
    const unsubscribe = subscribeToDailyLeaderboard(
      todayIsoDate,
      (cloudItems) => {
        const cleanCloud = cloudItems.map((item) => ({
          ...item,
          isSeededBenchmark: false,
        }));
        setRealLeaderboardAttempts((prev) => {
          const merged = mergeLiveLeaderboardAttempts(prev, cleanCloud);
          try {
            localStorage.setItem(`coc_real_daily_lb_${todayIsoDate}`, JSON.stringify(merged));
          } catch {}
          return merged;
        });
      },
      (err) => {
        console.warn('Daily leaderboard Firestore sync skipped:', err);
      }
    );
    return () => unsubscribe();
  }, [isAuthenticated, todayIsoDate, user.uid]);

  useEffect(() => {
    if (!isAuthenticated || !user?.studentId) return;
    const mine = leaderboardAttempts.find(
      (a) => !a.isSeededBenchmark && a.studentId === user.studentId
    );
    if (mine) {
      setUserAttempt((prev) => {
        if (!prev) return mine;
        if (
          prev.rank !== mine.rank ||
          prev.score !== mine.score ||
          prev.percentile !== mine.percentile
        ) {
          return {
            ...prev,
            ...mine,
            answers: mine.answers?.length ? mine.answers : prev.answers,
          };
        }
        return prev;
      });
    }
  }, [isAuthenticated, user?.studentId, leaderboardAttempts]);

  const hasActiveSubscriptionPass = Boolean(
    walletState.activeSubscription &&
      walletState.activeSubscription.status === 'active' &&
      walletState.activeSubscription.remaining > 0
  );

  // Notify users without an active plan to buy a plan; dismiss automatically once purchased
  useEffect(() => {
    if (!isAuthenticated || isAdminRole || isExamActive) return;
    if (hasActiveSubscriptionPass) {
      dismissAppNotificationsByPrefix('buy_plan_');
      notifiedBuyPlanKeyRef.current = null;
      return;
    }
    if (walletHydratedUid !== activeUserId) return;

    const sessionKey = `buy_plan_${todayIsoDate}_${activeUserId}`;
    if (notifiedBuyPlanKeyRef.current === sessionKey) return;
    notifiedBuyPlanKeyRef.current = sessionKey;

    void dispatchAppNotification({
      id: sessionKey,
      title: 'Buy a Grand Test Plan',
      body: 'You have no active plan. Choose a ₹15, ₹100, or ₹150 pass to attempt Monday–Friday Grand Tests.',
      targetTab: 'plans',
      soundEnabled: false,
    });
  }, [
    isAuthenticated,
    isAdminRole,
    isExamActive,
    hasActiveSubscriptionPass,
    walletHydratedUid,
    activeUserId,
    todayIsoDate,
  ]);

  // Notify users before their last 2 tests run out; dismiss when renewed or above 2
  useEffect(() => {
    const sub = walletState.activeSubscription;
    if (!isAuthenticated || isAdminRole || isExamActive || walletHydratedUid !== activeUserId) return;

    if (!hasActiveSubscriptionPass || !sub || sub.remaining > 2) {
      dismissAppNotificationsByPrefix('low_tests_');
      notifiedLowTestsKeyRef.current = null;
      return;
    }

    const lowKey = `low_tests_${activeUserId}_${sub.id}_${sub.remaining}`;
    if (notifiedLowTestsKeyRef.current === lowKey) return;
    notifiedLowTestsKeyRef.current = lowKey;

    void dispatchAppNotification({
      id: lowKey,
      title: `Only ${sub.remaining} ${sub.remaining === 1 ? 'Test' : 'Tests'} Left`,
      body: `You have ${sub.remaining} of ${sub.total} tests remaining on your ${sub.planName}. Renew early to avoid missing Mon–Fri Grand Tests.`,
      targetTab: 'plans',
      soundEnabled: false,
    });
  }, [
    isAuthenticated,
    isAdminRole,
    isExamActive,
    hasActiveSubscriptionPass,
    walletHydratedUid,
    activeUserId,
    walletState.activeSubscription,
  ]);

  const smartNotifications: SmartTriggerNotification[] = useMemo(() => {
    const generated = generateSmartTriggers({
      progress: studentProgress,
      leaderboardAttempts,
      userAttempt,
      user,
      todayIsoDate,
      hasActivePlan: hasActiveSubscriptionPass,
      remainingTests: walletState.activeSubscription?.remaining,
      totalPlanTests: walletState.activeSubscription?.total,
      activePlanName: walletState.activeSubscription?.planName,
    });
    return applyReadStateToNotifications(generated, readTriggerIds);
  }, [
    studentProgress,
    leaderboardAttempts,
    userAttempt,
    user,
    todayIsoDate,
    readTriggerIds,
    hasActiveSubscriptionPass,
    walletState.activeSubscription?.remaining,
    walletState.activeSubscription?.total,
    walletState.activeSubscription?.planName,
  ]);

  const handleMarkNotificationsRead = () => {
    const allIds = smartNotifications.map((n) => n.id);
    setReadTriggerIds((prev) => markNotificationIdsRead(activeUserId, prev, allIds));
  };

  const handleMarkSingleNotificationRead = (notifId: string) => {
    setReadTriggerIds((prev) => markNotificationIdsRead(activeUserId, prev, [notifId]));
  };

  const handleTriggerNotificationAction = (notif: SmartTriggerNotification) => {
    setReadTriggerIds((prev) => markNotificationIdsRead(activeUserId, prev, [notif.id]));
    if (notif.targetTab === 'plans') {
      setIsPlansOpen(true);
      return;
    }
    handleSetActiveTab(notif.targetTab);
  };

  const handleLoginSuccess = useCallback(
    (newUser: UserProfile) => {
      const referredBy = newUser.referredBy || incomingReferralCode || undefined;

      let baseProgress = getStudentProgressForUser(newUser);
      if (referredBy && !baseProgress.badges?.includes('Challenger')) {
        baseProgress = applyReferralReward(baseProgress);
        saveStudentProgressForUser(newUser, baseProgress);
      }

      const enrichedUser: UserProfile = {
        ...INITIAL_USER_PROFILE,
        ...newUser,
        address: {
          ...INITIAL_USER_PROFILE.address,
          ...(newUser.address && typeof newUser.address === 'object' ? newUser.address : {}),
        },
        language: 'en',
        referralCode: newUser.referralCode || newUser.studentId,
        referredBy,
        skillTier: baseProgress.skillTier || newUser.skillTier || 'Bronze',
        badges: baseProgress.badges && baseProgress.badges.length > 0 ? baseProgress.badges : newUser.badges,
      };

      const loggedUserId = getUserStorageId(enrichedUser);

      setUser(enrichedUser);
      setIsAuthenticated(true);
      setIsAuthModalOpen(false);
      setUserAttempt(undefined);
      setViewingCustomResultTest(null);
      setPendingExamTest(null);
      setActiveExamCameraStream((prev) => {
        stopMediaStreamTracks(prev);
        return null;
      });
      setActiveExamCameraEnabled(false);
      setIsExamActive(false);
      setReadTriggerIds(loadReadNotificationIds(loggedUserId));
      setRealLeaderboardAttempts(loadLocalRealLeaderboardAttempts(getTodayIsoDateIST()));
      setCustomTestAttempts(readCustomAttemptsForUser(loggedUserId));
      setSpeedSessions(getSpeedPracticeSessions(loggedUserId));
      setStudentProgress(baseProgress);
      saveStudentProgressForUser(enrichedUser, baseProgress);

      try {
        localStorage.setItem('coc_is_authenticated', 'true');
        localStorage.setItem('coc_auth_user', JSON.stringify(enrichedUser));
      } catch (err) {
        console.error('Failed to persist session', err);
      }

      if (enrichedUser.role === 'student') {
        void syncStudentDirectoryRecord(enrichedUser);
      }

      if (auth.currentUser && auth.currentUser.uid === enrichedUser.uid) {
        void (async () => {
          try {
            await syncUserProfileToFirestore(enrichedUser);
          } catch (err) {
            console.warn('Firestore profile sync skipped:', err);
          }

          try {
            const cloudProg = await getUserProgressFromFirestore(enrichedUser.uid);
            if (cloudProg && cloudProg.testsTaken >= baseProgress.testsTaken) {
              setStudentProgress(cloudProg);
              saveStudentProgressForUser(enrichedUser, cloudProg);
            } else {
              await syncUserProgressToFirestore(enrichedUser.uid, baseProgress);
            }
          } catch (err) {
            console.warn('Firestore progress sync skipped:', err);
          }
        })();
      }
      scrollToTop();
    },
    [incomingReferralCode]
  );

  const handleLogout = useCallback(() => {
    void signOutFirebase();
    setIsAuthenticated(false);
    setUser(INITIAL_USER_PROFILE);
    setUserAttempt(undefined);
    setViewingCustomResultTest(null);
    setPendingExamTest(null);
    setActiveExamCameraStream((prev) => {
      stopMediaStreamTracks(prev);
      return null;
    });
    setActiveExamCameraEnabled(false);
    setIsExamActive(false);
    setCustomTestAttempts({});
    setSpeedSessions([]);
    setReadTriggerIds([]);
    setRealLeaderboardAttempts(loadLocalRealLeaderboardAttempts(getTodayIsoDateIST()));
    setStudentProgress(EMPTY_STUDENT_PROGRESS);
    setWalletState(EMPTY_WALLET_STATE);
    setIsPlansOpen(false);
    setIsWalletOpen(false);
    setCheckoutPlanCode(null);
    activeGrandTestAttemptIdRef.current = null;
    navBackStackRef.current = [];
    lastRootBackAtRef.current = null;
    clearBackToast();
    scrollToTop();
    try {
      localStorage.removeItem('coc_is_authenticated');
      localStorage.removeItem('coc_auth_user');
      localStorage.removeItem('coc_active_admin_tab');
      localStorage.removeItem('coc_active_tab');
      localStorage.removeItem('coc_practice_subtab');
      localStorage.removeItem('coc_practice_topic');
    } catch (err) {
      console.error('Failed to clear session', err);
    }
  }, [clearBackToast]);

  // Reconcile local authenticated session on boot
  useEffect(() => {
    try {
      const stored = localStorage.getItem('coc_auth_user');
      if (stored && !isAuthenticatedRef.current) {
        const parsed = JSON.parse(stored);
        if (parsed && typeof parsed === 'object') {
          handleLoginSuccess(parsed);
        }
      }
    } catch {}
  }, [handleLoginSuccess]);

  const handleStartExam = (test: TestPaper) => {
    const isTe = user.language === 'te';
    const isGrandTest = !isAdminRole && !test.isSpeedPractice && !test.isDemoPractice;
    if (isGrandTest) {
      const testDate = (test.scheduledDate || test.date || todayIsoDate).slice(0, 10);
      if (!isWeekdayMonToFri(testDate)) {
        showBackToast(
          isTe
            ? 'గ్రాండ్ టెస్టులు సోమవారం నుండి శుక్రవారం వరకు మాత్రమే నిర్వహించబడతాయి.'
            : 'Grand Tests run Monday–Friday only. Enjoy your weekend practice!'
        );
        return;
      }

      const activeSub = walletState.activeSubscription;
      if (!activeSub || activeSub.status !== 'active' || activeSub.remaining <= 0) {
        setIsPlansOpen(true);
        showBackToast(
          isTe
            ? 'గ్రాండ్ టెస్ట్ రాయడానికి యాక్టివ్ సబ్‌స్క్రిప్షన్ ప్లాన్ అవసరం.'
            : 'Buy an active subscription plan to attempt Grand Tests.'
        );
        return;
      }
    }
    setPendingExamTest(test);
  };

  const handleConfirmProctoredExamStart = async (
    cameraStream: MediaStream | null,
    cameraEnabled: boolean
  ) => {
    if (!pendingExamTest) {
      stopMediaStreamTracks(cameraStream);
      return;
    }

    const testToLaunch = pendingExamTest;
    const isTe = user.language === 'te';
    const isGrandTest = !isAdminRole && !testToLaunch.isSpeedPractice && !testToLaunch.isDemoPractice;

    if (isGrandTest) {
      const scheduledDate = (testToLaunch.scheduledDate || testToLaunch.date || todayIsoDate).slice(0, 10);
      let allowed = false;
      let errMsg: string | undefined;

      try {
        const res = await startGrandTestServer({
          actor: {
            userId: activeUserId,
            studentId: user.studentId,
            fullName: user.fullName,
            email: user.email,
            referralCode: user.referralCode || user.studentId,
            referredByCode: user.referredBy || incomingReferralCode || null,
          },
          testId: testToLaunch.id,
          testTitle: testToLaunch.title,
          scheduledDate,
          enforceMonFri: true,
        });
        if (res.wallet) {
          setWalletState(hydrateWalletStateWithServer(activeUserId, res.wallet));
        }
        allowed = res.allowed;
        errMsg = res.error;
        if (allowed && res.attempt?.id) {
          activeGrandTestAttemptIdRef.current = res.attempt.id;
        }
      } catch {
        // Offline / local fallback
        const localRes = consumeTestFromActiveSubscription(activeUserId);
        setWalletState(localRes.wallet);
        allowed = localRes.success;
        errMsg = localRes.error;
      }

      if (!allowed) {
        stopMediaStreamTracks(cameraStream);
        setPendingExamTest(null);
        setIsPlansOpen(true);
        showBackToast(
          errMsg ||
            (isTe
              ? 'మీ పరీక్షా క్రెడిట్స్ అయిపోయాయి. దయచేసి ప్లాన్ అప్‌గ్రేడ్ చేయండి.'
              : 'No remaining test credits. Please buy or upgrade a plan.')
        );
        return;
      }
    } else {
      activeGrandTestAttemptIdRef.current = null;
    }

    setActiveExamTest(testToLaunch);
    setActiveExamCameraStream(cameraStream);
    setActiveExamCameraEnabled(cameraEnabled);
    setPendingExamTest(null);
    setIsExamActive(true);
    scrollToTop();
  };

  const applyProgressAndSyncUser = (attemptToRecord: Attempt, test: TestPaper) => {
    const updatedProgress = recordTestAttemptInProgress(
      studentProgress,
      attemptToRecord,
      test.title,
      user,
      test.questions
    );
    setStudentProgress(updatedProgress);

    const nextUser: UserProfile = {
      ...user,
      skillTier: updatedProgress.skillTier || user.skillTier,
      badges: updatedProgress.badges || user.badges,
    };
    setUser(nextUser);
    try {
      localStorage.setItem('coc_auth_user', JSON.stringify(nextUser));
    } catch {}

    if (auth.currentUser && auth.currentUser.uid === user.uid) {
      syncUserProgressToFirestore(user.uid, updatedProgress).catch((err) => {
        console.warn('Firestore progress sync skipped:', err);
      });
      syncUserProfileToFirestore(nextUser).catch(() => {});
    }
  };

  const handleCompleteExam = (newAttempt: Attempt) => {
    const userKey = getUserStorageId(user);

    // Check if this was an on-demand custom scheduled test, speed sprint, mock, or PQP
    if (activeExamTest.isCustomScheduled) {
      const customAttempt: Attempt = {
        ...newAttempt,
        testId: activeExamTest.id,
        isCustomTest: true,
        customTestTitle: activeExamTest.title,
      };

      setCustomTestAttempts((prev) => {
        const next = { ...prev, [activeExamTest.id]: customAttempt };
        try {
          localStorage.setItem(`coc_custom_attempts_${userKey}`, JSON.stringify(next));
        } catch {}
        return next;
      });

      // Update student's dynamic progress, subject accuracy, weakest topics, tier & streak
      addMistakesFromAttempt(customAttempt, activeExamTest.questions, activeExamTest.title, userKey);
      if (activeExamTest.isDemoPractice) {
        recordDemoPracticeAttempt({
          userId: userKey,
          attempt: customAttempt,
        });
      }
      applyProgressAndSyncUser(customAttempt, activeExamTest);

      if (!activeExamTest.isSpeedPractice && !activeExamTest.isDemoPractice && !isAdminRole) {
        const scheduledDate = (activeExamTest.scheduledDate || activeExamTest.date || todayIsoDate).slice(0, 10);
        void submitGrandTestServer({
          actor: {
            userId: activeUserId,
            studentId: user.studentId,
            fullName: user.fullName,
            email: user.email,
            referralCode: user.referralCode || user.studentId,
          },
          attemptId: activeGrandTestAttemptIdRef.current || undefined,
          testId: activeExamTest.id,
          testTitle: activeExamTest.title,
          scheduledDate,
          score: customAttempt.score,
          correctCount: customAttempt.correctCount,
          incorrectCount: customAttempt.incorrectCount,
          unattemptedCount: customAttempt.unattemptedCount,
        }).then((res) => {
          activeGrandTestAttemptIdRef.current = null;
          if (res.wallet) {
            setWalletState(hydrateWalletStateWithServer(activeUserId, res.wallet));
          }
        }).catch(() => {});
      }

      if (auth.currentUser && auth.currentUser.uid === user.uid) {
        saveAttemptToFirestore(user.uid, customAttempt).catch((err) => {
          console.warn('Firestore custom attempt sync skipped:', err);
        });
      }

      // Exit exam runner and immediately route to the dedicated results page for this exam
      setIsExamActive(false);
      setViewingCustomResultTest(activeExamTest);
      scrollToTop();

      handleAddAuditLog(
        'CUSTOM_TEST_COMPLETED',
        `Student ${user.studentId} (${user.fullName}) completed scheduled exam "${activeExamTest.title}". Score: ${newAttempt.score}. Results recorded on isolated scorecard.`
      );
      return;
    }

    // Otherwise, this is the official 7 PM daily All-India Exam
    const studentAttemptWithLoc: Attempt = {
      ...newAttempt,
      studentCity: newAttempt.studentCity || user.address.district || 'Guntur',
      batch: newAttempt.batch || 'Morning Prelims Alpha',
      isSeededBenchmark: false,
    };

    // Persist real attempt for today and replace seeded slots dynamically
    const updatedRealAttempts = saveLocalRealLeaderboardAttempt(todayIsoDate, studentAttemptWithLoc);
    setRealLeaderboardAttempts(updatedRealAttempts);

    const reranked = buildDynamicDailyLeaderboard(
      updatedRealAttempts,
      todayIsoDate,
      TARGET_LEADERBOARD_COHORT_SIZE
    );
    const myRanked = reranked.find((a) => a.studentId === studentAttemptWithLoc.studentId);
    setUserAttempt(myRanked || studentAttemptWithLoc);

    // Auto-populate mistakes into student's user-scoped Error Book
    addMistakesFromAttempt(studentAttemptWithLoc, activeExamTest.questions, activeExamTest.title, userKey);

    // Update progress stats dynamically
    applyProgressAndSyncUser(myRanked || studentAttemptWithLoc, activeExamTest);

    if (!isAdminRole) {
      const scheduledDate = (activeExamTest.scheduledDate || activeExamTest.date || todayIsoDate).slice(0, 10);
      void submitGrandTestServer({
        actor: {
          userId: activeUserId,
          studentId: user.studentId,
          fullName: user.fullName,
          email: user.email,
          referralCode: user.referralCode || user.studentId,
        },
        attemptId: activeGrandTestAttemptIdRef.current || undefined,
        testId: activeExamTest.id,
        testTitle: activeExamTest.title,
        scheduledDate,
        score: studentAttemptWithLoc.score,
        correctCount: studentAttemptWithLoc.correctCount,
        incorrectCount: studentAttemptWithLoc.incorrectCount,
        unattemptedCount: studentAttemptWithLoc.unattemptedCount,
      }).then((res) => {
        activeGrandTestAttemptIdRef.current = null;
        if (res.wallet) {
          setWalletState(hydrateWalletStateWithServer(activeUserId, res.wallet));
        } else {
          // Local attempt summary fallback if server offline
          const cur = loadUserWalletState(activeUserId);
          const totalQ = Math.max(1, studentAttemptWithLoc.correctCount + studentAttemptWithLoc.incorrectCount + studentAttemptWithLoc.unattemptedCount);
          const nextAttempts = [
            {
              id: `att_local_${Date.now()}`,
              userId: activeUserId,
              testId: activeExamTest.id,
              testTitle: activeExamTest.title,
              scheduledDate,
              subscriptionId: cur.activeSubscription?.id || 'local',
              status: 'submitted' as const,
              score: studentAttemptWithLoc.score,
              correctCount: studentAttemptWithLoc.correctCount,
              incorrectCount: studentAttemptWithLoc.incorrectCount,
              unattemptedCount: studentAttemptWithLoc.unattemptedCount,
              accuracy: Math.round((studentAttemptWithLoc.correctCount / totalQ) * 100),
              startedAt: new Date().toISOString(),
              submittedAt: new Date().toISOString(),
            },
            ...(cur.attempts || []),
          ];
          setWalletState(saveUserWalletState(activeUserId, { ...cur, attempts: nextAttempts }));
        }
      }).catch(() => {});
    }

    // Backup attempt & publish public leaderboard entry to Firebase Firestore for verified users
    if (auth.currentUser && auth.currentUser.uid === user.uid) {
      saveAttemptToFirestore(user.uid, studentAttemptWithLoc).catch((err) => {
        console.warn('Firestore attempt sync error:', err);
      });
      if (auth.currentUser.emailVerified) {
        publishLeaderboardEntry(
          todayIsoDate,
          myRanked || studentAttemptWithLoc,
          user.skillTier
        ).catch((err) => {
          console.warn('Firestore leaderboard publish skipped:', err);
        });
      }
    }

    handleAddAuditLog(
      'ATTEMPT_FINALIZED',
      `Student ${user.studentId} (${user.fullName}) completed test ${activeExamTest.testCode}. Score: ${newAttempt.score}, Rank: #${myRanked?.rank ?? 1}`
    );

    // Background server-authoritative grading reconciliation for daily official exam
    void gradeDailyExamServer(studentAttemptWithLoc.answers, activeExamTest.date)
      .then((serverGrade) => {
        const reconciledAttempt: Attempt = {
          ...studentAttemptWithLoc,
          score: serverGrade.score,
          correctCount: serverGrade.correctCount,
          incorrectCount: serverGrade.incorrectCount,
          unattemptedCount: serverGrade.unattemptedCount,
          answers:
            Array.isArray(serverGrade.gradedAnswers) && serverGrade.gradedAnswers.length > 0
              ? serverGrade.gradedAnswers
              : studentAttemptWithLoc.answers,
          isSeededBenchmark: false,
        };

        const nextReal = saveLocalRealLeaderboardAttempt(todayIsoDate, reconciledAttempt);
        setRealLeaderboardAttempts(nextReal);
        const nextRanked = buildDynamicDailyLeaderboard(
          nextReal,
          todayIsoDate,
          TARGET_LEADERBOARD_COHORT_SIZE
        );
        const nextMe = nextRanked.find((a) => a.studentId === reconciledAttempt.studentId);
        setUserAttempt(nextMe || reconciledAttempt);

        if (auth.currentUser && auth.currentUser.uid === user.uid) {
          saveAttemptToFirestore(user.uid, reconciledAttempt).catch(() => {});
          if (auth.currentUser.emailVerified) {
            publishLeaderboardEntry(
              todayIsoDate,
              nextMe || reconciledAttempt,
              user.skillTier
            ).catch(() => {});
          }
        }
      })
      .catch(() => {
        // Offline client scoring remains seamless
      });
  };

  const handleTriggerReevaluation = (questionId: string, correctedIndex: number) => {
    setAnalytics((prev) =>
      prev.map((q) =>
        q.questionId === questionId
          ? {
              ...q,
              discriminationIndex: 0.38,
              isDefective: false,
              correctRate: 68,
              defectReason: undefined,
            }
          : q
      )
    );

    handleAddAuditLog(
      'REEVALUATION_APPLIED',
      `Question ${questionId} answer key amended to Option ${String.fromCharCode(65 + correctedIndex)}. Batch re-evaluation across recorded attempts complete.`
    );
  };

  const handleAddAuditLog = (action: string, details: string) => {
    const newEntry: AuditLogEntry = {
      id: `log_${Date.now()}`,
      timestamp: new Date().toISOString(),
      adminName:
        currentRole === 'superAdmin'
          ? 'Dr. K. Srinivas (Super Admin)'
          : currentRole === 'contentAdmin'
          ? 'Content Lead (Admin)'
          : currentRole === 'analyst'
          ? 'Data Analyst'
          : `${user.fullName} (${user.studentId})`,
      adminRole: currentRole,
      action,
      details,
    };
    setAuditLogs((prev) => [newEntry, ...prev]);
  };

  const handleUpdateProfile = (updated: Partial<UserProfile>) => {
    setUser((prev) => {
      const next: UserProfile = { ...prev, ...updated, language: 'en' };
      try {
        localStorage.setItem('coc_auth_user', JSON.stringify(next));
      } catch {}
      if (next.role === 'student') {
        void syncStudentDirectoryRecord(next);
      }
      if (auth.currentUser && auth.currentUser.uid === next.uid) {
        syncUserProfileToFirestore(next).catch((err) => {
          console.warn('Firestore profile sync error:', err);
        });
      }
      return next;
    });

    if (typeof updated.referredBy === 'string' && updated.referredBy.trim()) {
      const cleanRef = updated.referredBy.trim().toUpperCase();
      setWalletState((prevWallet) => {
        if ((prevWallet.subscriptions || []).length > 0) return prevWallet;
        const nextWallet = { ...prevWallet, referredByCode: cleanRef };
        try {
          localStorage.setItem(`coc_wallet_state_${activeUserId}`, JSON.stringify(nextWallet));
        } catch {}
        return nextWallet;
      });
    }
  };

  const handleStartQuickSprint = (subject: SubjectTag | 'all') => {
    let filteredQs = SAMPLE_40_QUESTIONS.filter((q) => subject === 'all' || q.subject === subject);

    if (filteredQs.length < 10) {
      const pickedIds = new Set(filteredQs.map((q) => q.id));
      for (const q of SAMPLE_40_QUESTIONS) {
        if (!pickedIds.has(q.id)) {
          filteredQs.push(q);
          pickedIds.add(q.id);
        }
        if (filteredQs.length >= 10) break;
      }
    }

    const finalQs = balanceQuestionSetOptions(
      filteredQs.slice(0, 10),
      `sprint_${subject}_${Date.now()}`
    ).map((q, idx) => ({ ...q, qIndex: idx }));
    const topicLabel = subject === 'all' ? 'Mixed Syllabus' : subject;

    const sprintTest: TestPaper = {
      ...testPapers[0],
      id: `sprint_${Date.now()}`,
      testCode: `COC-SPRINT-${finalQs.length}`,
      title: `${topicLabel} · 10Q Subject Sprint`,
      description: `Targeted ${finalQs.length}-question sprint in ${topicLabel}.`,
      questions: finalQs,
      totalQuestions: finalQs.length,
      totalDurationSeconds: finalQs.length * 10,
      questionDurationSeconds: 10,
      isCustomScheduled: true,
      isSpeedPractice: true,
    };
    handleStartExam(sprintTest);
  };

  const userAttemptsList = useMemo<Attempt[]>(() => {
    const map = new Map<string, Attempt>();
    if (userAttempt) {
      map.set(userAttempt.id || userAttempt.testId, userAttempt);
    }
    for (const att of Object.values(customTestAttempts)) {
      if (att) {
        map.set(att.id || att.testId, att);
      }
    }
    return Array.from(map.values());
  }, [userAttempt, customTestAttempts]);

  // Scheduled IST notification evaluator (runs every 20 seconds when signed in)
  useEffect(() => {
    if (!isAuthenticated || isAdminRole || isExamActive) return;

    const activeSchedule: DailyExamScheduleConfig = publicConfig?.scheduleConfig || {
      timezone: 'Asia/Kolkata',
      questionGenerationTime: '18:00',
      examStartTime: testPapers[0]?.windowStart || '19:00',
      examEndTime: testPapers[0]?.windowEnd || '19:15',
      answerKeyReleaseTime: testPapers[0]?.answerKeyReleaseTime || '20:00',
      totalQuestions: testPapers[0]?.totalQuestions || 30,
      examDurationSeconds: testPapers[0]?.totalDurationSeconds || 300,
      questionDurationSeconds: testPapers[0]?.questionDurationSeconds || 10,
      cohortStartDate: '2026-01-01',
      leaderboardVisibility: 'public',
      updatedAt: new Date().toISOString(),
    };

    const checkScheduleNotifications = () => {
      const prefs = getNotificationPrefs();
      const due = evaluateDueNotifications(
        prefs,
        activeSchedule,
        publicConfig?.todayTopic,
        getSentNotificationLog()
      );
      for (const item of due) {
        markNotificationSent(item.istDate, item.id);
        void dispatchAppNotification({
          id: `${item.istDate}_${item.id}`,
          title: item.title,
          body: item.body,
          targetTab: item.targetTab,
          soundEnabled: prefs.soundEnabled,
        });
      }
    };

    checkScheduleNotifications();
    const intervalId = window.setInterval(checkScheduleNotifications, 20000);
    return () => window.clearInterval(intervalId);
  }, [isAuthenticated, isAdminRole, isExamActive, publicConfig, testPapers]);

  // Ref snapshot of live UI state so the popstate listener stays deterministic across views
  const navSnapshotRef = useRef({
    isAuthenticated,
    isAdminRole,
    isExamActive,
    isSettingsOpen,
    isMobileMenuOpen,
    hasPendingExamModal: Boolean(pendingExamTest),
    hasCustomResultView: Boolean(viewingCustomResultTest),
    hasExtraOverlay:
      isDashboardModalOpen ||
      isAuthModalOpen ||
      isWalletOpen ||
      isPlansOpen ||
      Boolean(checkoutPlanCode),
    isAuthModalOpen,
    isDashboardModalOpen,
    isWalletOpen,
    isPlansOpen,
    checkoutPlanCode,
    activeTab,
    adminActiveTab,
  });

  useEffect(() => {
    navSnapshotRef.current = {
      isAuthenticated,
      isAdminRole,
      isExamActive,
      isSettingsOpen,
      isMobileMenuOpen,
      hasPendingExamModal: Boolean(pendingExamTest),
      hasCustomResultView: Boolean(viewingCustomResultTest),
      hasExtraOverlay:
        isDashboardModalOpen ||
        isAuthModalOpen ||
        isWalletOpen ||
        isPlansOpen ||
        Boolean(checkoutPlanCode),
      isAuthModalOpen,
      isDashboardModalOpen,
      isWalletOpen,
      isPlansOpen,
      checkoutPlanCode,
      activeTab,
      adminActiveTab,
    };
  }, [
    isAuthenticated,
    isAdminRole,
    isExamActive,
    isSettingsOpen,
    isMobileMenuOpen,
    pendingExamTest,
    viewingCustomResultTest,
    isDashboardModalOpen,
    isAuthModalOpen,
    isWalletOpen,
    isPlansOpen,
    checkoutPlanCode,
    activeTab,
    adminActiveTab,
  ]);

  // Browser/Hardware Back Guard: Single Back stays in-app; Double Back at root confirms exit
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const armHistoryGuard = () => {
      try {
        if (!window.history.state?.cocAppGuard) {
          window.history.pushState({ cocAppGuard: true }, '');
        }
      } catch {}
    };

    armHistoryGuard();

    const handlePopState = () => {
      if (isAllowingExitRef.current) {
        isAllowingExitRef.current = false;
        return;
      }

      const snap = navSnapshotRef.current;
      const rootTab = snap.isAdminRole ? 'testManager' : 'dashboard';
      const currentEntry: NavHistoryEntry = snap.isAdminRole
        ? { tab: snap.adminActiveTab, adminTab: snap.adminActiveTab }
        : { tab: snap.activeTab };

      const resolution = resolveAppBackNavigation({
        isAuthenticated: snap.isAuthenticated,
        isExamActive: snap.isExamActive,
        isSettingsOpen: snap.isSettingsOpen,
        isMobileMenuOpen: snap.isMobileMenuOpen,
        hasPendingExamModal: snap.hasPendingExamModal,
        hasCustomResultView: snap.hasCustomResultView,
        hasInlineDrillOpen: false,
        hasExtraOverlay: snap.hasExtraOverlay,
        currentEntry,
        backStack: navBackStackRef.current,
        rootTab,
        lastRootBackAtMs: lastRootBackAtRef.current,
        nowMs: Date.now(),
      });

      if (resolution.action === 'blocked_in_exam') {
        showBackToast(resolution.toastMessage);
        armHistoryGuard();
        return;
      }

      if (resolution.action === 'close_overlay') {
        lastRootBackAtRef.current = null;
        clearBackToast();
        switch (resolution.overlay) {
          case 'mobile_menu':
            setIsMobileMenuOpen(false);
            break;
          case 'settings':
            setIsSettingsOpen(false);
            break;
          case 'pending_exam':
            setPendingExamTest(null);
            break;
          case 'custom_result':
            setViewingCustomResultTest(null);
            break;
          case 'inline_drill':
            break;
          case 'extra_overlay':
            if (snap.checkoutPlanCode) {
              setCheckoutPlanCode(null);
            } else if (snap.isPlansOpen) {
              setIsPlansOpen(false);
            } else if (snap.isWalletOpen) {
              setIsWalletOpen(false);
            } else if (snap.isDashboardModalOpen) {
              setCloseDashboardModalSignal((s) => s + 1);
            } else if (snap.isAuthModalOpen) {
              setIsAuthModalOpen(false);
            }
            break;
        }
        armHistoryGuard();
        return;
      }

      if (resolution.action === 'pop_view') {
        lastRootBackAtRef.current = null;
        clearBackToast();
        navBackStackRef.current = resolution.nextStack;
        if (snap.isAdminRole && resolution.nextEntry.adminTab) {
          persistAdminTab(resolution.nextEntry.adminTab as AdminTabId);
        } else {
          setViewingCustomResultTest(null);
          setActiveTab(resolution.nextEntry.tab);
          try {
            localStorage.setItem('coc_active_tab', resolution.nextEntry.tab);
          } catch {}
          scrollToTop();
        }
        armHistoryGuard();
        return;
      }

      if (resolution.action === 'go_root') {
        lastRootBackAtRef.current = null;
        clearBackToast();
        if (snap.isAdminRole) {
          persistAdminTab('testManager');
        } else {
          setViewingCustomResultTest(null);
          setActiveTab('dashboard');
          try {
            localStorage.setItem('coc_active_tab', 'dashboard');
          } catch {}
          scrollToTop();
        }
        armHistoryGuard();
        return;
      }

      if (resolution.action === 'prompt_exit') {
        lastRootBackAtRef.current = resolution.nextRootBackAtMs;
        showBackToast(resolution.toastMessage);
        armHistoryGuard();
        return;
      }

      if (resolution.action === 'allow_exit') {
        lastRootBackAtRef.current = null;
        clearBackToast();
        isAllowingExitRef.current = true;
        window.history.back();
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [clearBackToast, persistAdminTab, showBackToast]);

  // 1. Dedicated Exam Runner (No surrounding clutter or navigation)
  if (isExamActive) {
    return (
      <ExamRunner
        test={activeExamTest}
        studentId={user.studentId}
        studentName={user.fullName}
        studentState={user.address.state}
        language="en"
        initialCameraStream={activeExamCameraStream}
        initialCameraEnabled={activeExamCameraEnabled}
        onCompleteExam={handleCompleteExam}
        onExit={() => {
          stopMediaStreamTracks(activeExamCameraStream);
          setActiveExamCameraStream(null);
          setActiveExamCameraEnabled(false);
          setIsExamActive(false);
          if (!activeExamTest.isCustomScheduled) {
            handleSetActiveTab('results');
          }
        }}
        onLogAudit={handleAddAuditLog}
      />
    );
  }

  // 2. Public Landing Page shown before Google Auth Login/Signup
  if (!isAuthenticated) {
    return (
      <>
        <NotificationBanner />
        <LandingPage
          onOpenAuth={handleOpenAuth}
          referralCode={incomingReferralCode}
        />
        {isAuthModalOpen && (
          <AuthModal
            key={authModalMode}
            isOpen={isAuthModalOpen}
            onClose={() => setIsAuthModalOpen(false)}
            initialMode={authModalMode}
            onLoginSuccess={(loggedInUser) => handleLoginSuccess(loggedInUser)}
            referralCode={incomingReferralCode}
          />
        )}
      </>
    );
  }

  const todayDailyPaper = testPapers.find((p) => !p.isCustomScheduled) || testPapers[0];
  const hasLiveDailyExamNow = isDailyExamWindowLive(
    publicConfig?.scheduleConfig?.examStartTime || todayDailyPaper?.windowStart || '19:00',
    publicConfig?.scheduleConfig?.examEndTime || todayDailyPaper?.windowEnd || '19:15'
  );

  return (
    <div
      className={`min-h-screen coc-outer-canvas text-[#253448] flex flex-col font-sans transition-colors overflow-x-clip ${
        isAdminRole
          ? 'p-1.5 sm:p-3 lg:p-4 pb-8'
          : 'p-1.5 sm:p-3 lg:p-3 pb-24 lg:pb-3 lg:h-dvh lg:overflow-hidden'
      }`}
    >
      <NotificationBanner
        onNavigate={(tab) => {
          if (tab === 'plans') {
            setIsPlansOpen(true);
          } else {
            handleSetActiveTab(tab);
          }
        }}
      />

      {/* Pre-Exam Camera Proctoring Gate Modal */}
      <CameraProctoringModal
        test={pendingExamTest}
        onCancel={() => setPendingExamTest(null)}
        onConfirmStart={handleConfirmProctoredExamStart}
      />

      {/* Settings Modal (Notifications & Preferences) */}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
      />

      {isAdminRole ? (
        <div className="max-w-[1480px] mx-auto w-full flex-1 rounded-[20px] sm:rounded-[32px] coc-app-shell p-2.5 sm:p-4 lg:p-5 flex flex-col gap-3 border border-white/80 animate-smooth-in">
          <Header
            user={user}
            currentRole={currentRole}
            activeTab={activeTab}
            setActiveTab={handleSetActiveTab}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onLogout={handleLogout}
            notifications={smartNotifications}
            onMarkNotificationsRead={handleMarkNotificationsRead}
            onMarkSingleNotificationRead={handleMarkSingleNotificationRead}
            onTriggerNotificationAction={handleTriggerNotificationAction}
          />
          <main className="flex-1 min-w-0">
            <AdminDashboard
              currentRole={currentRole}
              testPapers={testPapers}
              analytics={analytics}
              dailyAggregate={dailyAggregate}
              auditLogs={auditLogs}
              uploadedPQPs={uploadedPQPs}
              scheduleConfig={publicConfig?.scheduleConfig}
              onScheduleConfigUpdated={handleScheduleConfigUpdated}
              onTriggerReevaluation={handleTriggerReevaluation}
              onPreviewStudentExam={handleStartExam}
              onAddAuditLog={handleAddAuditLog}
              onUpdateTestPaper={(updated) =>
                setTestPapers((prev) => prev.map((t) => (t.id === updated.id ? updated : t)))
              }
              onAddTestPaper={
                isAdminAuthorizedForScheduledTests(user) ? handleAddNewTestPaper : undefined
              }
              onDeleteTestPaper={
                isAdminAuthorizedForScheduledTests(user) ? handleDeleteTestPaper : undefined
              }
              onAddPQP={handleAddPQP}
              onDeletePQP={handleDeletePQP}
              onLogout={handleLogout}
              activeTabOverride={adminActiveTab}
              onAdminTabChange={handleAdminTabSelect}
            />
          </main>
        </div>
      ) : (
        /* CLUB OF COMPETITION 2.0 STUDENT APPLICATION CONTAINER */
        <div className="max-w-[1480px] mx-auto w-full flex-1 lg:h-full lg:min-h-0 lg:overflow-hidden rounded-[18px] sm:rounded-[32px] coc-app-shell p-2 sm:p-3.5 pb-20 lg:pb-3.5 flex flex-col gap-2 sm:gap-2.5 border border-white/80">
          <DashboardHeader
            user={user}
            progress={studentProgress}
            activeTab={activeTab}
            onSelectTab={(tab) => handleSetActiveTab(tab)}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onLogout={handleLogout}
            notifications={smartNotifications}
            onMarkNotificationsRead={handleMarkNotificationsRead}
            onMarkSingleNotificationRead={handleMarkSingleNotificationRead}
            onTriggerNotificationAction={handleTriggerNotificationAction}
            onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
            walletState={walletState}
            onOpenWallet={() => setIsWalletOpen(true)}
            onOpenPlans={() => setIsPlansOpen(true)}
          />

          <main className="flex-1 min-w-0 lg:min-h-0 lg:overflow-y-auto no-scrollbar">
              {viewingCustomResultTest && customTestAttempts[viewingCustomResultTest.id] ? (
                <CustomTestResultsView
                  test={viewingCustomResultTest}
                  attempt={customTestAttempts[viewingCustomResultTest.id]}
                  user={user}
                  onBackToTests={() => {
                    setViewingCustomResultTest(null);
                    handleSetActiveTab('tests');
                  }}
                  onGoToMainLeaderboard={() => {
                    setViewingCustomResultTest(null);
                    handleSetActiveTab('results');
                  }}
                />
              ) : (
                <>
                  {activeTab === 'dashboard' && (
                    <StudentBentoDashboard
                      user={user}
                      progress={studentProgress}
                      testPapers={testPapers}
                      userAttempt={userAttempt}
                      customTestAttempts={customTestAttempts}
                      leaderboardAttempts={leaderboardAttempts}
                      speedSessions={speedSessions}
                      uploadedPQPs={uploadedPQPs}
                      scheduleConfig={publicConfig?.scheduleConfig}
                      todayStudyTopic={publicConfig?.todayTopic}
                      nextDayStudyTopic={publicConfig?.nextDayTopic}
                      walletState={walletState}
                      onOpenPlans={() => setIsPlansOpen(true)}
                      onOpenWallet={() => setIsWalletOpen(true)}
                      onStartExam={handleStartExam}
                      onNavigateTab={(tab) => handleSetActiveTab(tab)}
                      onViewCustomResult={(test) => {
                        setViewingCustomResultTest(test);
                        scrollToTop();
                      }}
                      onModalStateChange={setIsDashboardModalOpen}
                      closeModalSignal={closeDashboardModalSignal}
                    />
                  )}

                  {activeTab === 'tests' && (
                    <TestsView
                      testPapers={testPapers}
                      user={user}
                      userAttempt={userAttempt}
                      customTestAttempts={customTestAttempts}
                      currentSimulatedTime={currentSimulatedTime}
                      scheduleConfig={publicConfig?.scheduleConfig}
                      todayStudyTopic={publicConfig?.todayTopic}
                      nextDayStudyTopic={publicConfig?.nextDayTopic}
                      walletState={walletState}
                      onOpenPlans={() => setIsPlansOpen(true)}
                      onOpenWallet={() => setIsWalletOpen(true)}
                      onStartExam={handleStartExam}
                      onNavigateToProfile={() => handleSetActiveTab('profile')}
                      onNavigateToResults={() => handleSetActiveTab('results')}
                      onViewCustomResult={(test) => {
                        setViewingCustomResultTest(test);
                        scrollToTop();
                      }}
                      onDeleteCustomTest={handleDeleteTestPaper}
                    />
                  )}

                  {activeTab === 'results' && (
                    <ResultsView
                      test={testPapers[0]}
                      user={user}
                      userAttempt={userAttempt}
                      attemptedTests={userAttemptsList}
                      walletAttempts={walletState.attempts || []}
                      leaderboardAttempts={leaderboardAttempts}
                      scheduleConfig={publicConfig?.scheduleConfig}
                      onNavigateToDailyTest={() => handleSetActiveTab('tests')}
                    />
                  )}

                  {activeTab === 'subjects' && (
                    <SubjectsExplorerView
                      user={user}
                      progress={studentProgress}
                      onStartQuickSprint={(subj) => handleStartQuickSprint(subj)}
                    />
                  )}

                  {activeTab === 'achievements' && (
                    <AchievementsHubView
                      progress={studentProgress}
                      userAttempt={userAttempt}
                      speedSessions={speedSessions}
                      onNavigateTab={(tab) => handleSetActiveTab(tab)}
                    />
                  )}

                  {activeTab === 'progress' && (
                    <ProgressView
                      stats={studentProgress}
                      user={user}
                      attempts={userAttemptsList}
                      speedSessions={speedSessions}
                      todayTopic={publicConfig?.todayTopic}
                      onUpdateDailyGoal={(newGoal) => {
                        setStudentProgress((prev) => {
                          const updated = { ...prev, dailyGoalScore: newGoal };
                          saveStudentProgressForUser(user, updated);
                          return updated;
                        });
                      }}
                    />
                  )}

                  {activeTab === 'profile' && (
                    <ProfileView
                      user={user}
                      progress={studentProgress}
                      walletState={walletState}
                      onOpenPlans={() => setIsPlansOpen(true)}
                      onOpenWallet={() => setIsWalletOpen(true)}
                      onUpdateProfile={handleUpdateProfile}
                      onOpenSettings={() => setIsSettingsOpen(true)}
                    />
                  )}
                </>
              )}
            </main>

          {/* Desktop Bottom Navigation Dock (replaces left sidebar) */}
          <Sidebar
            activeTab={activeTab}
            onSelectTab={(tab: StudentNavTab) => handleSetActiveTab(tab)}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onLogout={handleLogout}
            hasLiveExamNow={hasLiveDailyExamNow}
          />
        </div>
      )}

      {/* Mobile Collapsible Navigation Drawer (< lg) */}
      {!isAdminRole && isMobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex" data-testid="mobile-nav-drawer">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={() => setIsMobileMenuOpen(false)}
          />
          <aside
            aria-label="Mobile Navigation Drawer"
            className="relative w-76 max-w-[84vw] bg-white text-slate-900 h-full p-4 sm:p-5 flex flex-col justify-between border-r border-slate-200 shadow-2xl z-10 overflow-y-auto"
          >
            <div className="space-y-4">
              {/* Brand Header */}
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-linear-to-br from-[#6d28d9] to-[#0891b2] text-white flex items-center justify-center font-display font-extrabold text-xs shadow-sm shrink-0">
                    COC
                  </div>
                  <div className="min-w-0">
                    <div className="font-display font-extrabold text-sm text-slate-900 truncate">
                      Club Of Competition
                    </div>
                    <div className="text-[11px] font-medium text-slate-500 truncate">
                      Daily 7 PM Grand Tests
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsMobileMenuOpen(false)}
                  aria-label="Close navigation drawer"
                  className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Compact Student & Plan Summary */}
              <div className="rounded-2xl bg-slate-50/90 border border-slate-200 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-slate-900 truncate">
                      {user.fullName}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 truncate">
                      {user.studentId}
                    </div>
                  </div>
                  {hasActiveSubscriptionPass && walletState.activeSubscription ? (
                    <span className="px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-800 text-[10px] font-extrabold shrink-0">
                      {walletState.activeSubscription.remaining}/{walletState.activeSubscription.total} Left
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-lg bg-amber-100 text-amber-800 text-[10px] font-extrabold shrink-0">
                      No Plan
                    </span>
                  )}
                </div>
              </div>

              {/* Primary Navigation */}
              <nav className="space-y-1.5">
                {[
                  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
                  { id: 'tests', label: "Today's Test", icon: Clock },
                  { id: 'subjects', label: 'Subjects', icon: BookOpen },
                  { id: 'results', label: 'Leaderboard', icon: Trophy },
                  { id: 'achievements', label: 'Achievements', icon: Award },
                  { id: 'progress', label: 'Performance', icon: BarChart3 },
                ].map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        handleSetActiveTab(item.id);
                        setIsMobileMenuOpen(false);
                      }}
                      className={`w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        active
                          ? 'bg-linear-to-r from-[#6d28d9] to-[#0891b2] text-white shadow-sm'
                          : 'bg-slate-50/70 text-slate-700 hover:bg-slate-100 border border-slate-200/70'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-[#6d28d9]'}`} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="space-y-1.5 pt-4 mt-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  setIsSettingsOpen(true);
                }}
                className="w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-bold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 cursor-pointer transition-colors"
              >
                <Settings className="w-4 h-4 text-[#0891b2] shrink-0" />
                <span>Settings</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  handleLogout();
                }}
                className="w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200/80 cursor-pointer transition-colors"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>Logout</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Mobile Bottom Navigation (Student Portal Only) */}
      {!isAdminRole && (
        <BottomNav
          activeTab={activeTab}
          setActiveTab={handleSetActiveTab}
          isExamActive={isExamActive}
        />
      )}

      {/* Subscription Plans Modal */}
      {!isAdminRole && (
        <PlansModal
          isOpen={isPlansOpen}
          onClose={() => setIsPlansOpen(false)}
          onSelectPlan={(planCode) => {
            setIsPlansOpen(false);
            setCheckoutPlanCode(planCode);
          }}
          activePlanId={walletState.activeSubscription?.planId || null}
          remainingTests={walletState.activeSubscription?.remaining || 0}
          coinBalance={walletState.coinBalance}
          lang="en"
        />
      )}

      {/* Checkout Modal (with Gold Coin discount + Referral credit) */}
      {!isAdminRole && checkoutPlanCode && (
        <CheckoutModal
          isOpen={Boolean(checkoutPlanCode)}
          onClose={() => setCheckoutPlanCode(null)}
          userId={activeUserId}
          user={user}
          selectedPlanCode={checkoutPlanCode}
          walletState={walletState}
          referredByCode={user.referredBy || incomingReferralCode || null}
          onPurchaseSuccess={(updatedWallet) => {
            setWalletState(updatedWallet);
            setCheckoutPlanCode(null);
          }}
          lang="en"
        />
      )}

      {/* Separate Gold Coin Wallet & Refer-and-Earn Pop-Up */}
      {!isAdminRole && (
        <WalletModal
          isOpen={isWalletOpen}
          onClose={() => setIsWalletOpen(false)}
          user={user}
          walletState={walletState}
          onOpenPlans={() => {
            setIsWalletOpen(false);
            setIsPlansOpen(true);
          }}
          lang="en"
        />
      )}

      {/* Single-Back / Double-Back Exit Confirmation Toast */}
      {backToastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-[70] px-4 py-2.5 rounded-2xl bg-[#17324D] text-white text-xs font-bold shadow-xl border border-white/20 animate-modal-pop whitespace-nowrap"
        >
          {backToastMessage}
        </div>
      )}
    </div>
  );
}
