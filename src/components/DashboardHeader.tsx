import React, { useEffect, useRef, useState } from 'react';
import { SmartTriggerNotification, StudentProgressStats, UserProfile } from '../types';
import {
  Bell,
  LogOut,
  Settings,
  ArrowRight,
  X,
  Menu,
  Coins,
} from 'lucide-react';
import { StudentNavTab } from './Sidebar';
import type { UserWalletState } from '../utils/subscriptionStore';

interface DashboardHeaderProps {
  user: UserProfile;
  progress: StudentProgressStats;
  activeTab: string;
  onSelectTab: (tab: StudentNavTab) => void;
  onOpenSettings: () => void;
  onLogout: () => void;
  notifications?: SmartTriggerNotification[];
  onMarkNotificationsRead?: () => void;
  onMarkSingleNotificationRead?: (notifId: string) => void;
  onTriggerNotificationAction?: (notif: SmartTriggerNotification) => void;
  onOpenMobileMenu?: () => void;
  walletState?: UserWalletState;
  onOpenWallet?: () => void;
  onOpenPlans?: () => void;
}

const TAB_TITLES: Record<string, string> = {
  dashboard: 'Student Dashboard',
  tests: "Today's 7 PM Exam",
  subjects: 'Subject Categories',
  results: 'Student Ranks',
  achievements: 'Achievements & Challenges',
  progress: 'Student Performance',
  profile: 'Student ID & Profile',
};

export const DashboardHeader: React.FC<DashboardHeaderProps> = ({
  user,
  activeTab,
  onSelectTab,
  onOpenSettings,
  onLogout,
  notifications = [],
  onMarkNotificationsRead,
  onMarkSingleNotificationRead,
  onTriggerNotificationAction,
  onOpenMobileMenu,
  walletState,
  onOpenWallet,
  onOpenPlans,
}) => {
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (notifRef.current && !notifRef.current.contains(target)) {
        setIsNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const firstName = (user.fullName || 'Student').trim().split(' ')[0] || 'Student';
  const unreadCount = notifications.filter((n) => !n.read).length;
  const pageTitle = TAB_TITLES[activeTab] || 'Student Dashboard';
  const coinBalance = walletState?.coinBalance ?? 0;

  return (
    <header className="flex items-center justify-between gap-2 sm:gap-4 pb-2.5 border-b border-slate-200/80 shrink-0">
      {/* Left: Brand Emblem + Mobile Menu + Context Title */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
        <button
          type="button"
          onClick={() => onSelectTab('dashboard')}
          title="Club Of Competition · Home"
          aria-label="Club Of Competition Home"
          className="hidden lg:flex w-9 h-9 rounded-lg bg-linear-to-br from-[#6d28d9] to-[#0891b2] text-white font-display font-extrabold text-xs tracking-tight items-center justify-center shadow-xs hover:scale-105 transition-transform cursor-pointer shrink-0"
        >
          COC
        </button>
        {onOpenMobileMenu && (
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
            className="lg:hidden w-9 h-9 rounded-lg bg-slate-50 border border-slate-200 text-slate-900 flex items-center justify-center cursor-pointer shrink-0 hover:bg-slate-100 transition-colors"
          >
            <Menu className="w-4 h-4" />
          </button>
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="font-display text-sm sm:text-lg font-bold tracking-tight text-slate-900 truncate">
              {pageTitle}
            </h1>
            <span className="hidden sm:inline text-xs font-medium text-slate-400 whitespace-nowrap">
              · {user.examTarget}
            </span>
          </div>
          <p className="text-[11px] sm:text-xs font-normal text-slate-500 truncate">
            Welcome back, <span className="font-semibold text-slate-800">{firstName}</span>
            <span className="hidden md:inline font-mono"> · {user.studentId}</span>
          </p>
        </div>
      </div>

      {/* Right: Coins, Get Plan (if no active pass), Notifications, Settings, Sign Out */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {onOpenWallet && (
          <button
            type="button"
            data-testid="header-wallet-btn"
            onClick={onOpenWallet}
            aria-label={`Gold Coin Wallet: ${coinBalance} coins`}
            title="Open Gold Coin Wallet (1 Coin = ₹1)"
            className="inline-flex items-center gap-1.5 px-2.5 min-h-[36px] py-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-bold cursor-pointer whitespace-nowrap tabular-nums transition-colors"
          >
            <Coins className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>{coinBalance}</span>
            <span className="hidden xl:inline font-semibold text-amber-800">Coins</span>
          </button>
        )}

        {/* Notification Bell */}
        <div ref={notifRef} className="relative">
          <button
            type="button"
            onClick={() => setIsNotifOpen((prev) => !prev)}
            aria-label="Notifications"
            aria-expanded={isNotifOpen}
            className="relative w-9 h-9 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-slate-300 flex items-center justify-center transition-colors cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                {unreadCount}
              </span>
            )}
          </button>

          {isNotifOpen && (
            <div className="fixed sm:absolute inset-x-3 sm:inset-x-auto sm:right-0 top-14 sm:top-full sm:mt-2 sm:w-96 bg-white rounded-2xl border border-slate-200 shadow-xl p-4 z-50 space-y-3 animate-modal-pop">
              <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    Alerts &amp; Schedule Triggers
                  </div>
                  <div className="text-xs text-slate-500">
                    {unreadCount > 0 ? `${unreadCount} unread alert(s)` : 'All caught up'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {unreadCount > 0 && onMarkNotificationsRead && (
                    <button
                      type="button"
                      onClick={onMarkNotificationsRead}
                      className="text-xs font-semibold text-[#6d28d9] hover:underline cursor-pointer"
                    >
                      Mark all read
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsNotifOpen(false)}
                    aria-label="Close notifications"
                    className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {notifications.length === 0 ? (
                <div className="py-5 text-center text-xs text-slate-500">
                  No active alerts right now. Join Monday–Friday at 7:00 PM IST.
                </div>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {notifications.map((notif) => (
                    <div
                      key={notif.id}
                      onClick={() => {
                        if (!notif.read) onMarkSingleNotificationRead?.(notif.id);
                      }}
                      className={`p-3 rounded-xl text-xs space-y-1.5 border transition-colors ${
                        notif.read
                          ? 'bg-slate-50 border-slate-100'
                          : 'bg-violet-50/60 border-violet-200 cursor-pointer'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-bold text-slate-900">{notif.title}</div>
                        {!notif.read && (
                          <span className="w-2 h-2 rounded-full bg-[#6d28d9] shrink-0 mt-1" />
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600 leading-relaxed">
                        {notif.message}
                      </p>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setIsNotifOpen(false);
                          if (onTriggerNotificationAction) {
                            onTriggerNotificationAction(notif);
                          } else if (notif.targetTab === 'plans') {
                            onOpenPlans?.();
                          } else {
                            onSelectTab(notif.targetTab);
                          }
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-[#6d28d9] hover:underline cursor-pointer"
                      >
                        <span>{notif.actionLabel}</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Settings & Sign Out (Profile strictly kept in Bottom Navigation) */}
        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Settings"
          title="Settings"
          className="w-9 h-9 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-slate-300 flex items-center justify-center transition-colors cursor-pointer"
        >
          <Settings className="w-4 h-4 text-slate-600" />
        </button>

        <button
          type="button"
          onClick={onLogout}
          aria-label="Sign Out"
          title="Sign Out"
          className="w-9 h-9 rounded-lg bg-white border border-slate-200 text-slate-500 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50/40 flex items-center justify-center transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};
