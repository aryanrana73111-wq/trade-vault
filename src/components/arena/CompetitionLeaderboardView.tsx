import React, { useEffect, useMemo, useState } from 'react';
import type {
  Arena,
  ArenaMember,
  CompetitionTrade,
  PrizeFulfillmentStatus,
  TieBreakRule,
  WinningCriteria,
} from '@/types';
import { PremiumCard, PremiumCardTone } from '@/components/ui/PremiumCard';
import { Button } from '@/components/ui/Button';
import { PrizePoolCard } from '@/components/arena/PrizePoolCard';
import { WinnerSpotlightCard } from '@/components/arena/CompetitionSpotlights';
import { calculateParticipantStats, resolveFreshParticipantAvatar } from '@/lib/arenaService';
import { formatCurrencyWithSymbol } from '@/lib/competitionRuleEngine';
import {
  evaluateParticipantEligibility,
  getTradingDateKey,
  resolveCompetitionTimezone,
  resolveMinimumTradingDaysRule,
  type EvaluatedParticipantEligibility,
} from '@/lib/minimumTradingDays';
import { format } from 'date-fns';
import {
  AlertTriangle,
  ArrowUpDown,
  Award,
  BarChart2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Crown,
  ExternalLink,
  Layers,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Target,
  TrendingDown,
  TrendingUp,
  Trophy,
  UserCheck,
} from 'lucide-react';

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

const SORT_LABELS: { value: LeaderboardSortOption; label: string }[] = [
  { value: 'current_rank', label: 'Official Rank' },
  { value: 'highest_pnl', label: 'Highest Net P&L' },
  { value: 'highest_return', label: 'Highest Return %' },
  { value: 'win_rate', label: 'Win Rate %' },
  { value: 'total_trades', label: 'Total Trades' },
  { value: 'target_progress', label: 'Profit Target Progress' },
];

function getRealizationTs(trade: CompetitionTrade): number {
  const anyT = trade as any;
  const candidates = [anyT.closeTimeUtc, anyT.closeTime, anyT.exitTime, anyT.closedAt, trade.date, trade.createdAt];
  for (const c of candidates) {
    const n = Number(c);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return 0;
}

function getTradeNetPnl(trade: CompetitionTrade): number {
  const anyT = trade as any;
  const candidate =
    anyT.realizedNetPnl !== undefined && anyT.realizedNetPnl !== null && anyT.realizedNetPnl !== ''
      ? anyT.realizedNetPnl
      : trade.pnl;
  const n = Number(candidate);
  return Number.isFinite(n) ? n : 0;
}

function filterEligibleMemberTrades(
  trades: CompetitionTrade[],
  arenaId: string,
  userId: string
): CompetitionTrade[] {
  return (trades || []).filter((t) => {
    if (!t || t.userId !== userId) return false;
    const anyT = t as any;
    if (anyT.isDeleted === true || (anyT.deletedAt !== undefined && anyT.deletedAt !== null && anyT.deletedAt !== false)) {
      return false;
    }
    const tradeCompId = anyT.competitionId || t.arenaId;
    if (tradeCompId && arenaId && tradeCompId !== arenaId) return false;
    const statusStr = String(t.status || 'Normal').toLowerCase();
    const resultStr = String(t.result || '').toUpperCase();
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
      resultStr === 'PENDING'
    ) {
      return false;
    }
    const rawPnl =
      anyT.realizedNetPnl !== undefined && anyT.realizedNetPnl !== null && anyT.realizedNetPnl !== ''
        ? anyT.realizedNetPnl
        : t.pnl;
    return rawPnl !== undefined && rawPnl !== null && rawPnl !== '' && Number.isFinite(Number(rawPnl));
  });
}

