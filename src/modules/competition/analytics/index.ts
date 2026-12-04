import type { Arena, CompetitionTrade } from '@/types';
import { resolveCompetitionTimezone } from '@/lib/minimumTradingDays';
import {
  calculateAccountObjectives,
  calculateCompetitionSummary,
  calculateCostsAndFees,
  calculateLongShortBreakdown,
  calculatePerformanceOverview,
  calculatePnlStatistics,
  calculateStreaksAndPatterns,
  calculateTradingActivity,
} from './coreMetrics';
import { normalizeCompetitionTrades } from './normalizer';
import { filterTradesByPeriod } from './periodFilter';
import { buildPairsRadar, buildSessionProfitRadar, buildWeekdayRadar } from './radarMetrics';
import {
  buildCumulativePnlSeries,
  buildEquityDrawdownCurve,
  buildNetDailyPnlBars,
  buildSessionBreakdown,
  buildWeekdayDistribution,
} from './seriesMetrics';
import type { CompetitionAnalyticsOptions, NormalizedAnalyticsDataset } from './types';

export * from './types';
export * from './normalizer';
export * from './dailyDrawdown';
export * from './periodFilter';
export * from './coreMetrics';
export * from './seriesMetrics';
export * from './radarMetrics';
export * from './calendarMetrics';

export function computeCompetitionAnalytics(
  arena: Arena,
  rawTrades: CompetitionTrade[],
  options: CompetitionAnalyticsOptions = {}
): NormalizedAnalyticsDataset {
  const timeZone = resolveCompetitionTimezone(arena.timezone);
  const currency = arena.currency || 'USD';
  const nowMs = options.nowMs ?? Date.now();
  const periodPreset = options.periodPreset ?? 'all_time';
  const cumulativeRange = options.cumulativeRange ?? 'all';
  const longShortMode = options.longShortMode ?? 'all';

  const {
    validTrades,
    closedTrades: allClosedTrades,
    openTrades: allOpenTrades,
    currencies,
    hasMixedCurrencies,
    dataIntegrity,
  } = normalizeCompetitionTrades(rawTrades, arena.id, currency, options.participantUid);

  const periodTrades = filterTradesByPeriod(
    validTrades,
    arena,
    periodPreset,
    options.customRange,
    nowMs,
    timeZone
  );
  const periodClosedTrades = periodTrades
    .filter((t) => t.status === 'closed' && t.realizedNetPnl !== null && Number.isFinite(t.realizedNetPnl))
    .sort((a, b) => (a.closedAt ?? a.executedAt ?? 0) - (b.closedAt ?? b.executedAt ?? 0));
  const periodOpenTrades = periodTrades
    .filter((t) => t.status === 'open')
    .sort((a, b) => (b.executedAt ?? 0) - (a.executedAt ?? 0));

  const { accountObjectives, dailyDrawdownState } = calculateAccountObjectives(
    arena,
    allClosedTrades,
    rawTrades,
    timeZone,
    options.participantUid,
    nowMs,
    allOpenTrades,
    options.existingDailySnapshot
  );

  const summary = calculateCompetitionSummary(periodTrades, {
    defaultCurrency: currency,
    nowMs,
  });

  const streaks = calculateStreaksAndPatterns(periodClosedTrades, timeZone);
  const pnlStatistics = calculatePnlStatistics(periodClosedTrades, summary, timeZone);
  const tradingActivity = calculateTradingActivity(periodClosedTrades, periodOpenTrades, timeZone);
  const costsAndFees = calculateCostsAndFees(periodClosedTrades);
  const performanceOverview = calculatePerformanceOverview(
    periodClosedTrades,
    summary,
    streaks,
    timeZone
  );
  const longShort = calculateLongShortBreakdown(periodClosedTrades, longShortMode, timeZone);

  const cumulativePnl = buildCumulativePnlSeries(
    periodClosedTrades,
    timeZone,
    cumulativeRange,
    nowMs
  );
  const netDailyPnl = buildNetDailyPnlBars(periodClosedTrades, timeZone);
  const weekdayDistribution = buildWeekdayDistribution(periodClosedTrades, timeZone);
  const sessionBreakdown = buildSessionBreakdown(
    periodClosedTrades,
    accountObjectives.startingCapital
  );
  const equityCurve = buildEquityDrawdownCurve(
    allClosedTrades,
    accountObjectives.startingCapital,
    accountObjectives.maxDrawdownLevel,
    accountObjectives.dailyDrawdownEnabled ? accountObjectives.dailyDrawdownLevel : null,
    timeZone
  );

  const weekdayRadar = buildWeekdayRadar(weekdayDistribution);
  const sessionRadar = buildSessionProfitRadar(sessionBreakdown);
  const pairsRadar = buildPairsRadar(periodClosedTrades, accountObjectives.startingCapital);

  const recentTrades = [...periodClosedTrades]
    .sort((a, b) => (b.closedAt ?? b.executedAt ?? 0) - (a.closedAt ?? a.executedAt ?? 0))
    .slice(0, 12);

  return {
    timeZone,
    currency: summary.primaryCurrency,
    hasMixedCurrencies,
    currencies,
    allValidTrades: validTrades,
    allClosedTrades,
    allOpenTrades,
    periodTrades,
    periodClosedTrades,
    periodOpenTrades,
    recentTrades,
    summary,
    accountObjectives,
    pnlStatistics,
    tradingActivity,
    streaks,
    costsAndFees,
    performanceOverview,
    longShort,
    cumulativePnl,
    netDailyPnl,
    weekdayDistribution,
    sessionBreakdown,
    equityCurve,
    weekdayRadar,
    sessionRadar,
    pairsRadar,
    dataIntegrity,
    dailyDrawdownState,
  };
}
