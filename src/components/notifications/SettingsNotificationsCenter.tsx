import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  CheckCheck,
  Check,
  MailOpen,
  Trash2,
  ExternalLink,
  Trophy,
  TrendingUp,
  Sparkles,
  ShieldCheck,
  Megaphone,
  Volume2,
} from 'lucide-react';
import { useNotifications } from '@/contexts/NotificationContext';
import type { AppNotification, NotificationCategory } from '@/types';
import { playTradeSaveChime, setCelebrationSoundEnabled } from '@/lib/celebrationAudio';
import {
  getBrowserNotificationPermission,
  isBrowserPushPreferenceEnabled,
  requestBrowserNotificationPermission,
  setBrowserPushPreferenceEnabled,
} from '@/lib/competitionNotificationService';
import { Button } from '@/components/ui/Button';

interface SettingsNotificationsCenterProps {
  celebrationSound: boolean;
  onCelebrationSoundChange: (enabled: boolean) => void;
  riskNotifications: {
    riskLimit: boolean;
    dailyLoss: boolean;
    consecutiveLoss: boolean;
    overtrading: boolean;
  };
  onRiskNotificationChange: (key: string, checked: boolean) => void;
}

type FilterCategory = 'all' | NotificationCategory;
type ReadStatusFilter = 'all' | 'unread' | 'read';

const CATEGORY_TABS: { id: FilterCategory; label: string; icon: React.ElementType }[] = [
  { id: 'all', label: 'All', icon: Bell },
  { id: 'competition', label: 'Competition', icon: Trophy },
  { id: 'trading', label: 'Trading & Journal', icon: TrendingUp },
  { id: 'feature_unlock', label: 'Feature Unlocks', icon: Sparkles },
  { id: 'account_security', label: 'Account & Security', icon: ShieldCheck },
  { id: 'platform', label: 'Platform Updates', icon: Megaphone },
];

const CATEGORY_LABEL_MAP: Record<NotificationCategory, string> = {
  competition: 'Competition',
  trading: 'Trading & Journal',
  feature_unlock: 'Feature Unlock',
  account_security: 'Account & Security',
  platform: 'Platform Update',
};

function formatRelativeTime(ts: number): string {
  if (!ts) return '';
  const diff = Math.max(0, Date.now() - ts);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString();
}

