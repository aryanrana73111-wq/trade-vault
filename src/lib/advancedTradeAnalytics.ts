import { format, startOfWeek, endOfWeek, startOfMonth, endOfMonth, parseISO } from 'date-fns';

export interface NormalizedTradeRecord {
  id: string;
  symbol: string;
  market?: string;
  pair?: string;
  direction: 'buy' | 'sell' | 'BUY' | 'SELL';
  status: 'open' | 'closed' | 'cancelled' | 'rejected' | 'draft' | string;
  executedAt: number;
  closedAt?: number | null;
  date: number;
  pnl: number;
  rMultiple: number;
  commission?: number | null;
  swap?: number | null;
  fees?: number | null;
  session?: string | null;
  result?: string | null;
}

function isClosedAnalyticsRecord(t: NormalizedTradeRecord): boolean {
  const st = String(t.status || '').toLowerCase();
  const res = String(t.result || '').toUpperCase();
  if (
    st === 'open' ||
    st === 'pending' ||
    st === 'cancelled' ||
    st === 'canceled' ||
    st === 'rejected' ||
    st === 'draft' ||
    st === 'invalidated'
  ) {
    return false;
  }
  if (res === 'PENDING' || res === 'CANCELLED' || res === 'CANCELED' || res === 'REJECTED' || res === 'DRAFT') {
    return false;
  }
  return st === 'closed' && Number.isFinite(t.pnl);
}

function getWeekdayFromKey(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return 0;
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay();
}

function formatMonthLabelUtc(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(new Date(Date.UTC(y, m - 1, 15, 12, 0, 0)));
}

function getWeekBoundsFromKey(dateKey: string) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const utcNoon = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const dow = utcNoon.getUTCDay();
  const offsetToMon = dow === 0 ? -6 : 1 - dow;
  const mon = new Date(utcNoon.getTime() + offsetToMon * 86_400_000);
  const sun = new Date(mon.getTime() + 6 * 86_400_000);
  const weekKey = mon.toISOString().slice(0, 10);
  const fmtShort = (dt: Date) =>
    new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }).format(dt);
  return {
    weekKey,
    startDate: mon.getTime(),
    endDate: sun.getTime(),
    label: `${fmtShort(mon)} – ${fmtShort(sun)}, ${sun.getUTCFullYear()}`,
  };
}

export function normalizeTrade(t: any): NormalizedTradeRecord {
  const dateVal = Number(t.closedAt ?? t.closeTimeUtc ?? t.date ?? t.executedAt ?? t.createdAt ?? Date.now());
  const pnlVal = Number(t.pnl ?? t.realizedNetPnl ?? 0);
  const rVal = Number(t.rMultiple ?? t.realizedR ?? 0);
  const comm = t.commission !== undefined && t.commission !== null && t.commission !== '' ? Number(t.commission) : null;
  const swap = t.swap !== undefined && t.swap !== null && t.swap !== '' ? Number(t.swap) : null;
  const fees = t.fees !== undefined && t.fees !== null && t.fees !== '' ? Number(t.fees) : null;
  const sym = String(t.pair || t.symbol || t.market || 'UNKNOWN');
  const dir = String(t.direction || 'buy').toLowerCase() === 'sell' ? 'sell' : 'buy';
  const rawStatus = String(t.status || '').toLowerCase();
  const rawResult = String(t.result || '').toUpperCase();
  const st = rawStatus
    ? rawStatus === 'normal' || rawStatus === 'needs review'
      ? rawResult === 'PENDING'
        ? 'open'
        : 'closed'
      : rawStatus
    : rawResult === 'PENDING'
    ? 'open'
    : 'closed';

  return {
    id: String(t.id || t.originalTradeId || ''),
    symbol: sym,
    market: t.market,
    pair: t.pair,
    direction: dir as any,
    status: st,
    executedAt: Number(t.executedAt ?? t.date ?? dateVal),
    closedAt: t.closedAt ?? null,
    date: dateVal,
    pnl: Number.isFinite(pnlVal) ? pnlVal : 0,
    rMultiple: Number.isFinite(rVal) ? rVal : 0,
    commission: comm !== null && Number.isFinite(comm) ? comm : null,
    swap: swap !== null && Number.isFinite(swap) ? swap : null,
    fees: fees !== null && Number.isFinite(fees) ? fees : null,
    session: t.session || null,
    result: t.result || (pnlVal > 0 ? 'WIN' : pnlVal < 0 ? 'LOSS' : 'BE'),
  };
}

