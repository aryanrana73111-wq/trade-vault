import React, { useState, useMemo } from 'react';
import { Arena, CompetitionTrade, ArenaMember } from '@/types';
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
  Cell
} from 'recharts';
import { format } from 'date-fns';
import {
  TrendingUp,
  DollarSign,
  Calendar,
  Layers,
  BarChart3,
  Percent,
  TrendingDown,
  Info
} from 'lucide-react';
import { CompetitionFeatureCard, CompetitionTone } from './CompetitionFeatureCard';
import { formatCurrencyWithSymbol, getCurrencyDecimals } from '@/lib/competitionRuleEngine';

export type PerformanceCurveSlug =
  | 'equity'
  | 'cumulative-pnl'
  | 'percentage-return'
  | 'r-multiple'
  | 'drawdown'
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'participants'
  | 'trade-distribution';

interface CompetitionResponsiveChartsProps {
  arena: Arena;
  trades: CompetitionTrade[];
  members: ArenaMember[];
  activeSubView?: PerformanceCurveSlug;
  onSelectSubView?: (slug: PerformanceCurveSlug) => void;
}

interface SubViewConfig {
  slug: PerformanceCurveSlug;
  label: string;
  shortDesc: string;
  formulaNote: string;
  icon: React.ElementType;
  tone: CompetitionTone;
  color: string;
}

export const PERFORMANCE_SUB_VIEWS: SubViewConfig[] = [
  {
    slug: 'equity',
    label: 'Equity Curve',
    shortDesc: 'Account equity trajectory over starting capital',
    formulaNote: 'Starting Capital + Cumulative Realized P&L over chronological trade timestamps.',
    icon: TrendingUp,
    tone: 'blue',
    color: '#3b82f6'
  },
  {
    slug: 'cumulative-pnl',
    label: 'Cumulative P&L Curve',
    shortDesc: 'Net cumulative profit and loss curve',
    formulaNote: 'Running sum of verified closed trade P&L per participant.',
    icon: DollarSign,
    tone: 'green',
    color: '#22c55e'
  },
  {
    slug: 'percentage-return',
    label: 'Percentage Return Curve',
    shortDesc: 'Return % calculated from starting capital',
    formulaNote: '(Cumulative Net P&L / Original Starting Capital) × 100.',
    icon: Percent,
    tone: 'teal',
    color: '#14b8a6'
  },
  {
    slug: 'r-multiple',
    label: 'R-Multiple Progress Curve',
    shortDesc: 'Cumulative risk-adjusted return progression',
    formulaNote: 'Running sum of realized R-multiples across closed competition trades.',
    icon: TrendingUp,
    tone: 'purple',
    color: '#a855f7'
  },
  {
    slug: 'drawdown',
    label: 'Drawdown Curve',
    shortDesc: 'Peak-to-trough equity depth (% & amount)',
    formulaNote: 'Maximum peak-to-trough realized drawdown measured as % of Starting Capital.',
    icon: TrendingDown,
    tone: 'red',
    color: '#ef4444'
  },
  {
    slug: 'daily',
    label: 'Daily Performance Chart',
    shortDesc: 'Day-by-day aggregate realized R performance',
    formulaNote: 'Sum of realized R-multiples grouped by competition trade date.',
    icon: Calendar,
    tone: 'orange',
    color: '#f97316'
  },
  {
    slug: 'weekly',
    label: 'Weekly Performance Chart',
    shortDesc: 'Week-by-week aggregated return distribution',
    formulaNote: 'Sum of realized R-multiples grouped by calendar week number.',
    icon: Calendar,
    tone: 'gold',
    color: '#f59e0b'
  },
  {
    slug: 'monthly',
    label: 'Monthly Performance Chart',
    shortDesc: 'Month-over-month realized performance curve',
    formulaNote: 'Sum of realized R-multiples grouped by calendar month.',
    icon: Calendar,
    tone: 'pink',
    color: '#ec4899'
  },
  {
    slug: 'participants',
    label: 'Participant Comparison Curve',
    shortDesc: 'Side-by-side multi-trader R trajectory',
    formulaNote: 'Normalized cumulative R progression comparing active competition participants.',
    icon: Layers,
    tone: 'violet',
    color: '#8b5cf6'
  },
  {
    slug: 'trade-distribution',
    label: 'Trade Distribution Chart',
    shortDesc: 'Winning vs losing execution volume breakdown',
    formulaNote: 'Verified Win Count vs Loss Count per competition participant.',
    icon: BarChart3,
    tone: 'grey',
    color: '#94a3b8'
  }
];

