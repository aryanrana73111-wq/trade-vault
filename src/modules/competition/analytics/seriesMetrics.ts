import {
  getReportingDateKey,
  getWeekdayFromDateKey,
  normalizeSessionName,
} from './normalizer';
import type {
  CompetitionAnalyticsTrade,
  CumulativePnlPoint,
  CumulativePnlSeriesResult,
  EquityDrawdownCurveResult,
  EquityDrawdownPoint,
  NetDailyPnlBar,
  NetDailyPnlResult,
  SessionBreakdownItem,
  SessionBreakdownResult,
  WeekdayDistributionItem,
  WeekdayDistributionResult,
} from './types';

function formatShortDateLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
  }).format(new Date(Date.UTC(y, m - 1, d, 12, 0, 0)));
}

export function buildCumulativePnlSeries(
  closedTrades: CompetitionAnalyticsTrade[],
  timeZone: string,
  rangeSlice: 'all' | '1y' | '1m' | '1w' | '1d' = 'all',
  nowMs: number = Date.now()
): CumulativePnlSeriesResult {
  const sorted = [...closedTrades].sort(
    (a, b) => (a.closedAt ?? a.executedAt ?? 0) - (b.closedAt ?? b.executedAt ?? 0)
  );

  let sliceCutoffMs: number | null = null;
  if (rangeSlice === '1y') sliceCutoffMs = nowMs - 365 * 86_400_000;
  else if (rangeSlice === '1m') sliceCutoffMs = nowMs - 30 * 86_400_000;
  else if (rangeSlice === '1w') sliceCutoffMs = nowMs - 7 * 86_400_000;
  else if (rangeSlice === '1d') sliceCutoffMs = nowMs - 86_400_000;

  const filtered =
    sliceCutoffMs === null
      ? sorted
      : sorted.filter((t) => (t.closedAt ?? t.executedAt ?? 0) >= sliceCutoffMs!);

  const dailyMap: Record<string, { date: string; pnl: number; trades: number }> = {};
  for (const t of filtered) {
    const ts = t.closedAt ?? t.executedAt;
    if (ts === null) continue;
    const k = getReportingDateKey(ts, timeZone);
    if (!k) continue;
    if (!dailyMap[k]) dailyMap[k] = { date: k, pnl: 0, trades: 0 };
    dailyMap[k].pnl += t.realizedNetPnl ?? 0;
    dailyMap[k].trades += 1;
  }

  const days = Object.values(dailyMap).sort((a, b) => a.date.localeCompare(b.date));
  let running = 0;
  let peak: number | null = null;
  let trough: number | null = null;
  let bestDay: { date: string; pnl: number } | null = null;
  let worstDay: { date: string; pnl: number } | null = null;

  const points: CumulativePnlPoint[] = days.map((d) => {
    running += d.pnl;
    peak = peak === null ? running : Math.max(peak, running);
    trough = trough === null ? running : Math.min(trough, running);
    if (!bestDay || d.pnl > bestDay.pnl) bestDay = { date: d.date, pnl: d.pnl };
    if (!worstDay || d.pnl < worstDay.pnl) worstDay = { date: d.date, pnl: d.pnl };

    return {
      date: d.date,
      dailyPnl: d.pnl,
      cumulativePnl: running,
      trades: d.trades,
    };
  });

  const firstCum = points.length > 0 ? points[0].cumulativePnl : 0;
  const lastCum = points.length > 0 ? points[points.length - 1].cumulativePnl : 0;
  const periodChange = points.length > 0 ? lastCum - (firstCum - points[0].dailyPnl) : 0;

  return {
    points,
    current: lastCum,
    periodChange,
    peak,
    trough,
    bestDay,
    worstDay,
  };
}