export function getReportingDateKey(timestamp: number, timeZone: string = 'UTC'): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date(timestamp));

    const year = parts.find(p => p.type === 'year')?.value;
    const month = parts.find(p => p.type === 'month')?.value;
    const day = parts.find(p => p.type === 'day')?.value;

    if (!year || !month || !day) return new Date(timestamp).toISOString().slice(0, 10);
    return `${year}-${month}-${day}`;
  } catch {
    return new Date(timestamp).toISOString().slice(0, 10);
  }
}

export function summarizeTrades(rawTrades: any[]) {
  const normalized = rawTrades.map(normalizeTrade);
  const closed = normalized.filter(isClosedAnalyticsRecord);
  const winners = closed.filter(t => t.pnl > 0);
  const losers = closed.filter(t => t.pnl < 0);
  const breakeven = closed.filter(t => t.pnl === 0);
  const open = normalized.filter(t => String(t.status).toLowerCase() === 'open' || String(t.result || '').toUpperCase() === 'PENDING');

  const grossProfit = winners.reduce((sum, t) => sum + t.pnl, 0);
  const grossLoss = Math.abs(losers.reduce((sum, t) => sum + t.pnl, 0));
  const netPnl = closed.reduce((sum, t) => sum + t.pnl, 0);

  const winRate = closed.length > 0 ? (winners.length / closed.length) * 100 : null;
  const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : null;

  return {
    totalTrades: closed.length,
    winningTrades: winners.length,
    losingTrades: losers.length,
    breakevenTrades: breakeven.length,
    openTrades: open.length,
    netPnl,
    grossProfit,
    grossLoss,
    winRate,
    profitFactor,
    averageWin: winners.length > 0 ? grossProfit / winners.length : null,
    averageLoss: losers.length > 0 ? losers.reduce((sum, t) => sum + t.pnl, 0) / losers.length : null,
  };
}

export function calculateBestWorstPeriods(rawTrades: any[], timeZone: string = 'UTC') {
  const trades = rawTrades.map(normalizeTrade).filter(isClosedAnalyticsRecord);

  const monthMap: Record<string, { netPnl: number; trades: number; wins: number; losses: number; startDate: number; endDate: number; label: string }> = {};
  const weekMap: Record<string, { netPnl: number; trades: number; wins: number; losses: number; startDate: number; endDate: number; label: string }> = {};

  for (const t of trades) {
    const dateKey = getReportingDateKey(t.date, timeZone);
    const monthKey = dateKey.slice(0, 7);
    const monthLabel = formatMonthLabelUtc(monthKey);
    if (!monthMap[monthKey]) {
      const [y, m] = monthKey.split('-').map(Number);
      const st = Date.UTC(y, m - 1, 1);
      const en = Date.UTC(y, m, 0, 23, 59, 59);
      monthMap[monthKey] = { netPnl: 0, trades: 0, wins: 0, losses: 0, startDate: st, endDate: en, label: monthLabel };
    }
    monthMap[monthKey].netPnl += t.pnl;
    monthMap[monthKey].trades += 1;
    if (t.pnl > 0) monthMap[monthKey].wins += 1;
    if (t.pnl < 0) monthMap[monthKey].losses += 1;

    const wk = getWeekBoundsFromKey(dateKey);
    if (!weekMap[wk.weekKey]) {
      weekMap[wk.weekKey] = { netPnl: 0, trades: 0, wins: 0, losses: 0, startDate: wk.startDate, endDate: wk.endDate, label: wk.label };
    }
    weekMap[wk.weekKey].netPnl += t.pnl;
    weekMap[wk.weekKey].trades += 1;
    if (t.pnl > 0) weekMap[wk.weekKey].wins += 1;
    if (t.pnl < 0) weekMap[wk.weekKey].losses += 1;
  }

  const months = Object.values(monthMap);
  const weeks = Object.values(weekMap);

  months.sort((a, b) => b.netPnl - a.netPnl);
  weeks.sort((a, b) => b.netPnl - a.netPnl);

  const bestMonth = months.length > 0 && months[0].trades > 0 ? months[0] : null;
  const worstMonth = months.length > 0 && months[months.length - 1].trades > 0 ? months[months.length - 1] : null;
  const bestWeek = weeks.length > 0 && weeks[0].trades > 0 ? weeks[0] : null;
  const worstWeek = weeks.length > 0 && weeks[weeks.length - 1].trades > 0 ? weeks[weeks.length - 1] : null;

  return { bestMonth, worstMonth, bestWeek, worstWeek };
}

