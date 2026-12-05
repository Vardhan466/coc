import React, { useEffect, useState } from 'react';
import { SmartTriggerNotification, UserProfile, UserRole } from '../types';
import { getTranslation } from '../utils/i18n';
import {
  dispatchAppNotification,
  getNotificationPrefs,
  PREFS_UPDATED_EVENT,
} from '../utils/notifications';
import {
  Shield,
  Settings,
  LogOut,
  Bell,
  ArrowRight,
  X,
  Coins,
} from 'lucide-react';

interface HeaderProps {
  user: UserProfile;
  currentRole: UserRole;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  onOpenSettings: () => void;
  onLogout?: () => void;
  notifications?: SmartTriggerNotification[];
  onMarkNotificationsRead?: () => void;
  onMarkSingleNotificationRead?: (notifId: string) => void;
  onTriggerNotificationAction?: (notif: SmartTriggerNotification) => void;
  coinBalance?: number;
  onOpenWallet?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  user,
  currentRole,
  activeTab,
  setActiveTab,
  onOpenSettings,
  onLogout,
  notifications = [],
  onMarkNotificationsRead,
  onMarkSingleNotificationRead,
  onTriggerNotificationAction,
  coinBalance = 0,
  onOpenWallet,
}) => {
  const isAdmin = currentRole !== 'student';
  const t = getTranslation(user.language);
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [notifEnabled, setNotifEnabled] = useState<boolean>(() => getNotificationPrefs().enabled);

  useEffect(() => {
    const syncPrefs = () => setNotifEnabled(getNotificationPrefs().enabled);
    window.addEventListener(PREFS_UPDATED_EVENT, syncPrefs);
    return () => window.removeEventListener(PREFS_UPDATED_EVENT, syncPrefs);
  }, []);

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <header className="bg-white/95 backdrop-blur-md text-slate-900 border-b border-slate-200/80 sticky top-0 z-40 transition-colors shadow-2xs">
      <div className="max-w-[1400px] mx-auto px-2 sm:px-6 py-2 flex items-center justify-between gap-2 xl:gap-3">
        {/* Brand Zone */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-linear-to-br from-[#6d28d9] to-[#0891b2] text-white flex items-center justify-center font-display font-extrabold text-xs sm:text-sm tracking-tight shadow-xs shrink-0">
            COC
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
              <span className="font-display font-bold text-xs min-[420px]:text-sm sm:text-base tracking-tight text-slate-900 truncate max-w-[110px] min-[375px]:max-w-[165px] sm:max-w-none">
                {isAdmin ? (
                  <>
                    <span className="min-[400px]:hidden">COC Admin</span>
                    <span className="hidden min-[400px]:inline">{t.brandName}</span>
                  </>
                ) : (
                  t.brandName
                )}
              </span>
              <span
                className={`${
                  isAdmin ? 'hidden sm:inline-block' : 'hidden 2xl:inline-block'
                } text-[11px] font-medium text-slate-500 whitespace-nowrap`}
              >
                · {t.dailyBadge}
              </span>
            </div>
          </div>
        </div>

        {/* Desktop Nav Links - Clean Understated Typography */}
        {!isAdmin && (
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-0.5 lg:gap-1 min-w-0 overflow-x-auto no-scrollbar"
          >
            {[
              { id: 'tests', label: t.navTests },
              { id: 'results', label: t.navResults },
              { id: 'progress', label: t.navProgress },
            ].map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-2.5 xl:px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-semibold'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>
        )}

        {/* Right Action Zone */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">

          {/* Gold Coin Wallet Header Button */}
          {!isAdmin && (
            <button
              type="button"
              onClick={onOpenWallet}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-500/10 dark:bg-amber-500/20 border border-amber-500/30 text-amber-700 dark:text-amber-300 font-bold text-xs hover:bg-amber-500/20 transition cursor-pointer shrink-0"
              title="Gold Coin Wallet & Referrals"
            >
              <Coins className="w-4 h-4 text-amber-500" />
              <span className="font-mono tabular-nums">🪙 {coinBalance ?? 0}</span>
            </button>
          )}

          {/* Smart Trigger Notifications Bell + Drawer */}
          {!isAdmin && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setIsNotifOpen((prev) => !prev)}
                aria-label="Smart Notifications"
                aria-expanded={isNotifOpen}
                className="relative min-w-[34px] min-h-[34px] sm:min-w-0 sm:min-h-0 p-1.5 sm:p-2 flex items-center justify-center rounded-xl coc-clay-tile text-[#253448] dark:text-slate-200 hover:scale-[1.03] transition-all cursor-pointer shrink-0"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#ED7777] text-white text-[10px] font-bold flex items-center justify-center leading-none tabular-nums shadow-xs">
                    {unreadCount}
                  </span>
                )}
              </button>

              {isNotifOpen && (
                <div className="fixed sm:absolute inset-x-2 sm:inset-x-auto sm:right-0 top-12 sm:top-full mt-0 sm:mt-2 sm:w-96 coc-app-shell coc-clay-card rounded-[20px] sm:rounded-[24px] z-50 p-3 sm:p-4 space-y-2.5 sm:space-y-3 text-slate-900 dark:text-slate-100 animate-modal-pop">
                  <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
                    <div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white">
                        Smart Alerts &amp; Triggers
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {unreadCount > 0 ? `${unreadCount} active alerts` : 'All alerts caught up'}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {unreadCount > 0 && onMarkNotificationsRead && (
                        <button
                          type="button"
                          onClick={onMarkNotificationsRead}
                          className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer whitespace-nowrap"
                        >
                          Mark all read
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setIsNotifOpen(false)}
                        aria-label="Close notifications"
                        className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {notifications.length === 0 ? (
                    <div className="py-5 text-center text-xs text-slate-500 dark:text-slate-400">
                      No active triggers right now. Stay consistent at 7:00 PM IST!
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                      {notifications.map((notif) => (
                        <div
                          key={notif.id}
                          onClick={() => {
                            if (!notif.read) {
                              onMarkSingleNotificationRead?.(notif.id);
                            }
                          }}
                          className={`p-3 rounded-lg border text-xs space-y-2 transition-colors ${
                            notif.read
                              ? 'bg-slate-50/70 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800'
                              : 'bg-amber-50/60 dark:bg-slate-800/90 border-amber-200 dark:border-amber-700/60 cursor-pointer'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="font-bold text-slate-900 dark:text-white">
                              {notif.title}
                            </div>
                            {!notif.read ? (
                              <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0 mt-1" title="Unread" />
                            ) : (
                              <span className="text-[10px] font-semibold text-slate-400 shrink-0">Read</span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                            {notif.message}
                          </p>
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setIsNotifOpen(false);
                                if (onTriggerNotificationAction) {
                                  onTriggerNotificationAction(notif);
                                } else {
                                  setActiveTab(notif.targetTab);
                                }
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-900 dark:text-emerald-400 hover:underline cursor-pointer"
                            >
                              <span>{notif.actionLabel}</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                            {!notif.read && onMarkSingleNotificationRead && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onMarkSingleNotificationRead(notif.id);
                                }}
                                className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                              >
                                Mark read
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-500 dark:text-slate-400 font-medium">
                      {notifEnabled ? 'Alerts Enabled' : 'Alerts Muted'}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          const prefs = getNotificationPrefs();
                          void dispatchAppNotification({
                            id: `header_test_${Date.now()}`,
                            title: 'Schedule Alert Test (IST)',
                            body: 'Live exam entry, answer key release, and daily 100-week topic alerts are working.',
                            targetTab: 'tests',
                            soundEnabled: prefs.soundEnabled,
                          });
                          setIsNotifOpen(false);
                        }}
                        className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer whitespace-nowrap"
                      >
                        Send Test Alert
                      </button>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                      <button
                        type="button"
                        onClick={() => {
                          setIsNotifOpen(false);
                          onOpenSettings();
                        }}
                        className="font-semibold text-slate-700 dark:text-slate-300 hover:underline cursor-pointer whitespace-nowrap"
                      >
                        Notification Settings
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Settings Button */}
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Settings"
            className="min-w-[34px] min-h-[34px] sm:min-w-0 sm:min-h-0 flex items-center justify-center gap-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl transition-all text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            title="App Settings"
          >
            <Settings className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#6d28d9]" />
            <span className="hidden 2xl:inline">Settings</span>
          </button>

          {/* Admin Role Badge */}
          {isAdmin && (
            <div className="flex items-center gap-1 sm:gap-1.5 bg-violet-50 border border-violet-200 px-1.5 sm:px-2.5 py-1 sm:py-1.5 rounded-xl text-[#6d28d9] text-[10px] sm:text-xs font-bold whitespace-nowrap shrink-0">
              <Shield className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#6d28d9] shrink-0" />
              <span className="sm:hidden">Admin</span>
              <span className="hidden sm:inline capitalize">{currentRole.replace(/([A-Z])/g, ' $1')}</span>
            </div>
          )}

          {/* Sign Out Button */}
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              aria-label="Sign Out"
              className="min-w-[34px] min-h-[34px] sm:min-w-0 sm:min-h-0 flex items-center justify-center gap-1 bg-slate-50 border border-slate-200 text-slate-600 hover:text-rose-700 hover:bg-rose-50 hover:border-rose-200 p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl transition-all text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
              title="Sign Out"
            >
              <LogOut className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              <span className="hidden 2xl:inline">Sign Out</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
