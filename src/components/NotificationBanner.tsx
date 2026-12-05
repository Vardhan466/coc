import React, { useEffect, useState } from 'react';
import { ArrowRight, BellRing, X } from 'lucide-react';
import {
  DISMISS_IN_APP_NOTIFICATION_EVENT,
  IN_APP_NOTIFICATION_EVENT,
  type InAppNotificationPayload,
} from '../utils/notifications';
import { getISTNowParts } from '../utils/istTime';

interface NotificationBannerProps {
  onNavigate?: (targetTab: 'tests' | 'results' | 'plans') => void;
}

const TARGET_CTA_LABELS: Record<'tests' | 'results' | 'plans', string> = {
  tests: 'Open Daily Tests',
  results: 'Open Results',
  plans: 'Buy Plan',
};

export const NotificationBanner: React.FC<NotificationBannerProps> = ({ onNavigate }) => {
  const [items, setItems] = useState<Array<InAppNotificationPayload & { istLabel: string }>>([]);

  useEffect(() => {
    const timers = new Map<string, number>();

    const handleNotification = (event: Event) => {
      const custom = event as CustomEvent<InAppNotificationPayload>;
      const detail = custom.detail;
      if (!detail || !detail.title) return;

      const istLabel = `${getISTNowParts().hhmm} IST`;
      setItems((prev) => {
        const filtered = prev.filter((item) => item.id !== detail.id);
        return [{ ...detail, istLabel }, ...filtered].slice(0, 3);
      });

      const existingTimer = timers.get(detail.id);
      if (existingTimer) window.clearTimeout(existingTimer);

      const dismissTimer = window.setTimeout(() => {
        setItems((prev) => prev.filter((item) => item.id !== detail.id));
        timers.delete(detail.id);
      }, 9000);
      timers.set(detail.id, dismissTimer);
    };

    const handleDismissByPrefix = (event: Event) => {
      const custom = event as CustomEvent<{ prefix?: string }>;
      const prefix = custom.detail?.prefix;
      if (!prefix) return;
      setItems((prev) => prev.filter((item) => !item.id.startsWith(prefix)));
      for (const [id, timerId] of timers.entries()) {
        if (id.startsWith(prefix)) {
          window.clearTimeout(timerId);
          timers.delete(id);
        }
      }
    };

    window.addEventListener(IN_APP_NOTIFICATION_EVENT, handleNotification);
    window.addEventListener(DISMISS_IN_APP_NOTIFICATION_EVENT, handleDismissByPrefix);
    return () => {
      window.removeEventListener(IN_APP_NOTIFICATION_EVENT, handleNotification);
      window.removeEventListener(DISMISS_IN_APP_NOTIFICATION_EVENT, handleDismissByPrefix);
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
    };
  }, []);

  if (items.length === 0) return null;

  const dismiss = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  return (
    <div
      aria-live="polite"
      aria-label="Live Schedule Notifications"
      className="fixed bottom-[76px] right-2.5 sm:right-4 lg:bottom-auto lg:top-[76px] lg:right-5 z-40 w-[calc(100vw-1.25rem)] sm:w-[calc(100vw-2rem)] max-w-sm space-y-2 pointer-events-none"
    >
      {items.map((item) => {
        const ctaLabel = item.targetTab ? TARGET_CTA_LABELS[item.targetTab] : null;
        return (
          <div
            key={item.id}
            role="status"
            className="pointer-events-auto bg-white border border-slate-200 shadow-[0_14px_34px_rgba(15,23,42,0.14)] rounded-2xl overflow-hidden text-slate-800 animate-modal-pop"
          >
            <div className="nexus-spectrum-bar" aria-hidden="true" />
            <div className="p-3 sm:p-4">
              <div className="flex items-start justify-between gap-2 sm:gap-3">
                <div className="flex items-start gap-2 sm:gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center shrink-0">
                    <BellRing className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] sm:text-[11px] font-mono text-slate-500 tabular-nums">
                      Schedule Alert · {item.istLabel}
                    </div>
                    <h4 className="font-display text-xs font-extrabold text-slate-900 leading-snug mt-0.5">
                      {item.title}
                    </h4>
                    <p className="text-[11px] text-slate-600 mt-0.5 sm:mt-1 leading-snug sm:leading-relaxed">
                      {item.body}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => dismiss(item.id)}
                  aria-label={`Dismiss alert: ${item.title}`}
                  className="p-1.5 min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {ctaLabel && item.targetTab && onNavigate && (
                <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate(item.targetTab!);
                      dismiss(item.id);
                    }}
                    className="btn-nexus inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <span>{ctaLabel}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