export function CompetitionResponsiveCharts({
  arena,
  trades,
  members,
  activeSubView,
  onSelectSubView
}: CompetitionResponsiveChartsProps) {
  const [internalSubView, setInternalSubView] = useState<PerformanceCurveSlug>('equity');
  const [timeRangeFilter, setTimeRangeFilter] = useState<'ALL' | '7D' | '30D'>('ALL');

  const selectedSlug: PerformanceCurveSlug = activeSubView || internalSubView;
  const handleSelectView = (slug: PerformanceCurveSlug) => {
    setInternalSubView(slug);
    if (onSelectSubView) onSelectSubView(slug);
  };

  const currency = arena.currency || 'USD';
  const decimals = getCurrencyDecimals(currency);
  const startingCapital = arena.originalStartingCapital || arena.startingCapital || arena.startingBalance || 5000;
  const memberColors = ['#3b82f6', '#22c55e', '#f59e0b', '#ec4899', '#a855f7', '#14b8a6', '#f97316', '#6366f1'];

  // Apply Time Range & Closed-Eligibility filter safely without synthesizing data
  const filteredTrades = useMemo(() => {
    const eligibleClosed = (trades || []).filter((t) => {
      if (!t) return false;
      const anyT = t as any;
      if (
        anyT.isDeleted === true ||
        (anyT.deletedAt !== undefined && anyT.deletedAt !== null && anyT.deletedAt !== false)
      ) {
        return false;
      }
      const tCompId = anyT.competitionId || t.arenaId;
      if (tCompId && arena.id && tCompId !== arena.id) return false;
      const statusStr = String(t.status || 'Normal').toLowerCase();
      const resultStr = String(t.result || '').toUpperCase();
      if (
        statusStr === 'deleted' ||
        statusStr === 'invalidated' ||
        statusStr === 'disputed' ||
        statusStr === 'needs review' ||
        statusStr === 'rejected' ||
        statusStr === 'cancelled' ||
        statusStr === 'canceled' ||
        statusStr === 'draft' ||
        statusStr === 'open' ||
        resultStr === 'DELETED' ||
        resultStr === 'PENDING'
      ) {
        return false;
      }
      const rawPnl =
        anyT.realizedNetPnl !== undefined && anyT.realizedNetPnl !== null && anyT.realizedNetPnl !== ''
          ? anyT.realizedNetPnl
          : t.pnl;
      return rawPnl !== undefined && rawPnl !== null && rawPnl !== '' && Number.isFinite(Number(rawPnl));
    });

    if (timeRangeFilter === 'ALL') return eligibleClosed;
    const now = Date.now();
    const cutoff = timeRangeFilter === '7D' ? now - 7 * 86400000 : now - 30 * 86400000;
    return eligibleClosed.filter((t) => (t.date || t.createdAt || 0) >= cutoff);
  }, [trades, arena.id, timeRangeFilter]);

  // Equity Curve data (Starting Capital + cumulative P&L)
  const equityCurveData = useMemo(() => {
    if (filteredTrades.length === 0) return [];
    const chronTrades = [...filteredTrades].sort((a, b) => (a.date || 0) - (b.date || 0));
    const memberBalances: Record<string, number> = {};
    members.forEach((m) => { memberBalances[m.userId] = startingCapital; });

    const points: Record<string, any>[] = [];
    chronTrades.forEach((t) => {
      const dateStr = format(new Date(t.date || t.createdAt || Date.now()), 'MMM d');
      if (memberBalances[t.userId] !== undefined) {
        memberBalances[t.userId] = Number((memberBalances[t.userId] + (t.pnl || 0)).toFixed(decimals));
      }
      const pt: Record<string, any> = { name: dateStr };
      members.forEach((m) => {
        pt[m.displayName || m.userId.slice(0, 5)] = memberBalances[m.userId] ?? startingCapital;
      });
      points.push(pt);
    });
    return points;
  }, [filteredTrades, members, startingCapital, decimals]);

  // Cumulative P&L data
  const cumulativePnlData = useMemo(() => {
    if (filteredTrades.length === 0) return [];
    const chronTrades = [...filteredTrades].sort((a, b) => (a.date || 0) - (b.date || 0));
    const memberPnl: Record<string, number> = {};
    members.forEach((m) => { memberPnl[m.userId] = 0; });

    const points: Record<string, any>[] = [];
    chronTrades.forEach((t) => {
      const dateStr = format(new Date(t.date || t.createdAt || Date.now()), 'MMM d');
      if (memberPnl[t.userId] !== undefined) {
        memberPnl[t.userId] = Number((memberPnl[t.userId] + (t.pnl || 0)).toFixed(decimals));
      }
      const pt: Record<string, any> = { name: dateStr };
      members.forEach((m) => {
        pt[m.displayName || m.userId.slice(0, 5)] = memberPnl[m.userId] ?? 0;
      });
      points.push(pt);
    });
    return points;
  }, [filteredTrades, members, decimals]);

  // Percentage Return Data
  const percentReturnData = useMemo(() => {
    return cumulativePnlData.map((pt) => {
      const res: Record<string, any> = { name: pt.name };
      members.forEach((m) => {
        const key = m.displayName || m.userId.slice(0, 5);
        const pnl = pt[key] || 0;
        res[key] = startingCapital > 0 ? Number(((pnl / startingCapital) * 100).toFixed(2)) : 0;
      });
      return res;
    });
  }, [cumulativePnlData, members, startingCapital]);

  // R-Multiple Progress & Participant Comparison data
  const rProgressData = useMemo(() => {
    if (filteredTrades.length === 0) return [];
    const chronTrades = [...filteredTrades].sort((a, b) => (a.date || 0) - (b.date || 0));
    const memberR: Record<string, number> = {};
    members.forEach((m) => { memberR[m.userId] = 0; });

    const points: Record<string, any>[] = [];
    chronTrades.forEach((t) => {
      const dateStr = format(new Date(t.date || t.createdAt || Date.now()), 'MMM d');
      if (memberR[t.userId] !== undefined) {
        memberR[t.userId] = Number((memberR[t.userId] + (t.rMultiple || 0)).toFixed(2));
      }
      const pt: Record<string, any> = { name: dateStr };
      members.forEach((m) => {
        pt[m.displayName || m.userId.slice(0, 5)] = memberR[m.userId] ?? 0;
      });
      points.push(pt);
    });
    return points;
  }, [filteredTrades, members]);

  // Drawdown data (% of Starting Capital accurately computed directly from filteredTrades)
  const drawdownData = useMemo(() => {
    if (filteredTrades.length === 0) return [];
    return members.map((m) => {
      const mTrades = filteredTrades
        .filter((t) => t.userId === m.userId)
        .sort((a, b) => (a.date || a.createdAt || 0) - (b.date || b.createdAt || 0));
      let running = 0;
      let peak = 0;
      let maxDd = 0;
      for (const t of mTrades) {
        const pnl = Number((t as any).realizedNetPnl ?? t.pnl ?? 0);
        running += pnl;
        if (running > peak) peak = running;
        const dd = peak - running;
        if (dd > maxDd) maxDd = dd;
      }
      const ddAmt = Number(maxDd.toFixed(2));
      const ddPct = startingCapital > 0 ? Number(((ddAmt / startingCapital) * 100).toFixed(2)) : 0;
      return {
        name: m.displayName || m.userId.slice(0, 6),
        drawdownPct: ddPct,
        drawdownAmount: ddAmt
      };
    });
  }, [filteredTrades, members, startingCapital]);

  // Daily Performance
  const dailyData = useMemo(() => {
    if (filteredTrades.length === 0) return [];
    const chronTrades = [...filteredTrades].sort((a, b) => (a.date || 0) - (b.date || 0));
    const dayMap: Record<string, number> = {};
    chronTrades.forEach((t) => {
      const d = format(new Date(t.date || t.createdAt || Date.now()), 'MMM d');
      dayMap[d] = (dayMap[d] || 0) + (t.rMultiple || 0);
    });
    return Object.entries(dayMap).map(([date, totalR]) => ({
      date,
      totalR: Number(totalR.toFixed(2))
    }));
  }, [filteredTrades]);

  // Weekly Performance
  const weeklyData = useMemo(() => {
    if (filteredTrades.length === 0) return [];
    const chronTrades = [...filteredTrades].sort((a, b) => (a.date || 0) - (b.date || 0));
    const weekMap: Record<string, number> = {};
    chronTrades.forEach((t) => {
      const d = `Week ${format(new Date(t.date || t.createdAt || Date.now()), 'w')}`;
      weekMap[d] = (weekMap[d] || 0) + (t.rMultiple || 0);
    });
    return Object.entries(weekMap).map(([week, totalR]) => ({
      week,
      totalR: Number(totalR.toFixed(2))
    }));
  }, [filteredTrades]);

  // Monthly Performance
  const monthlyData = useMemo(() => {
    if (filteredTrades.length === 0) return [];
    const chronTrades = [...filteredTrades].sort((a, b) => (a.date || 0) - (b.date || 0));
    const monthMap: Record<string, number> = {};
    chronTrades.forEach((t) => {
      const d = format(new Date(t.date || t.createdAt || Date.now()), 'MMM yyyy');
      monthMap[d] = (monthMap[d] || 0) + (t.rMultiple || 0);
    });
    return Object.entries(monthMap).map(([month, totalR]) => ({
      month,
      totalR: Number(totalR.toFixed(2))
    }));
  }, [filteredTrades]);

  // Trade Distribution (Wins vs Losses per member computed directly from filteredTrades)
  const tradeDistData = useMemo(() => {
    if (filteredTrades.length === 0) return [];
    return members.map((m) => {
      const mTrades = filteredTrades.filter((t) => t.userId === m.userId);
      const wins = mTrades.filter((t) => Number((t as any).realizedNetPnl ?? t.pnl ?? 0) > 0).length;
      const losses = mTrades.filter((t) => Number((t as any).realizedNetPnl ?? t.pnl ?? 0) < 0).length;
      return {
        name: m.displayName || m.userId.slice(0, 6),
        wins,
        losses,
        total: mTrades.length
      };
    });
  }, [filteredTrades, members]);

  const currentView = PERFORMANCE_SUB_VIEWS.find((v) => v.slug === selectedSlug) || PERFORMANCE_SUB_VIEWS[0];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: 10 Colored Vertical Navigation Cards */}
        <div className="lg:col-span-4 xl:col-span-4 space-y-2.5">
          <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 block">
              Performance Curves
            </span>
            <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
              10 Dedicated Curve Views
            </span>
          </div>

          <div className="space-y-2">
            {PERFORMANCE_SUB_VIEWS.map((sub) => (
              <CompetitionFeatureCard
                key={sub.slug}
                title={sub.label}
                description={sub.shortDesc}
                icon={sub.icon}
                tone={sub.tone}
                active={selectedSlug === sub.slug}
                onClick={() => handleSelectView(sub.slug)}
              />
            ))}
          </div>
        </div>

        {/* RIGHT COLUMN: Dedicated Chart Workspace */}
        <div className="lg:col-span-8 xl:col-span-8 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div className="flex items-center gap-3">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: `${currentView.color}20`,
                  color: currentView.color
                }}
              >
                <currentView.icon className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                  {currentView.label}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {currentView.shortDesc}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className="inline-flex rounded-xl p-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs">
                {(['ALL', '30D', '7D'] as const).map((range) => (
                  <button
                    key={range}
                    type="button"
                    onClick={() => setTimeRangeFilter(range)}
                    className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                      timeRangeFilter === range
                        ? 'bg-[var(--accent)] text-[var(--accent-foreground)] shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {range}
                  </button>
                ))}
              </div>
              <div className="px-3 py-1 rounded-full text-xs font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                Base: {formatCurrencyWithSymbol(startingCapital, currency, 0)}
              </div>
            </div>
          </div>

          <div className="h-72 sm:h-80 md:h-96 w-full pt-2">
            {filteredTrades.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-xs text-slate-400 text-center px-4 space-y-2 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                <BarChart3 className="w-8 h-8 text-slate-300 dark:text-slate-600" />
                <p className="font-bold text-sm text-slate-600 dark:text-slate-300">
                  No performance data available yet.
                </p>
                <p className="text-[11px] max-w-sm">
                  {currentView.label} plots automatically from real verified participant trades.
                </p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                {selectedSlug === 'equity' ? (
                  <LineChart data={equityCurveData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                    <XAxis dataKey="name" stroke="#888888" fontSize={10} tickLine={false} />
                    <YAxis stroke="#888888" fontSize={10} tickFormatter={(v) => formatCurrencyWithSymbol(Number(v), currency, 0)} tickLine={false} />
                    <Tooltip contentStyle={{ backgroundColor: 'rgba(15, 23, 42, 0.95)', borderRadius: '12px', color: '#fff', fontSize: '11px', border: 'none' }} />
                    <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                    {members.map((m, idx) => (
                      <Line
                        key={m.userId}
                        type="monotone"
                        dataKey={m.displayName || m.userId.slice(0, 5)}
                        stroke={memberColors[idx % memberColors.length]}
                        strokeWidth={2}
                        dot={false}
                      />
                    ))}
                  </LineChart>
                ) : selectedSlug === 'cumulative-pnl' ? (
                  <LineChart data={cumulativePnlData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                    <XAxis dataKey="name" stroke="#888888" fontSize={10} tickLine={false} />
                    <YAxis stroke="#888888" fontSize={10} tickFormatter={(v) => formatCurrencyWithSymbol(Number(v), currency, 0)} tickLine={false} />
                    <Tooltip contentStyle={{ backgroundColor: 'rgba(15, 23, 42, 0.95)', borderRadius: '12px', color: '#fff', fontSize: '11px', border: 'none' }} />
                    <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                    {members.map((m, idx) => (
                      <Line
                        key={m.userId}
                        type="monotone"
                        dataKey={m.displayName || m.userId.slice(0, 5)}
                        stroke={memberColors[idx % memberColors.length]}
                        strokeWidth={2}
                        dot={false}
                      />
                    ))}
                  </LineChart>
                ) : selectedSlug === 'percentage-return' ? (
                  <LineChart data={percentReturnData} margin={{ top: 10, right: 12, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                    <XAxis dataKey="name" stroke="#888888" fontSize={10} tickLine={false} />
                    <YAxis stroke="#888888" fontSize={10} unit="%" tickLine={false} />
                    <Tooltip contentStyle={{ backgroundColor: 'rgba(15, 23, 42, 0.95)', borderRadius: '12px', color: '#fff', fontSize: '11px', border: 'none' }} />
                    <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                    {members.map((m, idx) => (
                      <Line
                        key={m.userId}
                        type="monotone"
                        dataKey={m.displayName || m.userId.slice(0, 5)}
                        stroke={memberColors[idx % memberColors.length]}
                        strokeWidth={2}
                        dot={false}
                      />
                    ))}
                  </LineChart>
                ) : selectedSlug === 'r-multiple' || selectedSlug === 'participants' ? (
                  <LineChart data={rProgressData} margin={{ top: 10, right: 12, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                    <XAxis dataKey="name" stroke="#888888" fontSize={10} tickLine={false} />
                    <YAxis stroke="#888888" fontSize={10} unit="R" tickLine={false} />
                    <Tooltip contentStyle={{ backgroundColor: 'rgba(15, 23, 42, 0.95)', borderRadius: '12px', color: '#fff', fontSize: '11px', border: 'none' }} />
                    <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                    {members.map((m, idx) => (
                      <Line
                        key={m.userId}
                        type="monotone"
                        dataKey={m.displayName || m.userId.slice(0, 5)}
                        stroke={memberColors[idx % memberColors.length]}
                        strokeWidth={2}
                        dot={false}
                      />
                    ))}
                  </LineChart>
                ) : selectedSlug === 'drawdown' ? (
                  <BarChart data={drawdownData} margin={{ top: 10, right: 12, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                    <XAxis dataKey="name" stroke="#888888" fontSize={10} tickLine={false} />
                    <YAxis stroke="#888888" fontSize={10} unit="%" tickLine={false} />
                    <Tooltip
                      formatter={(val: any, _name: any, props: any) => [
                        `${val}% (${formatCurrencyWithSymbol(props?.payload?.drawdownAmount || 0, currency)})`,
                        'Max Drawdown'
                      ]}
                      contentStyle={{ backgroundColor: 'rgba(15, 23, 42, 0.95)', borderRadius: '12px', color: '#fff', fontSize: '11px', border: 'none' }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                    <Bar dataKey="drawdownPct" name="Drawdown (%)" fill="#ef4444" radius={[6, 6, 0, 0]} />
                  </BarChart>
                ) : selectedSlug === 'daily' ? (
                  <BarChart data={dailyData} margin={{ top: 10, right: 12, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                    <XAxis dataKey="date" stroke="#888888" fontSize={10} tickLine={false} />
                    <YAxis stroke="#888888" fontSize={10} unit="R" tickLine={false} />
                    <Tooltip contentStyle={{ backgroundColor: 'rgba(15, 23, 42, 0.95)', borderRadius: '12px', color: '#fff', fontSize: '11px', border: 'none' }} />
                    <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                    <Bar dataKey="totalR" name="Daily Net R" fill="#f97316" radius={[6, 6, 0, 0]}>
                      {dailyData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.totalR >= 0 ? '#22c55e' : '#ef4444'} />
                      ))}
                    </Bar>
                  </BarChart>
                ) : selectedSlug === 'weekly' ? (
                  <BarChart data={weeklyData} margin={{ top: 10, right: 12, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                    <XAxis dataKey="week" stroke="#888888" fontSize={10} tickLine={false} />
                    <YAxis stroke="#888888" fontSize={10} unit="R" tickLine={false} />
                    <Tooltip contentStyle={{ backgroundColor: 'rgba(15, 23, 42, 0.95)', borderRadius: '12px', color: '#fff', fontSize: '11px', border: 'none' }} />
                    <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                    <Bar dataKey="totalR" name="Weekly Net R" fill="#f59e0b" radius={[6, 6, 0, 0]}>
                      {weeklyData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.totalR >= 0 ? '#22c55e' : '#ef4444'} />
                      ))}
                    </Bar>
                  </BarChart>
                ) : selectedSlug === 'monthly' ? (
                  <BarChart data={monthlyData} margin={{ top: 10, right: 12, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                    <XAxis dataKey="month" stroke="#888888" fontSize={10} tickLine={false} />
                    <YAxis stroke="#888888" fontSize={10} unit="R" tickLine={false} />
                    <Tooltip contentStyle={{ backgroundColor: 'rgba(15, 23, 42, 0.95)', borderRadius: '12px', color: '#fff', fontSize: '11px', border: 'none' }} />
                    <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                    <Bar dataKey="totalR" name="Monthly Net R" fill="#ec4899" radius={[6, 6, 0, 0]}>
                      {monthlyData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.totalR >= 0 ? '#22c55e' : '#ef4444'} />
                      ))}
                    </Bar>
                  </BarChart>
                ) : (
                  <BarChart data={tradeDistData} margin={{ top: 10, right: 12, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                    <XAxis dataKey="name" stroke="#888888" fontSize={10} tickLine={false} />
                    <YAxis stroke="#888888" fontSize={10} tickLine={false} />
                    <Tooltip contentStyle={{ backgroundColor: 'rgba(15, 23, 42, 0.95)', borderRadius: '12px', color: '#fff', fontSize: '11px', border: 'none' }} />
                    <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                    <Bar dataKey="wins" name="Wins" fill="#22c55e" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="losses" name="Losses" fill="#ef4444" radius={[4, 4, 0, 0]} />
                  </BarChart>
                )}
              </ResponsiveContainer>
            )}
          </div>

          {/* Calculation Explanation Footer */}
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400">
            <Info className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" />
            <div>
              <strong className="text-slate-800 dark:text-slate-200">Calculation Basis:</strong>{' '}
              {currentView.formulaNote} Evaluated from competition starting capital ({formatCurrencyWithSymbol(startingCapital, currency)}).
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
