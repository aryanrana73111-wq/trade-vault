import type {
  Arena,
  ArenaMember,
  CompetitionTrade,
  ParticipantStats,
  TieBreakRule,
  WinningCriteria,
} from '@/types';
import {
  evaluateParticipantEligibility,
  getTradingDateKey,
  resolveCompetitionTimezone,
  type EvaluatedParticipantEligibility,
} from './minimumTradingDays';

export type LeaderboardSortOption =
  | 'current_rank'
  | 'highest_pnl'
  | 'highest_return'
  | 'win_rate'
  | 'total_trades'
  | 'target_progress';

export interface LeaderboardInstrumentStat {
  market: string;
  trades: number;
  wins: number;
  netPnl: number;
}

export interface LeaderboardSessionStat {
  session: string;
  trades: number;
  wins: number;
  netPnl: number;
}

export interface LeaderboardDailyPnlItem {
  dateKey: string;
  trades: number;
  netPnl: number;
}

export interface LeaderboardEntry {
  member: ArenaMember;
  userId: string;
  displayName: string;
  officialRank: number | null;
  officialRankLabel: string;
  isTied: boolean;
  isDisqualified: boolean;
  isVerifiedWinner: boolean;
  statusLabel:
    | 'Winner'
    | 'Disqualified'
    | 'Target Achieved'
    | 'Eligibility Pending'
    | 'Qualified'
    | 'Leading'
    | 'Active'
    | 'Active / No Trades Yet'
    | 'Competition Completed';
  netPnl: number;
  returnPct: number;
  totalR: number;
  tradeCount: number;
  wins: number;
  losses: number;
  breakeven: number;
  winRate: number;
  profitFactor: number;
  maxDrawdown: number;
  targetEnabled: boolean;
  targetRequired: number;
  targetAchieved: number;
  targetRemaining: number;
  targetPct: number;
  minTradesRequired: number;
  tradingDays: EvaluatedParticipantEligibility['tradingDays'];
  eligibility: EvaluatedParticipantEligibility;
  complianceText: string;
  recentTrades: CompetitionTrade[];
  instrumentBreakdown: LeaderboardInstrumentStat[];
  sessionBreakdown: LeaderboardSessionStat[];
  dailyPnl: LeaderboardDailyPnlItem[];
}