function getTieBreakComparison(
  a: {
    returnPct: number;
    winRate: number;
    maxDrawdown: number;
    tradeCount: number;
    joinedAt: number;
    targetHitTs: number;
  },
  b: {
    returnPct: number;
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
      return a.maxDrawdown - b.maxDrawdown;
    case 'MOST_TRADES':
      return b.tradeCount - a.tradeCount;
    case 'EARLIEST_TARGET': {
      const tsA = a.targetHitTs > 0 ? a.targetHitTs : Number.MAX_SAFE_INTEGER;
      const tsB = b.targetHitTs > 0 ? b.targetHitTs : Number.MAX_SAFE_INTEGER;
      if (tsA !== tsB) return tsA - tsB;
      return (a.joinedAt || 0) - (b.joinedAt || 0);
    }
    case 'HIGHEST_WIN_RATE':
    default:
      return b.winRate - a.winRate;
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

export function computeOfficialLeaderboardRanks(
  arena: Arena,
  members: ArenaMember[],
  trades: CompetitionTrade[],
  nowMs: number = Date.now()
): LeaderboardEntry[] {
  const acceptedMembers = (members || []).filter((m) => !m.status || m.status === 'accepted');
  const baseCap = arena.originalStartingCapital || arena.startingCapital || arena.startingBalance || 5000;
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
    arena.profitTargetAmount !== undefined ? arena.profitTargetAmount : (baseCap * rawTargetPct) / 100;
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
    primaryScore: number;
    secondaryScore: number;
    tieMetrics: {
      returnPct: number;
      winRate: number;
      maxDrawdown: number;
      tradeCount: number;
      joinedAt: number;
      targetHitTs: number;
    };
  }

  const scored: InternalScored[] = acceptedMembers.map((member) => {
    const memberClosedTrades = filterEligibleMemberTrades(trades, arena.id, member.userId);
    const chronTrades = [...memberClosedTrades].sort((a, b) => getRealizationTs(a) - getRealizationTs(b));
    const recentTrades = [...chronTrades].reverse();
    const liveStats = calculateParticipantStats(memberClosedTrades, baseCap, minTradesRequired);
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
      const isWin = resUpper === 'WIN' || (resUpper !== 'LOSS' && resUpper !== 'BE' && pnl > 0);
      const isLoss = resUpper === 'LOSS' || (resUpper !== 'WIN' && resUpper !== 'BE' && pnl < 0);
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
    const netPnl = Number(elig.netPnl.toFixed(2));
    const returnPct = Number(elig.returnPct.toFixed(2));
    const totalR = Number(elig.totalR.toFixed(2));

    const targetAchieved = Math.max(0, netPnl);
    const targetRemaining = targetEnabled ? Math.max(0, Number((targetRequired - netPnl).toFixed(2))) : 0;
    const targetPct =
      targetEnabled && targetRequired > 0
        ? Math.max(0, Math.min(100, Number(((netPnl / targetRequired) * 100).toFixed(1))))
        : 0;

    const isDisqualified = Boolean(elig.isDisqualified);
    const isVerifiedWinner = Boolean(winnerEvent && verifiedWinnerIds.has(member.userId));

    let statusLabel: LeaderboardEntry['statusLabel'] = 'Active';
    if (isVerifiedWinner) {
      statusLabel = 'Winner';
    } else if (isDisqualified) {
      statusLabel = 'Disqualified';
    } else if (elig.eligibilityStatus === 'Target Achieved — Eligibility Pending') {
      statusLabel = 'Eligibility Pending';
    } else if (elig.hasHitProfitTarget && elig.isEligibleForWin && criteria !== 'Highest Return at Competition End') {
      statusLabel = 'Target Achieved';
    } else if (hasEnded) {
      statusLabel = 'Competition Completed';
    } else if (elig.isEligibleForWin) {
      statusLabel = 'Qualified';
    } else {
      statusLabel = 'Active';
    }

    let complianceText = 'Compliant';
    if (isDisqualified) {
      complianceText = member.disqualifiedRuleName
        ? `Breached: ${member.disqualifiedRuleName}`
        : 'Disqualified';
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

    const targetHitTs = elig.targetHitTs || (targetEnabled ? findTargetAchievementTimestamp(chronTrades, targetRequired) : 0);

    // Authoritative primary ranking score per winning criteria + scoring mode (supports negative values without 0-clamping)
    const metricScore = Number.isFinite(elig.scoringMetric) ? elig.scoringMetric : returnPct;
    let primaryScore = metricScore;
    let secondaryScore = elig.isEligibleForWin ? 1 : 0;
    if (criteria === 'Profit Target' || criteria === 'Profit Target + Risk Compliance') {
      // Eligible target achievers rank above pending target achievers, who rank above active non-target traders
      const complianceTier =
        criteria === 'Profit Target + Risk Compliance'
          ? elig.maxDrawdownRespected && elig.dailyDrawdownRespected && !elig.hasViolations
            ? 1
            : 0
          : 1;
      if (elig.hasHitProfitTarget && elig.isEligibleForWin && complianceTier === 1) {
        primaryScore = 2_000_000 + metricScore;
      } else if (elig.hasHitProfitTarget && complianceTier === 1) {
        primaryScore = 1_000_000 + metricScore;
      } else {
        primaryScore = metricScore;
      }
      secondaryScore = elig.isEligibleForWin ? 1 : 0;
    } else {
      // Highest Return at Competition End
      primaryScore = metricScore;
      secondaryScore = elig.isEligibleForWin ? 1 : 0;
    }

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
      instrumentBreakdown: Array.from(instMap.values()).sort((a, b) => b.trades - a.trades || b.netPnl - a.netPnl),
      sessionBreakdown: Array.from(sessMap.values()).sort((a, b) => b.netPnl - a.netPnl),
      dailyPnl: Array.from(dailyMap.values()).sort((a, b) => b.dateKey.localeCompare(a.dateKey)),
    };

    return {
      entry,
      primaryScore,
      secondaryScore,
      tieMetrics: {
        returnPct,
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
    // Verified winner event takes explicit precedence when finalized
    if (a.entry.isVerifiedWinner !== b.entry.isVerifiedWinner) {
      return a.entry.isVerifiedWinner ? -1 : 1;
    }
    if (a.entry.isVerifiedWinner && b.entry.isVerifiedWinner && winnerEvent) {
      if (a.entry.userId === winnerEvent.winnerUserId) return -1;
      if (b.entry.userId === winnerEvent.winnerUserId) return 1;
    }
    // Active traders with executed trades rank above zero-trade members (prevents 0-trade inactive user appearing as #1 above negative traders)
    const hasTradesA = a.entry.tradeCount > 0 ? 1 : 0;
    const hasTradesB = b.entry.tradeCount > 0 ? 1 : 0;
    if (hasTradesA !== hasTradesB) {
      return hasTradesB - hasTradesA;
    }
    if (Math.abs(b.primaryScore - a.primaryScore) > 0.0001) {
      return b.primaryScore - a.primaryScore;
    }
    if (b.secondaryScore !== a.secondaryScore) {
      return b.secondaryScore - a.secondaryScore;
    }
    const tb = getTieBreakComparison(a.tieMetrics, b.tieMetrics, tieBreak);
    if (Math.abs(tb) > 0.0001) return tb;
    if (Math.abs(b.tieMetrics.returnPct - a.tieMetrics.returnPct) > 0.0001) {
      return b.tieMetrics.returnPct - a.tieMetrics.returnPct;
    }
    return 0;
  };

  eligiblePool.sort((a, b) => {
    const cmp = compareOfficial(a, b);
    if (cmp !== 0) return cmp;
    return (a.tieMetrics.joinedAt || 0) - (b.tieMetrics.joinedAt || 0);
  });

  // Assign official ranks with exact tie detection
  let idx = 0;
  while (idx < eligiblePool.length) {
    let endIdx = idx + 1;
    while (endIdx < eligiblePool.length && compareOfficial(eligiblePool[idx], eligiblePool[endIdx]) === 0) {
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
    // Keep disqualified participants separated at the bottom even under display sorting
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

function ParticipantAvatar({
  userId,
  displayName,
  fallbackUrl,
  sizeClass = 'w-11 h-11',
  ringClass = 'ring-white/20',
}: {
  userId: string;
  displayName: string;
  fallbackUrl?: string;
  sizeClass?: string;
  ringClass?: string;
}) {
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(fallbackUrl);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setBroken(false);
    setAvatarUrl(fallbackUrl);
    let cancelled = false;
    resolveFreshParticipantAvatar(userId, fallbackUrl).then((url) => {
      if (!cancelled && url) {
        setAvatarUrl(url);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [userId, fallbackUrl]);

  const initials = (displayName || 'T').slice(0, 2).toUpperCase();

  if (avatarUrl && !avatarUrl.startsWith('blob:') && !broken) {
    return (
      <img
        src={avatarUrl}
        alt={displayName}
        onError={() => setBroken(true)}
        className={`${sizeClass} rounded-2xl object-cover ring-2 ${ringClass} bg-slate-900 shrink-0`}
        referrerPolicy="no-referrer"
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-2xl bg-gradient-to-br from-slate-700 to-slate-900 text-white font-black text-sm flex items-center justify-center ring-2 ${ringClass} shrink-0`}
    >
      {initials}
    </div>
  );
}

function getCardTone(entry: LeaderboardEntry): PremiumCardTone {
  if (entry.isDisqualified) return 'red';
  if (entry.isVerifiedWinner || entry.officialRank === 1) return 'gold';
  if (entry.statusLabel === 'Target Achieved' || entry.statusLabel === 'Qualified') return 'green';
  if (entry.statusLabel === 'Eligibility Pending' || entry.statusLabel === 'Leading') return 'blue';
  return 'neutral';
}

function getStatusPillClasses(status: LeaderboardEntry['statusLabel']): string {
  switch (status) {
    case 'Winner':
      return 'bg-amber-400 text-slate-950 border-amber-300';
    case 'Disqualified':
      return 'bg-rose-600/90 text-white border-rose-400/50';
    case 'Target Achieved':
      return 'bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/35 dark:border-emerald-400/40';
    case 'Eligibility Pending':
      return 'bg-amber-500/15 dark:bg-amber-500/20 text-amber-800 dark:text-amber-200 border-amber-500/35 dark:border-amber-400/40';
    case 'Qualified':
      return 'bg-teal-500/15 dark:bg-teal-500/20 text-teal-700 dark:text-teal-300 border-teal-500/35 dark:border-teal-400/40';
    case 'Leading':
      return 'bg-sky-500/15 dark:bg-sky-500/20 text-sky-700 dark:text-sky-200 border-sky-500/35 dark:border-sky-400/40';
    case 'Competition Completed':
      return 'bg-slate-100 dark:bg-slate-600/40 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-400/30';
    case 'Active':
    default:
      return 'bg-blue-500/15 dark:bg-blue-500/20 text-blue-700 dark:text-blue-200 border-blue-500/35 dark:border-blue-400/40';
  }
}

export interface CompetitionLeaderboardViewProps {
  arena: Arena;
  members: ArenaMember[];
  trades: CompetitionTrade[];
  currentUserId?: string;
  isHost: boolean;
  onEditPrizePool: () => void;
  onUpdatePrizeFulfillment?: (status: PrizeFulfillmentStatus) => Promise<void>;
  onInspectTrader: (member: ArenaMember) => void;
}

export function CompetitionLeaderboardView({
  arena,
  members,
  trades,
  currentUserId,
  isHost,
  onEditPrizePool,
  onUpdatePrizeFulfillment,
  onInspectTrader,
}: CompetitionLeaderboardViewProps) {
  const [sortBy, setSortBy] = useState<LeaderboardSortOption>('current_rank');
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);

  const currency = arena.currency || 'USD';
  const minDaysRule = resolveMinimumTradingDaysRule(arena);

  const officialEntries = useMemo(
    () => computeOfficialLeaderboardRanks(arena, members, trades),
    [arena, members, trades]
  );

  const sortedEntries = useMemo(
    () => sortLeaderboardEntries(officialEntries, sortBy),
    [officialEntries, sortBy]
  );

  const podiumEntries = useMemo(
    () => getTopThreePodiumMembers(officialEntries),
    [officialEntries]
  );

  const rankedMembersForSpotlight = useMemo(
    () => officialEntries.map((e) => e.member),
    [officialEntries]
  );

  const formatSignedCurrency = (val: number) =>
    val >= 0
      ? `+${formatCurrencyWithSymbol(val, currency, 2)}`
      : `-${formatCurrencyWithSymbol(Math.abs(val), currency, 2)}`;

  // Re-order podium visually on desktop as #2 (left), #1 (center & elevated), #3 (right)
  const podiumVisualOrder = useMemo(() => {
    if (podiumEntries.length < 3) return [];
    return [
      { entry: podiumEntries[1], slot: 2 },
      { entry: podiumEntries[0], slot: 1 },
      { entry: podiumEntries[2], slot: 3 },
    ];
  }, [podiumEntries]);

  return (
    <div className="space-y-5">
      {/* 1. Prize Pool Banner (always rendered — prompts host if unconfigured) */}
      <PrizePoolCard
        variant="banner"
        arena={arena}
        isHost={isHost}
        onEdit={onEditPrizePool}
        onUpdateFulfillment={onUpdatePrizeFulfillment}
      />

      {/* 2. Verified Winner / Leader Spotlight */}
      <WinnerSpotlightCard
        arena={arena}
        rankedMembers={rankedMembersForSpotlight}
        trades={trades}
      />

      {/* 3. Top 3 Podium (ONLY when >= 3 eligible non-disqualified participants exist) */}
      {podiumVisualOrder.length === 3 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Crown className="w-3.5 h-3.5 text-amber-400" />
              Official Top 3 Podium
            </h3>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Criteria: {arena.winningCriteria || 'Profit Target'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
            {podiumVisualOrder.map(({ entry, slot }) => {
              const isGold = slot === 1;
              const isSilver = slot === 2;
              const tone: PremiumCardTone = isGold ? 'gold' : isSilver ? 'blue' : 'purple';
              const badgeColor = isGold
                ? 'bg-amber-400 text-slate-950'
                : isSilver
                ? 'bg-slate-200 text-slate-900'
                : 'bg-orange-400/90 text-slate-950';
              const ringColor = isGold
                ? 'ring-amber-400'
                : isSilver
                ? 'ring-slate-300'
                : 'ring-orange-400';

              return (
                <PremiumCard
                  key={entry.userId}
                  tone={tone}
                  striped={true}
                  glow={isGold}
                  interactive={true}
                  onClick={() => onInspectTrader(entry.member)}
                  className={`cursor-pointer ${
                    isGold
                      ? 'p-5 sm:p-6 md:-mt-3 border border-amber-400/45 order-first md:order-none'
                      : 'p-4 sm:p-5 border border-slate-200/80 dark:border-white/10'
                  }`}
                >
                  <div className="flex flex-col items-center text-center space-y-3">
                    <div className="relative">
                      <ParticipantAvatar
                        userId={entry.userId}
                        displayName={entry.displayName}
                        fallbackUrl={entry.member.photoURL}
                        sizeClass={isGold ? 'w-16 h-16' : 'w-13 h-13'}
                        ringClass={ringColor}
                      />
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black absolute -bottom-1.5 -right-2 shadow ${badgeColor}`}
                      >
                        {entry.officialRankLabel}
                      </span>
                    </div>

                    <div className="min-w-0 w-full">
                      <div className="flex items-center justify-center gap-1.5">
                        {isGold && <Crown className="w-4 h-4 text-amber-500 dark:text-amber-300 shrink-0" />}
                        <h4 className="font-black text-slate-900 dark:text-white text-sm sm:text-base truncate">
                          {entry.displayName}
                        </h4>
                      </div>
                      <div className="mt-1 flex items-center justify-center gap-1.5 flex-wrap">
                        <span
                          className={`px-2 py-0.5 rounded-full border text-[10px] font-extrabold uppercase tracking-wider ${getStatusPillClasses(
                            entry.statusLabel
                          )}`}
                        >
                          {entry.statusLabel}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 w-full rounded-xl bg-slate-50/90 dark:bg-black/40 border border-slate-200/80 dark:border-white/10 p-2.5 text-center tabular-nums">
                      <div>
                        <span className="text-[9px] uppercase text-slate-500 dark:text-slate-400 font-bold block">Return</span>
                        <span
                          className={`text-xs font-mono font-black ${
                            entry.returnPct >= 0 ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-300'
                          }`}
                        >
                          {entry.returnPct >= 0 ? `+${entry.returnPct.toFixed(2)}%` : `${entry.returnPct.toFixed(2)}%`}
                        </span>
                      </div>
                      <div>
                        <span className="text-[9px] uppercase text-slate-500 dark:text-slate-400 font-bold block">Net P&L</span>
                        <span
                          className={`text-xs font-mono font-black truncate block ${
                            entry.netPnl >= 0 ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-300'
                          }`}
                        >
                          {formatSignedCurrency(entry.netPnl)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[9px] uppercase text-slate-500 dark:text-slate-400 font-bold block">Win Rate</span>
                        <span className="text-xs font-mono font-black text-sky-600 dark:text-sky-300">{entry.winRate}%</span>
                      </div>
                    </div>
                  </div>
                </PremiumCard>
              );
            })}
          </div>
        </div>
      )}

      {/* 4. Rankings Header & Display Sort Control */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
              Official Competition Standings
            </h2>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              {officialEntries.length} Participant{officialEntries.length === 1 ? '' : 's'}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Official Rank reflects <strong>{arena.winningCriteria || 'Profit Target'}</strong>
            {minDaysRule.enabled ? ` • Min ${minDaysRule.requiredDays} trading day${minDaysRule.requiredDays === 1 ? '' : 's'}` : ''}
            {' '}• Min {arena.minTrades ?? 3} trades. Display Sort reorders cards without changing Official Rank.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1 whitespace-nowrap">
            <ArrowUpDown className="w-3.5 h-3.5" />
            Display Sort:
          </span>
          <select
            aria-label="Display Sort"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as LeaderboardSortOption)}
            className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100 cursor-pointer"
          >
            {SORT_LABELS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 5. Large Participant Cards */}
      {sortedEntries.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center text-xs text-slate-400">
          No participants registered in this competition yet.
        </div>
      ) : (
        <div className="space-y-4">
          {sortedEntries.map((entry) => {
            const isExpanded = expandedUserId === entry.userId;
            const isCurrentUser = entry.userId === currentUserId;
            const isOwner = entry.userId === arena.ownerId;
            const canShowProfileDate =
              isCurrentUser || isHost || entry.member.sharingPermissions?.profile !== false;
            const canShowPerformance =
              isCurrentUser || isHost || entry.member.sharingPermissions?.performance !== false;
            const canShowTradeDetails =
              isCurrentUser || isHost || entry.member.sharingPermissions?.tradeDetails !== false;

            const tone = getCardTone(entry);

            return (
              <PremiumCard
                key={entry.userId}
                tone={tone}
                striped={true}
                glow={entry.isVerifiedWinner || entry.officialRank === 1 || entry.isDisqualified}
                interactive={true}
                className="p-4 sm:p-5 transition-all"
              >
                {/* Card Click Header / Main Scorecard */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setExpandedUserId((prev) => (prev === entry.userId ? null : entry.userId))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setExpandedUserId((prev) => (prev === entry.userId ? null : entry.userId));
                    }
                  }}
                  className="space-y-4 cursor-pointer text-left focus:outline-none"
                >
                  {/* Top Row: Rank Badge + Avatar + Identity + Status Pill */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div
                        className={`px-2.5 py-1.5 rounded-xl font-mono font-black text-xs shrink-0 border ${
                          entry.isDisqualified
                            ? 'bg-rose-500/15 dark:bg-rose-600/30 text-rose-700 dark:text-rose-200 border-rose-400/50'
                            : entry.officialRank === 1
                            ? 'bg-amber-400 text-slate-950 border-amber-300'
                            : entry.officialRank === 2
                            ? 'bg-slate-200 text-slate-950 border-slate-300'
                            : entry.officialRank === 3
                            ? 'bg-orange-400/90 text-slate-950 border-orange-300'
                            : 'bg-slate-100 dark:bg-black/45 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-white/15'
                        }`}
                      >
                        Official {entry.officialRankLabel}
                      </div>

                      <ParticipantAvatar
                        userId={entry.userId}
                        displayName={entry.displayName}
                        fallbackUrl={entry.member.photoURL}
                        sizeClass="w-11 h-11"
                        ringClass={entry.officialRank === 1 ? 'ring-amber-400' : 'ring-slate-300 dark:ring-white/20'}
                      />

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
                            {entry.displayName}
                          </h3>
                          {isCurrentUser && (
                            <span className="px-1.5 py-0.5 rounded bg-sky-500/15 dark:bg-sky-500/25 border border-sky-500/35 dark:border-sky-400/40 text-sky-700 dark:text-sky-200 text-[10px] font-bold">
                              You
                            </span>
                          )}
                          {isOwner && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 dark:bg-amber-400/20 border border-amber-400/40 dark:border-amber-300/35 text-amber-800 dark:text-amber-200 text-[10px] font-bold">
                              HOST
                            </span>
                          )}
                          {entry.isTied && !entry.isDisqualified && (
                            <span className="px-1.5 py-0.5 rounded bg-purple-500/15 dark:bg-purple-500/25 border border-purple-400/40 text-purple-700 dark:text-purple-200 text-[10px] font-bold">
                              Tied
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-300/80 flex items-center gap-2 flex-wrap mt-0.5">
                          {canShowProfileDate && entry.member.joinedAt ? (
                            <span className="flex items-center gap-1">
                              <Clock className="w-3 h-3 text-slate-400" />
                              Joined {format(new Date(entry.member.joinedAt), 'MMM d, yyyy')}
                            </span>
                          ) : (
                            <span className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                              <Lock className="w-3 h-3" /> Profile date hidden
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-start sm:self-center shrink-0">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[10px] font-black uppercase tracking-wider ${getStatusPillClasses(
                          entry.statusLabel
                        )}`}
                      >
                        {entry.isVerifiedWinner ? (
                          <Trophy className="w-3 h-3" />
                        ) : entry.isDisqualified ? (
                          <ShieldAlert className="w-3 h-3" />
                        ) : (
                          <UserCheck className="w-3 h-3" />
                        )}
                        {entry.statusLabel}
                      </span>

                      <span className="p-1.5 rounded-lg bg-slate-100 dark:bg-black/35 border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300">
                        {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </span>
                    </div>
                  </div>

                  {/* Primary Metrics Row */}
                  {canShowPerformance ? (
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 tabular-nums">
                      <div className="p-2.5 rounded-xl bg-slate-50/90 dark:bg-black/40 border border-slate-200/80 dark:border-white/10">
                        <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block">Net P&L</span>
                        <span
                          className={`text-sm font-mono font-black mt-0.5 block ${
                            entry.netPnl >= 0 ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-300'
                          }`}
                        >
                          {formatSignedCurrency(entry.netPnl)}
                        </span>
                      </div>

                      <div className="p-2.5 rounded-xl bg-slate-50/90 dark:bg-black/40 border border-slate-200/80 dark:border-white/10">
                        <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block">Return %</span>
                        <span
                          className={`text-sm font-mono font-black mt-0.5 block ${
                            entry.returnPct >= 0 ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-300'
                          }`}
                        >
                          {entry.returnPct >= 0 ? `+${entry.returnPct.toFixed(2)}%` : `${entry.returnPct.toFixed(2)}%`}
                        </span>
                      </div>

                      <div className="p-2.5 rounded-xl bg-slate-50/90 dark:bg-black/40 border border-slate-200/80 dark:border-white/10">
                        <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block">Total R</span>
                        <span
                          className={`text-sm font-mono font-black mt-0.5 block ${
                            entry.totalR >= 0 ? 'text-sky-600 dark:text-sky-300' : 'text-rose-600 dark:text-rose-300'
                          }`}
                        >
                          {entry.totalR >= 0 ? `+${entry.totalR}R` : `${entry.totalR}R`}
                        </span>
                      </div>

                      <div className="p-2.5 rounded-xl bg-slate-50/90 dark:bg-black/40 border border-slate-200/80 dark:border-white/10">
                        <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block">Trades (W/L/BE)</span>
                        <span className="text-sm font-mono font-black text-slate-900 dark:text-white mt-0.5 block">
                          {entry.tradeCount}{' '}
                          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-300">
                            ({entry.wins}/{entry.losses}/{entry.breakeven})
                          </span>
                        </span>
                      </div>

                      <div className="p-2.5 rounded-xl bg-slate-50/90 dark:bg-black/40 border border-slate-200/80 dark:border-white/10">
                        <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block">Win Rate</span>
                        <span className="text-sm font-mono font-black text-amber-600 dark:text-amber-300 mt-0.5 block">
                          {entry.winRate}%
                        </span>
                      </div>

                      <div className="p-2.5 rounded-xl bg-slate-50/90 dark:bg-black/40 border border-slate-200/80 dark:border-white/10">
                        <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block">Profit Factor</span>
                        <span className="text-sm font-mono font-black text-slate-900 dark:text-white mt-0.5 block">
                          {entry.profitFactor >= 99 ? '∞' : entry.profitFactor.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="p-3 rounded-xl bg-slate-50/90 dark:bg-black/35 border border-slate-200/80 dark:border-white/10 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
                      <Lock className="w-4 h-4 text-slate-400" />
                      <span>Performance telemetry is private per participant sharing settings.</span>
                    </div>
                  )}

                  {/* Profit Target Progress Bar + Compliance Strip */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
                    <div className="lg:col-span-6 p-3 rounded-xl bg-slate-50/90 dark:bg-black/35 border border-slate-200/80 dark:border-white/10 space-y-1.5 tabular-nums">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                          <Target className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          Profit Target Progress
                        </span>
                        {entry.targetEnabled ? (
                          <span className="font-mono font-black text-emerald-600 dark:text-emerald-300">{entry.targetPct.toFixed(1)}%</span>
                        ) : (
                          <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">Highest Return Mode</span>
                        )}
                      </div>
                      <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 dark:to-teal-300 transition-all duration-300"
                          style={{ width: `${entry.targetEnabled ? entry.targetPct : 0}%` }}
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-600 dark:text-slate-300 font-mono">
                        <span>
                          Required: <strong>{entry.targetEnabled ? formatCurrencyWithSymbol(entry.targetRequired, currency) : 'N/A'}</strong>
                        </span>
                        <span>
                          Achieved: <strong>{formatCurrencyWithSymbol(entry.targetAchieved, currency)}</strong>
                        </span>
                        <span>
                          Remaining: <strong>{entry.targetEnabled ? formatCurrencyWithSymbol(entry.targetRemaining, currency) : '—'}</strong>
                        </span>
                      </div>
                    </div>

                    <div className="lg:col-span-6 grid grid-cols-3 gap-2 text-xs tabular-nums">
                      <div className="p-2.5 rounded-xl bg-slate-50/90 dark:bg-black/35 border border-slate-200/80 dark:border-white/10">
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-semibold">Trading Days</span>
                        <span
                          className={`font-mono font-bold mt-0.5 block ${
                            entry.tradingDays.isMet ? 'text-emerald-600 dark:text-emerald-300' : 'text-amber-600 dark:text-amber-300'
                          }`}
                        >
                          {entry.tradingDays.isEnabled
                            ? `${entry.tradingDays.completedTradingDays}/${entry.tradingDays.requiredTradingDays}`
                            : `${entry.tradingDays.completedTradingDays}d`}
                        </span>
                      </div>

                      <div className="p-2.5 rounded-xl bg-slate-50/90 dark:bg-black/35 border border-slate-200/80 dark:border-white/10">
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-semibold">Min Trades</span>
                        <span
                          className={`font-mono font-bold mt-0.5 block ${
                            entry.eligibility.meetsMinTrades ? 'text-emerald-600 dark:text-emerald-300' : 'text-amber-600 dark:text-amber-300'
                          }`}
                        >
                          {entry.tradeCount}/{entry.minTradesRequired}
                        </span>
                      </div>

                      <div className="p-2.5 rounded-xl bg-slate-50/90 dark:bg-black/35 border border-slate-200/80 dark:border-white/10">
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-semibold">Compliance</span>
                        <span
                          className={`font-bold text-[11px] mt-0.5 block truncate ${
                            entry.isDisqualified
                              ? 'text-rose-600 dark:text-rose-300'
                              : entry.eligibility.hasViolations
                              ? 'text-amber-600 dark:text-amber-300'
                              : 'text-emerald-600 dark:text-emerald-300'
                          }`}
                        >
                          {entry.complianceText}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Expandable Participant Trade Performance Details */}
                {isExpanded && (
                  <div className="mt-4 pt-4 border-t border-slate-200 dark:border-white/10 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                        <BarChart2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-300" />
                        Participant Trade Performance Details
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={(e) => {
                          e.stopPropagation();
                          onInspectTrader(entry.member);
                        }}
                        className="h-8 text-xs gap-1.5 border-slate-300 dark:border-white/20 bg-white dark:bg-black/35 text-slate-800 dark:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Open Full Profile
                      </Button>
                    </div>

                    {!canShowTradeDetails ? (
                      <div className="p-4 rounded-xl bg-slate-50/90 dark:bg-black/40 border border-slate-200/80 dark:border-white/10 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
                        <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                        <span>Detailed trade executions and instrument breakdowns are hidden by participant privacy preferences.</span>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                        {/* Recent Trades */}
                        <div className="lg:col-span-7 p-3.5 rounded-xl bg-slate-50/90 dark:bg-black/40 border border-slate-200/80 dark:border-white/10 space-y-2.5">
                          <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                            Recent Competition Trades ({entry.recentTrades.length})
                          </h4>
                          {entry.recentTrades.length === 0 ? (
                            <p className="text-xs text-slate-500 dark:text-slate-400 py-3">No closed competition trades recorded yet.</p>
                          ) : (
                            <div className="divide-y divide-slate-200 dark:divide-white/10 max-h-60 overflow-y-auto pr-1">
                              {entry.recentTrades.slice(0, 8).map((trade) => {
                                const pnl = getTradeNetPnl(trade);
                                const ts = getRealizationTs(trade);
                                return (
                                  <div
                                    key={trade.id}
                                    className="py-2 flex items-center justify-between gap-2 text-xs tabular-nums"
                                  >
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5">
                                        <span className="font-bold text-slate-900 dark:text-white">{trade.market || 'Symbol'}</span>
                                        <span
                                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                            trade.direction === 'BUY'
                                              ? 'bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                              : 'bg-rose-500/15 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300'
                                          }`}
                                        >
                                          {trade.direction}
                                        </span>
                                        <span className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-white/10 text-slate-700 dark:text-slate-200 text-[9px] font-semibold">
                                          {trade.result || (pnl > 0 ? 'WIN' : pnl < 0 ? 'LOSS' : 'BE')}
                                        </span>
                                      </div>
                                      <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                                        {ts > 0 ? format(new Date(ts), 'MMM d, yyyy HH:mm') : '—'}
                                        {trade.session ? ` • ${trade.session}` : ''}
                                      </div>
                                    </div>
                                    <div
                                      className={`font-mono font-bold shrink-0 ${
                                        pnl >= 0 ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-300'
                                      }`}
                                    >
                                      {formatSignedCurrency(pnl)}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* Instrument, Session, Daily P&L & Compliance Summary */}
                        <div className="lg:col-span-5 space-y-3">
                          <div className="p-3.5 rounded-xl bg-slate-50/90 dark:bg-black/40 border border-slate-200/80 dark:border-white/10 space-y-2">
                            <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                              <Layers className="w-3.5 h-3.5 text-sky-600 dark:text-sky-300" />
                              Instrument Breakdown
                            </h4>
                            {entry.instrumentBreakdown.length === 0 ? (
                              <p className="text-xs text-slate-500 dark:text-slate-400">No instrument activity yet.</p>
                            ) : (
                              <div className="space-y-1.5 text-xs tabular-nums">
                                {entry.instrumentBreakdown.slice(0, 4).map((inst) => (
                                  <div key={inst.market} className="flex items-center justify-between gap-2">
                                    <span className="text-slate-800 dark:text-slate-200 font-semibold truncate">
                                      {inst.market}{' '}
                                      <span className="text-[10px] text-slate-500 dark:text-slate-400">({inst.trades}t)</span>
                                    </span>
                                    <span
                                      className={`font-mono font-bold ${
                                        inst.netPnl >= 0 ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-300'
                                      }`}
                                    >
                                      {formatSignedCurrency(inst.netPnl)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="p-3.5 rounded-xl bg-slate-50/90 dark:bg-black/40 border border-slate-200/80 dark:border-white/10 space-y-2">
                            <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                              <Calendar className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-300" />
                              Daily P&L & Qualifying Days ({entry.tradingDays.qualifyingTradingDates.length})
                            </h4>
                            {entry.dailyPnl.length === 0 ? (
                              <p className="text-xs text-slate-500 dark:text-slate-400">No daily P&L records yet.</p>
                            ) : (
                              <div className="space-y-1.5 text-xs tabular-nums">
                                {entry.dailyPnl.slice(0, 4).map((d) => (
                                  <div key={d.dateKey} className="flex items-center justify-between gap-2">
                                    <span className="text-slate-800 dark:text-slate-200 font-mono">{d.dateKey}</span>
                                    <span
                                      className={`font-mono font-bold ${
                                        d.netPnl >= 0 ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-300'
                                      }`}
                                    >
                                      {formatSignedCurrency(d.netPnl)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="p-3 rounded-xl bg-slate-50/90 dark:bg-black/40 border border-slate-200/80 dark:border-white/10 flex items-start gap-2 text-[11px]">
                            {entry.isDisqualified ? (
                              <AlertTriangle className="w-4 h-4 text-rose-500 dark:text-rose-400 shrink-0 mt-0.5" />
                            ) : (
                              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                            )}
                            <div className="text-slate-600 dark:text-slate-300">
                              <span className="font-bold text-slate-900 dark:text-white block">{entry.eligibility.eligibilityStatus}</span>
                              <span>
                                Max DD: {formatCurrencyWithSymbol(entry.maxDrawdown, currency)} • Sessions:{' '}
                                {entry.sessionBreakdown.map((s) => s.session).slice(0, 3).join(', ') || 'None'}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </PremiumCard>
            );
          })}
        </div>
      )}
    </div>
  );
}