export function calculateStreaks(rawTrades: any[], timeZone: string = 'UTC') {
  const trades = rawTrades.map(normalizeTrade)
    .filter(isClosedAnalyticsRecord)
    .sort((a, b) => a.date - b.date);

  let currentWinStreak = 0;
  let maxWinStreak = 0;
  let currentLossStreak = 0;
  let maxLossStreak = 0;

  for (const t of trades) {
    if (t.pnl > 0) {
      currentWinStreak += 1;
      currentLossStreak = 0;
      maxWinStreak = Math.max(maxWinStreak, currentWinStreak);
    } else if (t.pnl < 0) {
      currentLossStreak += 1;
      currentWinStreak = 0;
      maxLossStreak = Math.max(maxLossStreak, currentLossStreak);
    } else {
      currentWinStreak = 0;
      currentLossStreak = 0;
    }
  }

  const dailyMap: Record<string, number> = {};
  for (const t of trades) {
    const k = getReportingDateKey(t.date, timeZone);
    dailyMap[k] = (dailyMap[k] || 0) + t.pnl;
  }

  const sortedDays = Object.entries(dailyMap).sort((a, b) => a[0].localeCompare(b[0]));
  let currentProfitDayStreak = 0;
  let maxProfitDayStreak = 0;
  let currentLossDayStreak = 0;
  let maxLossDayStreak = 0;

  for (const [, dayPnl] of sortedDays) {
    if (dayPnl > 0) {
      currentProfitDayStreak += 1;
      currentLossDayStreak = 0;
      maxProfitDayStreak = Math.max(maxProfitDayStreak, currentProfitDayStreak);
    } else if (dayPnl < 0) {
      currentLossDayStreak += 1;
      currentProfitDayStreak = 0;
      maxLossDayStreak = Math.max(maxLossDayStreak, currentLossDayStreak);
    } else {
      currentProfitDayStreak = 0;
      currentLossDayStreak = 0;
    }
  }

  const profitableDaysCount = sortedDays.filter(d => d[1] > 0).length;
  const losingDaysCount = sortedDays.filter(d => d[1] < 0).length;

  return {
    currentWinStreak,
    maxWinStreak,
    currentLossStreak,
    maxLossStreak,
    currentProfitDayStreak,
    maxProfitDayStreak,
    currentLossDayStreak,
    maxLossDayStreak,
    profitableDaysCount,
    losingDaysCount,
    totalTradingDays: sortedDays.length,
  };
}

export function calculateTradingActivity(rawTrades: any[], timeZone: string = 'UTC') {
  const trades = rawTrades.map(normalizeTrade);
  const closed = trades.filter(isClosedAnalyticsRecord);
  const winners = closed.filter(t => t.pnl > 0);
  const losers = closed.filter(t => t.pnl < 0);
  const breakeven = closed.filter(t => t.pnl === 0);
  const open = trades.filter(t => String(t.status).toLowerCase() === 'open' || String(t.result || '').toUpperCase() === 'PENDING');

  const daySet = new Set<string>();
  for (const t of closed) {
    daySet.add(getReportingDateKey(t.date, timeZone));
  }
  const tradingDays = daySet.size;
  const avgTradesPerDay = tradingDays > 0 ? closed.length / tradingDays : 0;

  return {
    totalTrades: closed.length,
    winningTrades: winners.length,
    losingTrades: losers.length,
    breakevenTrades: breakeven.length,
    openTrades: open.length,
    tradingDays,
    avgTradesPerDay,
  };
}

