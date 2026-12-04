import React, { useMemo, useState } from 'react';
import { PremiumCard } from '@/components/ui/PremiumCard';
import { Button } from '@/components/ui/Button';
import {
  calculateBestWorstPeriods,
  calculatePnLStatistics,
  calculateWeekdayPerformance,
  calculateSessionProfit,
  calculatePairPerformance,
  calculateDailyCumulativePnL,
} from '@/lib/advancedTradeAnalytics';
import { formatCurrencyWithSymbol } from '@/lib/competitionRuleEngine';
import {
  Trophy, TrendingUp, TrendingDown, Award, ShieldAlert, DollarSign,
  Activity, Calendar as CalendarIcon, Clock, Layers, BarChart2, CheckCircle2, XCircle
} from 'lucide-react';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, AreaChart, Area, Cell
} from 'recharts';

interface AdvancedDashboardAnalyticsProps {
  trades: any[];
  currency?: string;
  startingCapital?: number;
}

export function AdvancedDashboardAnalytics({
  trades,
  currency = 'USD',
  startingCapital = 10000,
}: AdvancedDashboardAnalyticsProps) {
  const [calendarMonth, setCalendarMonth] = useState(() => new Date());
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<string | null>(null);

  const bestWorst = useMemo(() => calculateBestWorstPeriods(trades), [trades]);
  const stats = useMemo(() => calculatePnLStatistics(trades), [trades]);
  const weekdayPerf = useMemo(() => calculateWeekdayPerformance(trades), [trades]);
  const sessionPerf = useMemo(() => calculateSessionProfit(trades), [trades]);
  const pairPerf = useMemo(() => calculatePairPerformance(trades), [trades]);
  const cumPnl = useMemo(() => calculateDailyCumulativePnL(trades), [trades]);

  const { bestMonth, worstMonth, bestWeek, worstWeek } = bestWorst;

  return (
    <div className="space-y-6">
      {/* SECTION 1: BEST & WORST MONTHS / WEEKS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Best Month */}
        <PremiumCard tone="gold" striped={true} glow={true} className="p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-amber-300 font-bold uppercase tracking-wider">
            <span>Best Month</span>
            <Trophy className="w-4 h-4 text-amber-400" />
          </div>
          <div>
            <div className="text-sm font-bold text-white truncate">
              {bestMonth ? bestMonth.label : 'No Data'}
            </div>
            <div className="text-lg sm:text-xl font-mono font-black text-emerald-400 mt-1">
              {bestMonth ? formatCurrencyWithSymbol(bestMonth.netPnl, currency) : '$0.00'}
            </div>
          </div>
          <div className="text-[11px] text-slate-300 flex items-center justify-between pt-1 border-t border-white/10">
            <span>{bestMonth ? `${bestMonth.trades} trades` : '0 trades'}</span>
            <span>{bestMonth && bestMonth.trades > 0 ? `${((bestMonth.wins / bestMonth.trades) * 100).toFixed(0)}% Win Rate` : '-'}</span>
          </div>
        </PremiumCard>

        {/* Worst Month */}
        <PremiumCard tone="red" striped={true} glow={true} className="p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-rose-300 font-bold uppercase tracking-wider">
            <span>Worst Month</span>
            <TrendingDown className="w-4 h-4 text-rose-400" />
          </div>
          <div>
            <div className="text-sm font-bold text-white truncate">
              {worstMonth ? worstMonth.label : 'No Data'}
            </div>
            <div className="text-lg sm:text-xl font-mono font-black text-rose-400 mt-1">
              {worstMonth ? formatCurrencyWithSymbol(worstMonth.netPnl, currency) : '$0.00'}
            </div>
          </div>
          <div className="text-[11px] text-slate-300 flex items-center justify-between pt-1 border-t border-white/10">
            <span>{worstMonth ? `${worstMonth.trades} trades` : '0 trades'}</span>
            <span>{worstMonth && worstMonth.trades > 0 ? `${((worstMonth.wins / worstMonth.trades) * 100).toFixed(0)}% Win Rate` : '-'}</span>
          </div>
        </PremiumCard>

        {/* Best Week */}
        <PremiumCard tone="green" striped={true} glow={true} className="p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-emerald-300 font-bold uppercase tracking-wider">
            <span>Best Week</span>
            <TrendingUp className="w-4 h-4 text-emerald-400" />
          </div>
          <div>
            <div className="text-xs font-bold text-white truncate">
              {bestWeek ? bestWeek.label : 'No Data'}
            </div>
            <div className="text-lg sm:text-xl font-mono font-black text-emerald-400 mt-1">
              {bestWeek ? formatCurrencyWithSymbol(bestWeek.netPnl, currency) : '$0.00'}
            </div>
          </div>
          <div className="text-[11px] text-slate-300 flex items-center justify-between pt-1 border-t border-white/10">
            <span>{bestWeek ? `${bestWeek.trades} trades` : '0 trades'}</span>
            <span>{bestWeek && bestWeek.trades > 0 ? `${((bestWeek.wins / bestWeek.trades) * 100).toFixed(0)}% Win Rate` : '-'}</span>
          </div>
        </PremiumCard>

        {/* Worst Week */}
        <PremiumCard tone="orange" striped={true} glow={true} className="p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-orange-300 font-bold uppercase tracking-wider">
            <span>Worst Week</span>
            <ShieldAlert className="w-4 h-4 text-orange-400" />
          </div>
          <div>
            <div className="text-xs font-bold text-white truncate">
              {worstWeek ? worstWeek.label : 'No Data'}
            </div>
            <div className="text-lg sm:text-xl font-mono font-black text-rose-400 mt-1">
              {worstWeek ? formatCurrencyWithSymbol(worstWeek.netPnl, currency) : '$0.00'}
            </div>
          </div>
          <div className="text-[11px] text-slate-300 flex items-center justify-between pt-1 border-t border-white/10">
            <span>{worstWeek ? `${worstWeek.trades} trades` : '0 trades'}</span>
            <span>{worstWeek && worstWeek.trades > 0 ? `${((worstWeek.wins / worstWeek.trades) * 100).toFixed(0)}% Win Rate` : '-'}</span>
          </div>
        </PremiumCard>
      </div>

      {/* SECTION 2: TRADING ACTIVITY, STREAKS & P&L STATISTICS */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Trading Activity Panel */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Activity className="w-4 h-4 text-[var(--accent)]" />
              Trading Activity
            </h3>
            <span className="text-xs font-mono font-semibold text-slate-400">
              {stats.tradingDays} Trading Days
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60">
              <span className="text-slate-400 block text-[10px] uppercase font-bold">Total Trades</span>
              <span className="text-base font-bold font-mono text-slate-900 dark:text-white mt-0.5 block">{stats.totalTrades}</span>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60">
              <span className="text-slate-400 block text-[10px] uppercase font-bold">Winning Trades</span>
              <span className="text-base font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-0.5 block">{stats.winningTrades}</span>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60">
              <span className="text-slate-400 block text-[10px] uppercase font-bold">Losing Trades</span>
              <span className="text-base font-bold font-mono text-rose-600 dark:text-rose-400 mt-0.5 block">{stats.losingTrades}</span>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60">
              <span className="text-slate-400 block text-[10px] uppercase font-bold">Avg Trades / Day</span>
              <span className="text-base font-bold font-mono text-slate-900 dark:text-white mt-0.5 block">{stats.avgTradesPerDay.toFixed(1)}</span>
            </div>
          </div>
        </div>

        {/* Streaks & Patterns */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Award className="w-4 h-4 text-amber-500" />
              Streaks & Patterns
            </h3>
            <span className="text-xs font-mono font-semibold text-emerald-500">
              {stats.currentWinStreak} Win Streak
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60">
              <span className="text-slate-400 block text-[10px] uppercase font-bold">Max Win Streak</span>
              <span className="text-base font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-0.5 block">{stats.maxWinStreak}</span>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60">
              <span className="text-slate-400 block text-[10px] uppercase font-bold">Max Loss Streak</span>
              <span className="text-base font-bold font-mono text-rose-600 dark:text-rose-400 mt-0.5 block">{stats.maxLossStreak}</span>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60">
              <span className="text-slate-400 block text-[10px] uppercase font-bold">Max Profit Days</span>
              <span className="text-base font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-0.5 block">{stats.maxProfitDayStreak}</span>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60">
              <span className="text-slate-400 block text-[10px] uppercase font-bold">Profitable Days</span>
              <span className="text-base font-bold font-mono text-slate-900 dark:text-white mt-0.5 block">{stats.profitableDaysCount} / {stats.totalTradingDays}</span>
            </div>
          </div>
        </div>

        {/* P&L Statistics & Costs */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-emerald-500" />
              P&L Statistics & Costs
            </h3>
            <span className="text-xs font-mono font-semibold text-slate-400">
              Net: {formatCurrencyWithSymbol(stats.netPnl, currency)}
            </span>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-500">Average Daily P&L</span>
              <span className="font-mono font-bold text-slate-900 dark:text-white">{formatCurrencyWithSymbol(stats.avgDailyPnl, currency)}</span>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-500">Average Winning Trade</span>
              <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">{formatCurrencyWithSymbol(stats.averageWin || 0, currency)}</span>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-500">Average Losing Trade</span>
              <span className="font-mono font-bold text-rose-600 dark:text-rose-400">{formatCurrencyWithSymbol(stats.averageLoss || 0, currency)}</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-slate-500">Total Trading Costs</span>
              <span className="font-mono font-bold text-amber-600 dark:text-amber-400">{formatCurrencyWithSymbol(stats.totalTradingCosts, currency)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* SECTION 3: WEEKDAY PERFORMANCE & SESSION PROFIT */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Weekday Performance */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Weekday Performance</h3>
              <p className="text-xs text-slate-500">Best: <span className="text-emerald-500 font-semibold">{weekdayPerf.bestDay?.name}</span> • Worst: <span className="text-rose-500 font-semibold">{weekdayPerf.worstDay?.name}</span></p>
            </div>
            <span className="text-xs font-mono px-2 py-1 rounded bg-[var(--accent-soft)] text-[var(--accent)] font-semibold">
              Mon – Sun Analysis
            </span>
          </div>

          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weekdayPerf.results}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                <XAxis dataKey="short" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                <YAxis tick={{ fontSize: 11 }} stroke="#94a3b8" />
                <Tooltip
                  formatter={(val: any) => [formatCurrencyWithSymbol(Number(val) || 0, currency), 'Net P&L']}
                  contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px', color: '#fff', fontSize: '12px' }}
                />
                <Bar dataKey="netPnl" radius={[6, 6, 0, 0]}>
                  {weekdayPerf.results.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.netPnl >= 0 ? '#10b981' : '#f43f5e'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Session Profit Analysis */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Session Profit Analysis</h3>
              <p className="text-xs text-slate-500">Best Session: <span className="text-emerald-500 font-semibold">{sessionPerf.bestSession?.name}</span></p>
            </div>
            <Clock className="w-4 h-4 text-slate-400" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            {sessionPerf.list.map((sess) => (
              <div key={sess.name} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 space-y-1">
                <div className="flex justify-between items-center text-xs">
                  <span className="font-bold text-slate-800 dark:text-slate-200">{sess.name}</span>
                  <span className="text-[10px] text-slate-400">{sess.trades} trades</span>
                </div>
                <div className="font-mono font-bold text-sm text-slate-900 dark:text-white">
                  {formatCurrencyWithSymbol(sess.netPnl, currency)}
                </div>
                <div className="text-[11px] text-slate-500 flex justify-between pt-1 border-t border-slate-200/50 dark:border-slate-700/50">
                  <span>Win Rate</span>
                  <span className="font-semibold text-slate-700 dark:text-slate-300">{sess.winRate.toFixed(0)}%</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* SECTION 4: DAILY NET CUMULATIVE P&L CHART */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Daily Net Cumulative P&L</h3>
            <p className="text-xs text-slate-500">
              Peak: <span className="text-emerald-500 font-mono font-semibold">{formatCurrencyWithSymbol(cumPnl.peak, currency)}</span> • Trough: <span className="text-rose-500 font-mono font-semibold">{formatCurrencyWithSymbol(cumPnl.trough, currency)}</span>
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs font-mono">
            <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold">
              Best Day: {cumPnl.bestDay ? formatCurrencyWithSymbol(cumPnl.bestDay.pnl, currency) : '$0'}
            </span>
          </div>
        </div>

        <div className="h-64 w-full">
          {cumPnl.chartData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={cumPnl.chartData}>
                <defs>
                  <linearGradient id="cumPnlGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                <YAxis tick={{ fontSize: 11 }} stroke="#94a3b8" />
                <Tooltip
                  formatter={(val: any) => [formatCurrencyWithSymbol(Number(val) || 0, currency), 'Cumulative P&L']}
                  contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px', color: '#fff', fontSize: '12px' }}
                />
                <Area type="monotone" dataKey="cumulativePnl" stroke="#3b82f6" strokeWidth={2.5} fillOpacity={1} fill="url(#cumPnlGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex items-center justify-center text-xs text-slate-400 italic">
              Not enough data for cumulative P&L curve.
            </div>
          )}
        </div>
      </div>

      {/* SECTION 5: PAIRS & INSTRUMENTS PERFORMANCE */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Pairs & Instruments Performance</h3>
            <p className="text-xs text-slate-500">Realized P&L broken down by market symbol</p>
          </div>
          <Layers className="w-4 h-4 text-slate-400" />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-400 uppercase font-semibold">
                <th className="pb-3 pr-4">Symbol</th>
                <th className="pb-3 pr-4 text-right">Trades</th>
                <th className="pb-3 pr-4 text-right">Win Rate</th>
                <th className="pb-3 pr-4 text-right">Avg R</th>
                <th className="pb-3 pr-4 text-right">Best Trade</th>
                <th className="pb-3 text-right">Net P&L</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {pairPerf.pairs.map((p) => (
                <tr key={p.symbol} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-3 pr-4 font-bold text-slate-900 dark:text-slate-100">{p.symbol}</td>
                  <td className="py-3 pr-4 text-right font-mono">{p.trades}</td>
                  <td className="py-3 pr-4 text-right font-mono">{p.winRate.toFixed(1)}%</td>
                  <td className="py-3 pr-4 text-right font-mono">{p.avgR.toFixed(2)}R</td>
                  <td className="py-3 pr-4 text-right font-mono text-emerald-600 dark:text-emerald-400">{formatCurrencyWithSymbol(p.bestTrade, currency)}</td>
                  <td className={`py-3 text-right font-mono font-bold ${p.netPnl >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                    {formatCurrencyWithSymbol(p.netPnl, currency)}
                  </td>
                </tr>
              ))}
              {pairPerf.pairs.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-400 italic">
                    Not enough data for instrument breakdown.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
