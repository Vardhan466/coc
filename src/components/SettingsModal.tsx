import React, { useEffect, useState } from 'react';
import type { NotificationPreferences } from '../types/aiSystem';
import {
  dispatchAppNotification,
  getBrowserNotificationPermission,
  getNotificationPrefs,
  requestBrowserNotificationPermission,
  saveNotificationPrefs,
} from '../utils/notifications';
import {
  Settings,
  ShieldCheck,
  Bell,
  X,
  Volume2,
  Send,
} from 'lucide-react';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [prefs, setPrefs] = useState<NotificationPreferences>(() => getNotificationPrefs());
  const [browserPerm, setBrowserPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    getBrowserNotificationPermission()
  );
  const [notifMessage, setNotifMessage] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setPrefs(getNotificationPrefs());
      setBrowserPerm(getBrowserNotificationPermission());
      setNotifMessage(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const updatePrefs = (patch: Partial<NotificationPreferences>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    saveNotificationPrefs(next);
  };

  const handleEnableBrowserPush = async () => {
    const res = await requestBrowserNotificationPermission();
    setBrowserPerm(res.permission);
    setNotifMessage(res.message);
  };

  const handleSendTestAlert = async () => {
    await dispatchAppNotification({
      id: `settings_test_${Date.now()}`,
      title: 'Test Schedule Alert (IST)',
      body: `Pre-exam lead ${prefs.preExamMinutes}m before start. Live exam, key release, and daily topic notifications are active.`,
      targetTab: 'tests',
      soundEnabled: prefs.soundEnabled,
    });
    setNotifMessage('Test notification banner dispatched.');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Application Settings"
      className="fixed inset-0 bg-slate-900/45 z-50 flex items-center justify-center p-2 sm:p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl max-w-md w-full max-h-[90vh] overflow-y-auto border border-slate-200 shadow-2xl text-slate-800 relative animate-modal-pop"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-linear-to-br from-[#6d28d9] to-[#0891b2] flex items-center justify-center text-white shadow-xs shrink-0">
              <Settings className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-sm sm:text-base font-extrabold text-slate-900">
                Application Settings
              </h2>
              <p className="text-[11px] text-slate-500">Notifications &amp; Privacy Preferences</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-500 hover:text-slate-900 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="nexus-spectrum-bar" aria-hidden="true" />

        <div className="p-4 sm:p-6 space-y-4">
          {/* Notifications & Schedule Alerts */}
          <div className="p-3.5 sm:p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#6d28d9] shrink-0" />
                <div>
                  <div className="text-xs font-extrabold text-slate-900">
                    Notifications &amp; Schedule Alerts (IST)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Browser push status: <span className="font-semibold capitalize">{browserPerm}</span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={prefs.enabled}
                aria-label="Enable Schedule Notifications"
                onClick={() => updatePrefs({ enabled: !prefs.enabled })}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  prefs.enabled
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-slate-500 border-slate-300'
                }`}
              >
                {prefs.enabled ? 'Enabled' : 'Paused'}
              </button>
            </div>

            <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2 text-xs">
              {[
                { key: 'notifyOnExamOpen' as const, label: 'Exam Window Open' },
                { key: 'notifyOnKeyRelease' as const, label: 'Answer Key Unlock' },
                { key: 'notifyOnDailyTopic' as const, label: 'Daily Exam Topic' },
                { key: 'soundEnabled' as const, label: 'Alert Chime Sound' },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-white border border-slate-200 cursor-pointer text-[11px] font-semibold text-slate-800"
                >
                  <input
                    type="checkbox"
                    checked={prefs[item.key]}
                    disabled={!prefs.enabled && item.key !== 'soundEnabled'}
                    onChange={(e) => updatePrefs({ [item.key]: e.target.checked })}
                    className="rounded border-slate-300 text-[#6d28d9] focus:ring-[#6d28d9]"
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>

            <div className="flex items-center justify-between gap-2 pt-1 text-[11px]">
              <span className="text-slate-700 font-semibold flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5 text-slate-500" />
                <span>Pre-exam reminder lead</span>
              </span>
              <div className="flex items-center gap-1">
                {([10, 15, 30] as const).map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => updatePrefs({ preExamMinutes: mins })}
                    className={`px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer tabular-nums ${
                      prefs.preExamMinutes === mins
                        ? 'bg-[#6d28d9] text-white border-[#6d28d9]'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {mins}m
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleEnableBrowserPush()}
                className="flex-1 min-w-[120px] min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-800 text-xs font-bold transition-colors cursor-pointer text-center"
              >
                Enable Browser Push
              </button>
              <button
                type="button"
                onClick={() => void handleSendTestAlert()}
                className="flex-1 min-w-[120px] min-h-[40px] px-3 py-2 rounded-xl bg-[#0891b2] hover:bg-[#0e7490] text-white text-xs font-bold transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer text-center"
              >
                <Send className="w-3.5 h-3.5 shrink-0" />
                <span>Send Test Alert</span>
              </button>
            </div>

            {notifMessage && (
              <p className="text-[11px] text-emerald-700 font-semibold">
                {notifMessage}
              </p>
            )}
          </div>

          {/* DPDP Notice */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-start gap-2 text-xs">
            <ShieldCheck className="w-4 h-4 text-[#6d28d9] shrink-0 mt-0.5" />
            <div className="text-slate-600 text-[11px] leading-relaxed">
              <strong className="text-slate-900 block font-bold mb-0.5">DPDP Act 2023 Compliance</strong>
              State &amp; district location is used solely for regional percentile normalization and rankcards.
            </div>
          </div>

          {/* Save & Close Button */}
          <button
            type="button"
            onClick={onClose}
            className="btn-nexus w-full min-h-[42px] font-bold py-2.5 text-xs cursor-pointer"
          >
            Save Settings
          </button>
        </div>
      </div>
    </div>
  );
};