export const SettingsNotificationsCenter: React.FC<SettingsNotificationsCenterProps> = ({
  celebrationSound,
  onCelebrationSoundChange,
  riskNotifications,
  onRiskNotificationChange,
}) => {
  const navigate = useNavigate();
  const {
    notifications,
    unreadCount,
    unreadByCategory,
    loading,
    markAsRead,
    markAsUnread,
    markAllAsRead,
    deleteNotification,
  } = useNotifications();

  const [categoryFilter, setCategoryFilter] = useState<FilterCategory>('all');
  const [statusFilter, setStatusFilter] = useState<ReadStatusFilter>('all');
  const [visibleLimit, setVisibleLimit] = useState(20);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  const [browserPermission, setBrowserPermission] = useState(() => getBrowserNotificationPermission());
  const [browserPushEnabled, setBrowserPushEnabled] = useState(() => isBrowserPushPreferenceEnabled());

  const filteredNotifications = useMemo(() => {
    return notifications.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (statusFilter === 'unread' && item.read) return false;
      if (statusFilter === 'read' && !item.read) return false;
      return true;
    });
  }, [notifications, categoryFilter, statusFilter]);

  const visibleNotifications = useMemo(
    () => filteredNotifications.slice(0, visibleLimit),
    [filteredNotifications, visibleLimit]
  );

  const handleOpenNotification = async (item: AppNotification) => {
    if (!item.read) {
      await markAsRead(item);
    }
    const target = item.actionUrl || item.link;
    if (target && target !== '/settings?tab=notifications') {
      navigate(target);
    }
  };

  const handleToggleRead = async (e: React.MouseEvent, item: AppNotification) => {
    e.stopPropagation();
    setBusyId(item.id);
    try {
      if (item.read) {
        await markAsUnread(item);
      } else {
        await markAsRead(item);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (e: React.MouseEvent, item: AppNotification) => {
    e.stopPropagation();
    setBusyId(item.id);
    try {
      await deleteNotification(item);
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAll = async () => {
    if (unreadCount === 0 || markingAll) return;
    setMarkingAll(true);
    try {
      await markAllAsRead();
    } finally {
      setMarkingAll(false);
    }
  };

  const handleToggleBrowserAlerts = async () => {
    if (browserPushEnabled && browserPermission === 'granted') {
      setBrowserPushPreferenceEnabled(false);
      setBrowserPushEnabled(false);
      return;
    }
    const res = await requestBrowserNotificationPermission();
    setBrowserPermission(res);
    setBrowserPushEnabled(res === 'granted');
  };

  return (
    <div className="space-y-6 animate-in slide-in-from-right-4 duration-200 max-w-4xl">
      {/* Unified Notification Feed Card */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-[#414141] bg-white dark:bg-[#2b2b2b] overflow-hidden shadow-2xs">
        {/* Header Bar */}
        <div className="p-4 sm:p-5 border-b border-slate-200/80 dark:border-[#414141] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Notification Center
              </h3>
              {unreadCount > 0 && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
                  <span
                    className="w-[9px] h-[9px] rounded-full bg-[#ef4444] shrink-0"
                    aria-hidden="true"
                  />
                  {unreadCount} unread
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Competition activity, trading milestones, feature unlocks, and account updates.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl bg-slate-100 dark:bg-[#212121] p-1 border border-slate-200/70 dark:border-[#3c3c3c]">
              {(['all', 'unread', 'read'] as ReadStatusFilter[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setStatusFilter(mode)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold capitalize transition-colors cursor-pointer ${
                    statusFilter === mode
                      ? 'bg-white dark:bg-[#333333] text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>

            {unreadCount > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleMarkAll}
                disabled={markingAll}
                className="gap-1.5"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                {markingAll ? 'Marking...' : 'Mark All Read'}
              </Button>
            )}
          </div>
        </div>

        {/* Category Segmented Strip */}
        <div className="px-4 sm:px-5 py-2.5 border-b border-slate-200/80 dark:border-[#414141] bg-slate-50/70 dark:bg-[#242424] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {CATEGORY_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = categoryFilter === tab.id;
            const tabUnread =
              tab.id === 'all' ? unreadCount : unreadByCategory[tab.id] || 0;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setCategoryFilter(tab.id);
                  setVisibleLimit(20);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--accent)] text-[var(--accent-foreground)] shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-white/[0.06]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
                {tabUnread > 0 && (
                  <span
                    className={`tabular-nums text-[11px] font-bold ${
                      active ? 'opacity-90' : 'text-[#ef4444]'
                    }`}
                  >
                    ({tabUnread})
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Notifications List */}
        <div className="divide-y divide-slate-200/70 dark:divide-[#3a3a3a]">
          {loading ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Loading notifications...
            </div>
          ) : visibleNotifications.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-white/[0.06] text-slate-400 flex items-center justify-center mx-auto">
                <Bell className="w-5 h-5" />
              </div>
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                No notifications to show
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                Real competition updates, trade milestones, feature unlocks, and security events will appear here automatically.
              </p>
            </div>
          ) : (
            visibleNotifications.map((item) => {
              const targetUrl = item.actionUrl || item.link;
              const hasNavTarget = Boolean(
                targetUrl && targetUrl !== '/settings?tab=notifications'
              );
              const isBusy = busyId === item.id;

              return (
                <div
                  key={item.id}
                  onClick={() => handleOpenNotification(item)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleOpenNotification(item);
                    }
                  }}
                  className={`p-4 sm:px-5 flex items-start justify-between gap-3 transition-colors cursor-pointer ${
                    !item.read
                      ? 'bg-[var(--accent-soft)]/35 hover:bg-[var(--accent-soft)]/55'
                      : 'hover:bg-slate-50/80 dark:hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="pt-1.5 w-3 shrink-0 flex justify-center">
                      {!item.read ? (
                        <span
                          className="w-[9px] h-[9px] rounded-full bg-[#ef4444] block"
                          aria-label="Unread notification"
                        />
                      ) : (
                        <span className="w-2 h-2 rounded-full bg-slate-300 dark:bg-slate-600 block" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-[var(--accent)]">
                          {CATEGORY_LABEL_MAP[item.category] || 'Update'}
                        </span>
                        {item.competitionName && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate max-w-[200px]">
                              {item.competitionName}
                            </span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {formatRelativeTime(item.createdAt)}
                        </span>
                      </div>

                      <p
                        className={`text-sm leading-snug ${
                          !item.read
                            ? 'font-bold text-slate-900 dark:text-white'
                            : 'font-medium text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {item.title}
                      </p>

                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {item.message}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {hasNavTarget && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenNotification(item);
                        }}
                        title="Open related view"
                        className="p-2 rounded-lg text-slate-500 hover:text-[var(--accent)] hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={(e) => handleToggleRead(e, item)}
                      title={item.read ? 'Mark as unread' : 'Mark as read'}
                      aria-label={item.read ? 'Mark as unread' : 'Mark as read'}
                      className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {item.read ? (
                        <MailOpen className="w-4 h-4" />
                      ) : (
                        <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={(e) => handleDelete(e, item)}
                      title="Delete notification"
                      aria-label="Delete notification"
                      className="p-2 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {filteredNotifications.length > visibleLimit && (
          <div className="p-3 border-t border-slate-200/70 dark:border-[#3a3a3a] text-center">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setVisibleLimit((n) => n + 20)}
            >
              Show More ({filteredNotifications.length - visibleLimit} remaining)
            </Button>
          </div>
        )}
      </div>

      {/* Preferences: Sound, Browser Alerts, Real-Time Risk Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="space-y-4">
          {/* Audio & Celebration */}
          <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-[#414141] bg-white dark:bg-[#2b2b2b]">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Volume2 className="w-4 h-4 text-[var(--accent)]" />
                  Trade Save Celebration Sound
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Play a harmonic chime when a trade is logged into your journal.
                </p>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    playTradeSaveChime();
                  }}
                  className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-slate-200 dark:border-[#414141] hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Test Sound
                </button>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    className="sr-only peer"
                    checked={celebrationSound}
                    onChange={(e) => {
                      const next = e.target.checked;
                      onCelebrationSoundChange(next);
                      setCelebrationSoundEnabled(next);
                      if (next) playTradeSaveChime();
                    }}
                  />
                  <div className="w-11 h-6 bg-slate-300 dark:bg-[#414141] peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[var(--accent)]"></div>
                </label>
              </div>
            </div>
          </div>

          {/* Browser Notification Preference */}
          <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-[#414141] bg-white dark:bg-[#2b2b2b]">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Browser Desktop Alerts
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {browserPermission === 'unsupported'
                    ? 'Browser notifications are not supported in this browser.'
                    : browserPermission === 'denied'
                    ? 'Blocked in browser site settings. Re-enable permission in your browser.'
                    : 'Display live OS alerts while TradeVault is open for your competitions.'}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={browserPermission === 'unsupported' || browserPermission === 'denied'}
                onClick={handleToggleBrowserAlerts}
              >
                {browserPushEnabled && browserPermission === 'granted' ? 'Enabled' : 'Enable'}
              </Button>
            </div>
          </div>
        </div>

        {/* Real-Time Risk Alerts */}
        <div className="space-y-2.5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 font-mono">
            Real-Time Risk Alerts
          </h4>
          {[
            { id: 'riskLimit', label: 'Risk Limit Warnings' },
            { id: 'dailyLoss', label: 'Daily Loss Limit Warnings' },
            { id: 'consecutiveLoss', label: 'Consecutive Loss Alerts' },
            { id: 'overtrading', label: 'Overtrading Guardrail Alerts' },
          ].map((item) => (
            <label
              key={item.id}
              className="flex items-center justify-between p-3.5 rounded-2xl border border-slate-200/80 dark:border-[#414141] bg-white dark:bg-[#2b2b2b] cursor-pointer hover:border-slate-300 dark:hover:border-[#555555] transition-colors"
            >
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {item.label}
              </span>
              <input
                type="checkbox"
                checked={Boolean(
                  riskNotifications[item.id as keyof typeof riskNotifications]
                )}
                onChange={(e) => onRiskNotificationChange(item.id, e.target.checked)}
                className="w-4 h-4 rounded text-[var(--accent)]"
              />
            </label>
          ))}
        </div>
      </div>
    </div>
  );
};
