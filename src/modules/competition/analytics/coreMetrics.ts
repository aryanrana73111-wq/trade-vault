import type { Arena, CompetitionTrade } from '@/types';
import {
  calculateParticipantTradingDays,
  computeParticipantDrawdownCompliance,
  resolveMinimumTradingDaysRule,
} from '@/lib/minimumTradingDays';
import {
  formatMonthLabel,
  getMonthKeyFromDateKey,
  getReportingDateKey,
  getWeekStartKeyFromDateKey,
} from './normalizer';
import {
  computeDailyDrawdownState,
  type DailyDrawdownSnapshotRecord,
  type DailyDrawdownState,
} from './dailyDrawdown';
import type {
  AccountObjectivesMetrics,
  CompetitionAnalyticsTrade,
  CompetitionSummaryMetrics,
  CostsAndFeesMetrics,
  CurrencyCostBucket,
  LongShortBreakdownMetrics,
  PerformanceOverviewMetrics,
  PeriodPerformanceSummary,
  PnlStatisticsMetrics,
  StreaksAndPatternsMetrics,
  TradingActivityMetrics,
} from './types';

function average(nums: number[]): number | null {
  if (nums.length === 0) return null;
  return nums.reduce((s, v) => s + v, 0) / nums.length;
}

export function calculateCompetitionSummary(
  trades: CompetitionAnalyticsTrade[],
  options?: { defaultCurrency?: string; nowMs?: number }
): CompetitionSummaryMetrics {
  const closed = trades.filter(
    (t) => t.status === 'closed' && t.realizedNetPnl !== null && Number.isFinite(t.realizedNetPnl)
  );
  const openTrades = trades.filter((t) => t.status === 'open').length;

  const wins = closed.filter((t) => t.realizedNetPnl! > 0);
  const losses = closed.filter((t) => t.realizedNetPnl! < 0);
  const breakeven = closed.filter((t) => t.realizedNetPnl === 0);

  const currencies = Array.from(new Set(closed.map((t) => t.currency).filter(Boolean)));
  const hasMixedCurrencies = currencies.length > 1;
  const primaryCurrency = currencies[0] || options?.defaultCurrency || 'USD';

  const grossProfit = wins.reduce((sum, t) => sum + t.realizedNetPnl!, 0);
  const grossLoss = Math.abs(losses.reduce((sum, t) => sum + t.realizedNetPnl!, 0));
  const netPnl = closed.reduce((sum, t) => sum + t.realizedNetPnl!, 0);

  const avgWin = wins.length > 0 ? grossProfit / wins.length : null;
  const avgLoss =
    losses.length > 0 ? losses.reduce((sum, t) => sum + t.realizedNetPnl!, 0) / losses.length : null;

  // Compute Realized R-multiple only from trades with recorded realizedR (or initialRisk > 0)
  const rValues: number[] = [];
  for (const t of closed) {
    if (t.realizedR !== null && Number.isFinite(t.realizedR)) {
      rValues.push(t.realizedR);
    } else if (t.initialRisk !== null && t.initialRisk > 0 && t.realizedNetPnl !== null) {
      rValues.push(t.realizedNetPnl / t.initialRisk);
    }
  }
  const avgRealizedR = rValues.length > 0 ? average(rValues) : null;
  const rewardToRiskRatio =
    avgWin !== null && avgLoss !== null && Math.abs(avgLoss) > 0
      ? avgWin / Math.abs(avgLoss)
      : null;

  // Previous 7-day comparison percentage if trades span > 7 days
  let previousPeriodChangePct: number | null = null;
  const nowMs = options?.nowMs ?? Date.now();
  const weekCutoff = nowMs - 7 * 86_400_000;
  const prevWeekCutoff = nowMs - 14 * 86_400_000;
  const thisWeekTrades = closed.filter((t) => (t.closedAt ?? t.executedAt ?? 0) >= weekCutoff);
  const prevWeekTrades = closed.filter((t) => {
    const ts = t.closedAt ?? t.executedAt ?? 0;
    return ts >= prevWeekCutoff && ts < weekCutoff;
  });
  if (thisWeekTrades.length > 0 && prevWeekTrades.length > 0) {
    const thisSum = thisWeekTrades.reduce((s, t) => s + t.realizedNetPnl!, 0);
    const prevSum = prevWeekTrades.reduce((s, t) => s + t.realizedNetPnl!, 0);
    if (Math.abs(prevSum) > 0) {
      previousPeriodChangePct = ((thisSum - prevSum) / Math.abs(prevSum)) * 100;
    }
  }

  return {
    totalTrades: closed.length,
    wins: wins.length,
    losses: losses.length,
    breakeven: breakeven.length,
    openTrades,
    netPnl: hasMixedCurrencies ? 0 : netPnl,
    grossProfit: hasMixedCurrencies ? 0 : grossProfit,
    grossLoss: hasMixedCurrencies ? 0 : grossLoss,
    winRate: closed.length > 0 ? (wins.length / closed.length) * 100 : null,
    profitFactor: !hasMixedCurrencies && grossLoss > 0 ? grossProfit / grossLoss : null,
    averageWin: hasMixedCurrencies ? null : avgWin,
    averageLoss: hasMixedCurrencies ? null : avgLoss,
    averageTradePnl: !hasMixedCurrencies && closed.length > 0 ? netPnl / closed.length : null,
    avgRealizedR,
    avgRealizedRCount: rValues.length,
    avgRealizedRMethodLabel:
      rValues.length > 0 ? 'Mean Realized R-Multiple' : 'Avg Win / Avg Loss Ratio',
    rewardToRiskRatio: hasMixedCurrencies ? null : rewardToRiskRatio,
    previousPeriodChangePct,
    hasMixedCurrencies,
    currencies: currencies.length > 0 ? currencies : [primaryCurrency],
    primaryCurrency,
  };
}