export function buildNetDailyPnlBars(
  closedTrades: CompetitionAnalyticsTrade[],
  timeZone: string
): NetDailyPnlResult {
  const dailyMap: Record<string, { date: string; netPnl: number; trades: number }> = {};

  for (const t of closedTrades) {
    const ts = t.closedAt ?? t.executedAt;
    if (ts === null) continue;
    const k = getReportingDateKey(ts, timeZone);
    if (!k) continue;
    if (!dailyMap[k]) dailyMap[k] = { date: k, netPnl: 0, trades: 0 };
    dailyMap[k].netPnl += t.realizedNetPnl ?? 0;
    dailyMap[k].trades += 1;
  }

  const sorted = Object.values(dailyMap).sort((a, b) => a.date.localeCompare(b.date));
  const ma7Available = sorted.length >= 7;
  const ma30Available = sorted.length >= 30;

  let bestGrossDay: { date: string; pnl: number } | null = null;
  let worstGrossDay: { date: string; pnl: number } | null = null;

  const bars: NetDailyPnlBar[] = sorted.map((item, idx) => {
    if (!bestGrossDay || item.netPnl > bestGrossDay.pnl) {
      bestGrossDay = { date: item.date, pnl: item.netPnl };
    }
    if (!worstGrossDay || item.netPnl < worstGrossDay.pnl) {
      worstGrossDay = { date: item.date, pnl: item.netPnl };
    }

    let ma7: number | null = null;
    if (ma7Available && idx >= 6) {
      let sum = 0;
      for (let i = idx - 6; i <= idx; i++) sum += sorted[i].netPnl;
      ma7 = sum / 7;
    }

    let ma30: number | null = null;
    if (ma30Available && idx >= 29) {
      let sum = 0;
      for (let i = idx - 29; i <= idx; i++) sum += sorted[i].netPnl;
      ma30 = sum / 30;
    }

    return {
      date: item.date,
      shortLabel: formatShortDateLabel(item.date),
      netPnl: item.netPnl,
      trades: item.trades,
      ma7,
      ma30,
    };
  });

  return {
    bars,
    bestGrossDay,
    worstGrossDay,
    tradingDayCount: sorted.length,
    ma7Available,
    ma30Available,
    daysNeededForMa7: Math.max(0, 7 - sorted.length),
    daysNeededForMa30: Math.max(0, 30 - sorted.length),
  };
}

export function buildWeekdayDistribution(
  closedTrades: CompetitionAnalyticsTrade[],
  timeZone: string
): WeekdayDistributionResult {
  const orderedDays = [
    { dayKey: 1, name: 'Monday', short: 'Mon' },
    { dayKey: 2, name: 'Tuesday', short: 'Tue' },
    { dayKey: 3, name: 'Wednesday', short: 'Wed' },
    { dayKey: 4, name: 'Thursday', short: 'Thu' },
    { dayKey: 5, name: 'Friday', short: 'Fri' },
    { dayKey: 6, name: 'Saturday', short: 'Sat' },
    { dayKey: 0, name: 'Sunday', short: 'Sun' },
  ];

  const acc: Record<number, { totalTrades: number; wins: number; losses: number; breakeven: number; netPnl: number }> = {};
  for (const d of orderedDays) {
    acc[d.dayKey] = { totalTrades: 0, wins: 0, losses: 0, breakeven: 0, netPnl: 0 };
  }

  let totalWins = 0;
  let totalLosses = 0;
  let totalBreakeven = 0;

  for (const t of closedTrades) {
    const ts = t.closedAt ?? t.executedAt;
    if (ts === null) continue;
    const dateKey = getReportingDateKey(ts, timeZone);
    if (!dateKey) continue;
    const dow = getWeekdayFromDateKey(dateKey);
    const pnl = t.realizedNetPnl ?? 0;

    acc[dow].totalTrades += 1;
    acc[dow].netPnl += pnl;
    if (pnl > 0) {
      acc[dow].wins += 1;
      totalWins += 1;
    } else if (pnl < 0) {
      acc[dow].losses += 1;
      totalLosses += 1;
    } else {
      acc[dow].breakeven += 1;
      totalBreakeven += 1;
    }
  }

  const days: WeekdayDistributionItem[] = orderedDays.map((d) => {
    const bucket = acc[d.dayKey];
    return {
      ...d,
      ...bucket,
      winRate: bucket.totalTrades > 0 ? (bucket.wins / bucket.totalTrades) * 100 : null,
    };
  });

  const active = days.filter((d) => d.totalTrades > 0);
  const bestWeekday = active.length > 0 ? [...active].sort((a, b) => b.netPnl - a.netPnl)[0] : null;
  const worstWeekday = active.length > 0 ? [...active].sort((a, b) => a.netPnl - b.netPnl)[0] : null;

  return {
    days,
    totalWins,
    totalLosses,
    totalBreakeven,
    bestWeekday,
    worstWeekday,
  };
}

