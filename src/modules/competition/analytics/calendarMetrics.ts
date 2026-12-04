import { getReportingDateKey } from './normalizer';
import type {
  CalendarAnalyticsResult,
  CalendarDayCell,
  CalendarWeekSummary,
  CompetitionAnalyticsTrade,
} from './types';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function buildCalendarAnalytics(
  closedTrades: CompetitionAnalyticsTrade[],
  year: number,
  monthZeroIndexed: number,
  startingCapital: number,
  timeZone: string
): CalendarAnalyticsResult {
  const monthNumber = monthZeroIndexed + 1;
  const monthKey = `${year}-${pad2(monthNumber)}`;
  const monthLabel = new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(new Date(Date.UTC(year, monthZeroIndexed, 15, 12, 0, 0)));

  // Group trades by reporting date key YYYY-MM-DD
  const dayBuckets: Record<
    string,
    { pnl: number; trades: number; wins: number; losses: number; breakeven: number; items: CompetitionAnalyticsTrade[] }
  > = {};

  for (const t of closedTrades) {
    const ts = t.closedAt ?? t.executedAt;
    if (ts === null) continue;
    const key = getReportingDateKey(ts, timeZone);
    if (!key) continue;
    if (!dayBuckets[key]) {
      dayBuckets[key] = { pnl: 0, trades: 0, wins: 0, losses: 0, breakeven: 0, items: [] };
    }
    const pnl = t.realizedNetPnl ?? 0;
    dayBuckets[key].pnl += pnl;
    dayBuckets[key].trades += 1;
    if (pnl > 0) dayBuckets[key].wins += 1;
    else if (pnl < 0) dayBuckets[key].losses += 1;
    else dayBuckets[key].breakeven += 1;
    dayBuckets[key].items.push(t);
  }

  const daysInMonth = new Date(Date.UTC(year, monthZeroIndexed + 1, 0)).getUTCDate();
  const firstDowUtc = new Date(Date.UTC(year, monthZeroIndexed, 1, 12, 0, 0)).getUTCDay(); // 0=Sun..6=Sat
  const leadingEmpty = firstDowUtc === 0 ? 6 : firstDowUtc - 1; // Monday = 0

  const daysGrid: CalendarDayCell[] = [];

  for (let i = leadingEmpty; i > 0; i--) {
    const prevDate = new Date(Date.UTC(year, monthZeroIndexed, 1 - i, 12, 0, 0));
    const dateStr = prevDate.toISOString().slice(0, 10);
    daysGrid.push({
      dateStr,
      dayOfMonth: prevDate.getUTCDate(),
      inMonth: false,
      trades: 0,
      wins: 0,
      losses: 0,
      breakeven: 0,
      netPnl: 0,
      returnPct: 0,
      items: [],
    });
  }

  let tradingDaysInMonth = 0;
  let winningDaysInMonth = 0;
  let losingDaysInMonth = 0;
  let breakevenDaysInMonth = 0;

  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = `${monthKey}-${pad2(day)}`;
    const bucket = dayBuckets[dateStr];
    const tradesCount = bucket?.trades ?? 0;
    const netPnl = bucket?.pnl ?? 0;

    if (tradesCount > 0) {
      tradingDaysInMonth += 1;
      if (netPnl > 0) winningDaysInMonth += 1;
      else if (netPnl < 0) losingDaysInMonth += 1;
      else breakevenDaysInMonth += 1;
    }

    daysGrid.push({
      dateStr,
      dayOfMonth: day,
      inMonth: true,
      trades: tradesCount,
      wins: bucket?.wins ?? 0,
      losses: bucket?.losses ?? 0,
      breakeven: bucket?.breakeven ?? 0,
      netPnl,
      returnPct: startingCapital > 0 ? (netPnl / startingCapital) * 100 : 0,
      items: bucket?.items ?? [],
    });
  }

  // Trailing cells to fill full rows of 7
  const remainder = daysGrid.length % 7;
  if (remainder > 0) {
    const trailingNeeded = 7 - remainder;
    for (let i = 1; i <= trailingNeeded; i++) {
      const nextDate = new Date(Date.UTC(year, monthZeroIndexed + 1, i, 12, 0, 0));
      const dateStr = nextDate.toISOString().slice(0, 10);
      daysGrid.push({
        dateStr,
        dayOfMonth: nextDate.getUTCDate(),
        inMonth: false,
        trades: 0,
        wins: 0,
        losses: 0,
        breakeven: 0,
        netPnl: 0,
        returnPct: 0,
        items: [],
      });
    }
  }

  // Week 1..5 (or 6 if month spans 6 calendar rows)
  const weeksSummary: CalendarWeekSummary[] = [];
  const totalWeeks = Math.max(5, Math.ceil(daysGrid.length / 7));
  for (let w = 0; w < Math.min(totalWeeks, 5); w++) {
    const slice = daysGrid.slice(w * 7, w * 7 + 7).filter((c) => c.inMonth);
    const weekPnl = slice.reduce((s, c) => s + c.netPnl, 0);
    const weekTrades = slice.reduce((s, c) => s + c.trades, 0);
    weeksSummary.push({
      weekNumber: w + 1,
      label: `Week ${w + 1}`,
      netPnl: weekPnl,
      returnPct: startingCapital > 0 ? (weekPnl / startingCapital) * 100 : 0,
      trades: weekTrades,
    });
  }

  // Fold any 6th partial week (e.g., day 30/31) into Week 5 when month spans 6 grid rows
  if (daysGrid.length > 35) {
    const extra = daysGrid.slice(35).filter((c) => c.inMonth);
    const extraPnl = extra.reduce((s, c) => s + c.netPnl, 0);
    const extraTrades = extra.reduce((s, c) => s + c.trades, 0);
    if (weeksSummary[4]) {
      weeksSummary[4].netPnl += extraPnl;
      weeksSummary[4].trades += extraTrades;
      weeksSummary[4].returnPct =
        startingCapital > 0 ? (weeksSummary[4].netPnl / startingCapital) * 100 : 0;
    }
  }

  const dayWinRateInMonth =
    tradingDaysInMonth > 0 ? (winningDaysInMonth / tradingDaysInMonth) * 100 : null;

  return {
    monthKey,
    monthLabel,
    weeksSummary,
    daysGrid,
    tradingDaysInMonth,
    winningDaysInMonth,
    losingDaysInMonth,
    breakevenDaysInMonth,
    dayWinRateInMonth,
  };
}