export function calculateAccountObjectives(
  arena: Arena,
  allClosedTrades: CompetitionAnalyticsTrade[],
  rawCompetitionTrades: CompetitionTrade[],
  timeZone: string,
  participantUid?: string,
  nowMs: number = Date.now(),
  allOpenTrades: CompetitionAnalyticsTrade[] = [],
  existingDailySnapshot?: Partial<DailyDrawdownSnapshotRecord> | null
): {
  accountObjectives: AccountObjectivesMetrics;
  dailyDrawdownState: DailyDrawdownState;
} {
  const startingCapital =
    arena.originalStartingCapital || arena.startingCapital || arena.startingBalance || 5000;
  const allTimeNetPnl = allClosedTrades.reduce((s, t) => s + (t.realizedNetPnl ?? 0), 0);
  const allTimeReturnPct = startingCapital > 0 ? (allTimeNetPnl / startingCapital) * 100 : 0;

  // Most Traded Asset across closed trades
  const assetCounts: Record<string, number> = {};
  for (const t of allClosedTrades) {
    assetCounts[t.symbol] = (assetCounts[t.symbol] || 0) + 1;
  }
  const topAssetEntry = Object.entries(assetCounts).sort((a, b) => b[1] - a[1])[0];
  const mostTradedAsset = topAssetEntry ? { symbol: topAssetEntry[0], trades: topAssetEntry[1] } : null;

  // Max Drawdown limits & remaining
  const maxDdPercent = arena.maxDrawdownPercent ?? 5;
  const maxDdLimit =
    arena.maxDrawdownAmount !== undefined && arena.maxDrawdownAmount > 0
      ? arena.maxDrawdownAmount
      : (startingCapital * maxDdPercent) / 100;

  // Map back to CompetitionTrade subset for drawdown engine
  const scopedRawTrades = participantUid
    ? rawCompetitionTrades.filter((t) => t.userId === participantUid)
    : rawCompetitionTrades;

  const ddCompliance = computeParticipantDrawdownCompliance(scopedRawTrades, arena);
  const maxDrawdownUsed = ddCompliance.actualMaxDrawdown;
  const maxDrawdownRemaining = maxDdLimit - maxDrawdownUsed;
  const maxDrawdownUsedPct =
    maxDdLimit > 0 ? Math.min(100, Math.max(0, (maxDrawdownUsed / maxDdLimit) * 100)) : 0;

  // Authoritative Daily Drawdown calculation with daily midnight reset in competition timezone
  const dailyDrawdownState = computeDailyDrawdownState({
    arena,
    closedTrades: allClosedTrades,
    openTrades: allOpenTrades,
    timeZone,
    participantUid,
    nowMs,
    existingSnapshot: existingDailySnapshot,
  });

  const currentBalance = startingCapital + allTimeNetPnl;
  const currentEquity = currentBalance + dailyDrawdownState.unrealizedPnlToday;

  const dailyDdPercent = arena.dailyDrawdownPercent ?? 2;

  const minDaysRule = resolveMinimumTradingDaysRule(arena);
  let completedTradingDays = 0;
  let remainingTradingDays = minDaysRule.enabled ? minDaysRule.requiredDays : 0;
  let tradingDaysIsMet = !minDaysRule.enabled;

  if (participantUid) {
    const progress = calculateParticipantTradingDays(rawCompetitionTrades, arena, participantUid, nowMs);
    completedTradingDays = progress.completedTradingDays;
    remainingTradingDays = progress.remainingTradingDays;
    tradingDaysIsMet = progress.isMet;
  } else {
    const daySet = new Set<string>();
    for (const t of allClosedTrades) {
      const ts = t.executedAt ?? t.closedAt;
      if (ts !== null) daySet.add(getReportingDateKey(ts, timeZone));
    }
    completedTradingDays = daySet.size;
    remainingTradingDays = minDaysRule.enabled
      ? Math.max(0, minDaysRule.requiredDays - completedTradingDays)
      : 0;
    tradingDaysIsMet = !minDaysRule.enabled || completedTradingDays >= minDaysRule.requiredDays;
  }

  const profitTargetPercent = Number(arena.profitTargetPercent ?? 0);
  const configuredTargetAmt =
    arena.profitTargetAmount !== undefined && arena.profitTargetAmount > 0
      ? Number(arena.profitTargetAmount)
      : profitTargetPercent > 0
      ? (startingCapital * profitTargetPercent) / 100
      : 0;
  const profitTargetEnabled = Number.isFinite(configuredTargetAmt) && configuredTargetAmt > 0;
  const profitTargetAmount = profitTargetEnabled ? configuredTargetAmt : 0;
  const profitTargetAchieved = allTimeNetPnl;
  const profitTargetRemaining = profitTargetEnabled
    ? Math.max(0, profitTargetAmount - profitTargetAchieved)
    : 0;
  const profitTargetPctCompleted = profitTargetEnabled
    ? Math.min(100, Math.max(0, (profitTargetAchieved / profitTargetAmount) * 100))
    : 0;
  const profitTargetMet = profitTargetEnabled && profitTargetAchieved >= profitTargetAmount - 1e-9;

  // Count distinct valid qualifying closed competition trades (excludes open/draft/rejected/cancelled/deleted)
  const seenEligibleTradeIds = new Set<string>();
  for (const t of allClosedTrades) {
    if (t?.id) seenEligibleTradeIds.add(t.id);
  }
  const completedEligibleTrades = seenEligibleTradeIds.size;
  const minTradesRequired = Math.max(0, Math.floor(Number(arena.minTrades ?? 0)));
  const remainingTradesRequired = Math.max(0, minTradesRequired - completedEligibleTrades);
  const minTradesPctCompleted =
    minTradesRequired > 0
      ? Math.min(100, Math.max(0, (completedEligibleTrades / minTradesRequired) * 100))
      : 0;
  const minTradesMet = minTradesRequired > 0 ? completedEligibleTrades >= minTradesRequired : true;

  const isMaxBreached = !ddCompliance.maxDrawdownRespected || maxDrawdownRemaining < 0;
  const eligibilityPendingBlockers: string[] = [];
  if (profitTargetMet) {
    if (!minTradesMet) {
      eligibilityPendingBlockers.push(
        `${remainingTradesRequired} more trade${remainingTradesRequired === 1 ? '' : 's'} required`
      );
    }
    if (!tradingDaysIsMet) {
      eligibilityPendingBlockers.push(
        `${remainingTradingDays} more trading day${remainingTradingDays === 1 ? '' : 's'} required`
      );
    }
    if (dailyDrawdownState.breachedToday || dailyDrawdownState.hasHistoricalDailyBreach || isMaxBreached) {
      eligibilityPendingBlockers.push('Drawdown compliance limit breached');
    }
  }

  return {
    accountObjectives: {
      startingCapital,
      currentBalance,
      currentEquity,
      allTimeNetPnl,
      allTimeReturnPct,
      dailyDrawdownEnabled: dailyDrawdownState.dailyDrawdownEnabled,
      dailyDrawdownLimit: dailyDrawdownState.dailyDrawdownLimit,
      dailyDrawdownPercent: dailyDdPercent,
      dailyDrawdownLevel: dailyDrawdownState.dailyFloor,
      dailyDrawdownUsed: dailyDrawdownState.dailyDrawdownUsed,
      dailyDrawdownRemaining: dailyDrawdownState.dailyDrawdownRemaining,
      dailyDrawdownUsedPct: dailyDrawdownState.dailyDrawdownUsedPct,
      isDailyBreached: dailyDrawdownState.breachedToday,
      hasHistoricalDailyBreach: dailyDrawdownState.hasHistoricalDailyBreach,
      todayStartingBalance: dailyDrawdownState.todayStartingBalance,
      todayStartingEquity: dailyDrawdownState.todayStartingEquity,
      todayRealizedPnl: dailyDrawdownState.realizedPnlToday,
      todayOpenUnrealizedPnl: dailyDrawdownState.unrealizedPnlToday,
      todayNetPnl: dailyDrawdownState.todayNetPnl,
      snapshotDateKey: dailyDrawdownState.dateKey,
      nextResetAtMs: dailyDrawdownState.nextResetAtMs,
      maxDrawdownLimit: maxDdLimit,
      maxDrawdownPercent: maxDdPercent,
      maxDrawdownLevel: startingCapital - maxDdLimit,
      maxDrawdownUsed,
      maxDrawdownRemaining,
      maxDrawdownUsedPct,
      isMaxBreached,
      profitTargetEnabled,
      profitTargetPercent,
      profitTargetAmount,
      profitTargetAchieved,
      profitTargetRemaining,
      profitTargetPctCompleted,
      profitTargetMet,
      profitTargetBasisLabel: arena.winningCriteria || 'Net Profit Target',
      minTradesRequired,
      completedEligibleTrades,
      remainingTradesRequired,
      minTradesPctCompleted,
      minTradesMet,
      eligibilityPendingBlockers,
      winningCriteria: arena.winningCriteria || 'Profit Target',
      minTradingDaysEnabled: minDaysRule.enabled,
      completedTradingDays,
      requiredTradingDays: minDaysRule.requiredDays,
      remainingTradingDays,
      tradingDaysIsMet,
      startDateMs: arena.startDate || arena.createdAt || nowMs,
      mostTradedAsset,
    },
    dailyDrawdownState,
  };
}