export function buildSessionBreakdown(
  closedTrades: CompetitionAnalyticsTrade[],
  startingCapital: number
): SessionBreakdownResult {
  const specs: {
    name: 'London' | 'New York' | 'Asia' | 'Outside';
    hoursLabel: string;
    regionCode: string;
  }[] = [
    { name: 'London', hoursLabel: '08:00 – 17:00 UTC', regionCode: 'GB' },
    { name: 'New York', hoursLabel: '13:00 – 22:00 UTC', regionCode: 'US' },
    { name: 'Asia', hoursLabel: '00:00 – 09:00 UTC', regionCode: 'JP' },
    { name: 'Outside', hoursLabel: 'Other / Unclassified', regionCode: 'GL' },
  ];

  const acc: Record<string, { trades: number; wins: number; losses: number; breakeven: number; netPnl: number }> = {
    London: { trades: 0, wins: 0, losses: 0, breakeven: 0, netPnl: 0 },
    'New York': { trades: 0, wins: 0, losses: 0, breakeven: 0, netPnl: 0 },
    Asia: { trades: 0, wins: 0, losses: 0, breakeven: 0, netPnl: 0 },
    Outside: { trades: 0, wins: 0, losses: 0, breakeven: 0, netPnl: 0 },
  };

  for (const t of closedTrades) {
    // Never guess a trade's session if none was saved
    const norm = normalizeSessionName(t.session);
    const pnl = t.realizedNetPnl ?? 0;
    acc[norm].trades += 1;
    acc[norm].netPnl += pnl;
    if (pnl > 0) acc[norm].wins += 1;
    else if (pnl < 0) acc[norm].losses += 1;
    else acc[norm].breakeven += 1;
  }

  const sessions: SessionBreakdownItem[] = specs.map((spec) => {
    const b = acc[spec.name];
    const returnPct = startingCapital > 0 ? (b.netPnl / startingCapital) * 100 : 0;
    const winRate = b.trades > 0 ? (b.wins / b.trades) * 100 : null;
    const statusLabel: SessionBreakdownItem['statusLabel'] =
      b.trades === 0
        ? 'NO DATA'
        : b.netPnl > 0
        ? 'PROFIT'
        : b.netPnl < 0
        ? 'LOSS'
        : 'BREAKEVEN';

    return {
      ...spec,
      ...b,
      returnPct,
      winRate,
      statusLabel,
    };
  });

  const active = sessions.filter((s) => s.trades > 0);
  const bestSession = active.length > 0 ? [...active].sort((a, b) => b.netPnl - a.netPnl)[0] : null;
  const worstSession = active.length > 0 ? [...active].sort((a, b) => a.netPnl - b.netPnl)[0] : null;

  return {
    sessions,
    bestSession,
    worstSession,
  };
}

export function buildEquityDrawdownCurve(
  allClosedTrades: CompetitionAnalyticsTrade[],
  startingCapital: number,
  maxDrawdownLevel: number,
  dailyDrawdownLevel: number | null,
  timeZone: string
): EquityDrawdownCurveResult {
  const dailyMap: Record<string, number> = {};
  for (const t of allClosedTrades) {
    const ts = t.closedAt ?? t.executedAt;
    if (ts === null) continue;
    const k = getReportingDateKey(ts, timeZone);
    if (!k) continue;
    dailyMap[k] = (dailyMap[k] || 0) + (t.realizedNetPnl ?? 0);
  }

  const sortedDays = Object.entries(dailyMap).sort((a, b) => a[0].localeCompare(b[0]));
  let balance = startingCapital;
  const points: EquityDrawdownPoint[] = sortedDays.map(([date, pnl]) => {
    balance += pnl;
    return {
      date,
      shortDate: formatShortDateLabel(date),
      balance,
      dailyDrawdownLevel,
      maxDrawdownLevel,
    };
  });

  return {
    points,
    startingCapital,
    dailyDrawdownLevel,
    maxDrawdownLevel,
  };
}
