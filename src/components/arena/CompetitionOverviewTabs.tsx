import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Arena, ArenaMember, CompetitionTrade } from '@/types';
import { PremiumCard } from '@/components/ui/PremiumCard';
import { Button } from '@/components/ui/Button';
import { formatCurrencyWithSymbol } from '@/lib/competitionRuleEngine';
import { db } from '@/lib/firebase';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  reconcileParticipantStatsIfNeeded,
  syncDailyDrawdownSnapshot,
} from '@/lib/arenaService';
import {
  buildCalendarAnalytics,
  buildDailySnapshotId,
  computeCompetitionAnalytics,
  getAvailablePeriodPresets,
  getCompetitionDateKey,
  type AnalyticsPeriodPreset,
  type CustomDateRange,
  type DailyDrawdownSnapshotRecord,
} from '@/modules/competition/analytics';
import {
  AnalyticsRadarPanel,
  formatDurationCompact,
  LinearRRGauge,
  ProfitFactorGauge,
  SemicircleWinLossGauge,
} from './overview/OverviewVisuals';
import {
  Activity,
  Award,
  BarChart2,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  ChevronRight as ArrowRightIcon,
  DollarSign,
  Edit3,
  Eye,
  Filter,
  Globe,
  Info,
  Percent,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export interface CompetitionOverviewTabsProps {
  arena: Arena;
  trades: CompetitionTrade[];
  members: ArenaMember[];
  currentUserId?: string;
  isHost?: boolean;
  onViewTrade?: (trade: CompetitionTrade) => void;
  onEditTrade?: (trade: CompetitionTrade) => void;
  onDeleteTrade?: (trade: CompetitionTrade) => void;
}

type OverviewTabKey = 'account' | 'trading' | 'history' | 'calendar';

interface CustomizePrefs {
  showHeroMetrics: boolean;
  showWeeklyAndSessions: boolean;
  showCumulativePnl: boolean;
  showStatCards: boolean;
  showNetDailyPnl: boolean;
  showPerformanceAndLongShort: boolean;
  showRecentAndOpen: boolean;
  showRadars: boolean;
}

const DEFAULT_CUSTOMIZE: CustomizePrefs = {
  showHeroMetrics: true,
  showWeeklyAndSessions: true,
  showCumulativePnl: true,
  showStatCards: true,
  showNetDailyPnl: true,
  showPerformanceAndLongShort: true,
  showRecentAndOpen: true,
  showRadars: true,
};

function fmtSignedMoney(val: number | null, currency: string, decimals = 2): string {
  if (val === null || !Number.isFinite(val)) return 'N/A';
  return formatCurrencyWithSymbol(val, currency, decimals);
}

function fmtCompactMoney(val: number, currency: string): string {
  const sym = currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : '$';
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}${sym}${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 10_000) return `${sign}${sym}${(abs / 1_000).toFixed(1)}K`;
  return formatCurrencyWithSymbol(val, currency, 2);
}

function formatUtcTs(ts: number | null, timeZone: string): string {
  if (!ts || !Number.isFinite(ts)) return 'Not Recorded';
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone,
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toISOString().slice(0, 10);
  }
}

