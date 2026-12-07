import React, { useMemo } from 'react';
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowDownRight, ArrowUpRight, Plus, TrendingUp } from 'lucide-react';
import { PortfolioAnalyticsComputed } from '@/lib/investmentCalculators';
import { formatCurrencyWhole, formatRelativeAge } from '@/lib/investmentFormat';
import {
  PortfolioHistoryPoint,
  PortfolioHistoryRange,
} from '@/lib/investmentPortfolioHistory';

interface PortfolioValueCardProps {
  portfolioName: string;
  currency: 'INR' | 'USD';
  demoMode: boolean;
  portfolioAnalytics: PortfolioAnalyticsComputed;
  hasTransactions: boolean;
  historyPoints: PortfolioHistoryPoint[];
  loadingHistory: boolean;
  range: PortfolioHistoryRange;
  onSelectRange: (r: PortfolioHistoryRange) => void;
  lastUpdatedAt: number | null;
  onAddFirstInvestment: () => void;
}

const RANGES: PortfolioHistoryRange[] = ['1D', '1W', '1M', '3M', '6M', '1Y', 'ALL'];

export const PortfolioValueCard: React.FC<PortfolioValueCardProps> = ({
  portfolioName,
  currency,
  demoMode,
  portfolioAnalytics,
  hasTransactions,
  historyPoints,
  loadingHistory,
  range,
  onSelectRange,
  lastUpdatedAt,
  onAddFirstInvestment,
}) => {
  const hasPositions = portfolioAnalytics.holdings.length > 0;
  const totalValue = portfolioAnalytics.totalCurrentValue;
  const totalInvested = portfolioAnalytics.totalInvestedCost;
  const totalPnl = portfolioAnalytics.totalUnrealizedPnl;
  const totalPnlPct = portfolioAnalytics.totalUnrealizedPnlPct;
  const isGain = totalPnl >= 0;

  // Determine directional period change if chart history has >=2 points
  const rangeDelta = useMemo(() => {
    if (historyPoints.length < 2) return null;
    const first = historyPoints[0].value;
    const last = historyPoints[historyPoints.length - 1].value;
    const diff = last - first;
    const pct = first > 0 ? (diff / first) * 100 : 0;
    return { diff, pct };
  }, [historyPoints]);

  const strokeColor = !hasPositions
    ? 'var(--accent)'
    : isGain
      ? '#10b981'
      : '#f43f5e';

  return (
    <section className="investment-glass-card relative overflow-hidden p-5 sm:p-6 space-y-5">
      {/* Subtle Dynamic Accent Ambient Top Glow matching Global Theme */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-44"
        style={{
          background:
            'radial-gradient(ellipse 90% 95% at 50% -18%, color-mix(in srgb, var(--accent) 22%, transparent), color-mix(in srgb, var(--accent) 6%, transparent) 58%, transparent 82%)',
        }}
      />

      <div className="relative z-10 flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-medium text-[var(--inv-text-secondary)]">
            <span>Portfolio Value</span>
            <span aria-hidden="true">·</span>
            <span className="font-semibold text-[var(--inv-text)] truncate">{portfolioName}</span>
            {demoMode && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-[10px] font-bold uppercase text-amber-600 dark:text-amber-400">
                  Demo Preview
                </span>
              </>
            )}
          </div>

          <div className="metric-value text-3xl sm:text-4xl font-extrabold tracking-tight text-[var(--inv-text)]">
            {formatCurrencyWhole(totalValue, currency)}
          </div>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono tabular-nums">
            {hasPositions ? (
              <>
                <span
                  className={`inline-flex items-center gap-0.5 font-bold ${
                    isGain ? 'text-[var(--inv-gain)]' : 'text-[var(--inv-loss)]'
                  }`}
                >
                  {isGain ? (
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  ) : (
                    <ArrowDownRight className="w-3.5 h-3.5" />
                  )}
                  {isGain ? '+' : ''}
                  {formatCurrencyWhole(totalPnl, currency)} ({isGain ? '+' : ''}
                  {totalPnlPct.toFixed(2)}%)
                </span>
                <span aria-hidden="true" className="text-[var(--inv-text-muted)]">·</span>
                <span className="text-[var(--inv-text-secondary)]">
                  Invested {formatCurrencyWhole(totalInvested, currency)}
                </span>
              </>
            ) : (
              <span className="font-sans text-[var(--inv-text-secondary)]">
                Invested {formatCurrencyWhole(0, currency)} · Add holdings to track live returns
              </span>
            )}
            {lastUpdatedAt && (
              <>
                <span aria-hidden="true" className="text-[var(--inv-text-muted)]">·</span>
                <span className="text-[11px] text-[var(--inv-text-muted)]">
                  Updated {formatRelativeAge(lastUpdatedAt)}
                </span>
              </>
            )}
          </div>
        </div>

        {rangeDelta && hasPositions && (
          <div className="text-right font-mono tabular-nums">
            <div className="text-[10px] uppercase tracking-wider text-[var(--inv-text-muted)]">
              {range} Change
            </div>
            <div
              className={`text-xs font-bold ${
                rangeDelta.diff >= 0 ? 'text-[var(--inv-gain)]' : 'text-[var(--inv-loss)]'
              }`}
            >
              {rangeDelta.diff >= 0 ? '+' : ''}
              {rangeDelta.pct.toFixed(2)}%
            </div>
          </div>
        )}
      </div>

      {/* Portfolio History Chart or Honest Empty State */}
      <div className="relative z-10">
        {!hasTransactions ? (
          <div className="rounded-2xl border border-dashed border-[var(--inv-border)] bg-[var(--inv-elevated)]/65 px-4 py-8 text-center space-y-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center mx-auto">
              <TrendingUp className="w-5 h-5" />
            </div>
            <p className="text-xs sm:text-sm text-[var(--inv-text-secondary)] max-w-md mx-auto">
              Your portfolio history will appear here after you add your first investment.
            </p>
            <button
              type="button"
              onClick={onAddFirstInvestment}
              className="inv-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add First Investment
            </button>
          </div>
        ) : loadingHistory && historyPoints.length === 0 ? (
          <div className="h-[175px] rounded-2xl border border-[var(--inv-border-subtle)] bg-[var(--inv-elevated)]/50 flex items-center justify-center text-xs text-[var(--inv-text-muted)]">
            Reconstructing portfolio performance from verified historical closes...
          </div>
        ) : historyPoints.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--inv-border)] bg-[var(--inv-elevated)]/65 px-4 py-7 text-center text-xs text-[var(--inv-text-secondary)]">
            Historical price bars for your current positions are loading or unavailable for this timeframe.
          </div>
        ) : (
          <div className="h-[180px] sm:h-[205px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={historyPoints} margin={{ top: 8, right: 6, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="tvWalletPortfolioGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={strokeColor} stopOpacity={0.28} />
                    <stop offset="100%" stopColor={strokeColor} stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <XAxis
                  dataKey="label"
                  tick={{ fill: 'var(--chart-axis)', fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={24}
                />
                <YAxis
                  domain={['auto', 'auto']}
                  tick={{ fill: 'var(--chart-axis)', fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  width={48}
                  tickFormatter={(v) =>
                    v >= 100000
                      ? `${currency === 'INR' ? '₹' : '$'}${(v / 1000).toFixed(0)}k`
                      : v >= 1000
                        ? `${currency === 'INR' ? '₹' : '$'}${(v / 1000).toFixed(1)}k`
                        : `${currency === 'INR' ? '₹' : '$'}${Math.round(v)}`
                  }
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const pt = payload[0].payload as PortfolioHistoryPoint;
                    const up = pt.pnl >= 0;
                    return (
                      <div className="rounded-xl border border-[var(--chart-tooltip-border)] bg-[var(--chart-tooltip-bg)] px-3 py-2 shadow-lg text-xs space-y-0.5">
                        <div className="font-mono text-[10px] text-[var(--inv-text-muted)]">
                          {pt.date}
                        </div>
                        <div className="font-mono font-extrabold text-sm text-[var(--chart-tooltip-text)]">
                          {formatCurrencyWhole(pt.value, currency)}
                        </div>
                        <div className="font-mono text-[11px] text-[var(--inv-text-secondary)]">
                          Invested {formatCurrencyWhole(pt.invested, currency)}
                        </div>
                        <div
                          className={`font-mono text-[11px] font-bold ${
                            up ? 'text-emerald-500' : 'text-rose-500'
                          }`}
                        >
                          {up ? '+' : ''}
                          {formatCurrencyWhole(pt.pnl, currency)} ({up ? '+' : ''}
                          {pt.pnlPct.toFixed(2)}%)
                        </div>
                      </div>
                    );
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="value"
                  stroke={strokeColor}
                  strokeWidth={2.2}
                  fill="url(#tvWalletPortfolioGrad)"
                  dot={false}
                  activeDot={{ r: 4, strokeWidth: 0, fill: strokeColor }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* Timeframe Selector (Active uses TradeVault Global --accent) */}
        <div className="mt-3 flex items-center justify-between gap-1 rounded-2xl bg-[var(--inv-elevated)] border border-[var(--inv-border-subtle)] p-1 overflow-x-auto no-scrollbar">
          {RANGES.map((tf) => {
            const active = range === tf;
            return (
              <button
                key={tf}
                type="button"
                onClick={() => onSelectRange(tf)}
                className={`flex-1 min-w-[38px] min-h-[34px] rounded-xl text-[11px] font-mono font-bold transition-all cursor-pointer ${
                  active
                    ? 'bg-[var(--accent)] text-[var(--accent-foreground)] shadow-xs'
                    : 'text-[var(--inv-text-secondary)] hover:text-[var(--inv-text)]'
                }`}
              >
                {tf}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
};