function toFiniteOrNull(val: unknown): number | null {
  if (val === undefined || val === null || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

export function getRealizationTs(trade: CompetitionTrade): number {
  const anyT = trade as any;
  const candidates = [
    anyT.closeTimeUtc,
    anyT.closeTime,
    anyT.exitTime,
    anyT.closedAt,
    trade.date,
    trade.createdAt,
  ];
  for (const c of candidates) {
    const n = Number(c);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return 0;
}

/**
 * Authoritative realized net P&L per trade.
 * Priority:
 *  1. `realizedNetPnl` (already net)
 *  2. `pnl` (already net; never double-deduct fees)
 *  3. `grossPnl` adjusted by recorded fees/commission/swap once
 */
export function resolveAuthoritativeTradeNetPnl(trade: CompetitionTrade): number | null {
  const anyT = trade as any;
  const explicitNet = toFiniteOrNull(anyT.realizedNetPnl);
  if (explicitNet !== null) return explicitNet;

  const directPnl = toFiniteOrNull(trade.pnl);
  if (directPnl !== null) return directPnl;

  const grossPnl = toFiniteOrNull(anyT.grossPnl);
  if (grossPnl !== null) {
    const commission = toFiniteOrNull(anyT.commission) ?? toFiniteOrNull(anyT.execution?.commission);
    const swap = toFiniteOrNull(anyT.swap);
    const fees = toFiniteOrNull(anyT.fees) ?? toFiniteOrNull(anyT.execution?.fees);
    const brokerage = toFiniteOrNull(anyT.brokerage);
    const fundingFees = toFiniteOrNull(anyT.fundingFees);
    const otherFees = toFiniteOrNull(anyT.otherFees);

    const netCosts =
      (commission ?? 0) +
      (swap ?? 0) +
      (fees ?? 0) +
      (brokerage ?? 0) +
      (fundingFees ?? 0) +
      (otherFees ?? 0);

    const normalizedCostAdjustment =
      netCosts > 0 && (fees !== null || brokerage !== null || otherFees !== null)
        ? -netCosts
        : netCosts;

    return grossPnl + normalizedCostAdjustment;
  }

  return null;
}

export function getTradeNetPnl(trade: CompetitionTrade): number {
  const resolved = resolveAuthoritativeTradeNetPnl(trade);
  return resolved !== null ? resolved : 0;
}

export function filterEligibleMemberTrades(
  trades: CompetitionTrade[],
  arenaId: string,
  userId: string
): CompetitionTrade[] {
  const seenIds = new Set<string>();
  const result: CompetitionTrade[] = [];

  for (const t of trades || []) {
    if (!t || t.userId !== userId) continue;
    const anyT = t as any;
    if (
      anyT.isDeleted === true ||
      (anyT.deletedAt !== undefined && anyT.deletedAt !== null && anyT.deletedAt !== false)
    ) {
      continue;
    }

    const tradeCompId = anyT.competitionId || t.arenaId;
    if (tradeCompId && arenaId && tradeCompId !== arenaId) continue;

    const statusStr = String(t.status || 'Normal').trim().toLowerCase();
    const resultStr = String(t.result || '').trim().toUpperCase();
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
      resultStr === 'PENDING' ||
      resultStr === 'CANCELLED' ||
      resultStr === 'CANCELED' ||
      resultStr === 'DRAFT' ||
      resultStr === 'REJECTED' ||
      resultStr === 'INVALIDATED' ||
      resultStr === 'DISPUTED'
    ) {
      continue;
    }

    if (resolveAuthoritativeTradeNetPnl(t) === null) continue;

    if (t.id) {
      if (seenIds.has(t.id)) continue;
      seenIds.add(t.id);
    }

    result.push(t);
  }

  return result;
}

export function computeLiveParticipantStats(
  eligibleClosedTrades: CompetitionTrade[],
  startingBalance: number = 10000,
  minTrades: number = 3
): ParticipantStats {
  const stats: ParticipantStats = {
    totalR: 0,
    avgR: 0,
    winRate: 0,
    profitFactor: 0,
    netPnl: 0,
    roi: 0,
    tradeCount: 0,
    winCount: 0,
    lossCount: 0,
    breakEvenCount: 0,
    maxDrawdown: 0,
    highestSingleTrade: 0,
    worstSingleLoss: 0,
    avgWin: 0,
    avgLoss: 0,
    winStreak: 0,
    maxWinStreak: 0,
    ruleAdherenceAvg: 100,
    journalCompletionRate: 100,
    score: 0,
    qualified: false,
  };

  if (!eligibleClosedTrades || eligibleClosedTrades.length === 0) {
    return stats;
  }

  const sortedTrades = [...eligibleClosedTrades].sort(
    (a, b) => getRealizationTs(a) - getRealizationTs(b)
  );

  stats.tradeCount = sortedTrades.length;
  let totalPnl = 0;
  let totalR = 0;
  let grossWins = 0;
  let grossLosses = 0;
  let peakPnl = 0;
  let maxDD = 0;
  let currentStreak = 0;
  let maxStreak = 0;
  let ruleAdherenceSum = 0;
  let ruleCount = 0;
  let completedJournalCount = 0;

  for (const trade of sortedTrades) {
    const pnl = getTradeNetPnl(trade);
    const r = Number.isFinite(Number(trade.rMultiple))
      ? Number(trade.rMultiple)
      : pnl !== 0 && trade.riskAmount && trade.riskAmount > 0
      ? pnl / trade.riskAmount
      : 0;

    totalPnl += pnl;
    totalR += r;

    if (pnl > stats.highestSingleTrade) stats.highestSingleTrade = pnl;
    if (pnl < stats.worstSingleLoss) stats.worstSingleLoss = pnl;

    const resUpper = String(trade.result || '').toUpperCase();
    if (pnl > 0 || (pnl === 0 && resUpper === 'WIN')) {
      stats.winCount++;
      grossWins += Math.max(0, pnl);
      currentStreak = currentStreak >= 0 ? currentStreak + 1 : 1;
      if (currentStreak > maxStreak) maxStreak = currentStreak;
    } else if (pnl < 0 || (pnl === 0 && resUpper === 'LOSS')) {
      stats.lossCount++;
      grossLosses += Math.abs(Math.min(0, pnl));
      currentStreak = currentStreak <= 0 ? currentStreak - 1 : -1;
    } else {
      stats.breakEvenCount++;
      currentStreak = 0;
    }

    if (totalPnl > peakPnl) peakPnl = totalPnl;
    const dd = peakPnl - totalPnl;
    if (dd > maxDD) maxDD = dd;

    if (trade.ruleAdherence !== undefined && !Number.isNaN(Number(trade.ruleAdherence))) {
      ruleAdherenceSum += Number(trade.ruleAdherence);
      ruleCount++;
    }
    if (trade.sharedNotes || trade.strategy) {
      completedJournalCount++;
    }
  }

  stats.netPnl = Number(totalPnl.toFixed(2));
  stats.roi = startingBalance > 0 ? (stats.netPnl / startingBalance) * 100 : 0;
  stats.totalR = Number(totalR.toFixed(2));
  stats.avgR = stats.tradeCount > 0 ? Number((totalR / stats.tradeCount).toFixed(2)) : 0;
  stats.winRate = stats.tradeCount > 0 ? Number(((stats.winCount / stats.tradeCount) * 100).toFixed(1)) : 0;
  stats.profitFactor =
    grossLosses > 0 ? Number((grossWins / grossLosses).toFixed(2)) : grossWins > 0 ? 'MAX' : 0;
  stats.maxDrawdown = Number(maxDD.toFixed(2));
  stats.avgWin = stats.winCount > 0 ? Number((grossWins / stats.winCount).toFixed(2)) : 0;
  stats.avgLoss = stats.lossCount > 0 ? Number((grossLosses / stats.lossCount).toFixed(2)) : 0;
  stats.winStreak = currentStreak;
  stats.maxWinStreak = maxStreak;
  stats.ruleAdherenceAvg = ruleCount > 0 ? Math.round(ruleAdherenceSum / ruleCount) : 100;
  stats.journalCompletionRate =
    stats.tradeCount > 0 ? Math.round((completedJournalCount / stats.tradeCount) * 100) : 100;
  stats.qualified = stats.tradeCount >= minTrades;

  const rComponent = Math.max(0, stats.totalR * 50);
  const winRateComponent = stats.winRate * 3;
  const ruleComponent = stats.ruleAdherenceAvg * 2;
  const streakBonus = Math.min(100, stats.maxWinStreak * 20);
  const ddPenalty =
    stats.maxDrawdown > 0 && startingBalance > 0
      ? (stats.maxDrawdown / startingBalance) * 200
      : 0;

  stats.score = Math.max(
    0,
    Math.round(rComponent + winRateComponent + ruleComponent + streakBonus - ddPenalty)
  );

  return stats;
}

function getTieBreakComparison(
  a: {
    winRate: number;
    maxDrawdown: number;
    tradeCount: number;
    joinedAt: number;
    targetHitTs: number;
  },
  b: {
    winRate: number;
    maxDrawdown: number;
    tradeCount: number;
    joinedAt: number;
    targetHitTs: number;
  },
  tieBreak: TieBreakRule = 'HIGHEST_WIN_RATE'
): number {
  switch (tieBreak) {
    case 'LOWEST_DRAWDOWN':
      if (Math.abs(a.maxDrawdown - b.maxDrawdown) > 0.0001) {
        return a.maxDrawdown - b.maxDrawdown;
      }
      return 0;
    case 'MOST_TRADES':
      if (b.tradeCount !== a.tradeCount) {
        return b.tradeCount - a.tradeCount;
      }
      return 0;
    case 'EARLIEST_TARGET': {
      const tsA = a.targetHitTs > 0 ? a.targetHitTs : Number.MAX_SAFE_INTEGER;
      const tsB = b.targetHitTs > 0 ? b.targetHitTs : Number.MAX_SAFE_INTEGER;
      if (tsA !== tsB) return tsA - tsB;
      return 0;
    }
    case 'HIGHEST_WIN_RATE':
    default:
      if (Math.abs(b.winRate - a.winRate) > 0.0001) {
        return b.winRate - a.winRate;
      }
      return 0;
  }
}

function findTargetAchievementTimestamp(
  sortedMemberTrades: CompetitionTrade[],
  targetRequired: number
): number {
  if (targetRequired <= 0) return 0;
  let running = 0;
  for (const t of sortedMemberTrades) {
    running += getTradeNetPnl(t);
    if (running >= targetRequired) {
      return getRealizationTs(t);
    }
  }
  return 0;
}

/**
 * SINGLE AUTHORITATIVE OFFICIAL COMPETITION RANKING ENGINE
 *
 * Primary ranking metric: REALIZED NET P&L (highest to lowest):
 *   1. Positive realized Net P&L (highest first)
 *   2. Zero Net P&L ($0.00 — including joined zero-trade participants)
 *   3. Negative realized Net P&L (least negative first)
 *
 * Supporting metrics (R-multiple, Return %, Win Rate, Trade Count, Profit Factor)
 * are preserved as supporting stats and NEVER override Net P&L for official ordering.
 * Official competition tieBreakRule only applies when Realized Net P&L is equal.
 */
export function computeOfficialLeaderboardRanks(
  arena: Arena,
  members: ArenaMember[],
  trades: CompetitionTrade[],
  nowMs: number = Date.now()
): LeaderboardEntry[] {
  const seenUids = new Set<string>();
  const acceptedMembers: ArenaMember[] = [];
  for (const m of members || []) {
    if (!m || !m.userId) continue;
    if (m.status && m.status !== 'accepted') continue;
    if (seenUids.has(m.userId)) continue;
    seenUids.add(m.userId);
    acceptedMembers.push(m);
  }

  const baseCap =
    arena.originalStartingCapital || arena.startingCapital || arena.startingBalance || 5000;
  const minTradesRequired = arena.minTrades ?? 3;
  const tz = resolveCompetitionTimezone(arena.timezone);
  const criteria: WinningCriteria = arena.winningCriteria || 'Profit Target';
  const tieBreak: TieBreakRule = arena.tieBreakRule || 'HIGHEST_WIN_RATE';
  const hasEnded =
    arena.status === 'completed' ||
    arena.status === 'closed' ||
    arena.state === 'ENDED' ||
    (typeof arena.endDate === 'number' && arena.endDate > 0 && nowMs >= arena.endDate);

  const rawTargetPct = arena.profitTargetPercent ?? 5;
  const rawTargetAmt =
    arena.profitTargetAmount !== undefined
      ? arena.profitTargetAmount
      : (baseCap * rawTargetPct) / 100;
  const targetEnabled = criteria !== 'Highest Return at Competition End' && rawTargetAmt > 0;
  const targetRequired = targetEnabled ? Number(rawTargetAmt) : 0;

  const winnerEvent = arena.winnerEvent;
  const verifiedWinnerIds = new Set<string>();
  if (winnerEvent?.winnerUserId) verifiedWinnerIds.add(winnerEvent.winnerUserId);
  if (Array.isArray(winnerEvent?.additionalWinners)) {
    for (const w of winnerEvent.additionalWinners) {
      if (w.userId) verifiedWinnerIds.add(w.userId);
    }
  }

  interface InternalScored {
    entry: LeaderboardEntry;
    tieMetrics: {
      winRate: number;
      maxDrawdown: number;
      tradeCount: number;
      joinedAt: number;
      targetHitTs: number;
    };
  }

  const scored: InternalScored[] = acceptedMembers.map((member) => {
    const memberClosedTrades = filterEligibleMemberTrades(trades, arena.id, member.userId);
    const chronTrades = [...memberClosedTrades].sort(
      (a, b) => getRealizationTs(a) - getRealizationTs(b)
    );
    const recentTrades = [...chronTrades].reverse();
    const liveStats = computeLiveParticipantStats(memberClosedTrades, baseCap, minTradesRequired);
    const enrichedMember: ArenaMember = { ...member, stats: liveStats };
    const elig = evaluateParticipantEligibility(arena, enrichedMember, trades, nowMs);

    let wins = 0;
    let losses = 0;
    let breakeven = 0;
    let grossWins = 0;
    let grossLosses = 0;

    const instMap = new Map<string, LeaderboardInstrumentStat>();
    const sessMap = new Map<string, LeaderboardSessionStat>();
    const dailyMap = new Map<string, LeaderboardDailyPnlItem>();

    for (const t of chronTrades) {
      const pnl = getTradeNetPnl(t);
      const resUpper = String(t.result || '').toUpperCase();
      const isWin =
        resUpper === 'WIN' || (resUpper !== 'LOSS' && resUpper !== 'BE' && resUpper !== 'BREAK EVEN' && pnl > 0);
      const isLoss =
        resUpper === 'LOSS' || (resUpper !== 'WIN' && resUpper !== 'BE' && resUpper !== 'BREAK EVEN' && pnl < 0);
      if (isWin) {
        wins++;
        grossWins += Math.max(0, pnl);
      } else if (isLoss) {
        losses++;
        grossLosses += Math.abs(Math.min(0, pnl));
      } else {
        breakeven++;
      }

      const market = (t.market || 'OTHER').trim() || 'OTHER';
      const inst = instMap.get(market) || { market, trades: 0, wins: 0, netPnl: 0 };
      inst.trades += 1;
      if (isWin) inst.wins += 1;
      inst.netPnl = Number((inst.netPnl + pnl).toFixed(2));
      instMap.set(market, inst);

      const session = (t.session || 'Other').trim() || 'Other';
      const sess = sessMap.get(session) || { session, trades: 0, wins: 0, netPnl: 0 };
      sess.trades += 1;
      if (isWin) sess.wins += 1;
      sess.netPnl = Number((sess.netPnl + pnl).toFixed(2));
      sessMap.set(session, sess);

      const ts = getRealizationTs(t);
      if (ts > 0) {
        const dayKey = getTradingDateKey(ts, tz);
        if (dayKey) {
          const day = dailyMap.get(dayKey) || { dateKey: dayKey, trades: 0, netPnl: 0 };
          day.trades += 1;
          day.netPnl = Number((day.netPnl + pnl).toFixed(2));
          dailyMap.set(dayKey, day);
        }
      }
    }

    const tradeCount = chronTrades.length;
    const winRate = tradeCount > 0 ? Number(((wins / tradeCount) * 100).toFixed(1)) : 0;
    const profitFactor =
      grossLosses > 0 ? Number((grossWins / grossLosses).toFixed(2)) : grossWins > 0 ? 99.9 : 0;
    const netPnl = tradeCount > 0 ? Number(elig.netPnl.toFixed(2)) : 0;
    const returnPct = tradeCount > 0 ? Number(elig.returnPct.toFixed(2)) : 0;
    const totalR = tradeCount > 0 ? Number(elig.totalR.toFixed(2)) : 0;

    const targetAchieved = Math.max(0, netPnl);
    const targetRemaining = targetEnabled
      ? Math.max(0, Number((targetRequired - netPnl).toFixed(2)))
      : 0;
    const targetPct =
      targetEnabled && targetRequired > 0
        ? Math.max(0, Math.min(100, Number(((netPnl / targetRequired) * 100).toFixed(1))))
        : 0;

    const isDisqualified = Boolean(elig.isDisqualified);
    const isVerifiedWinner = Boolean(
      !isDisqualified &&
        tradeCount > 0 &&
        winnerEvent &&
        verifiedWinnerIds.has(member.userId)
    );

    let statusLabel: LeaderboardEntry['statusLabel'] = 'Active';
    if (isDisqualified) {
      statusLabel = 'Disqualified';
    } else if (tradeCount === 0) {
      statusLabel = 'Active / No Trades Yet';
    } else if (isVerifiedWinner) {
      statusLabel = 'Winner';
    } else if (elig.eligibilityStatus === 'Target Achieved — Eligibility Pending') {
      statusLabel = 'Eligibility Pending';
    } else if (
      elig.hasHitProfitTarget &&
      elig.isEligibleForWin &&
      criteria !== 'Highest Return at Competition End'
    ) {
      statusLabel = 'Target Achieved';
    } else if (hasEnded) {
      statusLabel = 'Competition Completed';
    } else if (elig.isEligibleForWin) {
      statusLabel = 'Qualified';
    } else {
      statusLabel = 'Active';
    }

    let complianceText = 'In Progress';
    if (isDisqualified) {
      complianceText = member.disqualifiedRuleName
        ? `Breached: ${member.disqualifiedRuleName}`
        : 'Disqualified';
    } else if (tradeCount === 0) {
      complianceText = 'No Trades Yet';
    } else if (!elig.maxDrawdownRespected || !elig.dailyDrawdownRespected) {
      complianceText = 'Risk Limit Warning';
    } else if (elig.hasViolations) {
      complianceText = 'Under Review';
    } else if (elig.eligibilityStatus === 'Target Achieved — Eligibility Pending') {
      complianceText = 'Pending Min Rules';
    } else if (elig.isEligibleForWin) {
      complianceText = 'Fully Compliant';
    } else {
      complianceText = 'In Progress';
    }

    const targetHitTs =
      elig.targetHitTs || (targetEnabled ? findTargetAchievementTimestamp(chronTrades, targetRequired) : 0);

    const entry: LeaderboardEntry = {
      member: enrichedMember,
      userId: member.userId,
      displayName: member.displayName || 'Trader',
      officialRank: null,
      officialRankLabel: '—',
      isTied: false,
      isDisqualified,
      isVerifiedWinner,
      statusLabel,
      netPnl,
      returnPct,
      totalR,
      tradeCount,
      wins,
      losses,
      breakeven,
      winRate,
      profitFactor,
      maxDrawdown: Number((liveStats.maxDrawdown || 0).toFixed(2)),
      targetEnabled,
      targetRequired,
      targetAchieved,
      targetRemaining,
      targetPct,
      minTradesRequired,
      tradingDays: elig.tradingDays,
      eligibility: elig,
      complianceText,
      recentTrades,
      instrumentBreakdown: Array.from(instMap.values()).sort(
        (a, b) => b.trades - a.trades || b.netPnl - a.netPnl
      ),
      sessionBreakdown: Array.from(sessMap.values()).sort((a, b) => b.netPnl - a.netPnl),
      dailyPnl: Array.from(dailyMap.values()).sort((a, b) => b.dateKey.localeCompare(a.dateKey)),
    };

    return {
      entry,
      tieMetrics: {
        winRate,
        maxDrawdown: entry.maxDrawdown,
        tradeCount,
        joinedAt: member.joinedAt || 0,
        targetHitTs,
      },
    };
  });

  const eligiblePool = scored.filter((item) => !item.entry.isDisqualified);
  const disqualifiedPool = scored.filter((item) => item.entry.isDisqualified);

  const compareOfficial = (a: InternalScored, b: InternalScored): number => {
    // Final verified winner (only when legitimately finalized) holds official #1
    if (a.entry.isVerifiedWinner !== b.entry.isVerifiedWinner) {
      return a.entry.isVerifiedWinner ? -1 : 1;
    }
    if (a.entry.isVerifiedWinner && b.entry.isVerifiedWinner && winnerEvent) {
      if (a.entry.userId === winnerEvent.winnerUserId) return -1;
      if (b.entry.userId === winnerEvent.winnerUserId) return 1;
    }

    // Authoritative primary ranking metric: REALIZED NET P&L (highest to lowest)
    // Positive Net P&L > $0.00 (including zero-trade members) > Negative Net P&L
    if (Math.abs(b.entry.netPnl - a.entry.netPnl) > 0.0001) {
      return b.entry.netPnl - a.entry.netPnl;
    }

    // Equal Net P&L tie-breaking strictly per official competition rule
    const tb = getTieBreakComparison(a.tieMetrics, b.tieMetrics, tieBreak);
    if (Math.abs(tb) > 0.0001) return tb;

    return 0;
  };

  eligiblePool.sort((a, b) => {
    const cmp = compareOfficial(a, b);
    if (cmp !== 0) return cmp;
    if ((a.tieMetrics.joinedAt || 0) !== (b.tieMetrics.joinedAt || 0)) {
      return (a.tieMetrics.joinedAt || 0) - (b.tieMetrics.joinedAt || 0);
    }
    return a.entry.userId.localeCompare(b.entry.userId);
  });

  // Assign official ranks with exact tie detection (T-#N when genuinely tied)
  let idx = 0;
  while (idx < eligiblePool.length) {
    let endIdx = idx + 1;
    while (
      endIdx < eligiblePool.length &&
      compareOfficial(eligiblePool[idx], eligiblePool[endIdx]) === 0
    ) {
      endIdx++;
    }
    const isGroupTied = endIdx - idx > 1;
    const rankNum = idx + 1;
    for (let k = idx; k < endIdx; k++) {
      const target = eligiblePool[k].entry;
      target.officialRank = rankNum;
      target.isTied = isGroupTied;
      target.officialRankLabel = isGroupTied ? `T-#${rankNum}` : `#${rankNum}`;
      if (
        rankNum === 1 &&
        !target.isVerifiedWinner &&
        target.statusLabel === 'Active' &&
        target.tradeCount > 0 &&
        !hasEnded
      ) {
        target.statusLabel = 'Leading';
      }
    }
    idx = endIdx;
  }

  // Disqualified participants remain visibly labeled DQ at bottom with trade history preserved
  disqualifiedPool.sort((a, b) => b.entry.netPnl - a.entry.netPnl);
  for (const d of disqualifiedPool) {
    d.entry.officialRank = null;
    d.entry.isTied = false;
    d.entry.officialRankLabel = 'DQ';
  }

  return [...eligiblePool.map((x) => x.entry), ...disqualifiedPool.map((x) => x.entry)];
}

export function getTopThreePodiumMembers(entries: LeaderboardEntry[]): LeaderboardEntry[] {
  const eligible = (entries || []).filter((e) => !e.isDisqualified && e.officialRank !== null);
  if (eligible.length < 3) {
    return [];
  }
  return eligible.slice(0, 3);
}

export function sortLeaderboardEntries(
  entries: LeaderboardEntry[],
  sortBy: LeaderboardSortOption
): LeaderboardEntry[] {
  const list = [...entries];
  if (sortBy === 'current_rank') {
    return list;
  }

  list.sort((a, b) => {
    if (a.isDisqualified !== b.isDisqualified) {
      return a.isDisqualified ? 1 : -1;
    }
    switch (sortBy) {
      case 'highest_pnl':
        return b.netPnl - a.netPnl;
      case 'highest_return':
        return b.returnPct - a.returnPct;
      case 'win_rate':
        return b.winRate - a.winRate || b.tradeCount - a.tradeCount;
      case 'total_trades':
        return b.tradeCount - a.tradeCount || b.netPnl - a.netPnl;
      case 'target_progress':
        return b.targetPct - a.targetPct || b.netPnl - a.netPnl;
      default:
        return (a.officialRank ?? 9999) - (b.officialRank ?? 9999);
    }
  });
  return list;
}