export function calculatePnLStatistics(rawTrades: any[], timeZone: string = 'UTC') {
  const trades = rawTrades.map(normalizeTrade).filter(isClosedAnalyticsRecord);
  const summary = summarizeTrades(rawTrades);
  const streaks = calculateStreaks(rawTrades, timeZone);
  const activity = calculateTradingActivity(rawTrades, timeZone);

  const dailyMap: Record<string, number> = {};
  const comms = trades.reduce((sum, t) => sum + (t.commission || 0), 0);
  const swaps = trades.reduce((sum, t) => sum + (t.swap || 0), 0);
  const fees = trades.reduce((sum, t) => sum + (t.fees || 0), 0);

  for (const t of trades) {
    const k = getReportingDateKey(t.date, timeZone);
    dailyMap[k] = (dailyMap[k] || 0) + t.pnl;
  }

  const dayValues = Object.values(dailyMap);
  const winningDays = dayValues.filter(v => v > 0);
  const losingDays = dayValues.filter(v => v < 0);

  const avgDailyPnl = dayValues.length > 0 ? summary.netPnl / dayValues.length : 0;
  const avgTradePnl = summary.totalTrades > 0 ? summary.netPnl / summary.totalTrades : 0;
  const avgWinningDay = winningDays.length > 0 ? winningDays.reduce((a, b) => a + b, 0) / winningDays.length : 0;
  const avgLosingDay = losingDays.length > 0 ? losingDays.reduce((a, b) => a + b, 0) / losingDays.length : 0;

  return {
    ...summary,
    avgDailyPnl,
    avgTradePnl,
    avgWinningDay,
    avgLosingDay,
    totalCommissions: comms,
    totalSwaps: swaps,
    totalFees: fees,
    totalTradingCosts: comms + swaps + fees,
    ...streaks,
    ...activity,
  };
}

export function calculateWeekdayPerformance(rawTrades: any[], timeZone: string = 'UTC') {
  const trades = rawTrades.map(normalizeTrade).filter(isClosedAnalyticsRecord);
  const days = [
    { key: 1, name: 'Monday', short: 'Mon' },
    { key: 2, name: 'Tuesday', short: 'Tue' },
    { key: 3, name: 'Wednesday', short: 'Wed' },
    { key: 4, name: 'Thursday', short: 'Thu' },
    { key: 5, name: 'Friday', short: 'Fri' },
    { key: 6, name: 'Saturday', short: 'Sat' },
    { key: 0, name: 'Sunday', short: 'Sun' },
  ];

  const map: Record<number, { trades: number; wins: number; losses: number; netPnl: number }> = {};
  for (const d of days) {
    map[d.key] = { trades: 0, wins: 0, losses: 0, netPnl: 0 };
  }

  for (const t of trades) {
    const dateKey = getReportingDateKey(t.date, timeZone);
    const dayOfWeek = getWeekdayFromKey(dateKey);
    if (map[dayOfWeek]) {
      map[dayOfWeek].trades += 1;
      map[dayOfWeek].netPnl += t.pnl;
      if (t.pnl > 0) map[dayOfWeek].wins += 1;
      if (t.pnl < 0) map[dayOfWeek].losses += 1;
    }
  }

  const results = days.map(d => {
    const m = map[d.key];
    const winRate = m.trades > 0 ? (m.wins / m.trades) * 100 : 0;
    return {
      ...d,
      ...m,
      winRate,
    };
  });

  const active = results.filter(r => r.trades > 0);
  const bestDay = active.length > 0 ? [...active].sort((a, b) => b.netPnl - a.netPnl)[0] : results[0];
  const worstDay = active.length > 0 ? [...active].sort((a, b) => a.netPnl - b.netPnl)[0] : results[0];

  return { results, bestDay, worstDay };
}

export function calculateSessionProfit(rawTrades: any[]) {
  const trades = rawTrades.map(normalizeTrade).filter(t => t.status === 'closed' || t.result);
  const sessions: Record<string, { trades: number; wins: number; losses: number; netPnl: number; totalR: number }> = {
    London: { trades: 0, wins: 0, losses: 0, netPnl: 0, totalR: 0 },
    'New York': { trades: 0, wins: 0, losses: 0, netPnl: 0, totalR: 0 },
    Asia: { trades: 0, wins: 0, losses: 0, netPnl: 0, totalR: 0 },
    Outside: { trades: 0, wins: 0, losses: 0, netPnl: 0, totalR: 0 },
  };

  for (const t of trades) {
    let s = (t.session || '').toLowerCase();
    let norm = 'Outside';
    if (s.includes('london')) norm = 'London';
    else if (s.includes('new york') || s.includes('ny')) norm = 'New York';
    else if (s.includes('asia') || s.includes('tokyo') || s.includes('sydney')) norm = 'Asia';

    sessions[norm].trades += 1;
    sessions[norm].netPnl += t.pnl;
    sessions[norm].totalR += t.rMultiple;
    if (t.pnl > 0) sessions[norm].wins += 1;
    if (t.pnl < 0) sessions[norm].losses += 1;
  }

  const list = Object.entries(sessions).map(([name, data]) => ({
    name,
    ...data,
    winRate: data.trades > 0 ? (data.wins / data.trades) * 100 : 0,
    avgR: data.trades > 0 ? data.totalR / data.trades : 0,
  }));

  const bestSession = [...list].sort((a, b) => b.netPnl - a.netPnl)[0];
  const worstSession = [...list].sort((a, b) => a.netPnl - b.netPnl)[0];

  return { list, bestSession, worstSession };
}

