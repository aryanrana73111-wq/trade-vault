import React from 'react';
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';
import type { RadarAxisPoint } from '@/modules/competition/analytics';
import { formatCurrencyWithSymbol } from '@/lib/competitionRuleEngine';

export function formatDurationCompact(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0) {
    return 'Not Recorded';
  }
  const totalMins = Math.round(seconds / 60);
  if (totalMins < 1) return `${Math.round(seconds)}s`;
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hrs >= 24) {
    const days = Math.floor(hrs / 24);
    const remHrs = hrs % 24;
    return `${days}d ${remHrs}h`;
  }
  return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
}

export function ProfitFactorGauge({
  profitFactor,
  grossProfit,
  grossLoss,
}: {
  profitFactor: number | null;
  grossProfit: number;
  grossLoss: number;
}) {
  const total = grossProfit + grossLoss;
  const winFrac = total > 0 ? Math.min(1, Math.max(0, grossProfit / total)) : 0;
  const hasData = profitFactor !== null && Number.isFinite(profitFactor);

  // Semicircle path radius 56 from (14,70) to (126,70) -> length = pi * 56 = 175.93
  const arcLen = Math.PI * 56;
  const winDash = hasData ? arcLen * winFrac : 0;
  const lossDash = hasData ? arcLen * (1 - winFrac) : 0;

  return (
    <div className="flex flex-col items-center justify-center">
      <svg viewBox="0 0 140 82" className="w-40 h-24 overflow-visible" aria-label="Profit Factor Gauge">
        {/* Background track */}
        <path
          d="M 14 70 A 56 56 0 0 1 126 70"
          fill="none"
          stroke="currentColor"
          className="text-slate-200 dark:text-[#262A30]"
          strokeWidth="12"
          strokeLinecap="round"
        />
        {hasData && winFrac > 0 && (
          <path
            d="M 14 70 A 56 56 0 0 1 126 70"
            fill="none"
            stroke="#2FC8AE"
            strokeWidth="12"
            strokeLinecap="round"
            strokeDasharray={`${winDash} ${arcLen}`}
          />
        )}
        {hasData && winFrac < 1 && (
          <path
            d="M 14 70 A 56 56 0 0 1 126 70"
            fill="none"
            stroke="#F05252"
            strokeWidth="12"
            strokeLinecap="round"
            strokeDasharray={`${lossDash} ${arcLen}`}
            strokeDashoffset={-winDash}
          />
        )}
        <text
          x="70"
          y="63"
          textAnchor="middle"
          className="fill-slate-900 dark:fill-[#F5F6F8] font-bold text-xl"
          style={{ fontVariantNumeric: 'tabular-nums' }}
        >
          {hasData ? profitFactor!.toFixed(2) : 'N/A'}
        </text>
      </svg>
      <div className="flex items-center gap-4 text-[11px] text-slate-500 dark:text-[#9298A3] mt-0.5">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[#2FC8AE]" />
          Win
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[#F05252]" />
          Loss
        </span>
      </div>
      {!hasData && (
        <span className="text-[10px] text-slate-400 dark:text-[#77818D] mt-1">
          {grossProfit > 0 && grossLoss === 0 ? 'No losing trades yet' : 'Insufficient observations'}
        </span>
      )}
    </div>
  );
}

export function SemicircleWinLossGauge({
  wins,
  losses,
  breakeven,
  centerLabel,
  subLegendMode = 'days',
}: {
  wins: number;
  losses: number;
  breakeven: number;
  centerLabel?: string;
  subLegendMode?: 'days' | 'trades';
}) {
  const total = wins + losses + breakeven;
  const arcLen = Math.PI * 64;
  const winLen = total > 0 ? (wins / total) * arcLen : 0;
  const lossLen = total > 0 ? (losses / total) * arcLen : 0;
  const beLen = total > 0 ? (breakeven / total) * arcLen : 0;

  return (
    <div className="flex flex-col items-center justify-center">
      <svg viewBox="0 0 160 92" className="w-44 h-28 overflow-visible">
        <path
          d="M 16 78 A 64 64 0 0 1 144 78"
          fill="none"
          stroke="currentColor"
          className="text-slate-200 dark:text-[#23272E]"
          strokeWidth="14"
          strokeLinecap="round"
        />
        {total > 0 && winLen > 0 && (
          <path
            d="M 16 78 A 64 64 0 0 1 144 78"
            fill="none"
            stroke="#2FC8AE"
            strokeWidth="14"
            strokeDasharray={`${winLen} ${arcLen}`}
          />
        )}
        {total > 0 && lossLen > 0 && (
          <path
            d="M 16 78 A 64 64 0 0 1 144 78"
            fill="none"
            stroke="#F05252"
            strokeWidth="14"
            strokeDasharray={`${lossLen} ${arcLen}`}
            strokeDashoffset={-winLen}
          />
        )}
        {total > 0 && beLen > 0 && (
          <path
            d="M 16 78 A 64 64 0 0 1 144 78"
            fill="none"
            stroke="#4596F5"
            strokeWidth="14"
            strokeDasharray={`${beLen} ${arcLen}`}
            strokeDashoffset={-(winLen + lossLen)}
          />
        )}
        {centerLabel && (
          <text
            x="80"
            y="72"
            textAnchor="middle"
            className="fill-slate-900 dark:fill-[#F5F6F8] font-bold text-lg"
            style={{ fontVariantNumeric: 'tabular-nums' }}
          >
            {centerLabel}
          </text>
        )}
      </svg>
      <div className="flex flex-wrap items-center justify-center gap-3 text-[11px] text-slate-600 dark:text-[#9298A3]">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[#2FC8AE]" />
          Wins <strong className="text-slate-900 dark:text-white analytics-number">{wins}</strong>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[#F05252]" />
          {subLegendMode === 'days' ? 'Loss' : 'Losses'}{' '}
          <strong className="text-slate-900 dark:text-white analytics-number">{losses}</strong>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[#4596F5]" />
          Breakeven{' '}
          <strong className="text-slate-900 dark:text-white analytics-number">{breakeven}</strong>
        </span>
      </div>
    </div>
  );
}

export function LinearRRGauge({
  value,
  target = 2,
}: {
  value: number | null;
  target?: number;
}) {
  const clamped = value !== null && Number.isFinite(value) ? Math.max(0, Math.min(5, value)) : 0;
  const pct = (clamped / 5) * 100;
  const targetPct = (Math.max(0, Math.min(5, target)) / 5) * 100;
  const isNegative = value !== null && value < 0;

  return (
    <div className="w-full space-y-2.5 pt-2">
      <div className="flex justify-between text-[10px] font-mono text-slate-400 dark:text-[#77818D]">
        <span>0</span>
        <span>1</span>
        <span>2</span>
        <span>3</span>
        <span>4</span>
        <span>5+</span>
      </div>
      <div className="relative h-1.5 w-full rounded-full bg-slate-200 dark:bg-[#262A30]">
        {value !== null && value > 0 && (
          <div
            className="absolute inset-y-0 left-0 rounded-full bg-[#2FC8AE]"
            style={{ width: `${pct}%` }}
          />
        )}
        {/* Target tick */}
        <div
          className="absolute -top-1 w-0.5 h-3.5 bg-slate-400 dark:bg-[#9298A3]"
          style={{ left: `${targetPct}%` }}
        />
        {/* Current dot */}
        {value !== null && (
          <div
            className={`absolute -top-1.5 w-3 h-3 rounded-full border-2 border-white dark:border-[#17191D] -translate-x-1/2 ${
              isNegative ? 'bg-[#F05252]' : 'bg-[#2FC8AE]'
            }`}
            style={{ left: `${pct}%` }}
          />
        )}
      </div>
      <div className="flex items-center justify-center gap-3 text-[10px] text-slate-500 dark:text-[#9298A3]">
        <span className="inline-flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-slate-400 dark:bg-[#9298A3]" />
          Target: {target}
        </span>
        <span className="inline-flex items-center gap-1">
          <span className={`w-1.5 h-1.5 rounded-full ${isNegative ? 'bg-[#F05252]' : 'bg-[#2FC8AE]'}`} />
          Current: {value !== null ? value.toFixed(2) : 'N/A'}
        </span>
      </div>
    </div>
  );
}

export function AnalyticsRadarPanel({
  title,
  axes,
  accentColor,
  currency,
  showStatsToggle = true,
  insufficientData,
  emptyMessage,
  footerRows,
}: {
  title: string;
  axes: RadarAxisPoint[];
  accentColor: string;
  currency: string;
  showStatsToggle?: boolean;
  insufficientData?: boolean;
  emptyMessage: string;
  footerRows: { label: string; value: string; tone?: 'win' | 'loss' | 'neutral' }[];
}) {
  const [viewMode, setViewMode] = React.useState<'stats' | 'none'>('stats');

  return (
    <div className="trade-overview-panel trade-overview-panel--striped flex flex-col justify-between space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-[#9298A3]">
          {title}
        </h4>
        {showStatsToggle && (
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-[#262A30] p-0.5 bg-slate-100 dark:bg-[#0F1115]">
            <button
              type="button"
              onClick={() => setViewMode('stats')}
              className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-colors cursor-pointer ${
                viewMode === 'stats'
                  ? 'bg-white dark:bg-[#262A30] text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-500 dark:text-[#77818D]'
              }`}
            >
              Stats
            </button>
            <button
              type="button"
              onClick={() => setViewMode('none')}
              className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-colors cursor-pointer ${
                viewMode === 'none'
                  ? 'bg-white dark:bg-[#262A30] text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-500 dark:text-[#77818D]'
              }`}
            >
              None
            </button>
          </div>
        )}
      </div>

      <div className="h-52 w-full">
        {insufficientData || axes.length === 0 ? (
          <div className="h-full flex items-center justify-center text-center px-4 text-xs text-slate-400 dark:text-[#77818D]">
            {emptyMessage}
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <RadarChart data={axes} outerRadius="68%">
              <PolarGrid stroke="#334155" strokeOpacity={0.35} />
              <PolarAngleAxis
                dataKey="axis"
                tick={{ fontSize: 11, fill: '#9298A3', fontWeight: 600 }}
              />
              <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#111317',
                  borderColor: '#262A30',
                  borderRadius: '10px',
                  fontSize: '12px',
                  color: '#F5F6F8',
                }}
                formatter={(_val: any, _name: any, item: any) => {
                  const p = item?.payload as RadarAxisPoint | undefined;
                  if (!p) return ['—', title];
                  return [
                    `${formatCurrencyWithSymbol(p.netPnl, currency)} (${p.trades} trades${
                      p.winRate !== null ? `, ${p.winRate.toFixed(0)}% WR` : ''
                    })`,
                    p.axis,
                  ];
                }}
              />
              <Radar
                name={title}
                dataKey="score"
                stroke={accentColor}
                strokeWidth={2}
                fill={accentColor}
                fillOpacity={0.22}
              />
            </RadarChart>
          </ResponsiveContainer>
        )}
      </div>

      {viewMode === 'stats' && (
        <div className="pt-2 border-t border-slate-200/80 dark:border-[#262A30] space-y-1.5">
          {footerRows.map((row) => (
            <div key={row.label} className="flex items-center justify-between text-xs gap-2">
              <span className="text-slate-500 dark:text-[#9298A3] truncate">{row.label}</span>
              <span
                className={`analytics-number truncate ${
                  row.tone === 'win'
                    ? 'pnl-value--win'
                    : row.tone === 'loss'
                    ? 'pnl-value--loss'
                    : 'text-slate-900 dark:text-[#F5F6F8]'
                }`}
              >
                {row.value}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
