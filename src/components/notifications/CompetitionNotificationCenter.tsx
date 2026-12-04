import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { formatDistanceToNow } from 'date-fns';
import {
  Bell,
  BellOff,
  BellRing,
  CheckCheck,
  ExternalLink,
  Trophy,
  Scale,
  Swords,
  ShieldAlert,
  Gift,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import type { CompetitionEventType, CompetitionNotification } from '@/types';
import {
  getBrowserNotificationPermission,
  isBrowserPushPreferenceEnabled,
  markAllCompetitionNotificationsRead,
  markCompetitionNotificationRead,
  requestBrowserNotificationPermission,
  setBrowserPushPreferenceEnabled,
  subscribeUserCompetitionNotifications,
} from '@/lib/competitionNotificationService';
import { cn } from '@/lib/utils';

interface CompetitionNotificationCenterProps {
  compact?: boolean;
  className?: string;
}

function getEventIcon(type: CompetitionEventType) {
  switch (type) {
    case 'FINAL_WINNER':
    case 'PROVISIONAL_WINNER':
    case 'TARGET_ACHIEVED':
    case 'PARTICIPANT_QUALIFIED':
      return <Trophy className="w-4 h-4 text-amber-500" />;
    case 'PRIZE_POOL_UPDATED':
      return <Gift className="w-4 h-4 text-amber-500" />;
    case 'RULES_UPDATED':
    case 'WINNING_CRITERIA_UPDATED':
    case 'MIN_TRADING_DAYS_UPDATED':
      return <Scale className="w-4 h-4 text-[var(--accent)]" />;
    case 'RULE_BREACH':
    case 'PARTICIPANT_DISQUALIFIED':
    case 'PARTICIPANT_REMOVED':
    case 'TRADE_REJECTED':
      return <ShieldAlert className="w-4 h-4 text-rose-500" />;
    case 'PARTICIPANT_JOINED':
    case 'PARTICIPANT_LEFT':
    case 'PARTICIPANT_REINSTATED':
      return <Users className="w-4 h-4 text-sky-500" />;
    default:
      return <Swords className="w-4 h-4 text-[var(--accent)]" />;
  }
}

export function CompetitionNotificationCenter({
  compact = false,
  className,
}: CompetitionNotificationCenterProps) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  const [limitCount, setLimitCount] = useState(20);
  const [notifications, setNotifications] = useState<CompetitionNotification[]>([]);
  const [browserPerm, setBrowserPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    getBrowserNotificationPermission()
  );
  const [browserEnabled, setBrowserEnabled] = useState<boolean>(() =>
    isBrowserPushPreferenceEnabled()
  );
  const [markingAll, setMarkingAll] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!user?.uid) {
      setNotifications([]);
      return;
    }
    const unsub = subscribeUserCompetitionNotifications(user.uid, limitCount, setNotifications);
    return () => unsub();
  }, [user?.uid, limitCount]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleNotificationClick = async (notif: CompetitionNotification) => {
    if (user?.uid && !notif.read) {
      markCompetitionNotificationRead(user.uid, notif.id).catch(() => {});
    }
    setIsOpen(false);
    navigate(notif.link || `/competitions/${notif.competitionId}/overview`);
  };

  const handleMarkAllRead = async () => {
    if (!user?.uid || unreadCount === 0 || markingAll) return;
    setMarkingAll(true);
    try {
      await markAllCompetitionNotificationsRead(user.uid, notifications);
    } finally {
      setMarkingAll(false);
    }
  };

  const handleToggleBrowserAlerts = async () => {
    if (browserPerm === 'unsupported') return;
    if (browserEnabled) {
      setBrowserPushPreferenceEnabled(false);
      setBrowserEnabled(false);
      return;
    }
    if (browserPerm === 'granted') {
      setBrowserPushPreferenceEnabled(true);
      setBrowserEnabled(true);
      return;
    }
    const result = await requestBrowserNotificationPermission();
    setBrowserPerm(result);
    setBrowserEnabled(result === 'granted');
  };

  const drawer = isOpen ? (
    <div
      className="fixed inset-0 z-[115] flex justify-end bg-slate-950/50 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={() => setIsOpen(false)}
      role="presentation"
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Competition Notifications"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md h-full bg-white dark:bg-[#191919] border-l border-slate-200 dark:border-white/[0.08] shadow-2xl flex flex-col animate-in slide-in-from-right duration-200"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)] flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                Competition Notifications
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {unreadCount > 0 ? `${unreadCount} unread update${unreadCount === 1 ? '' : 's'}` : 'All caught up'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                disabled={markingAll}
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Mark all read</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Close notifications"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Optional Browser Alert Bar (Separate from competition opt-in, never auto-prompted) */}
        <div className="px-5 py-2.5 bg-slate-50 dark:bg-white/[0.02] border-b border-slate-200/70 dark:border-white/[0.06] flex items-center justify-between gap-2 text-[11px] shrink-0">
          <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300 min-w-0">
            {browserEnabled && browserPerm === 'granted' ? (
              <BellRing className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            ) : (
              <BellOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            )}
            <span className="truncate">
              {browserPerm === 'unsupported'
                ? 'In-app notifications active (browser alerts unsupported)'
                : browserPerm === 'denied'
                ? 'Browser alerts blocked — in-app notifications active'
                : browserEnabled && browserPerm === 'granted'
                ? 'Browser alerts enabled for opted-in competitions'
                : 'Enable browser alerts while TradeVault is open'}
            </span>
          </div>
          {browserPerm !== 'unsupported' && browserPerm !== 'denied' && (
            <button
              type="button"
              onClick={handleToggleBrowserAlerts}
              className={cn(
                'px-2.5 py-1 rounded-lg font-semibold shrink-0 transition-colors cursor-pointer',
                browserEnabled && browserPerm === 'granted'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                  : 'bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)]'
              )}
            >
              {browserEnabled && browserPerm === 'granted' ? 'On' : 'Enable'}
            </button>
          )}
        </div>

        {/* Notifications List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-white/[0.06]">
          {notifications.length === 0 ? (
            <div className="py-16 px-6 text-center space-y-2.5">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-slate-100 dark:bg-white/[0.04] text-slate-400 flex items-center justify-center">
                <Bell className="w-5 h-5" />
              </div>
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                No competition notifications yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto leading-relaxed">
                Turn on activity notifications inside any competition to receive real-time alerts for trades, rules, prizes, and results.
              </p>
            </div>
          ) : (
            notifications.map((notif) => (
              <button
                key={notif.id}
                type="button"
                onClick={() => handleNotificationClick(notif)}
                className={cn(
                  'w-full text-left px-5 py-3.5 flex items-start gap-3 transition-colors cursor-pointer hover:bg-slate-50 dark:hover:bg-white/[0.04]',
                  !notif.read && 'bg-[var(--accent-soft)]/50'
                )}
              >
                <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-white/[0.06] border border-slate-200/70 dark:border-white/[0.08] flex items-center justify-center shrink-0 mt-0.5">
                  {getEventIcon(notif.type)}
                </div>
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-snug">
                      {notif.title}
                    </span>
                    {!notif.read && (
                      <span className="w-2 h-2 rounded-full bg-[var(--accent)] shrink-0 mt-1" />
                    )}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed break-words">
                    {notif.message}
                  </p>
                  <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400 pt-0.5">
                    <span className="font-semibold text-slate-500 dark:text-slate-400 truncate">
                      {notif.competitionName}
                    </span>
                    <span className="shrink-0 flex items-center gap-1">
                      {formatDistanceToNow(new Date(notif.createdAt || Date.now()), { addSuffix: true })}
                      <ExternalLink className="w-2.5 h-2.5" />
                    </span>
                  </div>
                </div>
              </button>
            ))
          )}

          {notifications.length >= limitCount && (
            <div className="p-3 text-center">
              <button
                type="button"
                onClick={() => setLimitCount((c) => c + 20)}
                className="text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer"
              >
                Load older notifications
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  ) : null;

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        aria-label={`Competition Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        title="Competition Notifications"
        className={cn(
          compact
            ? 'relative flex items-center justify-center p-2.5 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-white/[0.08] transition-colors cursor-pointer'
            : 'relative w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-200/40 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer',
          className
        )}
      >
        <span className="flex items-center gap-3 min-w-0">
          <span className="relative flex items-center justify-center">
            <Bell className="w-5 h-5 shrink-0" />
            {compact && unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] text-[9px] font-black flex items-center justify-center">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </span>
          {!compact && <span className="truncate">Notifications</span>}
        </span>

        {!compact && unreadCount > 0 && (
          <span className="px-2 py-0.5 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] text-[10px] font-bold shrink-0">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {drawer && typeof document !== 'undefined' ? createPortal(drawer, document.body) : drawer}
    </>
  );
}