export function CompetitionOverviewTabs({
  arena,
  trades,
  members,
  currentUserId,
  onViewTrade,
  onEditTrade,
  onDeleteTrade,
}: CompetitionOverviewTabsProps) {
  const [activeTab, setActiveTab] = useState<OverviewTabKey>('account');
  const [periodPreset, setPeriodPreset] = useState<AnalyticsPeriodPreset>('all_time');
  const [customRange, setCustomRange] = useState<CustomDateRange>({ startDate: '', endDate: '' });
  const [selectedParticipantUid, setSelectedParticipantUid] = useState<string>(() => currentUserId || '');
  const [dailySnapshotDoc, setDailySnapshotDoc] = useState<Partial<DailyDrawdownSnapshotRecord> | null>(null);
  const [cumRangeSlice, setCumRangeSlice] = useState<'all' | '1y' | '1m' | '1w' | '1d'>('all');
  const [weekdayMetric, setWeekdayMetric] = useState<'count' | 'pnl' | 'winRate'>('count');
  const [dailyOverlay, setDailyOverlay] = useState<'none' | 'ma7' | 'ma30'>('none');
  const [longShortMode, setLongShortMode] = useState<'all' | 'long' | 'short'>('all');
  const [recentTab, setRecentTab] = useState<'recent' | 'open'>('recent');
  const [insightsOpen, setInsightsOpen] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [specsModalOpen, setSpecsModalOpen] = useState(false);

  // History filters
  const [historySearch, setHistorySearch] = useState('');
  const [historySide, setHistorySide] = useState<'all' | 'buy' | 'sell'>('all');
  const [historyOutcome, setHistoryOutcome] = useState<'all' | 'win' | 'loss' | 'open'>('all');

  // Calendar state
  const initialDate = useMemo(() => new Date(arena.startDate || Date.now()), [arena.startDate]);
  const [calYear, setCalYear] = useState(() => initialDate.getUTCFullYear());
  const [calMonth, setCalMonth] = useState(() => initialDate.getUTCMonth());
  const [calUnit, setCalUnit] = useState<'$' | '%'>('$');
  const [selectedCalDate, setSelectedCalDate] = useState<string | null>(null);

  const customizeStorageKey = `tradevault_comp_overview_prefs_${currentUserId || 'guest'}_${arena.id}`;
  const [customizePrefs, setCustomizePrefs] = useState<CustomizePrefs>(() => {
    try {
      const saved = localStorage.getItem(customizeStorageKey);
      if (saved) return { ...DEFAULT_CUSTOMIZE, ...JSON.parse(saved) };
    } catch {
      // Ignore storage errors
    }
    return DEFAULT_CUSTOMIZE;
  });

  useEffect(() => {
    try {
      localStorage.setItem(customizeStorageKey, JSON.stringify(customizePrefs));
    } catch {
      // Ignore storage errors
    }
  }, [customizePrefs, customizeStorageKey]);

  const periodOptions = useMemo(() => getAvailablePeriodPresets(arena), [arena]);

  // Ensure invalid payout preset resets gracefully
  useEffect(() => {
    if (!periodOptions.some((o) => o.value === periodPreset)) {
      setPeriodPreset('all_time');
    }
  }, [periodOptions, periodPreset]);

  const eligibleParticipantFilters = useMemo(() => {
    const filtered = (members || []).filter(
      (m) =>
        m.status === 'accepted' &&
        (m.userId === currentUserId || m.sharingPermissions?.performance !== false)
    );
    // Keep authenticated user first so "My Stats" is always the primary personal workspace
    return [...filtered].sort((a, b) => {
      if (a.userId === currentUserId) return -1;
      if (b.userId === currentUserId) return 1;
      return (a.displayName || '').localeCompare(b.displayName || '');
    });
  }, [members, currentUserId]);

  const lastArenaIdRef = useRef<string>(arena.id);
  const prevCurrentUserIdRef = useRef<string | undefined>(currentUserId);

  // Enforce strict personal isolation by default whenever competition changes or user auth hydrates
  useEffect(() => {
    const arenaChanged = lastArenaIdRef.current !== arena.id;
    const authJustHydrated = !prevCurrentUserIdRef.current && Boolean(currentUserId);

    if (arenaChanged) {
      lastArenaIdRef.current = arena.id;
      prevCurrentUserIdRef.current = currentUserId;
      setSelectedParticipantUid(currentUserId || eligibleParticipantFilters[0]?.userId || 'all');
      return;
    }

    if (authJustHydrated && currentUserId) {
      prevCurrentUserIdRef.current = currentUserId;
      setSelectedParticipantUid(currentUserId);
      return;
    }

    if (!selectedParticipantUid) {
      setSelectedParticipantUid(currentUserId || eligibleParticipantFilters[0]?.userId || 'all');
    }
  }, [arena.id, currentUserId, eligibleParticipantFilters, selectedParticipantUid]);

  const activeScopeUid =
    selectedParticipantUid && selectedParticipantUid !== 'all'
      ? selectedParticipantUid
      : undefined;

  const todaySnapshotDateKey = getCompetitionDateKey(Date.now(), arena.timezone || 'UTC');

  // Subscribe to today's daily drawdown snapshot for the active single participant
  useEffect(() => {
    if (!arena?.id || !activeScopeUid || !todaySnapshotDateKey) {
      setDailySnapshotDoc(null);
      return;
    }
    const snapId = buildDailySnapshotId(arena.id, activeScopeUid, todaySnapshotDateKey);
    const ref = doc(db, 'arenas', arena.id, 'daily_drawdown_snapshots', snapId);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) {
          setDailySnapshotDoc(snap.data() as Partial<DailyDrawdownSnapshotRecord>);
        } else {
          setDailySnapshotDoc(null);
        }
      },
      () => {
        setDailySnapshotDoc(null);
      }
    );
    return () => unsub();
  }, [arena?.id, activeScopeUid, todaySnapshotDateKey]);

  // Strict competition-level trade scoping (no cross-competition leakage or empty-set wildcard leak)
  const competitionScopedTrades = useMemo(() => {
    const allowedUids = new Set(eligibleParticipantFilters.map((m) => m.userId));
    if (currentUserId) allowedUids.add(currentUserId);

    return (trades || []).filter((t) => {
      if (!t || !t.userId) return false;
      const tCompId = t.competitionId || t.arenaId;
      if (tCompId && tCompId !== arena.id) return false;
      return allowedUids.has(t.userId);
    });
  }, [trades, arena.id, eligibleParticipantFilters, currentUserId]);

  // View-scoped trades: strictly isolated to the selected participant (or eligible shared pool if 'all')
  const compTrades = useMemo(() => {
    if (activeScopeUid) {
      return competitionScopedTrades.filter((t) => t.userId === activeScopeUid);
    }
    return competitionScopedTrades;
  }, [competitionScopedTrades, activeScopeUid]);

  const rawById = useMemo(() => {
    const map = new Map<string, CompetitionTrade>();
    for (const t of competitionScopedTrades) {
      map.set(t.id, t);
    }
    return map;
  }, [competitionScopedTrades]);

  const analytics = useMemo(
    () =>
      computeCompetitionAnalytics(arena, compTrades, {
        participantUid: activeScopeUid,
        periodPreset,
        customRange,
        cumulativeRange: cumRangeSlice,
        longShortMode,
        existingDailySnapshot: dailySnapshotDoc,
      }),
    [arena, compTrades, activeScopeUid, periodPreset, customRange, cumRangeSlice, longShortMode, dailySnapshotDoc]
  );

  // Always compute the authenticated participant's isolated personal daily state & sync snapshot/stats safely
  const personalAnalytics = useMemo(() => {
    if (!currentUserId) return null;
    if (activeScopeUid === currentUserId) return analytics;
    return computeCompetitionAnalytics(arena, competitionScopedTrades, {
      participantUid: currentUserId,
      periodPreset: 'all_time',
    });
  }, [arena, competitionScopedTrades, currentUserId, activeScopeUid, analytics]);

  // Strict personal-only competition execution history for Tab 3 (unaffected by All Participants or friend filter)
  const personalHistoryAnalytics = useMemo(() => {
    if (!currentUserId) return null;
    if (activeScopeUid === currentUserId) return analytics;
    return computeCompetitionAnalytics(arena, competitionScopedTrades, {
      participantUid: currentUserId,
      periodPreset,
      customRange,
    });
  }, [arena, competitionScopedTrades, currentUserId, activeScopeUid, analytics, periodPreset, customRange]);

  const lastSnapshotSyncKeyRef = useRef<string>('');
  useEffect(() => {
    if (!currentUserId || !personalAnalytics) return;
    const isAcceptedMember =
      arena.ownerId === currentUserId ||
      arena.members?.[currentUserId]?.status === 'accepted';
    if (!isAcceptedMember) return;

    const dd = personalAnalytics.dailyDrawdownState;
    const syncKey = [
      dd.snapshotId,
      dd.todayStartingBalance,
      dd.currentBalance,
      dd.currentEquity,
      dd.dailyDrawdownUsed,
      dd.dailyDrawdownRemaining,
      dd.maxIntradayDrawdownToday,
      dd.breachedToday,
    ].join('|');

    if (lastSnapshotSyncKeyRef.current === syncKey) return;
    lastSnapshotSyncKeyRef.current = syncKey;

    syncDailyDrawdownSnapshot(arena, currentUserId, dd).catch(() => {});
  }, [arena, currentUserId, personalAnalytics]);

  const lastStatsReconcileKeyRef = useRef<string>('');
  useEffect(() => {
    if (!currentUserId || !arena?.id) return;
    const myTrades = competitionScopedTrades.filter((t) => t.userId === currentUserId);
    const sig = `${arena.id}|${currentUserId}|${myTrades.length}|${myTrades.map((t) => `${t.id}:${t.pnl}:${t.status}:${(t as any).deletedAt || ''}`).join(',')}`;
    if (lastStatsReconcileKeyRef.current === sig) return;
    lastStatsReconcileKeyRef.current = sig;

    reconcileParticipantStatsIfNeeded(arena, currentUserId, competitionScopedTrades).catch(() => {});
  }, [arena, currentUserId, competitionScopedTrades]);

  const calendarData = useMemo(
    () =>
      buildCalendarAnalytics(
        analytics.periodClosedTrades,
        calYear,
        calMonth,
        analytics.accountObjectives.startingCapital,
        analytics.timeZone
      ),
    [
      analytics.periodClosedTrades,
      calYear,
      calMonth,
      analytics.accountObjectives.startingCapital,
      analytics.timeZone,
    ]
  );

  const selectedDayCell = useMemo(
    () => (selectedCalDate ? calendarData.daysGrid.find((d) => d.dateStr === selectedCalDate) || null : null),
    [selectedCalDate, calendarData.daysGrid]
  );

  const currency = analytics.currency;
  const obj = analytics.accountObjectives;
  const sum = analytics.summary;

  // Gradient split offset for cumulative chart when values cross zero
  const zeroSplitOffset = useMemo(() => {
    const pts = analytics.cumulativePnl.points;
    if (pts.length === 0) return 0;
    const maxV = Math.max(...pts.map((p) => p.cumulativePnl));
    const minV = Math.min(...pts.map((p) => p.cumulativePnl));
    if (maxV <= 0) return 0; // entirely negative -> red everywhere
    if (minV >= 0) return 1; // entirely positive -> teal everywhere
    return maxV / (maxV - minV);
  }, [analytics.cumulativePnl.points]);

  // Filtered Personal Trading History rows (strictly current user's non-deleted competition executions)
  const historySource = personalHistoryAnalytics;
  const filteredHistoryTrades = useMemo(() => {
    if (!historySource) return [];
    const q = historySearch.trim().toLowerCase();
    return historySource.periodTrades
      .filter((t) => {
        if (historySide !== 'all' && t.direction !== historySide) return false;
        if (historyOutcome === 'win' && ((t.realizedNetPnl ?? 0) <= 0 || t.status === 'open')) return false;
        if (historyOutcome === 'loss' && ((t.realizedNetPnl ?? 0) >= 0 || t.status === 'open')) return false;
        if (historyOutcome === 'open' && t.status !== 'open') return false;
        if (q) {
          const hay = `${t.symbol} ${t.participantName} ${t.session || ''} ${t.direction}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (b.closedAt ?? b.executedAt ?? 0) - (a.closedAt ?? a.executedAt ?? 0));
  }, [historySource, historySearch, historySide, historyOutcome]);

  const longPeriodSummary = useMemo(() => {
    if (!historySource) return { count: 0, netPnl: 0 };
    const list = historySource.periodClosedTrades.filter((t) => t.direction === 'buy');
    return {
      count: list.length,
      netPnl: list.reduce((s, t) => s + (t.realizedNetPnl ?? 0), 0),
    };
  }, [historySource]);

  const shortPeriodSummary = useMemo(() => {
    if (!historySource) return { count: 0, netPnl: 0 };
    const list = historySource.periodClosedTrades.filter((t) => t.direction === 'sell');
    return {
      count: list.length,
      netPnl: list.reduce((s, t) => s + (t.realizedNetPnl ?? 0), 0),
    };
  }, [historySource]);

  const navigateMonth = (delta: number) => {
    const dt = new Date(Date.UTC(calYear, calMonth + delta, 15, 12, 0, 0));
    setCalYear(dt.getUTCFullYear());
    setCalMonth(dt.getUTCMonth());
    setSelectedCalDate(null);
  };

  const renderTradeRowActions = (tradeId: string) => {
    const raw = rawById.get(tradeId);
    if (!raw) return null;
    const isOwnTrade = Boolean(currentUserId && raw.userId === currentUserId);
    const isCompleted =
      arena.status === 'completed' ||
      arena.status === 'closed' ||
      arena.state === 'ENDED' ||
      arena.state === 'ARCHIVED' ||
      arena.state === 'CANCELLED';
    const currentMember = currentUserId ? arena.members?.[currentUserId] : undefined;
    const isUserDisqualified = Boolean(
      currentMember?.isDisqualified || currentMember?.complianceStatus === 'DISQUALIFIED'
    );
    const isMT5 = raw.tradeSource === 'mt5' || raw.tradeSource === 'competition_mt5';
    const canEdit = isOwnTrade && !isCompleted && !isUserDisqualified;
    const canDelete = canEdit && !isMT5;

    return (
      <div className="flex items-center justify-end gap-1 shrink-0">
        {onViewTrade && (
          <button
            type="button"
            onClick={() => onViewTrade(raw)}
            className="px-2 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-[#22262E] text-slate-700 dark:text-[#D5D9E0] hover:bg-slate-200 dark:hover:bg-[#2E333D] inline-flex items-center gap-1 cursor-pointer"
            title="View Trade"
          >
            <Eye className="w-3 h-3" />
            <span className="hidden sm:inline">View Trade</span>
          </button>
        )}
        {onEditTrade && canEdit && (
          <button
            type="button"
            onClick={() => onEditTrade(raw)}
            className="px-2 py-1 rounded-lg text-[11px] font-semibold bg-amber-500/15 text-amber-700 dark:text-[#F5C451] hover:bg-amber-500/25 inline-flex items-center gap-1 cursor-pointer"
            title="Edit Tradebook"
          >
            <Edit3 className="w-3 h-3" />
            <span>Edit Tradebook</span>
          </button>
        )}
        {onDeleteTrade && canDelete && (
          <button
            type="button"
            onClick={() => onDeleteTrade(raw)}
            className="px-2 py-1 rounded-lg text-[11px] font-semibold bg-rose-500/15 text-rose-600 dark:text-[#F05252] hover:bg-rose-500/25 inline-flex items-center gap-1 cursor-pointer"
            title="Delete Executed Trade"
          >
            <Trash2 className="w-3 h-3" />
            <span className="hidden md:inline">Delete Executed Trade</span>
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* TOP BAR: 4 SEGMENTED TABS + PERIOD / SCOPE / CUSTOMIZE / SPECS */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* 4 Reference Tabs Pill Container */}
          <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-[#14161A] border border-slate-200 dark:border-[#262A30]">
            {[
              { key: 'account', label: 'Account Overview', icon: Award },
              { key: 'trading', label: 'Trading Overview', icon: BarChart2 },
              { key: 'history', label: 'Trading History', icon: Activity },
              { key: 'calendar', label: 'Calendar', icon: CalendarIcon },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key as OverviewTabKey)}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    active
                      ? 'bg-[#F5C451] text-[#17191D] shadow-xs'
                      : 'text-slate-600 dark:text-[#9298A3] hover:text-slate-900 dark:hover:text-[#F5F6F8]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Right Controls: Participant Scope, Period Selector, Customize, Rules & Specs */}
          <div className="flex flex-wrap items-center gap-2">
            {eligibleParticipantFilters.length > 1 && (
              <select
                aria-label="Participant Filter"
                value={selectedParticipantUid || currentUserId || 'all'}
                onChange={(e) => setSelectedParticipantUid(e.target.value)}
                className="h-9 px-3 rounded-xl border border-slate-200 dark:border-[#262A30] bg-white dark:bg-[#17191D] text-xs font-semibold text-slate-800 dark:text-[#F5F6F8]"
              >
                {eligibleParticipantFilters.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.userId === currentUserId
                      ? `My Stats (${m.displayName || 'You'})`
                      : m.displayName || 'Trader'}
                  </option>
                ))}
                <option value="all">All Participants ({eligibleParticipantFilters.length})</option>
              </select>
            )}

            <select
              aria-label="Time Period Filter"
              value={periodPreset}
              onChange={(e) => setPeriodPreset(e.target.value as AnalyticsPeriodPreset)}
              className="h-9 px-3 rounded-xl border border-slate-200 dark:border-[#262A30] bg-white dark:bg-[#17191D] text-xs font-semibold text-slate-800 dark:text-[#F5F6F8]"
            >
              {periodOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            {activeTab === 'trading' && (
              <button
                type="button"
                onClick={() => setCustomizeOpen((prev) => !prev)}
                className="h-9 px-3 rounded-xl border border-slate-200 dark:border-[#262A30] bg-white dark:bg-[#17191D] text-xs font-semibold text-slate-700 dark:text-[#D5D9E0] hover:border-slate-300 dark:hover:border-[#3A404A] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Customize</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setSpecsModalOpen(true)}
              className="h-9 px-3 rounded-xl border border-slate-200 dark:border-[#262A30] bg-white dark:bg-[#17191D] text-xs font-semibold text-slate-700 dark:text-[#D5D9E0] hover:border-slate-300 dark:hover:border-[#3A404A] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Rules & Specs</span>
            </button>
          </div>
        </div>

        {/* Custom Date Range Strip */}
        {periodPreset === 'custom' && (
          <div className="trade-overview-panel flex flex-wrap items-center gap-3 !py-3">
            <span className="text-xs font-bold text-slate-600 dark:text-[#9298A3] flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5" /> Custom Range ({analytics.timeZone}):
            </span>
            <input
              type="date"
              aria-label="Start Date"
              value={customRange.startDate}
              onChange={(e) => setCustomRange((prev) => ({ ...prev, startDate: e.target.value }))}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-[#262A30] bg-slate-50 dark:bg-[#0F1115] text-xs"
            />
            <span className="text-xs text-slate-400">to</span>
            <input
              type="date"
              aria-label="End Date"
              value={customRange.endDate}
              onChange={(e) => setCustomRange((prev) => ({ ...prev, endDate: e.target.value }))}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-[#262A30] bg-slate-50 dark:bg-[#0F1115] text-xs"
            />
          </div>
        )}

        {/* Customize Drawer */}
        {customizeOpen && activeTab === 'trading' && (
          <div className="trade-overview-panel space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-[#F5F6F8]">
                Customize Trading Overview Panels
              </h4>
              <button
                type="button"
                onClick={() => setCustomizeOpen(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              {(
                [
                  ['showHeroMetrics', 'Top 4 KPI Cards'],
                  ['showWeeklyAndSessions', 'Weekly & Session Cards'],
                  ['showCumulativePnl', 'Daily Net Cumulative P&L'],
                  ['showStatCards', '4-Card Statistics Strip'],
                  ['showNetDailyPnl', 'Net Daily P&L Bars'],
                  ['showPerformanceAndLongShort', 'Performance & Long/Short'],
                  ['showRecentAndOpen', 'Recent & Open Trades'],
                  ['showRadars', 'Weekday / Session / Pairs Radars'],
                ] as [keyof CustomizePrefs, string][]
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center gap-2 p-2 rounded-xl border border-slate-200 dark:border-[#262A30] bg-slate-50 dark:bg-[#111317] cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={customizePrefs[key]}
                    onChange={(e) =>
                      setCustomizePrefs((prev) => ({ ...prev, [key]: e.target.checked }))
                    }
                    className="rounded accent-[#F5C451]"
                  />
                  <span className="truncate">{label}</span>
                </label>
              ))}
            </div>
          </div>
        )}

        {analytics.hasMixedCurrencies && (
          <div className="px-4 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
            <Info className="w-4 h-4 shrink-0" />
            <span>
              Mixed account currencies detected ({analytics.currencies.join(', ')}). Combined currency sums are paused to prevent inaccurate aggregation.
            </span>
          </div>
        )}
      </div>

      {/* ============================================================
          TAB 1 — ACCOUNT OVERVIEW (Matches Screenshot 4)
         ============================================================ */}
      {activeTab === 'account' && (
        <div className="space-y-5 animate-in fade-in duration-150">
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F5F6F8]">
              Trading Objectives
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
              {/* Card 1: Daily Drawdown Level */}
              <PremiumCard tone={obj.isDailyBreached ? 'red' : 'orange'} striped glow className="p-4 sm:p-5">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-600 dark:text-[#9298A3]">
                      Daily Drawdown Level
                    </span>
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                      !obj.dailyDrawdownEnabled
                        ? 'bg-slate-200 dark:bg-[#262A30] text-slate-600 dark:text-[#9298A3]'
                        : obj.isDailyBreached
                        ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                        : 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                    }`}>
                      {!obj.dailyDrawdownEnabled ? 'Disabled' : obj.isDailyBreached ? 'Breached' : 'Active'}
                    </span>
                  </div>

                  <div className="space-y-0.5">
                    <div
                      className={`text-xl sm:text-2xl font-bold analytics-number ${
                        obj.dailyDrawdownEnabled && obj.dailyDrawdownRemaining < 0
                          ? 'pnl-value--loss'
                          : 'text-slate-900 dark:text-[#F5F6F8]'
                      }`}
                    >
                      {obj.dailyDrawdownEnabled
                        ? `${formatCurrencyWithSymbol(obj.dailyDrawdownRemaining, currency)} left`
                        : 'Not Enabled'}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-[#9298A3] font-mono">
                      {obj.dailyDrawdownEnabled
                        ? `Limit ${formatCurrencyWithSymbol(obj.dailyDrawdownLimit, currency)} • Used ${formatCurrencyWithSymbol(obj.dailyDrawdownUsed, currency)}`
                        : 'No daily loss cap configured'}
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="flex-1 h-2.5 rounded-full bg-slate-200 dark:bg-[#101216] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          !obj.dailyDrawdownEnabled
                            ? 'bg-slate-400/30'
                            : obj.dailyDrawdownUsedPct >= 80 || obj.isDailyBreached
                            ? 'bg-[#F05252]'
                            : 'bg-amber-400'
                        }`}
                        style={{
                          width: obj.dailyDrawdownEnabled
                            ? `${obj.dailyDrawdownUsedPct > 0 ? Math.min(100, Math.max(4, obj.dailyDrawdownUsedPct)) : 0}%`
                            : '0%',
                        }}
                      />
                    </div>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-[#9298A3]">
                      {obj.dailyDrawdownEnabled ? `${obj.dailyDrawdownUsedPct.toFixed(0)}%` : '0%'}
                    </span>
                  </div>
                </div>
              </PremiumCard>

              {/* Card 2: Maximum Drawdown Level */}
              <PremiumCard tone={obj.isMaxBreached ? 'red' : 'teal'} striped glow className="p-4 sm:p-5">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-600 dark:text-[#9298A3]">
                      Maximum Drawdown Level
                    </span>
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                      obj.isMaxBreached
                        ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                        : 'bg-emerald-500/15 text-[#2FC8AE] border border-[#2FC8AE]/30'
                    }`}>
                      {obj.isMaxBreached ? 'Breached' : 'Compliant'}
                    </span>
                  </div>

                  <div className="space-y-0.5">
                    <div
                      className={`text-xl sm:text-2xl font-bold analytics-number ${
                        obj.maxDrawdownRemaining < 0 ? 'pnl-value--loss' : 'text-slate-900 dark:text-[#F5F6F8]'
                      }`}
                    >
                      {formatCurrencyWithSymbol(obj.maxDrawdownRemaining, currency)} left
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-[#9298A3] font-mono">
                      Limit {formatCurrencyWithSymbol(obj.maxDrawdownLimit, currency)} • Used {formatCurrencyWithSymbol(obj.maxDrawdownUsed, currency)}
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="flex-1 h-2.5 rounded-full bg-slate-200 dark:bg-[#101216] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          obj.maxDrawdownUsedPct >= 75 || obj.isMaxBreached
                            ? 'bg-[#F05252]'
                            : 'bg-[#2FC8AE]'
                        }`}
                        style={{
                          width: `${obj.maxDrawdownUsedPct > 0 ? Math.min(100, Math.max(4, obj.maxDrawdownUsedPct)) : 0}%`,
                        }}
                      />
                    </div>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-[#9298A3]">
                      {obj.maxDrawdownUsedPct.toFixed(0)}%
                    </span>
                  </div>
                </div>
              </PremiumCard>

              {/* Card 3: Profit Target Level */}
              <PremiumCard tone="gold" striped glow className="p-4 sm:p-5">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-600 dark:text-[#9298A3]">
                      Profit Target Level
                    </span>
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                      !obj.profitTargetEnabled
                        ? 'bg-slate-200 dark:bg-[#262A30] text-slate-600 dark:text-[#9298A3]'
                        : obj.profitTargetMet && obj.eligibilityPendingBlockers.length > 0
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                        : obj.profitTargetMet
                        ? 'bg-emerald-500/20 text-[#2FC8AE] border border-[#2FC8AE]/40'
                        : 'bg-amber-400/15 text-[#F5C451] border border-[#F5C451]/30'
                    }`}>
                      {!obj.profitTargetEnabled
                        ? 'No Target'
                        : obj.profitTargetMet && obj.eligibilityPendingBlockers.length > 0
                        ? 'Pending Eligibility'
                        : obj.profitTargetMet
                        ? 'Target Reached'
                        : `${obj.profitTargetPercent}% Goal`}
                    </span>
                  </div>

                  <div className="space-y-0.5">
                    <div
                      className={`text-xl sm:text-2xl font-bold analytics-number ${
                        !obj.profitTargetEnabled
                          ? 'text-slate-900 dark:text-[#F5F6F8]'
                          : obj.profitTargetAchieved >= 0
                          ? 'text-[#2FC8AE]'
                          : 'pnl-value--loss'
                      }`}
                    >
                      {obj.profitTargetEnabled
                        ? formatCurrencyWithSymbol(obj.profitTargetAchieved, currency)
                        : 'Not Configured'}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-[#9298A3] font-mono">
                      {obj.profitTargetEnabled
                        ? `Target ${formatCurrencyWithSymbol(obj.profitTargetAmount, currency)} • Remaining ${formatCurrencyWithSymbol(obj.profitTargetRemaining, currency)}`
                        : `${obj.winningCriteria} mode`}
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="flex-1 h-2.5 rounded-full bg-slate-200 dark:bg-[#101216] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          !obj.profitTargetEnabled
                            ? 'bg-slate-400/30'
                            : obj.profitTargetMet
                            ? 'bg-[#2FC8AE]'
                            : 'bg-[#F5C451]'
                        }`}
                        style={{
                          width: obj.profitTargetEnabled
                            ? `${obj.profitTargetPctCompleted > 0 ? Math.min(100, Math.max(4, obj.profitTargetPctCompleted)) : 0}%`
                            : '0%',
                        }}
                      />
                    </div>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-[#9298A3]">
                      {obj.profitTargetEnabled ? `${obj.profitTargetPctCompleted.toFixed(0)}%` : '0%'}
                    </span>
                  </div>

                  {obj.profitTargetMet && obj.eligibilityPendingBlockers.length > 0 && (
                    <div className="text-[10px] font-semibold text-amber-300 bg-amber-500/10 border border-amber-400/30 rounded-lg px-2 py-1">
                      Target Achieved — Eligibility Pending: {obj.eligibilityPendingBlockers.join(' • ')}
                    </div>
                  )}
                </div>
              </PremiumCard>

              {/* Card 4: Minimum Trades Required */}
              <PremiumCard tone="blue" striped glow className="p-4 sm:p-5">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-600 dark:text-[#9298A3]">
                      Minimum Trades Required
                    </span>
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                      obj.minTradesRequired === 0
                        ? 'bg-slate-200 dark:bg-[#262A30] text-slate-600 dark:text-[#9298A3]'
                        : obj.minTradesMet
                        ? 'bg-emerald-500/20 text-[#2FC8AE] border border-[#2FC8AE]/40'
                        : 'bg-sky-500/15 text-sky-300 border border-sky-400/30'
                    }`}>
                      {obj.minTradesRequired === 0 ? 'No Minimum' : obj.minTradesMet ? 'Met' : 'In Progress'}
                    </span>
                  </div>

                  <div className="space-y-0.5">
                    <div className="text-xl sm:text-2xl font-bold analytics-number text-slate-900 dark:text-[#F5F6F8]">
                      {obj.minTradesRequired > 0
                        ? `${obj.completedEligibleTrades} / ${obj.minTradesRequired}`
                        : `${obj.completedEligibleTrades} trades`}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-[#9298A3] font-mono">
                      {obj.minTradesRequired > 0
                        ? `${obj.remainingTradesRequired} trade${obj.remainingTradesRequired === 1 ? '' : 's'} remaining`
                        : 'All eligible trades qualify'}
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="flex-1 h-2.5 rounded-full bg-slate-200 dark:bg-[#101216] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          obj.minTradesRequired === 0
                            ? 'bg-slate-400/30'
                            : obj.minTradesMet
                            ? 'bg-[#2FC8AE]'
                            : 'bg-[#4596F5]'
                        }`}
                        style={{
                          width: obj.minTradesRequired > 0
                            ? `${obj.minTradesPctCompleted > 0 ? Math.min(100, Math.max(4, obj.minTradesPctCompleted)) : 0}%`
                            : '0%',
                        }}
                      />
                    </div>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-[#9298A3]">
                      {obj.minTradesRequired > 0 ? `${obj.minTradesPctCompleted.toFixed(0)}%` : '0%'}
                    </span>
                  </div>
                </div>
              </PremiumCard>
            </div>

            {/* Qualifying Trading Days Status Bar (Honest Competition Metric — No Fake Profit Split) */}
            <div className="trade-overview-panel trade-overview-panel--striped !py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-xs font-bold text-slate-900 dark:text-[#F5F6F8] flex items-center gap-2">
                  <span>
                    Qualifying Trading Days —{' '}
                    {obj.minTradingDaysEnabled
                      ? `${obj.completedTradingDays}/${obj.requiredTradingDays} days`
                      : `${obj.completedTradingDays} active day${obj.completedTradingDays === 1 ? '' : 's'} (No minimum configured)`}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-[#9298A3]">
                  {obj.minTradingDaysEnabled
                    ? obj.tradingDaysIsMet
                      ? 'Minimum trading days requirement satisfied for official eligibility.'
                      : `${obj.remainingTradingDays} more qualifying trading day${obj.remainingTradingDays === 1 ? '' : 's'} needed for podium/winner eligibility.`
                    : `Timezone: ${analytics.timeZone} • Minimum trading days rule is not enabled.`}
                </p>
              </div>
              <span
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                  obj.tradingDaysIsMet
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-[#2FC8AE]'
                    : 'bg-slate-200 dark:bg-[#262A30] text-slate-700 dark:text-[#D5D9E0]'
                }`}
              >
                {obj.tradingDaysIsMet ? 'Qualified' : 'In progress'}
              </span>
            </div>
          </div>

          {/* Trading Stats */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-[#F5F6F8]">
                Trading Stats
              </h3>
              <button
                type="button"
                onClick={() => setActiveTab('trading')}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-[#262A30] bg-white dark:bg-[#17191D] text-xs font-semibold text-slate-700 dark:text-[#D5D9E0] hover:border-slate-300 dark:hover:border-[#3A404A] inline-flex items-center gap-1 cursor-pointer"
              >
                <span>See more on my stats</span>
                <ArrowRightIcon className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="trade-overview-panel space-y-2">
                <span className="text-xs text-slate-500 dark:text-[#9298A3]">Trading Days</span>
                <div className="text-2xl font-bold analytics-number">
                  {obj.minTradingDaysEnabled
                    ? `${obj.completedTradingDays} / ${obj.requiredTradingDays}`
                    : `${analytics.tradingActivity.tradingDays}`}
                </div>
              </div>
              <div className="trade-overview-panel space-y-2">
                <span className="text-xs text-slate-500 dark:text-[#9298A3]">Most Traded Asset</span>
                <div className="text-2xl font-bold analytics-number">
                  {obj.mostTradedAsset ? `${obj.mostTradedAsset.symbol}` : 'N/A'}
                  {obj.mostTradedAsset && (
                    <span className="ml-2 text-xs font-normal text-slate-400 dark:text-[#77818D]">
                      ({obj.mostTradedAsset.trades} trades)
                    </span>
                  )}
                </div>
              </div>
              <div className="trade-overview-panel space-y-2">
                <span className="text-xs text-slate-500 dark:text-[#9298A3]">Avg Winning Trade</span>
                <div className="text-2xl font-bold analytics-number pnl-value--win">
                  {sum.averageWin !== null ? formatCurrencyWithSymbol(sum.averageWin, currency) : 'N/A'}
                </div>
              </div>
              <div className="trade-overview-panel space-y-2">
                <span className="text-xs text-slate-500 dark:text-[#9298A3]">Avg Losing Trade</span>
                <div className="text-2xl font-bold analytics-number pnl-value--loss">
                  {sum.averageLoss !== null ? formatCurrencyWithSymbol(sum.averageLoss, currency) : 'N/A'}
                </div>
              </div>
            </div>
          </div>

          {/* Equity Curve + All-Time Account P&L + Account Details */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            {/* Balance vs Drawdown Thresholds Chart */}
            <div className="xl:col-span-6 trade-overview-panel flex flex-col justify-between space-y-3">
              <div className="h-56 w-full">
                {analytics.equityCurve.points.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={analytics.equityCurve.points} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid, #334155)" strokeOpacity={0.25} vertical={false} />
                      <XAxis dataKey="shortDate" tick={{ fontSize: 10, fill: 'var(--chart-axis, #9298A3)' }} />
                      <YAxis
                        tick={{ fontSize: 10, fill: 'var(--chart-axis, #9298A3)' }}
                        tickFormatter={(v) => fmtCompactMoney(Number(v), currency)}
                        domain={['auto', 'auto']}
                        width={62}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--chart-tooltip-bg, #111317)',
                          borderColor: 'var(--chart-tooltip-border, #262A30)',
                          borderRadius: '10px',
                          fontSize: '12px',
                          color: 'var(--chart-tooltip-text, #F5F6F8)',
                        }}
                        formatter={(val: any, name: any) => [
                          formatCurrencyWithSymbol(Number(val) || 0, currency),
                          String(name),
                        ]}
                      />
                      {analytics.equityCurve.dailyDrawdownLevel !== null && (
                        <ReferenceLine
                          y={analytics.equityCurve.dailyDrawdownLevel}
                          stroke="#F05252"
                          strokeDasharray="4 4"
                          strokeWidth={1.5}
                        />
                      )}
                      <ReferenceLine
                        y={analytics.equityCurve.maxDrawdownLevel}
                        stroke="#F5C451"
                        strokeDasharray="4 4"
                        strokeWidth={1.5}
                      />
                      <Line
                        type="monotone"
                        dataKey="balance"
                        name="Balance"
                        stroke="#4596F5"
                        strokeWidth={2.5}
                        dot={{ r: 2.5 }}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400 dark:text-[#77818D]">
                    Not enough closed competition trades to plot account balance vs drawdown thresholds.
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-4 text-[11px] text-slate-500 dark:text-[#9298A3] pt-1">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-0.5 bg-[#4596F5]" /> Balance
                </span>
                {obj.dailyDrawdownEnabled && (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 border-t-2 border-dashed border-[#F05252]" /> Daily Drawdown Level
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-0.5 border-t-2 border-dashed border-[#F5C451]" /> Max Drawdown Level
                </span>
              </div>
            </div>

            {/* Account P&L (All Time — unaffected by period filter) */}
            <div className="xl:col-span-3 trade-overview-panel flex flex-col justify-between space-y-4">
              <div className="space-y-1">
                <span className="text-xs text-slate-500 dark:text-[#9298A3]">Account P&amp;L (all time)</span>
                <div
                  className={`text-2xl font-bold analytics-number ${
                    obj.allTimeNetPnl >= 0 ? 'pnl-value--win' : 'pnl-value--loss'
                  }`}
                >
                  {formatCurrencyWithSymbol(obj.allTimeNetPnl, currency)}
                </div>
                <p className="text-[10px] text-slate-400 dark:text-[#77818D]">
                  All time — not affected by period filter
                </p>
              </div>
              <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-[#262A30]">
                <div>
                  <span className="text-[11px] text-slate-500 dark:text-[#9298A3] block">Winning Criteria</span>
                  <span className="text-sm font-bold text-slate-900 dark:text-[#F5F6F8]">
                    {arena.winningCriteria || 'Profit Target'}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 dark:text-[#9298A3] block">Account Type</span>
                  <span className="text-sm font-bold text-slate-900 dark:text-[#F5F6F8]">
                    Competition ({arena.scoringMode || 'P&L'})
                  </span>
                </div>
              </div>
            </div>

            {/* Account (All Time) */}
            <div className="xl:col-span-3 trade-overview-panel space-y-3">
              <div>
                <span className="text-xs font-semibold text-slate-800 dark:text-[#F5F6F8] block">
                  Account (all time)
                </span>
                <span className="text-[10px] text-slate-400 dark:text-[#77818D]">
                  All time — not affected by period filter
                </span>
              </div>
              <div className="space-y-2.5 text-xs pt-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-[#9298A3]">Equity</span>
                  <span className="analytics-number text-slate-900 dark:text-[#F5F6F8]">
                    {formatCurrencyWithSymbol(obj.currentEquity, currency)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-[#9298A3]">Balance</span>
                  <span className="analytics-number text-slate-900 dark:text-[#F5F6F8]">
                    {formatCurrencyWithSymbol(obj.currentBalance, currency)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-[#9298A3]">Start Date</span>
                  <span className="font-semibold text-slate-900 dark:text-[#F5F6F8]">
                    {formatUtcTs(obj.startDateMs, analytics.timeZone)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-[#9298A3]">Account Size</span>
                  <span className="analytics-number text-slate-900 dark:text-[#F5F6F8]">
                    {formatCurrencyWithSymbol(obj.startingCapital, currency)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* TRADING SUMMARY */}
          <div className="space-y-3">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-[#9298A3]">
              Trading Summary
            </h3>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="trade-overview-panel space-y-1.5">
                <span className="text-xs text-slate-500 dark:text-[#9298A3]">Trade Win Rate</span>
                <div className="text-2xl font-bold analytics-number">
                  {sum.winRate !== null ? `${sum.winRate.toFixed(2)}%` : 'N/A'}
                </div>
              </div>
              <div className="trade-overview-panel space-y-1.5">
                <span className="text-xs text-slate-500 dark:text-[#9298A3]">Profit Factor</span>
                <div className="text-2xl font-bold analytics-number">
                  {sum.profitFactor !== null ? sum.profitFactor.toFixed(2) : 'N/A'}
                </div>
              </div>
              <div className="trade-overview-panel space-y-1.5">
                <span className="text-xs text-slate-500 dark:text-[#9298A3]">Total Trades</span>
                <div className="text-2xl font-bold analytics-number">{sum.totalTrades}</div>
              </div>
              <div className="trade-overview-panel space-y-1.5">
                <span className="text-xs text-slate-500 dark:text-[#9298A3]">Period Net P&amp;L</span>
                <div
                  className={`text-2xl font-bold analytics-number ${
                    sum.netPnl >= 0 ? 'pnl-value--win' : 'pnl-value--loss'
                  }`}
                >
                  {formatCurrencyWithSymbol(sum.netPnl, currency)}
                </div>
              </div>
            </div>
          </div>

          {/* Three Summary Radar Panels */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <AnalyticsRadarPanel
              title="Weekday"
              axes={analytics.weekdayRadar.axes}
              accentColor="#2FC8AE"
              currency={currency}
              insufficientData={analytics.weekdayRadar.insufficientData}
              emptyMessage="No closed trades recorded across weekdays yet."
              footerRows={[
                {
                  label: 'Profitable Trading Days',
                  value: `${analytics.weekdayRadar.profitableDays}/${analytics.weekdayRadar.activeWeekdays || 0} active days`,
                  tone: analytics.weekdayRadar.profitableDays > 0 ? 'win' : 'neutral',
                },
                {
                  label: 'Best Weekday',
                  value: analytics.weekdayRadar.bestWeekday
                    ? `${analytics.weekdayRadar.bestWeekday.name} (${formatCurrencyWithSymbol(analytics.weekdayRadar.bestWeekday.netPnl, currency)})`
                    : 'Not enough data',
                  tone: (analytics.weekdayRadar.bestWeekday?.netPnl ?? 0) >= 0 ? 'win' : 'loss',
                },
                {
                  label: 'Worst Weekday',
                  value: analytics.weekdayRadar.worstWeekday
                    ? `${analytics.weekdayRadar.worstWeekday.name} (${formatCurrencyWithSymbol(analytics.weekdayRadar.worstWeekday.netPnl, currency)})`
                    : 'Not enough data',
                  tone: (analytics.weekdayRadar.worstWeekday?.netPnl ?? 0) < 0 ? 'loss' : 'win',
                },
              ]}
            />
            <AnalyticsRadarPanel
              title="Session Profit"
              axes={analytics.sessionRadar.axes}
              accentColor="#F5C451"
              currency={currency}
              insufficientData={analytics.sessionRadar.insufficientData}
              emptyMessage="No closed trades with session profit data yet."
              footerRows={[
                {
                  label: 'Best Session',
                  value: analytics.sessionRadar.bestSession
                    ? `${analytics.sessionRadar.bestSession.name} (${formatCurrencyWithSymbol(analytics.sessionRadar.bestSession.netPnl, currency)})`
                    : 'Not enough data',
                  tone: (analytics.sessionRadar.bestSession?.netPnl ?? 0) >= 0 ? 'win' : 'loss',
                },
                {
                  label: 'Worst Session',
                  value: analytics.sessionRadar.worstSession
                    ? `${analytics.sessionRadar.worstSession.name} (${formatCurrencyWithSymbol(analytics.sessionRadar.worstSession.netPnl, currency)})`
                    : 'Not enough data',
                  tone: (analytics.sessionRadar.worstSession?.netPnl ?? 0) < 0 ? 'loss' : 'win',
                },
                {
                  label: 'Session Trades',
                  value: `${analytics.sessionRadar.totalTrades}`,
                },
              ]}
            />
            <AnalyticsRadarPanel
              title="Pairs"
              axes={analytics.pairsRadar.axes}
              accentColor="#AD8BFA"
              currency={currency}
              insufficientData={analytics.pairsRadar.insufficientData}
              emptyMessage={
                analytics.pairsRadar.reasonIfUnavailable ||
                'Insufficient instrument coverage for pair radar.'
              }
              footerRows={[
                {
                  label: 'Most Traded Pair',
                  value: analytics.pairsRadar.mostTradedPair
                    ? `${analytics.pairsRadar.mostTradedPair.symbol} (${analytics.pairsRadar.mostTradedPair.trades} trades)`
                    : 'Not enough data',
                },
                {
                  label: 'Best Pair',
                  value: analytics.pairsRadar.bestPair
                    ? `${analytics.pairsRadar.bestPair.symbol} (${formatCurrencyWithSymbol(analytics.pairsRadar.bestPair.netPnl, currency)})`
                    : 'Not enough data',
                  tone: (analytics.pairsRadar.bestPair?.netPnl ?? 0) >= 0 ? 'win' : 'loss',
                },
                {
                  label: 'Worst Pair',
                  value: analytics.pairsRadar.worstPair
                    ? `${analytics.pairsRadar.worstPair.symbol} (${formatCurrencyWithSymbol(analytics.pairsRadar.worstPair.netPnl, currency)})`
                    : 'Not enough data',
                  tone: (analytics.pairsRadar.worstPair?.netPnl ?? 0) < 0 ? 'loss' : 'win',
                },
              ]}
            />
          </div>
        </div>
      )}

      {/* ============================================================
          TAB 2 — TRADING OVERVIEW (Matches Screenshots 3, 5, 6)
         ============================================================ */}
      {activeTab === 'trading' && (
        <div className="space-y-5 animate-in fade-in duration-150">
          {/* B. Four Primary Metric Cards */}
          {customizePrefs.showHeroMetrics && (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {/* 1. Net P&L + Sparkline */}
              <div className="trade-overview-panel trade-overview-panel--striped flex flex-col justify-between min-h-[168px]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-600 dark:text-[#9298A3]">
                    Net P&amp;L
                  </span>
                  <span className="text-[10px] text-slate-400 dark:text-[#77818D]">Realized</span>
                </div>
                <div className="text-center my-2">
                  <div
                    className={`text-3xl font-bold analytics-number ${
                      sum.netPnl > 0
                        ? 'text-slate-900 dark:text-[#F5F6F8]'
                        : sum.netPnl < 0
                        ? 'text-slate-900 dark:text-[#F5F6F8]'
                        : 'text-slate-500 dark:text-[#9298A3]'
                    }`}
                  >
                    {sum.hasMixedCurrencies ? 'Mixed' : fmtCompactMoney(sum.netPnl, currency)}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-[#9298A3] mt-0.5">
                    {sum.previousPeriodChangePct !== null
                      ? `${sum.previousPeriodChangePct >= 0 ? '+' : ''}${sum.previousPeriodChangePct.toFixed(2)}% since last week`
                      : `${sum.totalTrades} closed trade${sum.totalTrades === 1 ? '' : 's'}`}
                  </div>
                </div>
                <div className="h-10 w-full">
                  {analytics.cumulativePnl.points.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={analytics.cumulativePnl.points}>
                        <defs>
                          <linearGradient id="kpiSparkNeg" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#F05252" stopOpacity={0.35} />
                            <stop offset="100%" stopColor="#F05252" stopOpacity={0.02} />
                          </linearGradient>
                          <linearGradient id="kpiSparkPos" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#2FC8AE" stopOpacity={0.35} />
                            <stop offset="100%" stopColor="#2FC8AE" stopOpacity={0.02} />
                          </linearGradient>
                        </defs>
                        <Area
                          type="monotone"
                          dataKey="cumulativePnl"
                          stroke={sum.netPnl < 0 ? '#F05252' : '#2FC8AE'}
                          strokeWidth={2}
                          fill={sum.netPnl < 0 ? 'url(#kpiSparkNeg)' : 'url(#kpiSparkPos)'}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-end justify-center text-[10px] text-slate-400">
                      No data
                    </div>
                  )}
                </div>
              </div>

              {/* 2. Average Realized R:R */}
              <div className="trade-overview-panel trade-overview-panel--striped flex flex-col justify-between min-h-[168px]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-600 dark:text-[#9298A3]">
                    Average Realized R:R
                  </span>
                  <span className="text-[10px] text-slate-400 dark:text-[#77818D]">
                    {sum.avgRealizedR !== null ? 'R-Multiple' : 'Ratio'}
                  </span>
                </div>
                <div className="text-center my-1">
                  <div className="text-3xl font-bold analytics-number text-slate-900 dark:text-[#F5F6F8]">
                    {sum.avgRealizedR !== null
                      ? sum.avgRealizedR.toFixed(2)
                      : sum.rewardToRiskRatio !== null
                      ? sum.rewardToRiskRatio.toFixed(2)
                      : 'N/A'}
                  </div>
                  <div className="text-[10px] text-slate-400 dark:text-[#77818D]">
                    {sum.avgRealizedR !== null
                      ? `${sum.avgRealizedRMethodLabel} (${sum.avgRealizedRCount})`
                      : sum.rewardToRiskRatio !== null
                      ? 'Avg Win / Avg Loss Ratio'
                      : 'Risk data not recorded'}
                  </div>
                </div>
                <LinearRRGauge
                  value={sum.avgRealizedR ?? sum.rewardToRiskRatio}
                  target={2}
                />
              </div>

              {/* 3. Win Rate */}
              <div className="trade-overview-panel trade-overview-panel--striped flex flex-col justify-between min-h-[168px]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-600 dark:text-[#9298A3]">
                    Win Rate
                  </span>
                  <span className="text-[10px] text-slate-400 dark:text-[#77818D]">Closed</span>
                </div>
                <div className="text-center my-1">
                  <div className="text-3xl font-bold analytics-number text-slate-900 dark:text-[#F5F6F8]">
                    {sum.winRate !== null ? `${sum.winRate.toFixed(2)}%` : 'N/A'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-[#9298A3]">
                    {sum.totalTrades > 0 ? `${sum.wins} of ${sum.totalTrades} wins` : 'No closed trades'}
                  </div>
                </div>
                <div className="flex items-end justify-center gap-3 pt-1">
                  <div className="flex flex-col items-center gap-1">
                    <span className="w-7 h-7 rounded-md bg-[#2FC8AE] text-[#091210] text-xs font-bold flex items-center justify-center analytics-number">
                      {sum.wins}
                    </span>
                    <span className="text-[10px] font-bold text-[#2FC8AE]">W</span>
                  </div>
                  <div className="flex flex-col items-center gap-1">
                    <span className="w-7 h-7 rounded-md bg-[#F05252] text-white text-xs font-bold flex items-center justify-center analytics-number">
                      {sum.losses}
                    </span>
                    <span className="text-[10px] font-bold text-[#F05252]">L</span>
                  </div>
                  <div className="flex flex-col items-center gap-1">
                    <span className="w-7 h-7 rounded-md bg-[#4596F5] text-white text-xs font-bold flex items-center justify-center analytics-number">
                      {sum.breakeven}
                    </span>
                    <span className="text-[10px] font-bold text-[#4596F5]">BE</span>
                  </div>
                </div>
              </div>

              {/* 4. Profit Factor */}
              <div className="trade-overview-panel trade-overview-panel--striped flex flex-col justify-between min-h-[168px]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-600 dark:text-[#9298A3]">
                    Profit Factor
                  </span>
                  <span className="text-[10px] text-slate-400 dark:text-[#77818D]">GP / GL</span>
                </div>
                <ProfitFactorGauge
                  profitFactor={sum.profitFactor}
                  grossProfit={sum.grossProfit}
                  grossLoss={sum.grossLoss}
                />
              </div>
            </div>
          )}

          {/* C & D: Weekly Trade Distribution + 4 Session Performance Cards */}
          {customizePrefs.showWeeklyAndSessions && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
              {/* Weekly Trade Distribution */}
              <div className="xl:col-span-7 trade-overview-panel flex flex-col justify-between space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-[#F5F6F8]">
                      Weekly Trade Distribution
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-[#9298A3]">
                      Performance breakdown by weekday ({analytics.timeZone})
                    </p>
                  </div>
                  <select
                    aria-label="Weekly Metric"
                    value={weekdayMetric}
                    onChange={(e) => setWeekdayMetric(e.target.value as 'count' | 'pnl' | 'winRate')}
                    className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-[#262A30] bg-slate-50 dark:bg-[#0F1115] text-xs font-semibold"
                  >
                    <option value="count">Options: Trade Count</option>
                    <option value="pnl">Options: Net P&L</option>
                    <option value="winRate">Options: Win Rate %</option>
                  </select>
                </div>

                <div className="h-56 w-full">
                  {analytics.periodClosedTrades.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={analytics.weekdayDistribution.days}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid, #334155)" strokeOpacity={0.25} vertical={false} />
                        <XAxis dataKey="short" tick={{ fontSize: 11, fill: 'var(--chart-axis, #9298A3)' }} />
                        <YAxis
                          tick={{ fontSize: 11, fill: 'var(--chart-axis, #9298A3)' }}
                          allowDecimals={weekdayMetric !== 'count'}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: 'var(--chart-tooltip-bg, #111317)',
                            borderColor: 'var(--chart-tooltip-border, #262A30)',
                            borderRadius: '10px',
                            fontSize: '12px',
                            color: 'var(--chart-tooltip-text, #F5F6F8)',
                          }}
                          formatter={(_v: any, _n: any, item: any) => {
                            const row = item?.payload;
                            if (!row) return ['—', 'Weekday'];
                            if (weekdayMetric === 'pnl') {
                              return [formatCurrencyWithSymbol(row.netPnl, currency), `${row.name} (${row.totalTrades}t)`];
                            }
                            if (weekdayMetric === 'winRate') {
                              return [
                                row.winRate !== null ? `${row.winRate.toFixed(1)}%` : 'No trades',
                                `${row.name} (${row.wins}W/${row.losses}L)`,
                              ];
                            }
                            return [`${row.wins}W / ${row.losses}L / ${row.breakeven}BE`, row.name];
                          }}
                        />
                        {weekdayMetric === 'count' ? (
                          <>
                            <Bar dataKey="wins" stackId="wk" fill="#2FC8AE" radius={[0, 0, 0, 0]} maxBarSize={36} />
                            <Bar dataKey="losses" stackId="wk" fill="#F05252" radius={[4, 4, 0, 0]} maxBarSize={36} />
                            <Bar dataKey="breakeven" stackId="wk" fill="#77818D" radius={[4, 4, 0, 0]} maxBarSize={36} />
                          </>
                        ) : (
                          <Bar dataKey={weekdayMetric === 'pnl' ? 'netPnl' : 'winRate'} radius={[6, 6, 0, 0]} maxBarSize={36}>
                            {analytics.weekdayDistribution.days.map((d) => {
                              const val = weekdayMetric === 'pnl' ? d.netPnl : (d.winRate ?? 0);
                              const color =
                                d.totalTrades === 0
                                  ? '#77818D'
                                  : weekdayMetric === 'pnl'
                                  ? val > 0
                                    ? '#2FC8AE'
                                    : val < 0
                                    ? '#F05252'
                                    : '#77818D'
                                  : val >= 50
                                  ? '#2FC8AE'
                                  : '#F05252';
                              return <Cell key={d.dayKey} fill={color} />;
                            })}
                          </Bar>
                        )}
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-slate-400 dark:text-[#77818D]">
                      No closed trades in this period.
                    </div>
                  )}
                </div>

                {/* Summary Chips */}
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  <span className="px-3 py-1 rounded-full text-[11px] font-bold border border-[#2FC8AE]/40 bg-[#2FC8AE]/10 text-[#2FC8AE]">
                    WINNING TRADES {analytics.weekdayDistribution.totalWins}
                  </span>
                  <span className="px-3 py-1 rounded-full text-[11px] font-bold border border-[#F05252]/40 bg-[#F05252]/10 text-[#F05252]">
                    LOSING TRADES {analytics.weekdayDistribution.totalLosses}
                  </span>
                  <span className="px-3 py-1 rounded-full text-[11px] font-bold border border-slate-300 dark:border-[#3A404A] bg-slate-100 dark:bg-[#22262E] text-slate-700 dark:text-[#D5D9E0]">
                    BREAKEVEN {analytics.weekdayDistribution.totalBreakeven}
                  </span>
                </div>
              </div>

              {/* 4 Separate Session Performance Cards */}
              <div className="xl:col-span-5 grid grid-cols-2 gap-3">
                {analytics.sessionBreakdown.sessions.map((sess) => {
                  const isPos = sess.netPnl > 0 && sess.trades > 0;
                  const isNeg = sess.netPnl < 0 && sess.trades > 0;
                  return (
                    <div
                      key={sess.name}
                      className="trade-overview-panel flex flex-col justify-between space-y-3"
                    >
                      <div className="flex items-start justify-between gap-1 text-[11px]">
                        <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-[#F5F6F8]">
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#22262E] text-slate-600 dark:text-[#9298A3]">
                            {sess.regionCode}
                          </span>
                          <span className="truncate">{sess.name}</span>
                        </div>
                        <span className="text-[10px] text-slate-400 dark:text-[#77818D] text-right shrink-0">
                          {sess.hoursLabel}
                        </span>
                      </div>

                      <div className="text-center py-1">
                        <div
                          className={`text-xl font-bold analytics-number flex items-center justify-center gap-1 ${
                            isPos
                              ? 'pnl-value--win'
                              : isNeg
                              ? 'pnl-value--loss'
                              : 'text-slate-600 dark:text-[#9298A3]'
                          }`}
                        >
                          {isPos && <TrendingUp className="w-4 h-4" />}
                          {isNeg && <TrendingDown className="w-4 h-4" />}
                          <span>
                            {sess.trades === 0
                              ? '0.00%'
                              : `${sess.returnPct >= 0 ? '+' : ''}${sess.returnPct.toFixed(2)}%`}
                          </span>
                        </div>
                        <div className="text-[10px] font-bold tracking-wider uppercase text-slate-400 dark:text-[#77818D] mt-0.5">
                          {sess.statusLabel}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-[#9298A3] mt-0.5">
                          {sess.trades > 0 ? formatCurrencyWithSymbol(sess.netPnl, currency) : 'No trades'}
                        </div>
                      </div>

                      <div className="flex items-end justify-between text-[11px] pt-2 border-t border-slate-200 dark:border-[#262A30]">
                        <div>
                          <span className="text-slate-400 dark:text-[#77818D] block text-[10px]">Trades</span>
                          <strong className="analytics-number">{sess.trades}</strong>
                        </div>
                        <div className="text-right">
                          <span className="text-slate-400 dark:text-[#77818D] block text-[10px]">Win Rate</span>
                          <strong className="analytics-number">
                            {sess.winRate !== null ? `${sess.winRate.toFixed(2)}%` : '0.00%'}
                          </strong>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* E. Daily Net Cumulative P&L (Prominent Red/Teal Line + Hatch Histogram Bars) */}
          {customizePrefs.showCumulativePnl && (
            <div className="trade-overview-panel space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h4 className="text-sm font-bold text-slate-900 dark:text-[#F5F6F8]">
                  Daily Net Cumulative P&amp;L
                </h4>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(['all', '1y', '1m', '1w', '1d'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setCumRangeSlice(r)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase cursor-pointer transition-colors ${
                        cumRangeSlice === r
                          ? 'bg-[#F5C451] text-[#17191D]'
                          : 'bg-slate-100 dark:bg-[#0F1115] text-slate-600 dark:text-[#9298A3] hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setInsightsOpen((v) => !v)}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 dark:border-[#262A30] bg-white dark:bg-[#17191D] text-slate-700 dark:text-[#D5D9E0] cursor-pointer"
                    >
                      Insights
                    </button>
                    {insightsOpen && (
                      <div className="absolute right-0 mt-1.5 w-64 p-3 rounded-xl border border-slate-200 dark:border-[#262A30] bg-white dark:bg-[#1C1F24] shadow-xl z-20 text-xs space-y-1.5">
                        <div className="font-bold text-slate-900 dark:text-white">Series Insights</div>
                        <p className="text-slate-600 dark:text-[#9298A3]">
                          Best Day:{' '}
                          <strong className="pnl-value--win">
                            {analytics.cumulativePnl.bestDay
                              ? `${analytics.cumulativePnl.bestDay.date} (${formatCurrencyWithSymbol(analytics.cumulativePnl.bestDay.pnl, currency)})`
                              : 'N/A'}
                          </strong>
                        </p>
                        <p className="text-slate-600 dark:text-[#9298A3]">
                          Worst Day:{' '}
                          <strong className="pnl-value--loss">
                            {analytics.cumulativePnl.worstDay
                              ? `${analytics.cumulativePnl.worstDay.date} (${formatCurrencyWithSymbol(analytics.cumulativePnl.worstDay.pnl, currency)})`
                              : 'N/A'}
                          </strong>
                        </p>
                        <p className="text-slate-500 dark:text-[#77818D] text-[11px]">
                          Peak {fmtSignedMoney(analytics.cumulativePnl.peak, currency)} / Trough{' '}
                          {fmtSignedMoney(analytics.cumulativePnl.trough, currency)}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="h-64 w-full">
                {analytics.cumulativePnl.points.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                      data={analytics.cumulativePnl.points}
                      margin={{ top: 12, right: 16, left: 4, bottom: 4 }}
                    >
                      <defs>
                        <linearGradient id="cumLineSplit" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#2FC8AE" />
                          <stop offset={`${(zeroSplitOffset * 100).toFixed(1)}%`} stopColor="#2FC8AE" />
                          <stop offset={`${(zeroSplitOffset * 100).toFixed(1)}%`} stopColor="#F05252" />
                          <stop offset="100%" stopColor="#F05252" />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid, #334155)" strokeOpacity={0.25} vertical={false} />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: 'var(--chart-axis, #9298A3)' }} />
                      <YAxis
                        tick={{ fontSize: 11, fill: 'var(--chart-axis, #9298A3)' }}
                        tickFormatter={(v) => formatCurrencyWithSymbol(Number(v), currency, 0)}
                        width={72}
                      />
                      <ReferenceLine y={0} stroke="var(--chart-axis, #475569)" strokeDasharray="3 3" />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--chart-tooltip-bg, #111317)',
                          borderColor: 'var(--chart-tooltip-border, #262A30)',
                          borderRadius: '10px',
                          fontSize: '12px',
                          color: 'var(--chart-tooltip-text, #F5F6F8)',
                        }}
                        formatter={(val: any, name: any) => [
                          formatCurrencyWithSymbol(Number(val) || 0, currency),
                          name === 'cumulativePnl' ? 'Cumulative P&L' : 'Day P&L',
                        ]}
                      />
                      {/* Reference-style red/teal translucent vertical histogram bars under/above zero */}
                      <Bar dataKey="cumulativePnl" barSize={6} radius={[2, 2, 0, 0]} isAnimationActive={false}>
                        {analytics.cumulativePnl.points.map((pt) => (
                          <Cell
                            key={pt.date}
                            fill={pt.cumulativePnl >= 0 ? 'rgba(47, 200, 174, 0.24)' : 'rgba(240, 82, 82, 0.26)'}
                          />
                        ))}
                      </Bar>
                      <Line
                        type="monotone"
                        dataKey="cumulativePnl"
                        stroke="url(#cumLineSplit)"
                        strokeWidth={2.5}
                        dot={{ r: 3.5, fill: 'var(--surface-primary, #17191D)', strokeWidth: 2 }}
                        activeDot={{ r: 5 }}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400 dark:text-[#77818D]">
                    No cumulative P&amp;L observations for the selected range.
                  </div>
                )}
              </div>

              {/* Footer Telemetry Bar + Best/Worst Day Badges */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-[#262A30] text-xs">
                <div className="flex flex-wrap items-center gap-4">
                  <span>
                    Current:{' '}
                    <strong className={`analytics-number ${analytics.cumulativePnl.current >= 0 ? 'pnl-value--win' : 'pnl-value--loss'}`}>
                      {formatCurrencyWithSymbol(analytics.cumulativePnl.current, currency)}
                    </strong>
                  </span>
                  <span>
                    Period:{' '}
                    <strong className={`analytics-number ${analytics.cumulativePnl.periodChange >= 0 ? 'pnl-value--win' : 'pnl-value--loss'}`}>
                      {analytics.cumulativePnl.periodChange >= 0 ? '↑' : '↓'}{' '}
                      {formatCurrencyWithSymbol(analytics.cumulativePnl.periodChange, currency)}
                    </strong>
                  </span>
                  <span>
                    Peak:{' '}
                    <strong className="analytics-number text-[#2FC8AE]">
                      {fmtSignedMoney(analytics.cumulativePnl.peak, currency)}
                    </strong>
                  </span>
                  <span>
                    Trough:{' '}
                    <strong className="analytics-number text-[#F05252]">
                      {fmtSignedMoney(analytics.cumulativePnl.trough, currency)}
                    </strong>
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  {analytics.cumulativePnl.bestDay && (
                    <span className="px-2.5 py-0.5 rounded-full font-bold bg-[#2FC8AE] text-[#081513]">
                      Best Day: {analytics.cumulativePnl.bestDay.date} ({formatCurrencyWithSymbol(analytics.cumulativePnl.bestDay.pnl, currency)})
                    </span>
                  )}
                  {analytics.cumulativePnl.worstDay && (
                    <span className="px-2.5 py-0.5 rounded-full font-bold bg-[#F05252] text-white">
                      Worst Day: {analytics.cumulativePnl.worstDay.date} ({formatCurrencyWithSymbol(analytics.cumulativePnl.worstDay.pnl, currency)})
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* F, G, H, I: 4-Column Statistics Strip */}
          {customizePrefs.showStatCards && (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {/* F. P&L Statistics */}
              <div className="trade-overview-panel space-y-3">
                <h4 className="text-xs font-bold text-slate-900 dark:text-[#F5F6F8]">
                  P&amp;L Statistics
                </h4>
                <div className="space-y-2 text-xs">
                  {[
                    ['Avg Daily P&L', analytics.pnlStatistics.avgDailyPnl],
                    ['Avg Trade P&L', analytics.pnlStatistics.avgTradePnl],
                    ['Avg Winning Trade', analytics.pnlStatistics.avgWinningTrade],
                    ['Avg Losing Trade', analytics.pnlStatistics.avgLosingTrade],
                    ['Avg Winning Day', analytics.pnlStatistics.avgWinningDay],
                    ['Avg Losing Day', analytics.pnlStatistics.avgLosingDay],
                  ].map(([label, val]) => {
                    const num = val as number | null;
                    return (
                      <div key={String(label)} className="flex items-center justify-between gap-2">
                        <span className="text-slate-500 dark:text-[#9298A3]">{label}</span>
                        <span
                          className={`analytics-number ${
                            num === null
                              ? 'text-slate-400 dark:text-[#77818D]'
                              : num > 0
                              ? 'pnl-value--win'
                              : num < 0
                              ? 'pnl-value--loss'
                              : 'text-slate-700 dark:text-[#F5F6F8]'
                          }`}
                        >
                          {num !== null ? formatCurrencyWithSymbol(num, currency) : 'N/A'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* G. Trading Activity */}
              <div className="trade-overview-panel space-y-3">
                <h4 className="text-xs font-bold text-slate-900 dark:text-[#F5F6F8]">
                  Trading Activity
                </h4>
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-[#9298A3]">Total Trades</span>
                    <span className="analytics-number">{analytics.tradingActivity.totalTrades}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-[#9298A3]">Winning Trades</span>
                    <span className="analytics-number pnl-value--win">{analytics.tradingActivity.winningTrades}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-[#9298A3]">Losing Trades</span>
                    <span className="analytics-number pnl-value--loss">{analytics.tradingActivity.losingTrades}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-[#9298A3]">Open Trades</span>
                    <span className="analytics-number">{analytics.tradingActivity.openTrades}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-[#9298A3]">Trading Days</span>
                    <span className="analytics-number">{analytics.tradingActivity.tradingDays}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-[#9298A3]">Avg Daily Volume</span>
                    <span className="analytics-number text-slate-700 dark:text-[#F5F6F8]">
                      {analytics.tradingActivity.volumeStatusLabel}
                    </span>
                  </div>
                </div>
              </div>

              {/* H. Streaks & Patterns */}
              <div className="trade-overview-panel space-y-3">
                <h4 className="text-xs font-bold text-slate-900 dark:text-[#F5F6F8]">
                  Streaks &amp; Patterns
                </h4>
                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-[#9298A3]">Max Win Streak</span>
                    <span className="analytics-number pnl-value--win">{analytics.streaks.maxWinStreak}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-[#9298A3]">Max Loss Streak</span>
                    <span className="analytics-number pnl-value--loss">{analytics.streaks.maxLossStreak}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-[#9298A3]">Max Winning Days</span>
                    <span className="analytics-number pnl-value--win">{analytics.streaks.maxProfitDayStreak}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-[#9298A3]">Max Losing Days</span>
                    <span className="analytics-number pnl-value--loss">{analytics.streaks.maxLossDayStreak}</span>
                  </div>
                  <div className="flex justify-between pt-1 border-t border-slate-200 dark:border-[#262A30]">
                    <span className="text-slate-500 dark:text-[#9298A3]">Current Win / Loss Streak</span>
                    <span className="analytics-number">
                      <span className="pnl-value--win">{analytics.streaks.currentWinStreak}</span>
                      {' / '}
                      <span className="pnl-value--loss">{analytics.streaks.currentLossStreak}</span>
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-[#9298A3]">Current Win / Loss Days</span>
                    <span className="analytics-number">
                      <span className="pnl-value--win">{analytics.streaks.currentProfitDayStreak}</span>
                      {' / '}
                      <span className="pnl-value--loss">{analytics.streaks.currentLossDayStreak}</span>
                    </span>
                  </div>
                </div>
              </div>

              {/* I. Costs & Fees */}
              <div className="trade-overview-panel space-y-3">
                <h4 className="text-xs font-bold text-slate-900 dark:text-[#F5F6F8]">
                  Costs &amp; Fees
                </h4>
                {!analytics.costsAndFees.hasRecordedCosts ? (
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-[#9298A3]">Total Commissions</span>
                      <span className="text-slate-400 dark:text-[#77818D]">Not Recorded</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-[#9298A3]">Total Swap</span>
                      <span className="text-slate-400 dark:text-[#77818D]">Not Recorded</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-[#9298A3]">Other Fees</span>
                      <span className="text-slate-400 dark:text-[#77818D]">Not Recorded</span>
                    </div>
                    <p className="text-[10px] text-slate-400 dark:text-[#77818D] pt-2 border-t border-slate-200 dark:border-[#262A30]">
                      Missing broker/fee fields are shown as Not Recorded rather than assumed zero.
                    </p>
                  </div>
                ) : analytics.costsAndFees.byCurrency.length > 1 ? (
                  <div className="space-y-2 text-xs">
                    {analytics.costsAndFees.byCurrency.map((b) => (
                      <div key={b.currency} className="flex justify-between">
                        <span className="text-slate-500 dark:text-[#9298A3]">{b.currency} Costs</span>
                        <span className="analytics-number text-amber-500">
                          {formatCurrencyWithSymbol(b.totalCosts, b.currency)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-[#9298A3]">Total Commissions</span>
                      <span className="analytics-number pnl-value--loss">
                        {analytics.costsAndFees.totalCommissions !== null
                          ? formatCurrencyWithSymbol(analytics.costsAndFees.totalCommissions, currency)
                          : 'Not Recorded'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-[#9298A3]">Total Swap</span>
                      <span className="analytics-number pnl-value--loss">
                        {analytics.costsAndFees.totalSwap !== null
                          ? formatCurrencyWithSymbol(analytics.costsAndFees.totalSwap, currency)
                          : 'Not Recorded'}
                      </span>
                    </div>
                    {analytics.costsAndFees.totalBrokerage !== null && (
                      <div className="flex justify-between">
                        <span className="text-slate-500 dark:text-[#9298A3]">Brokerage</span>
                        <span className="analytics-number text-amber-500">
                          {formatCurrencyWithSymbol(analytics.costsAndFees.totalBrokerage, currency)}
                        </span>
                      </div>
                    )}
                    {analytics.costsAndFees.totalFundingFees !== null && (
                      <div className="flex justify-between">
                        <span className="text-slate-500 dark:text-[#9298A3]">Funding Fees</span>
                        <span className="analytics-number text-amber-500">
                          {formatCurrencyWithSymbol(analytics.costsAndFees.totalFundingFees, currency)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-[#9298A3]">Other Fees</span>
                      <span className="analytics-number text-amber-500">
                        {analytics.costsAndFees.totalOtherFees !== null
                          ? formatCurrencyWithSymbol(analytics.costsAndFees.totalOtherFees, currency)
                          : 'Not Recorded'}
                      </span>
                    </div>
                    <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-[#262A30]">
                      <span className="font-bold text-slate-700 dark:text-[#D5D9E0]">Total Trading Costs</span>
                      <span className="analytics-number pnl-value--loss">
                        {analytics.costsAndFees.totalTradingCosts !== null
                          ? formatCurrencyWithSymbol(analytics.costsAndFees.totalTradingCosts, currency)
                          : 'Not Recorded'}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* J. Net Daily P&L Full-Width Bar Chart */}
          {customizePrefs.showNetDailyPnl && (
            <div className="trade-overview-panel space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-[#F5F6F8]">
                    Net Daily P&amp;L
                  </h4>
                  {analytics.netDailyPnl.bestGrossDay && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#2FC8AE]/15 text-[#2FC8AE]">
                      Best Gross: {formatCurrencyWithSymbol(analytics.netDailyPnl.bestGrossDay.pnl, currency)}
                    </span>
                  )}
                  {analytics.netDailyPnl.worstGrossDay && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#F05252]/15 text-[#F05252]">
                      Worst Gross: {formatCurrencyWithSymbol(analytics.netDailyPnl.worstGrossDay.pnl, currency)}
                    </span>
                  )}
                </div>

                <select
                  aria-label="Moving Average Overlay"
                  value={dailyOverlay}
                  onChange={(e) => setDailyOverlay(e.target.value as 'none' | 'ma7' | 'ma30')}
                  className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-[#262A30] bg-slate-50 dark:bg-[#0F1115] text-xs font-semibold"
                >
                  <option value="none">Overlay: None</option>
                  <option value="ma7" disabled={!analytics.netDailyPnl.ma7Available}>
                    7-Day MA {analytics.netDailyPnl.ma7Available ? '' : `(Need ${analytics.netDailyPnl.daysNeededForMa7} more days)`}
                  </option>
                  <option value="ma30" disabled={!analytics.netDailyPnl.ma30Available}>
                    30-Day MA {analytics.netDailyPnl.ma30Available ? '' : `(Need ${analytics.netDailyPnl.daysNeededForMa30} more days)`}
                  </option>
                </select>
              </div>

              <div className="h-56 w-full">
                {analytics.netDailyPnl.bars.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={analytics.netDailyPnl.bars}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid, #334155)" strokeOpacity={0.25} vertical={false} />
                      <XAxis dataKey="shortLabel" tick={{ fontSize: 11, fill: 'var(--chart-axis, #9298A3)' }} />
                      <YAxis
                        tick={{ fontSize: 11, fill: 'var(--chart-axis, #9298A3)' }}
                        tickFormatter={(v) => formatCurrencyWithSymbol(Number(v), currency, 0)}
                        width={68}
                      />
                      <ReferenceLine y={0} stroke="var(--chart-axis, #94A3B8)" strokeDasharray="4 4" />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--chart-tooltip-bg, #111317)',
                          borderColor: 'var(--chart-tooltip-border, #262A30)',
                          borderRadius: '10px',
                          fontSize: '12px',
                          color: 'var(--chart-tooltip-text, #F5F6F8)',
                        }}
                        formatter={(val: any, name: any) => [
                          formatCurrencyWithSymbol(Number(val) || 0, currency),
                          name === 'ma7' ? '7-Day MA' : name === 'ma30' ? '30-Day MA' : 'Daily Net P&L',
                        ]}
                      />
                      <Bar dataKey="netPnl" radius={[4, 4, 4, 4]} maxBarSize={64}>
                        {analytics.netDailyPnl.bars.map((b) => (
                          <Cell
                            key={b.date}
                            fill={b.netPnl > 0 ? '#2FC8AE' : b.netPnl < 0 ? '#F05252' : '#77818D'}
                          />
                        ))}
                      </Bar>
                      {dailyOverlay === 'ma7' && analytics.netDailyPnl.ma7Available && (
                        <Line type="monotone" dataKey="ma7" stroke="#F5C451" strokeWidth={2} dot={false} />
                      )}
                      {dailyOverlay === 'ma30' && analytics.netDailyPnl.ma30Available && (
                        <Line type="monotone" dataKey="ma30" stroke="#4596F5" strokeWidth={2} dot={false} />
                      )}
                    </ComposedChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400 dark:text-[#77818D]">
                    No daily P&amp;L bars recorded for this period.
                  </div>
                )}
              </div>

              {/* Honest Moving Average Availability Notice */}
              {(!analytics.netDailyPnl.ma7Available || !analytics.netDailyPnl.ma30Available) && (
                <div className="text-[11px] text-slate-500 dark:text-[#9298A3] flex flex-wrap items-center gap-3 pt-1">
                  {!analytics.netDailyPnl.ma30Available && (
                    <span>
                      Need <strong className="text-[#F5C451]">{analytics.netDailyPnl.daysNeededForMa30}+</strong> days for 30-Day MA
                    </span>
                  )}
                  {!analytics.netDailyPnl.ma7Available && (
                    <span>
                      Need <strong className="text-[#4596F5]">{analytics.netDailyPnl.daysNeededForMa7}+</strong> days for 7-Day MA
                    </span>
                  )}
                  <span className="text-slate-400 dark:text-[#77818D]">
                    (Have {analytics.netDailyPnl.tradingDayCount} trading day{analytics.netDailyPnl.tradingDayCount === 1 ? '' : 's'})
                  </span>
                </div>
              )}
            </div>
          )}

          {/* PRIORITY 5A & 5B: Performance Overview + Long/Short Trades */}
          {customizePrefs.showPerformanceAndLongShort && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
              {/* Performance Overview (6 Metric Blocks) */}
              <div className="xl:col-span-6 trade-overview-panel space-y-4">
                <h4 className="text-sm font-bold text-slate-900 dark:text-[#F5F6F8]">
                  Performance Overview
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-[#262A30] space-y-1.5">
                    <span className="text-[11px] font-bold uppercase text-slate-400">Average Trade</span>
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-[#9298A3]">Avg Winning Trade</span>
                      <span className="analytics-number pnl-value--win">
                        {fmtSignedMoney(analytics.performanceOverview.avgWinningTrade, currency)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-[#9298A3]">Avg Losing Trade</span>
                      <span className="analytics-number pnl-value--loss">
                        {fmtSignedMoney(analytics.performanceOverview.avgLosingTrade, currency)}
                      </span>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-[#262A30] space-y-1.5">
                    <span className="text-[11px] font-bold uppercase text-slate-400">Best / Worst Trade</span>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500 dark:text-[#9298A3]">Best Trade</span>
                      <span className="analytics-number pnl-value--win truncate">
                        {analytics.performanceOverview.bestTrade
                          ? `${analytics.performanceOverview.bestTrade.symbol} ${formatCurrencyWithSymbol(analytics.performanceOverview.bestTrade.pnl, currency)}`
                          : 'N/A'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500 dark:text-[#9298A3]">Worst Trade</span>
                      <span className="analytics-number pnl-value--loss truncate">
                        {analytics.performanceOverview.worstTrade
                          ? `${analytics.performanceOverview.worstTrade.symbol} ${formatCurrencyWithSymbol(analytics.performanceOverview.worstTrade.pnl, currency)}`
                          : 'N/A'}
                      </span>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-[#262A30] space-y-1.5">
                    <span className="text-[11px] font-bold uppercase text-slate-400">Weekly Performance</span>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500 dark:text-[#9298A3]">Best Week</span>
                      <span className={`analytics-number truncate ${(analytics.performanceOverview.bestWeek?.netPnl ?? 0) >= 0 ? 'pnl-value--win' : 'pnl-value--loss'}`}>
                        {analytics.performanceOverview.bestWeek
                          ? formatCurrencyWithSymbol(analytics.performanceOverview.bestWeek.netPnl, currency)
                          : 'N/A'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500 dark:text-[#9298A3]">Worst Week</span>
                      <span className={`analytics-number truncate ${(analytics.performanceOverview.worstWeek?.netPnl ?? 0) >= 0 ? 'pnl-value--win' : 'pnl-value--loss'}`}>
                        {analytics.performanceOverview.worstWeek
                          ? formatCurrencyWithSymbol(analytics.performanceOverview.worstWeek.netPnl, currency)
                          : 'N/A'}
                      </span>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-[#262A30] space-y-1.5">
                    <span className="text-[11px] font-bold uppercase text-slate-400">Monthly Performance</span>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500 dark:text-[#9298A3]">Best Month</span>
                      <span className={`analytics-number truncate ${(analytics.performanceOverview.bestMonth?.netPnl ?? 0) >= 0 ? 'pnl-value--win' : 'pnl-value--loss'}`}>
                        {analytics.performanceOverview.bestMonth
                          ? formatCurrencyWithSymbol(analytics.performanceOverview.bestMonth.netPnl, currency)
                          : 'N/A'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500 dark:text-[#9298A3]">Worst Month</span>
                      <span className={`analytics-number truncate ${(analytics.performanceOverview.worstMonth?.netPnl ?? 0) >= 0 ? 'pnl-value--win' : 'pnl-value--loss'}`}>
                        {analytics.performanceOverview.worstMonth
                          ? formatCurrencyWithSymbol(analytics.performanceOverview.worstMonth.netPnl, currency)
                          : 'N/A'}
                      </span>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-[#262A30] space-y-1.5">
                    <span className="text-[11px] font-bold uppercase text-slate-400">Average Streak</span>
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-[#9298A3]">Avg Winning Streak</span>
                      <span className="analytics-number pnl-value--win">
                        {analytics.performanceOverview.avgWinStreak !== null
                          ? analytics.performanceOverview.avgWinStreak.toFixed(1)
                          : '0'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-[#9298A3]">Avg Losing Streak</span>
                      <span className="analytics-number pnl-value--loss">
                        {analytics.performanceOverview.avgLossStreak !== null
                          ? analytics.performanceOverview.avgLossStreak.toFixed(1)
                          : '0'}
                      </span>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-[#262A30] space-y-1.5">
                    <span className="text-[11px] font-bold uppercase text-slate-400">Maximum Streak</span>
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-[#9298A3]">Max Win Streak</span>
                      <span className="analytics-number pnl-value--win">
                        {analytics.performanceOverview.maxWinStreak}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-[#9298A3]">Max Loss Streak</span>
                      <span className="analytics-number pnl-value--loss">
                        {analytics.performanceOverview.maxLossStreak}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Long / Short Trades Panel */}
              <div className="xl:col-span-6 trade-overview-panel space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-[#F5F6F8]">
                    Long / Short Trades
                  </h4>
                  <div className="inline-flex rounded-xl border border-slate-200 dark:border-[#262A30] p-0.5 bg-slate-100 dark:bg-[#0F1115]">
                    {(['all', 'long', 'short'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setLongShortMode(m)}
                        className={`px-3 py-1 rounded-lg text-xs font-bold capitalize cursor-pointer ${
                          longShortMode === m
                            ? 'bg-[#F5C451] text-[#17191D]'
                            : 'text-slate-500 dark:text-[#9298A3]'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                  <div className="md:col-span-5">
                    <SemicircleWinLossGauge
                      wins={analytics.longShort.overall.winningTrades}
                      losses={analytics.longShort.overall.losingTrades}
                      breakeven={analytics.longShort.overall.breakevenTrades}
                      centerLabel={
                        analytics.longShort.overall.winRate !== null
                          ? `${analytics.longShort.overall.winRate.toFixed(1)}%`
                          : 'N/A'
                      }
                      subLegendMode="trades"
                    />
                  </div>
                  <div className="md:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-[#262A30] space-y-1.5">
                      <span className="text-[11px] font-bold uppercase text-[#2FC8AE]">Win Statistics</span>
                      <div className="flex justify-between">
                        <span className="text-slate-500 dark:text-[#9298A3]">Total Winners</span>
                        <span className="analytics-number">{analytics.longShort.winStats.totalWinners}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500 dark:text-[#9298A3]">Best Win</span>
                        <span className="analytics-number pnl-value--win">
                          {fmtSignedMoney(analytics.longShort.winStats.bestWin, currency)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500 dark:text-[#9298A3]">Avg Win</span>
                        <span className="analytics-number pnl-value--win">
                          {fmtSignedMoney(analytics.longShort.winStats.averageWin, currency)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500 dark:text-[#9298A3]">Avg Win Duration</span>
                        <span className="analytics-number">
                          {formatDurationCompact(analytics.longShort.winStats.averageWinDurationSeconds)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500 dark:text-[#9298A3]">Avg / Max Streak</span>
                        <span className="analytics-number">
                          {analytics.longShort.winStats.avgWinStreak?.toFixed(1) ?? '0'} / {analytics.longShort.winStats.maxWinStreak}
                        </span>
                      </div>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-[#262A30] space-y-1.5">
                      <span className="text-[11px] font-bold uppercase text-[#F05252]">Loss Statistics</span>
                      <div className="flex justify-between">
                        <span className="text-slate-500 dark:text-[#9298A3]">Total Losers</span>
                        <span className="analytics-number">{analytics.longShort.lossStats.totalLosers}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500 dark:text-[#9298A3]">Worst Loss</span>
                        <span className="analytics-number pnl-value--loss">
                          {fmtSignedMoney(analytics.longShort.lossStats.worstLoss, currency)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500 dark:text-[#9298A3]">Avg Loss</span>
                        <span className="analytics-number pnl-value--loss">
                          {fmtSignedMoney(analytics.longShort.lossStats.averageLoss, currency)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500 dark:text-[#9298A3]">Avg Loss Duration</span>
                        <span className="analytics-number">
                          {formatDurationCompact(analytics.longShort.lossStats.averageLossDurationSeconds)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500 dark:text-[#9298A3]">Avg / Max Streak</span>
                        <span className="analytics-number">
                          {analytics.longShort.lossStats.avgLossStreak?.toFixed(1) ?? '0'} / {analytics.longShort.lossStats.maxLossStreak}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* PRIORITY 5C: Recent Trades & Open Trades Segmented Panel */}
          {customizePrefs.showRecentAndOpen && (
            <div className="trade-overview-panel space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-xl border border-slate-200 dark:border-[#262A30] p-0.5 bg-slate-100 dark:bg-[#0F1115]">
                  <button
                    type="button"
                    onClick={() => setRecentTab('recent')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                      recentTab === 'recent'
                        ? 'bg-[#F5C451] text-[#17191D]'
                        : 'text-slate-500 dark:text-[#9298A3]'
                    }`}
                  >
                    Recent Trades ({analytics.recentTrades.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setRecentTab('open')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                      recentTab === 'open'
                        ? 'bg-[#F5C451] text-[#17191D]'
                        : 'text-slate-500 dark:text-[#9298A3]'
                    }`}
                  >
                    Open Trades ({analytics.periodOpenTrades.length})
                  </button>
                </div>
                <span className="text-[11px] text-slate-400 dark:text-[#77818D]">
                  Open positions are isolated from realized P&amp;L.
                </span>
              </div>

              {recentTab === 'recent' ? (
                analytics.recentTrades.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-[#262A30] text-slate-400 uppercase font-semibold">
                          <th className="pb-2.5 pr-3">Close Date</th>
                          <th className="pb-2.5 pr-3">Trader</th>
                          <th className="pb-2.5 pr-3">Symbol</th>
                          <th className="pb-2.5 pr-3">Direction</th>
                          <th className="pb-2.5 pr-3 text-right">R-Multiple</th>
                          <th className="pb-2.5 text-right">Actual P&amp;L</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-[#22262E]">
                        {analytics.recentTrades.map((t) => (
                          <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-[#1C1F24]">
                            <td className="py-2.5 pr-3 text-slate-500 dark:text-[#9298A3]">
                              {formatUtcTs(t.closedAt ?? t.executedAt, analytics.timeZone)}
                            </td>
                            <td className="py-2.5 pr-3 font-semibold">{t.participantName}</td>
                            <td className="py-2.5 pr-3 font-bold">{t.symbol}</td>
                            <td className="py-2.5 pr-3 uppercase font-bold">
                              <span className={t.direction === 'buy' ? 'pnl-value--win' : 'pnl-value--loss'}>
                                {t.direction}
                              </span>
                            </td>
                            <td className="py-2.5 pr-3 text-right analytics-number">
                              {t.realizedR !== null ? `${t.realizedR >= 0 ? '+' : ''}${t.realizedR}R` : '—'}
                            </td>
                            <td className={`py-2.5 text-right analytics-number ${(t.realizedNetPnl ?? 0) >= 0 ? 'pnl-value--win' : 'pnl-value--loss'}`}>
                              {fmtSignedMoney(t.realizedNetPnl, t.currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="py-6 text-center text-xs text-slate-400">No closed trades recorded yet.</p>
                )
              ) : analytics.periodOpenTrades.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-[#262A30] text-slate-400 uppercase font-semibold">
                        <th className="pb-2.5 pr-3">Open Date</th>
                        <th className="pb-2.5 pr-3">Trader</th>
                        <th className="pb-2.5 pr-3">Symbol</th>
                        <th className="pb-2.5 pr-3">Direction</th>
                        <th className="pb-2.5 pr-3 text-right">Entry</th>
                        <th className="pb-2.5 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-[#22262E]">
                      {analytics.periodOpenTrades.map((t) => (
                        <tr key={t.id}>
                          <td className="py-2.5 pr-3 text-slate-500 dark:text-[#9298A3]">
                            {formatUtcTs(t.executedAt, analytics.timeZone)}
                          </td>
                          <td className="py-2.5 pr-3 font-semibold">{t.participantName}</td>
                          <td className="py-2.5 pr-3 font-bold">{t.symbol}</td>
                          <td className="py-2.5 pr-3 uppercase font-bold">{t.direction}</td>
                          <td className="py-2.5 pr-3 text-right analytics-number">
                            {t.entryPrice !== null ? t.entryPrice : 'Not Recorded'}
                          </td>
                          <td className="py-2.5 text-right">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-500">
                              OPEN
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="py-6 text-center text-xs text-slate-400">No open competition positions.</p>
              )}
            </div>
          )}

          {/* PRIORITY 6: Bottom 3 Radar Visualizations */}
          {customizePrefs.showRadars && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <AnalyticsRadarPanel
                title="Weekday"
                axes={analytics.weekdayRadar.axes}
                accentColor="#2FC8AE"
                currency={currency}
                insufficientData={analytics.weekdayRadar.insufficientData}
                emptyMessage="No weekday trade observations in this range."
                footerRows={[
                  {
                    label: 'Profitable Trading Days',
                    value: `${analytics.weekdayRadar.profitableDays}/${analytics.weekdayRadar.activeWeekdays} days`,
                    tone: analytics.weekdayRadar.profitableDays > 0 ? 'win' : 'neutral',
                  },
                  {
                    label: 'Best Weekday',
                    value: analytics.weekdayRadar.bestWeekday
                      ? `${analytics.weekdayRadar.bestWeekday.name} (${formatCurrencyWithSymbol(analytics.weekdayRadar.bestWeekday.netPnl, currency)})`
                      : 'N/A',
                    tone: (analytics.weekdayRadar.bestWeekday?.netPnl ?? 0) >= 0 ? 'win' : 'loss',
                  },
                  {
                    label: 'Worst Weekday',
                    value: analytics.weekdayRadar.worstWeekday
                      ? `${analytics.weekdayRadar.worstWeekday.name} (${formatCurrencyWithSymbol(analytics.weekdayRadar.worstWeekday.netPnl, currency)})`
                      : 'N/A',
                    tone: (analytics.weekdayRadar.worstWeekday?.netPnl ?? 0) < 0 ? 'loss' : 'win',
                  },
                ]}
              />

              <AnalyticsRadarPanel
                title="Session Profit"
                axes={analytics.sessionRadar.axes}
                accentColor="#F5C451"
                currency={currency}
                insufficientData={analytics.sessionRadar.insufficientData}
                emptyMessage="No session profit data recorded in this range."
                footerRows={[
                  {
                    label: 'Best Session',
                    value: analytics.sessionRadar.bestSession
                      ? `${analytics.sessionRadar.bestSession.name} (${formatCurrencyWithSymbol(analytics.sessionRadar.bestSession.netPnl, currency)})`
                      : 'N/A',
                    tone: (analytics.sessionRadar.bestSession?.netPnl ?? 0) >= 0 ? 'win' : 'loss',
                  },
                  {
                    label: 'Worst Session',
                    value: analytics.sessionRadar.worstSession
                      ? `${analytics.sessionRadar.worstSession.name} (${formatCurrencyWithSymbol(analytics.sessionRadar.worstSession.netPnl, currency)})`
                      : 'N/A',
                    tone: (analytics.sessionRadar.worstSession?.netPnl ?? 0) < 0 ? 'loss' : 'win',
                  },
                  {
                    label: 'Total Trades',
                    value: `${analytics.sessionRadar.totalTrades}`,
                  },
                ]}
              />

              <AnalyticsRadarPanel
                title="Pairs"
                axes={analytics.pairsRadar.axes}
                accentColor="#AD8BFA"
                currency={currency}
                insufficientData={analytics.pairsRadar.insufficientData}
                emptyMessage={
                  analytics.pairsRadar.reasonIfUnavailable ||
                  'Insufficient instrument coverage for pair radar.'
                }
                footerRows={[
                  {
                    label: 'Most Traded Pair',
                    value: analytics.pairsRadar.mostTradedPair
                      ? `${analytics.pairsRadar.mostTradedPair.symbol} (${analytics.pairsRadar.mostTradedPair.trades} trades)`
                      : 'N/A',
                  },
                  {
                    label: 'Best Pair',
                    value: analytics.pairsRadar.bestPair
                      ? `${analytics.pairsRadar.bestPair.symbol} (${formatCurrencyWithSymbol(analytics.pairsRadar.bestPair.netPnl, currency)})`
                      : 'N/A',
                    tone: (analytics.pairsRadar.bestPair?.netPnl ?? 0) >= 0 ? 'win' : 'loss',
                  },
                  {
                    label: 'Worst Pair',
                    value: analytics.pairsRadar.worstPair
                      ? `${analytics.pairsRadar.worstPair.symbol} (${formatCurrencyWithSymbol(analytics.pairsRadar.worstPair.netPnl, currency)})`
                      : 'N/A',
                    tone: (analytics.pairsRadar.worstPair?.netPnl ?? 0) < 0 ? 'loss' : 'win',
                  },
                ]}
              />
            </div>
          )}
        </div>
      )}

      {/* ============================================================
          TAB 3 — TRADING HISTORY (With View / Edit Tradebook / Delete Executed Trade)
         ============================================================ */}
      {activeTab === 'history' && (
        <div className="space-y-4 animate-in fade-in duration-150">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="trade-overview-panel space-y-1">
              <span className="text-[11px] uppercase font-bold text-slate-400">My Long Trades P&amp;L</span>
              <div className={`text-lg analytics-number ${longPeriodSummary.netPnl >= 0 ? 'pnl-value--win' : 'pnl-value--loss'}`}>
                {formatCurrencyWithSymbol(longPeriodSummary.netPnl, currency)} ({longPeriodSummary.count} trades)
              </div>
            </div>
            <div className="trade-overview-panel space-y-1">
              <span className="text-[11px] uppercase font-bold text-slate-400">My Short Trades P&amp;L</span>
              <div className={`text-lg analytics-number ${shortPeriodSummary.netPnl >= 0 ? 'pnl-value--win' : 'pnl-value--loss'}`}>
                {formatCurrencyWithSymbol(shortPeriodSummary.netPnl, currency)} ({shortPeriodSummary.count} trades)
              </div>
            </div>
            <div className="trade-overview-panel space-y-1">
              <span className="text-[11px] uppercase font-bold text-slate-400">My Trading Costs</span>
              <div className="text-lg analytics-number text-amber-500">
                {historySource?.costsAndFees.hasRecordedCosts && historySource.costsAndFees.totalTradingCosts !== null
                  ? formatCurrencyWithSymbol(historySource.costsAndFees.totalTradingCosts, currency)
                  : 'Not Recorded'}
              </div>
            </div>
          </div>

          <div className="trade-overview-panel space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-[#F5F6F8]">
                  My Personal Competition Executions ({filteredHistoryTrades.length})
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-[#9298A3] mt-0.5">
                  Showing only your own executed trades in this competition. Visit Competition Tradebook to inspect all participants.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="search"
                  placeholder="Search symbol or side..."
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  className="h-8 px-3 rounded-lg border border-slate-200 dark:border-[#262A30] bg-slate-50 dark:bg-[#0F1115] text-xs"
                />
                <select
                  value={historySide}
                  onChange={(e) => setHistorySide(e.target.value as 'all' | 'buy' | 'sell')}
                  className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-[#262A30] bg-slate-50 dark:bg-[#0F1115] text-xs font-semibold"
                >
                  <option value="all">All Sides</option>
                  <option value="buy">Buy / Long</option>
                  <option value="sell">Sell / Short</option>
                </select>
                <select
                  value={historyOutcome}
                  onChange={(e) => setHistoryOutcome(e.target.value as 'all' | 'win' | 'loss' | 'open')}
                  className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-[#262A30] bg-slate-50 dark:bg-[#0F1115] text-xs font-semibold"
                >
                  <option value="all">All Outcomes</option>
                  <option value="win">Winners</option>
                  <option value="loss">Losers</option>
                  <option value="open">Open Positions</option>
                </select>
              </div>
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-[#262A30] text-slate-400 uppercase font-semibold">
                    <th className="pb-3 pr-3">Date ({historySource?.timeZone || analytics.timeZone})</th>
                    <th className="pb-3 pr-3">Trader</th>
                    <th className="pb-3 pr-3">Market</th>
                    <th className="pb-3 pr-3">Direction</th>
                    <th className="pb-3 pr-3">Status</th>
                    <th className="pb-3 pr-3 text-right">R-Multiple</th>
                    <th className="pb-3 pr-3 text-right">Realized P&amp;L</th>
                    <th className="pb-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#22262E]">
                  {filteredHistoryTrades.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-[#1C1F24]">
                      <td className="py-3 pr-3 text-slate-500 dark:text-[#9298A3]">
                        {formatUtcTs(t.closedAt ?? t.executedAt, historySource?.timeZone || analytics.timeZone)}
                      </td>
                      <td className="py-3 pr-3 font-bold">{t.participantName}</td>
                      <td className="py-3 pr-3 font-semibold">{t.symbol}</td>
                      <td className="py-3 pr-3 font-bold uppercase">
                        <span className={t.direction === 'buy' ? 'pnl-value--win' : 'pnl-value--loss'}>
                          {t.direction}
                        </span>
                      </td>
                      <td className="py-3 pr-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            t.status === 'open'
                              ? 'bg-amber-500/15 text-amber-500'
                              : 'bg-slate-100 dark:bg-[#22262E] text-slate-600 dark:text-[#9298A3]'
                          }`}
                        >
                          {t.status}
                        </span>
                      </td>
                      <td className={`py-3 pr-3 text-right analytics-number ${(t.realizedR ?? 0) >= 0 ? 'pnl-value--win' : 'pnl-value--loss'}`}>
                        {t.realizedR !== null ? `${t.realizedR >= 0 ? '+' : ''}${t.realizedR}R` : '—'}
                      </td>
                      <td className={`py-3 pr-3 text-right analytics-number ${(t.realizedNetPnl ?? 0) >= 0 ? 'pnl-value--win' : 'pnl-value--loss'}`}>
                        {t.status === 'open' ? 'Open' : fmtSignedMoney(t.realizedNetPnl, t.currency)}
                      </td>
                      <td className="py-3 text-right">{renderTradeRowActions(t.id)}</td>
                    </tr>
                  ))}
                  {filteredHistoryTrades.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400 italic">
                        {currentUserId
                          ? 'No personal competition trade executions recorded yet.'
                          : 'Sign in to inspect your personal competition trade history.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile Responsive Trade Cards (No Horizontal Scrolling Required) */}
            <div className="block md:hidden space-y-2.5">
              {filteredHistoryTrades.map((t) => (
                <div
                  key={t.id}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-[#262A30] bg-slate-50 dark:bg-[#111317] space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-bold text-sm block truncate">
                        {t.symbol} ·{' '}
                        <span className={t.direction === 'buy' ? 'pnl-value--win uppercase' : 'pnl-value--loss uppercase'}>
                          {t.direction}
                        </span>
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-[#9298A3]">
                        {t.participantName} · {formatUtcTs(t.closedAt ?? t.executedAt, historySource?.timeZone || analytics.timeZone)}
                      </span>
                    </div>
                    <div className="text-right shrink-0">
                      <div className={`text-sm analytics-number ${(t.realizedNetPnl ?? 0) >= 0 ? 'pnl-value--win' : 'pnl-value--loss'}`}>
                        {t.status === 'open' ? 'Open' : fmtSignedMoney(t.realizedNetPnl, t.currency)}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {t.realizedR !== null ? `${t.realizedR >= 0 ? '+' : ''}${t.realizedR}R` : t.status.toUpperCase()}
                      </div>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-slate-200 dark:border-[#262A30] flex flex-wrap justify-end gap-1.5">
                    {renderTradeRowActions(t.id)}
                  </div>
                </div>
              ))}
              {filteredHistoryTrades.length === 0 && (
                <p className="py-6 text-center text-xs text-slate-400 italic">
                  {currentUserId
                    ? 'No personal competition trade executions recorded yet.'
                    : 'Sign in to inspect your personal competition trade history.'}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          TAB 4 — CALENDAR (Matches Screenshots 1 & 2)
         ============================================================ */}
      {activeTab === 'calendar' && (
        <div className="space-y-4 animate-in fade-in duration-150">
          {/* Top 2x4 Period & Streak Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="trade-overview-panel space-y-1">
              <div className="flex justify-between text-[11px] text-slate-500 dark:text-[#9298A3]">
                <span>Best Month</span>
                <span>{analytics.performanceOverview.bestMonth?.label || ''}</span>
              </div>
              <div className={`text-lg analytics-number ${(analytics.performanceOverview.bestMonth?.netPnl ?? 0) >= 0 ? 'pnl-value--win' : 'pnl-value--loss'}`}>
                {analytics.performanceOverview.bestMonth
                  ? formatCurrencyWithSymbol(analytics.performanceOverview.bestMonth.netPnl, currency)
                  : 'No Data'}
              </div>
              <div className="text-[10px] text-slate-400">
                {analytics.performanceOverview.bestMonth
                  ? `${analytics.performanceOverview.bestMonth.trades} trades · ${analytics.performanceOverview.bestMonth.winRate?.toFixed(1) ?? '0'}% win`
                  : '—'}
              </div>
            </div>

            <div className="trade-overview-panel space-y-1">
              <div className="flex justify-between text-[11px] text-slate-500 dark:text-[#9298A3]">
                <span>Worst Month</span>
                <span>{analytics.performanceOverview.worstMonth?.label || ''}</span>
              </div>
              <div className={`text-lg analytics-number ${(analytics.performanceOverview.worstMonth?.netPnl ?? 0) >= 0 ? 'pnl-value--win' : 'pnl-value--loss'}`}>
                {analytics.performanceOverview.worstMonth
                  ? formatCurrencyWithSymbol(analytics.performanceOverview.worstMonth.netPnl, currency)
                  : 'No Data'}
              </div>
              <div className="text-[10px] text-slate-400">
                {analytics.performanceOverview.worstMonth
                  ? `${analytics.performanceOverview.worstMonth.trades} trades · ${analytics.performanceOverview.worstMonth.winRate?.toFixed(1) ?? '0'}% win`
                  : '—'}
              </div>
            </div>

            <div className="trade-overview-panel space-y-1">
              <div className="flex justify-between text-[11px] text-slate-500 dark:text-[#9298A3]">
                <span>Best Week</span>
                <span className="truncate ml-2">{analytics.performanceOverview.bestWeek?.label || ''}</span>
              </div>
              <div className={`text-lg analytics-number ${(analytics.performanceOverview.bestWeek?.netPnl ?? 0) >= 0 ? 'pnl-value--win' : 'pnl-value--loss'}`}>
                {analytics.performanceOverview.bestWeek
                  ? formatCurrencyWithSymbol(analytics.performanceOverview.bestWeek.netPnl, currency)
                  : 'No Data'}
              </div>
              <div className="text-[10px] text-slate-400">
                {analytics.performanceOverview.bestWeek
                  ? `${analytics.performanceOverview.bestWeek.trades} trades · ${analytics.performanceOverview.bestWeek.winRate?.toFixed(1) ?? '0'}% win`
                  : '—'}
              </div>
            </div>

            <div className="trade-overview-panel space-y-1">
              <div className="flex justify-between text-[11px] text-slate-500 dark:text-[#9298A3]">
                <span>Worst Week</span>
                <span className="truncate ml-2">{analytics.performanceOverview.worstWeek?.label || ''}</span>
              </div>
              <div className={`text-lg analytics-number ${(analytics.performanceOverview.worstWeek?.netPnl ?? 0) >= 0 ? 'pnl-value--win' : 'pnl-value--loss'}`}>
                {analytics.performanceOverview.worstWeek
                  ? formatCurrencyWithSymbol(analytics.performanceOverview.worstWeek.netPnl, currency)
                  : 'No Data'}
              </div>
              <div className="text-[10px] text-slate-400">
                {analytics.performanceOverview.worstWeek
                  ? `${analytics.performanceOverview.worstWeek.trades} trades · ${analytics.performanceOverview.worstWeek.winRate?.toFixed(1) ?? '0'}% win`
                  : '—'}
              </div>
            </div>

            <div className="trade-overview-panel space-y-1">
              <span className="text-[11px] text-slate-500 dark:text-[#9298A3]">Win Streak</span>
              <div className="text-lg analytics-number">
                {analytics.streaks.maxProfitDayStreak} days
              </div>
              <div className="text-[10px] text-slate-400">Longest consecutive winning days</div>
            </div>

            <div className="trade-overview-panel space-y-1">
              <span className="text-[11px] text-slate-500 dark:text-[#9298A3]">Loss Streak</span>
              <div className="text-lg analytics-number">
                {analytics.streaks.maxLossDayStreak} days
              </div>
              <div className="text-[10px] text-slate-400">Longest consecutive losing days</div>
            </div>

            <div className="trade-overview-panel space-y-1">
              <span className="text-[11px] text-slate-500 dark:text-[#9298A3]">Profitable Days</span>
              <div className="text-lg analytics-number">
                {analytics.streaks.totalTradingDays > 0
                  ? `${((analytics.streaks.profitableDaysCount / analytics.streaks.totalTradingDays) * 100).toFixed(1)}%`
                  : '0.0%'}
              </div>
              <div className="text-[10px] text-slate-400">
                {analytics.streaks.profitableDaysCount} of {analytics.streaks.totalTradingDays} days
              </div>
            </div>

            <div className="trade-overview-panel space-y-1">
              <span className="text-[11px] text-slate-500 dark:text-[#9298A3]">Avg Trades/Day</span>
              <div className="text-lg analytics-number">
                {analytics.tradingActivity.avgTradesPerDay !== null
                  ? analytics.tradingActivity.avgTradesPerDay.toFixed(1)
                  : '0.0'}
              </div>
              <div className="text-[10px] text-slate-400">
                {analytics.tradingActivity.tradingDays} trading days
              </div>
            </div>
          </div>

          {/* Main Calendar + Right Gauge Panel */}
          <div className="trade-overview-panel space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigateMonth(-1)}
                  aria-label="Previous month"
                  className="w-8 h-8 rounded-full border border-slate-200 dark:border-[#262A30] flex items-center justify-center hover:bg-slate-100 dark:hover:bg-[#22262E] cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <h4 className="text-base font-bold text-slate-900 dark:text-[#F5F6F8] min-w-[140px] text-center">
                  {calendarData.monthLabel}
                </h4>
                <button
                  type="button"
                  onClick={() => navigateMonth(1)}
                  aria-label="Next month"
                  className="w-8 h-8 rounded-full border border-slate-200 dark:border-[#262A30] flex items-center justify-center hover:bg-slate-100 dark:hover:bg-[#22262E] cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="inline-flex rounded-xl border border-slate-200 dark:border-[#262A30] p-0.5 bg-slate-100 dark:bg-[#0F1115]">
                <button
                  type="button"
                  onClick={() => setCalUnit('$')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer inline-flex items-center gap-1 ${
                    calUnit === '$' ? 'bg-[#F5C451] text-[#17191D]' : 'text-slate-500 dark:text-[#9298A3]'
                  }`}
                >
                  <DollarSign className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setCalUnit('%')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer inline-flex items-center gap-1 ${
                    calUnit === '%' ? 'bg-[#F5C451] text-[#17191D]' : 'text-slate-500 dark:text-[#9298A3]'
                  }`}
                >
                  <Percent className="w-3 h-3" />
                </button>
              </div>
            </div>

            {/* Week 1..5 Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {calendarData.weeksSummary.map((wk) => (
                <div
                  key={wk.weekNumber}
                  className="p-2.5 rounded-xl border border-slate-200 dark:border-[#262A30] bg-slate-50 dark:bg-[#111317] text-center space-y-0.5"
                >
                  <span className="text-[11px] text-slate-500 dark:text-[#9298A3] block">{wk.label}</span>
                  <div
                    className={`text-sm analytics-number ${
                      wk.trades === 0
                        ? 'text-slate-500 dark:text-[#9298A3]'
                        : wk.netPnl > 0
                        ? 'pnl-value--win'
                        : wk.netPnl < 0
                        ? 'pnl-value--loss'
                        : ''
                    }`}
                  >
                    {calUnit === '$'
                      ? formatCurrencyWithSymbol(wk.netPnl, currency)
                      : `${wk.returnPct >= 0 ? '+' : ''}${wk.returnPct.toFixed(2)}%`}
                  </div>
                  <span className="text-[10px] text-slate-400 block">
                    {wk.trades} Trade{wk.trades === 1 ? '' : 's'}
                  </span>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              {/* Calendar Day Grid */}
              <div className="xl:col-span-8 space-y-2">
                <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-bold text-slate-400">
                  <span>Mon</span>
                  <span>Tue</span>
                  <span>Wed</span>
                  <span>Thu</span>
                  <span>Fri</span>
                  <span>Sat</span>
                  <span>Sun</span>
                </div>
                <div className="grid grid-cols-7 gap-1.5">
                  {calendarData.daysGrid.map((cell) => {
                    const isSelected = selectedCalDate === cell.dateStr;
                    const isWin = cell.trades > 0 && cell.netPnl > 0;
                    const isLoss = cell.trades > 0 && cell.netPnl < 0;
                    return (
                      <button
                        key={cell.dateStr}
                        type="button"
                        disabled={!cell.inMonth}
                        onClick={() => cell.inMonth && setSelectedCalDate(cell.dateStr)}
                        className={`min-h-[68px] sm:min-h-[76px] p-1.5 sm:p-2 rounded-xl border text-left flex flex-col justify-between transition-all ${
                          !cell.inMonth
                            ? 'opacity-30 border-transparent bg-transparent cursor-default'
                            : isSelected
                            ? 'border-[#F5C451] ring-2 ring-[#F5C451]/30 bg-[#F5C451]/10 cursor-pointer'
                            : isWin
                            ? 'border-[#2FC8AE]/40 bg-[#2FC8AE]/10 cursor-pointer'
                            : isLoss
                            ? 'border-[#F05252]/40 bg-[#F05252]/10 cursor-pointer'
                            : 'border-slate-200 dark:border-[#262A30] bg-slate-50 dark:bg-[#111317] cursor-pointer hover:border-slate-300 dark:hover:border-[#3A404A]'
                        }`}
                      >
                        <div className="flex items-center justify-between w-full">
                          <span className="text-[11px] font-bold text-slate-700 dark:text-[#D5D9E0]">
                            {String(cell.dayOfMonth).padStart(2, '0')}
                          </span>
                          {cell.trades > 0 && (
                            <span className="text-[9px] font-semibold text-slate-500 dark:text-[#9298A3]">
                              {cell.trades}t
                            </span>
                          )}
                        </div>
                        {cell.trades > 0 && (
                          <div
                            className={`text-[10px] sm:text-xs analytics-number truncate ${
                              isWin ? 'pnl-value--win' : isLoss ? 'pnl-value--loss' : 'text-slate-500'
                            }`}
                          >
                            {calUnit === '$'
                              ? formatCurrencyWithSymbol(cell.netPnl, currency, 0)
                              : `${cell.returnPct >= 0 ? '+' : ''}${cell.returnPct.toFixed(1)}%`}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Right Day Win Rate Semicircle Gauge & 2x2 Month Stats */}
              <div className="xl:col-span-4 space-y-4">
                <div className="p-4 rounded-xl border border-slate-200 dark:border-[#262A30] bg-slate-50 dark:bg-[#111317] flex items-center justify-center">
                  <SemicircleWinLossGauge
                    wins={calendarData.winningDaysInMonth}
                    losses={calendarData.losingDaysInMonth}
                    breakeven={calendarData.breakevenDaysInMonth}
                    centerLabel={
                      calendarData.dayWinRateInMonth !== null
                        ? `${calendarData.dayWinRateInMonth.toFixed(1)}%`
                        : '0.00%'
                    }
                    subLegendMode="days"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="p-3 rounded-xl border border-slate-200 dark:border-[#262A30] bg-slate-50 dark:bg-[#111317] space-y-1">
                    <span className="text-[11px] text-slate-500 dark:text-[#9298A3]">Trading Days</span>
                    <div className="text-lg analytics-number">{calendarData.tradingDaysInMonth}</div>
                  </div>
                  <div className="p-3 rounded-xl border border-slate-200 dark:border-[#262A30] bg-slate-50 dark:bg-[#111317] space-y-1">
                    <span className="text-[11px] text-slate-500 dark:text-[#9298A3]">Day Win Rate</span>
                    <div className="text-lg analytics-number">
                      {calendarData.dayWinRateInMonth !== null
                        ? `${calendarData.dayWinRateInMonth.toFixed(2)}%`
                        : '0.00%'}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl border border-slate-200 dark:border-[#262A30] bg-slate-50 dark:bg-[#111317] space-y-1">
                    <span className="text-[11px] text-slate-500 dark:text-[#9298A3]">Winning Days</span>
                    <div className="text-lg analytics-number pnl-value--win">
                      {calendarData.winningDaysInMonth}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl border border-slate-200 dark:border-[#262A30] bg-slate-50 dark:bg-[#111317] space-y-1">
                    <span className="text-[11px] text-slate-500 dark:text-[#9298A3]">Losing Days</span>
                    <div className="text-lg analytics-number pnl-value--loss">
                      {calendarData.losingDaysInMonth}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Selected Day Drilldown Panel */}
            {selectedDayCell && (
              <div className="p-4 rounded-xl border border-slate-200 dark:border-[#262A30] bg-slate-50 dark:bg-[#111317] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h5 className="text-xs font-bold text-slate-900 dark:text-[#F5F6F8]">
                    {selectedDayCell.dateStr} ({analytics.timeZone}) — {selectedDayCell.trades} Trade{selectedDayCell.trades === 1 ? '' : 's'}
                  </h5>
                  <span className={`text-xs analytics-number ${selectedDayCell.netPnl >= 0 ? 'pnl-value--win' : 'pnl-value--loss'}`}>
                    Day Net P&amp;L: {formatCurrencyWithSymbol(selectedDayCell.netPnl, currency)}
                  </span>
                </div>
                {selectedDayCell.items.length > 0 ? (
                  <div className="space-y-2">
                    {selectedDayCell.items.map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-white dark:bg-[#17191D] border border-slate-200 dark:border-[#262A30] text-xs"
                      >
                        <div>
                          <strong>{item.participantName}</strong> · {item.symbol} ({item.direction.toUpperCase()})
                        </div>
                        <div className="flex items-center gap-3">
                          <span className={`analytics-number ${(item.realizedNetPnl ?? 0) >= 0 ? 'pnl-value--win' : 'pnl-value--loss'}`}>
                            {fmtSignedMoney(item.realizedNetPnl, item.currency)}
                          </span>
                          {renderTradeRowActions(item.id)}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">No closed competition executions on this date.</p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Read-Only Competition Rules & Specs Modal (Replaces non-existent broker credentials) */}
      {specsModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          onClick={() => setSpecsModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-[#262A30] bg-white dark:bg-[#17191D] p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#262A30] pb-3">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-[#F5C451]" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-[#F5F6F8]">
                  Competition Rules &amp; Account Specs
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSpecsModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-[#9298A3]">Competition Name</span>
                <span className="font-bold">{arena.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-[#9298A3]">Starting Capital</span>
                <span className="analytics-number">{formatCurrencyWithSymbol(obj.startingCapital, currency)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-[#9298A3]">Reporting Timezone</span>
                <span className="font-semibold">{analytics.timeZone}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-[#9298A3]">Winning Criteria</span>
                <span className="font-semibold">{arena.winningCriteria || 'Profit Target'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-[#9298A3]">Profit Target</span>
                <span className="analytics-number pnl-value--win">
                  {arena.profitTargetPercent ?? 5}% ({formatCurrencyWithSymbol(arena.profitTargetAmount ?? ((obj.startingCapital * (arena.profitTargetPercent ?? 5)) / 100), currency)})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-[#9298A3]">Max Drawdown Limit</span>
                <span className="analytics-number pnl-value--loss">
                  {obj.maxDrawdownPercent}% ({formatCurrencyWithSymbol(obj.maxDrawdownLimit, currency)})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-[#9298A3]">Daily Drawdown Limit</span>
                <span className="analytics-number">
                  {obj.dailyDrawdownEnabled
                    ? `${obj.dailyDrawdownPercent}% (${formatCurrencyWithSymbol(obj.dailyDrawdownLimit, currency)})`
                    : 'Not Configured'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-[#9298A3]">Minimum Trading Days</span>
                <span className="font-semibold">
                  {obj.minTradingDaysEnabled ? `${obj.requiredTradingDays} days` : 'Not Configured'}
                </span>
              </div>
            </div>
            <div className="pt-2 flex justify-end">
              <Button type="button" size="sm" onClick={() => setSpecsModalOpen(false)}>
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