export function calculateStreaksAndPatterns(
  closedTrades: CompetitionAnalyticsTrade[],
  timeZone: string
): StreaksAndPatternsMetrics {
  const sorted = [...closedTrades].sort(
    (a, b) => (a.closedAt ?? a.executedAt ?? 0) - (b.closedAt ?? b.executedAt ?? 0)
  );

  let currentWinStreak = 0;
  let maxWinStreak = 0;
  let currentLossStreak = 0;
  let maxLossStreak = 0;
  const winStreaks: number[] = [];
  const lossStreaks: number[] = [];

  for (const t of sorted) {
    const pnl = t.realizedNetPnl ?? 0;
    if (pnl > 0) {
      if (currentLossStreak > 0) lossStreaks.push(currentLossStreak);
      currentWinStreak += 1;
      currentLossStreak = 0;
      maxWinStreak = Math.max(maxWinStreak, currentWinStreak);
    } else if (pnl < 0) {
      if (currentWinStreak > 0) winStreaks.push(currentWinStreak);
      currentLossStreak += 1;
      currentWinStreak = 0;
      maxLossStreak = Math.max(maxLossStreak, currentLossStreak);
    } else {
      if (currentWinStreak > 0) winStreaks.push(currentWinStreak);
      if (currentLossStreak > 0) lossStreaks.push(currentLossStreak);
      currentWinStreak = 0;
      currentLossStreak = 0;
    }
  }
  if (currentWinStreak > 0) winStreaks.push(currentWinStreak);
  if (currentLossStreak > 0) lossStreaks.push(currentLossStreak);

  // Daily streaks in reporting timezone
  const dailyMap: Record<string, number> = {};
  for (const t of sorted) {
    const ts = t.closedAt ?? t.executedAt;
    if (ts === null) continue;
    const key = getReportingDateKey(ts, timeZone);
    if (!key) continue;
    dailyMap[key] = (dailyMap[key] || 0) + (t.realizedNetPnl ?? 0);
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

  return {
    currentWinStreak,
    maxWinStreak,
    avgWinStreak: winStreaks.length > 0 ? average(winStreaks) : null,
    currentLossStreak,
    maxLossStreak,
    avgLossStreak: lossStreaks.length > 0 ? average(lossStreaks) : null,
    currentProfitDayStreak,
    maxProfitDayStreak,
    currentLossDayStreak,
    maxLossDayStreak,
    profitableDaysCount: sortedDays.filter(([, v]) => v > 0).length,
    losingDaysCount: sortedDays.filter(([, v]) => v < 0).length,
    breakevenDaysCount: sortedDays.filter(([, v]) => v === 0).length,
    totalTradingDays: sortedDays.length,
  };
}

export function calculatePnlStatistics(
  closedTrades: CompetitionAnalyticsTrade[],
  summary: CompetitionSummaryMetrics,
  timeZone: string
): PnlStatisticsMetrics {
  if (summary.hasMixedCurrencies || closedTrades.length === 0) {
    return {
      avgDailyPnl: null,
      avgTradePnl: null,
      avgWinningTrade: null,
      avgLosingTrade: null,
      avgWinningDay: null,
      avgLosingDay: null,
    };
  }

  const dailyMap: Record<string, number> = {};
  for (const t of closedTrades) {
    const ts = t.closedAt ?? t.executedAt;
    if (ts === null) continue;
    const k = getReportingDateKey(ts, timeZone);
    if (k) dailyMap[k] = (dailyMap[k] || 0) + (t.realizedNetPnl ?? 0);
  }

  const dayVals = Object.values(dailyMap);
  const winDays = dayVals.filter((v) => v > 0);
  const lossDays = dayVals.filter((v) => v < 0);

  return {
    avgDailyPnl: dayVals.length > 0 ? summary.netPnl / dayVals.length : null,
    avgTradePnl: summary.averageTradePnl,
    avgWinningTrade: summary.averageWin,
    avgLosingTrade: summary.averageLoss,
    avgWinningDay: winDays.length > 0 ? average(winDays) : null,
    avgLosingDay: lossDays.length > 0 ? average(lossDays) : null,
  };
}

export function calculateTradingActivity(
  closedTrades: CompetitionAnalyticsTrade[],
  openTrades: CompetitionAnalyticsTrade[],
  timeZone: string
): TradingActivityMetrics {
  const daySet = new Set<string>();
  const volTrades: { size: number; unit: string }[] = [];

  for (const t of closedTrades) {
    const ts = t.closedAt ?? t.executedAt;
    if (ts !== null) daySet.add(getReportingDateKey(ts, timeZone));
    if (t.positionSize !== null && Number.isFinite(t.positionSize) && t.positionSize > 0) {
      volTrades.push({ size: t.positionSize, unit: t.positionUnit || 'lots' });
    }
  }

  const tradingDays = daySet.size;
  const distinctUnits = Array.from(new Set(volTrades.map((v) => v.unit)));

  let avgDailyVolume: number | null = null;
  let avgDailyVolumeUnit: string | null = null;
  let volumeStatusLabel = 'Not Recorded';

  if (volTrades.length === 0 || tradingDays === 0) {
    volumeStatusLabel = 'Not Recorded';
  } else if (distinctUnits.length > 1) {
    volumeStatusLabel = 'Mixed Units';
  } else {
    const totalVol = volTrades.reduce((s, v) => s + v.size, 0);
    avgDailyVolume = totalVol / tradingDays;
    avgDailyVolumeUnit = distinctUnits[0];
    volumeStatusLabel = `${avgDailyVolume.toFixed(2)} ${avgDailyVolumeUnit}/day`;
  }

  return {
    totalTrades: closedTrades.length,
    winningTrades: closedTrades.filter((t) => (t.realizedNetPnl ?? 0) > 0).length,
    losingTrades: closedTrades.filter((t) => (t.realizedNetPnl ?? 0) < 0).length,
    breakevenTrades: closedTrades.filter((t) => t.realizedNetPnl === 0).length,
    openTrades: openTrades.length,
    tradingDays,
    avgTradesPerDay: tradingDays > 0 ? closedTrades.length / tradingDays : null,
    avgDailyVolume,
    avgDailyVolumeUnit,
    volumeStatusLabel,
  };
}

export function calculateCostsAndFees(
  closedTrades: CompetitionAnalyticsTrade[]
): CostsAndFeesMetrics {
  const buckets: Record<
    string,
    {
      comm: number | null;
      swap: number | null;
      brokerage: number | null;
      funding: number | null;
      other: number | null;
    }
  > = {};

  const addVal = (curr: number | null, val: number | null): number | null => {
    if (val === null || !Number.isFinite(val)) return curr;
    return (curr ?? 0) + val;
  };

  for (const t of closedTrades) {
    const c = t.currency || 'USD';
    if (!buckets[c]) {
      buckets[c] = { comm: null, swap: null, brokerage: null, funding: null, other: null };
    }
    buckets[c].comm = addVal(buckets[c].comm, t.commission);
    buckets[c].swap = addVal(buckets[c].swap, t.swap);
    buckets[c].brokerage = addVal(buckets[c].brokerage, t.brokerage);
    buckets[c].funding = addVal(buckets[c].funding, t.fundingFees);
    buckets[c].other = addVal(buckets[c].other, t.fees ?? t.otherFees);
  }

  const byCurrency: CurrencyCostBucket[] = Object.entries(buckets).map(([currency, b]) => {
    const totalCosts =
      (b.comm ?? 0) + (b.swap ?? 0) + (b.brokerage ?? 0) + (b.funding ?? 0) + (b.other ?? 0);
    return {
      currency,
      commissions: b.comm,
      swap: b.swap,
      brokerage: b.brokerage,
      fundingFees: b.funding,
      otherFees: b.other,
      totalCosts,
    };
  });

  const hasRecordedCosts = byCurrency.some(
    (b) =>
      b.commissions !== null ||
      b.swap !== null ||
      b.brokerage !== null ||
      b.fundingFees !== null ||
      b.otherFees !== null
  );

  if (!hasRecordedCosts || byCurrency.length > 1) {
    return {
      hasRecordedCosts,
      totalCommissions: null,
      totalSwap: null,
      totalBrokerage: null,
      totalFundingFees: null,
      totalOtherFees: null,
      totalTradingCosts: null,
      byCurrency,
    };
  }

  const single = byCurrency[0];
  return {
    hasRecordedCosts: true,
    totalCommissions: single.commissions,
    totalSwap: single.swap,
    totalBrokerage: single.brokerage,
    totalFundingFees: single.fundingFees,
    totalOtherFees: single.otherFees,
    totalTradingCosts: single.totalCosts,
    byCurrency,
  };
}

export function calculatePerformanceOverview(
  closedTrades: CompetitionAnalyticsTrade[],
  summary: CompetitionSummaryMetrics,
  streaks: StreaksAndPatternsMetrics,
  timeZone: string
): PerformanceOverviewMetrics {
  const monthMap: Record<string, PeriodPerformanceSummary> = {};
  const weekMap: Record<string, PeriodPerformanceSummary> = {};

  let bestTrade: { symbol: string; pnl: number; date: number | null } | null = null;
  let worstTrade: { symbol: string; pnl: number; date: number | null } | null = null;

  for (const t of closedTrades) {
    const pnl = t.realizedNetPnl ?? 0;
    const ts = t.closedAt ?? t.executedAt;

    if (!bestTrade || pnl > bestTrade.pnl) {
      bestTrade = { symbol: t.symbol, pnl, date: ts };
    }
    if (!worstTrade || pnl < worstTrade.pnl) {
      worstTrade = { symbol: t.symbol, pnl, date: ts };
    }

    if (ts !== null) {
      const dateKey = getReportingDateKey(ts, timeZone);
      const monthKey = getMonthKeyFromDateKey(dateKey);
      if (!monthMap[monthKey]) {
        monthMap[monthKey] = {
          key: monthKey,
          label: formatMonthLabel(monthKey),
          netPnl: 0,
          trades: 0,
          wins: 0,
          losses: 0,
          winRate: null,
        };
      }
      monthMap[monthKey].netPnl += pnl;
      monthMap[monthKey].trades += 1;
      if (pnl > 0) monthMap[monthKey].wins += 1;
      if (pnl < 0) monthMap[monthKey].losses += 1;

      const wk = getWeekStartKeyFromDateKey(dateKey);
      if (!weekMap[wk.weekStartKey]) {
        weekMap[wk.weekStartKey] = {
          key: wk.weekStartKey,
          label: wk.label,
          netPnl: 0,
          trades: 0,
          wins: 0,
          losses: 0,
          winRate: null,
        };
      }
      weekMap[wk.weekStartKey].netPnl += pnl;
      weekMap[wk.weekStartKey].trades += 1;
      if (pnl > 0) weekMap[wk.weekStartKey].wins += 1;
      if (pnl < 0) weekMap[wk.weekStartKey].losses += 1;
    }
  }

  const finalizePeriods = (arr: PeriodPerformanceSummary[]) =>
    arr
      .map((p) => ({ ...p, winRate: p.trades > 0 ? (p.wins / p.trades) * 100 : null }))
      .sort((a, b) => b.netPnl - a.netPnl);

  const months = finalizePeriods(Object.values(monthMap));
  const weeks = finalizePeriods(Object.values(weekMap));

  return {
    avgWinningTrade: summary.averageWin,
    avgLosingTrade: summary.averageLoss,
    bestWeek: weeks[0] || null,
    worstWeek: weeks.length > 0 ? weeks[weeks.length - 1] : null,
    bestMonth: months[0] || null,
    worstMonth: months.length > 0 ? months[months.length - 1] : null,
    bestTrade,
    worstTrade,
    avgWinStreak: streaks.avgWinStreak,
    avgLossStreak: streaks.avgLossStreak,
    maxWinStreak: streaks.maxWinStreak,
    maxLossStreak: streaks.maxLossStreak,
  };
}

export function calculateLongShortBreakdown(
  closedTrades: CompetitionAnalyticsTrade[],
  mode: 'all' | 'long' | 'short',
  timeZone: string
): LongShortBreakdownMetrics {
  const scoped = closedTrades.filter((t) => {
    if (mode === 'long') return t.direction === 'buy';
    if (mode === 'short') return t.direction === 'sell';
    return true;
  });

  const wins = scoped.filter((t) => (t.realizedNetPnl ?? 0) > 0);
  const losses = scoped.filter((t) => (t.realizedNetPnl ?? 0) < 0);
  const breakeven = scoped.filter((t) => t.realizedNetPnl === 0);

  const winDurations = wins
    .map((t) => t.durationSeconds)
    .filter((d): d is number => d !== null && Number.isFinite(d) && d > 0);
  const lossDurations = losses
    .map((t) => t.durationSeconds)
    .filter((d): d is number => d !== null && Number.isFinite(d) && d > 0);

  const streaks = calculateStreaksAndPatterns(scoped, timeZone);

  const bestWin = wins.length > 0 ? Math.max(...wins.map((t) => t.realizedNetPnl!)) : null;
  const worstLoss = losses.length > 0 ? Math.min(...losses.map((t) => t.realizedNetPnl!)) : null;

  return {
    mode,
    overall: {
      totalTrades: scoped.length,
      winningTrades: wins.length,
      losingTrades: losses.length,
      breakevenTrades: breakeven.length,
      winRate: scoped.length > 0 ? (wins.length / scoped.length) * 100 : null,
    },
    winStats: {
      totalWinners: wins.length,
      bestWin,
      averageWin: wins.length > 0 ? wins.reduce((s, t) => s + t.realizedNetPnl!, 0) / wins.length : null,
      averageWinDurationSeconds: winDurations.length > 0 ? average(winDurations) : null,
      avgWinStreak: streaks.avgWinStreak,
      maxWinStreak: streaks.maxWinStreak,
    },
    lossStats: {
      totalLosers: losses.length,
      worstLoss,
      averageLoss: losses.length > 0 ? losses.reduce((s, t) => s + t.realizedNetPnl!, 0) / losses.length : null,
      averageLossDurationSeconds: lossDurations.length > 0 ? average(lossDurations) : null,
      avgLossStreak: streaks.avgLossStreak,
      maxLossStreak: streaks.maxLossStreak,
    },
  };
}
