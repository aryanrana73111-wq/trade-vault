import type {
  CompetitionAnalyticsTrade,
  PairPerformanceItem,
  PairsRadarResult,
  RadarAxisPoint,
  SessionBreakdownResult,
  SessionProfitRadarResult,
  WeekdayDistributionResult,
  WeekdayRadarResult,
} from './types';

function normalizeToScale(value: number, maxAbs: number): number {
  if (maxAbs <= 0) return 0;
  // Center 0 at 35 and scale wins toward 100 and losses toward 5 so radar polygons reflect comparative shape without clipping
  const ratio = Math.max(-1, Math.min(1, value / maxAbs));
  return Math.round(50 + ratio * 45);
}

export function buildWeekdayRadar(weekdayDist: WeekdayDistributionResult): WeekdayRadarResult {
  const active = weekdayDist.days.filter((d) => d.totalTrades > 0);
  const profitableDays = active.filter((d) => d.netPnl > 0).length;
  const maxAbs = Math.max(...weekdayDist.days.map((d) => Math.abs(d.netPnl)), 0);

  const axes: RadarAxisPoint[] = weekdayDist.days.map((d) => ({
    axis: d.short,
    score: d.totalTrades > 0 ? normalizeToScale(d.netPnl, maxAbs) : 15,
    rawValue: d.netPnl,
    trades: d.totalTrades,
    netPnl: d.netPnl,
    winRate: d.winRate,
  }));

  return {
    axes,
    profitableDays,
    activeWeekdays: active.length,
    bestWeekday: weekdayDist.bestWeekday,
    worstWeekday: weekdayDist.worstWeekday,
    insufficientData: active.length === 0,
  };
}

export function buildSessionProfitRadar(sessionResult: SessionBreakdownResult): SessionProfitRadarResult {
  const totalTrades = sessionResult.sessions.reduce((s, item) => s + item.trades, 0);
  const maxAbs = Math.max(...sessionResult.sessions.map((s) => Math.abs(s.netPnl)), 0);

  const axes: RadarAxisPoint[] = sessionResult.sessions.map((s) => ({
    axis: s.name,
    score: s.trades > 0 ? normalizeToScale(s.netPnl, maxAbs) : 15,
    rawValue: s.netPnl,
    trades: s.trades,
    netPnl: s.netPnl,
    winRate: s.winRate,
  }));

  return {
    axes,
    bestSession: sessionResult.bestSession,
    worstSession: sessionResult.worstSession,
    totalTrades,
    insufficientData: totalTrades === 0,
  };
}

export function buildPairsRadar(
  closedTrades: CompetitionAnalyticsTrade[],
  startingCapital: number
): PairsRadarResult {
  const currencies = Array.from(new Set(closedTrades.map((t) => t.currency).filter(Boolean)));
  const hasMixedCurrencies = currencies.length > 1;

  const map: Record<
    string,
    {
      trades: number;
      wins: number;
      losses: number;
      breakeven: number;
      netPnl: number;
      rSum: number;
      rCount: number;
      currency: string;
    }
  > = {};

  for (const t of closedTrades) {
    const sym = t.symbol;
    if (!map[sym]) {
      map[sym] = {
        trades: 0,
        wins: 0,
        losses: 0,
        breakeven: 0,
        netPnl: 0,
        rSum: 0,
        rCount: 0,
        currency: t.currency,
      };
    }
    const pnl = t.realizedNetPnl ?? 0;
    map[sym].trades += 1;
    map[sym].netPnl += pnl;
    if (pnl > 0) map[sym].wins += 1;
    else if (pnl < 0) map[sym].losses += 1;
    else map[sym].breakeven += 1;
    if (t.realizedR !== null && Number.isFinite(t.realizedR)) {
      map[sym].rSum += t.realizedR;
      map[sym].rCount += 1;
    }
  }

  const pairs: PairPerformanceItem[] = Object.entries(map)
    .map(([symbol, data]) => ({
      symbol,
      trades: data.trades,
      wins: data.wins,
      losses: data.losses,
      breakeven: data.breakeven,
      netPnl: data.netPnl,
      returnPct: startingCapital > 0 ? (data.netPnl / startingCapital) * 100 : 0,
      winRate: data.trades > 0 ? (data.wins / data.trades) * 100 : null,
      avgR: data.rCount > 0 ? data.rSum / data.rCount : null,
      currency: data.currency,
    }))
    .sort((a, b) => b.netPnl - a.netPnl);

  const mostTradedPair =
    pairs.length > 0 ? [...pairs].sort((a, b) => b.trades - a.trades)[0] : null;
  const bestPair = pairs[0] || null;
  const worstPair = pairs.length > 0 ? pairs[pairs.length - 1] : null;

  if (hasMixedCurrencies) {
    return {
      axes: [],
      pairs,
      mostTradedPair,
      bestPair: null,
      worstPair: null,
      insufficientData: true,
      reasonIfUnavailable: 'Cannot compare raw pair P&L across mixed account currencies without FX conversion.',
      hasMixedCurrencies: true,
    };
  }

  if (pairs.length < 3 || closedTrades.length < 3) {
    return {
      axes: [],
      pairs,
      mostTradedPair,
      bestPair,
      worstPair,
      insufficientData: true,
      reasonIfUnavailable:
        pairs.length === 0
          ? 'No closed pair executions recorded yet.'
          : `Need at least 3 instruments and 3 closed trades for radar comparison (have ${pairs.length} instrument${pairs.length === 1 ? '' : 's'}).`,
      hasMixedCurrencies: false,
    };
  }

  const topForRadar = [...pairs].sort((a, b) => b.trades - a.trades).slice(0, 6);
  const maxAbs = Math.max(...topForRadar.map((p) => Math.abs(p.netPnl)), 0);

  const axes: RadarAxisPoint[] = topForRadar.map((p) => ({
    axis: p.symbol,
    score: normalizeToScale(p.netPnl, maxAbs),
    rawValue: p.netPnl,
    trades: p.trades,
    netPnl: p.netPnl,
    winRate: p.winRate,
  }));

  return {
    axes,
    pairs,
    mostTradedPair,
    bestPair,
    worstPair,
    insufficientData: false,
    reasonIfUnavailable: null,
    hasMixedCurrencies: false,
  };
}