export function calculatePairPerformance(rawTrades: any[]) {
  const trades = rawTrades.map(normalizeTrade).filter(t => t.status === 'closed' || t.result);
  const map: Record<string, { trades: number; wins: number; losses: number; netPnl: number; totalR: number; bestTrade: number; worstTrade: number }> = {};

  for (const t of trades) {
    const sym = t.symbol.toUpperCase();
    if (!map[sym]) {
      map[sym] = { trades: 0, wins: 0, losses: 0, netPnl: 0, totalR: 0, bestTrade: -Infinity, worstTrade: Infinity };
    }
    const m = map[sym];
    m.trades += 1;
    m.netPnl += t.pnl;
    m.totalR += t.rMultiple;
    if (t.pnl > 0) m.wins += 1;
    if (t.pnl < 0) m.losses += 1;
    m.bestTrade = Math.max(m.bestTrade, t.pnl);
    m.worstTrade = Math.min(m.worstTrade, t.pnl);
  }

  const pairs = Object.entries(map).map(([symbol, data]) => ({
    symbol,
    ...data,
    bestTrade: data.bestTrade === -Infinity ? 0 : data.bestTrade,
    worstTrade: data.worstTrade === Infinity ? 0 : data.worstTrade,
    winRate: data.trades > 0 ? (data.wins / data.trades) * 100 : 0,
    avgR: data.trades > 0 ? data.totalR / data.trades : 0,
  })).sort((a, b) => b.netPnl - a.netPnl);

  const bestPair = pairs[0] || null;
  const worstPair = pairs[pairs.length - 1] || null;

  return { pairs, bestPair, worstPair };
}

export function calculateDailyCumulativePnL(rawTrades: any[], timeZone: string = 'UTC') {
  const trades = rawTrades.map(normalizeTrade)
    .filter(t => t.status === 'closed' || t.result)
    .sort((a, b) => a.date - b.date);

  const dailyMap: Record<string, { dateStr: string; pnl: number; trades: number }> = {};
  for (const t of trades) {
    const k = getReportingDateKey(t.date, timeZone);
    if (!dailyMap[k]) {
      dailyMap[k] = { dateStr: k, pnl: 0, trades: 0 };
    }
    dailyMap[k].pnl += t.pnl;
    dailyMap[k].trades += 1;
  }

  const sortedDays = Object.values(dailyMap).sort((a, b) => a.dateStr.localeCompare(b.dateStr));
  let running = 0;
  let peak = -Infinity;
  let trough = Infinity;
  let bestDay = { dateStr: '-', pnl: -Infinity };
  let worstDay = { dateStr: '-', pnl: Infinity };

  const chartData = sortedDays.map(d => {
    running += d.pnl;
    peak = Math.max(peak, running);
    trough = Math.min(trough, running);
    if (d.pnl > bestDay.pnl) bestDay = { dateStr: d.dateStr, pnl: d.pnl };
    if (d.pnl < worstDay.pnl) worstDay = { dateStr: d.dateStr, pnl: d.pnl };

    return {
      date: d.dateStr,
      dailyPnl: d.pnl,
      cumulativePnl: running,
      trades: d.trades,
    };
  });

  return {
    chartData,
    peak: peak === -Infinity ? 0 : peak,
    trough: trough === Infinity ? 0 : trough,
    bestDay: bestDay.pnl === -Infinity ? null : bestDay,
    worstDay: worstDay.pnl === Infinity ? null : worstDay,
  };
}
