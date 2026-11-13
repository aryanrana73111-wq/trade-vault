import React from 'react';
import {
  Arena,
  ArenaMember,
  CompetitionTrade,
  CompetitionViolation,
  WinningCriteria,
  TieBreakRule
} from '@/types';
import { PremiumCard } from '@/components/ui/PremiumCard';
import {
  formatCurrencyWithSymbol,
  calculateCapitalPercentage
} from '@/lib/competitionRuleEngine';
import { Trophy, Crown, ShieldAlert, AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import { format } from 'date-fns';

export type WinnerSpotlightStatus =
  | 'Current Leader'
  | 'Profit Target Achieved'
  | 'Provisional Winner'
  | 'Final Winner';

export interface EvaluatedWinnerSpotlight {
  status: WinnerSpotlightStatus;
  member: ArenaMember;
  rank: number;
  netPnl: number;
  returnPct: number;
  totalR: number;
  tradeCount: number;
  criterionSatisfied: string;
  declaredAt?: number;
  isFinal: boolean;
}

export type SpotlightViolationStatus =
  | 'Warning'
  | 'Rule Breach'
  | 'Under Review'
  | 'Disqualified'
  | 'Eligible';

export interface EvaluatedViolationEntry {
  id: string;
  userId: string;
  userName: string;
  userAvatar?: string;
  status: SpotlightViolationStatus;
  ruleName: string;
  timestamp: number;
  actualFormatted: string;
  limitFormatted: string;
  summary: string;
  hostNote?: string;
}

function compareTieBreak(
  a: ArenaMember,
  b: ArenaMember,
  tieBreak: TieBreakRule = 'HIGHEST_WIN_RATE'
): number {
  const sA = a.stats;
  const sB = b.stats;
  if (!sA || !sB) return 0;

  switch (tieBreak) {
    case 'LOWEST_DRAWDOWN':
      return (sA.maxDrawdown || 0) - (sB.maxDrawdown || 0);
    case 'MOST_TRADES':
      return (sB.tradeCount || 0) - (sA.tradeCount || 0);
    case 'EARLIEST_TARGET':
      return (a.joinedAt || 0) - (b.joinedAt || 0);
    case 'HIGHEST_WIN_RATE':
    default:
      return (sB.winRate || 0) - (sA.winRate || 0);
  }
}

/**
 * Pure, testable evaluator that derives official winner / leader spotlight strictly
 * from real participant stats, competition criteria, and ending state.
 * Returns null when no verified performance qualifies (never fabricates mock winners).
 */
export function evaluateWinnerSpotlight(
  arena: Arena,
  rankedMembers: ArenaMember[],
  trades: CompetitionTrade[],
  nowMs: number = Date.now()
): EvaluatedWinnerSpotlight | null {
  if (!arena || !rankedMembers || rankedMembers.length === 0) {
    return null;
  }

  const baseCap = arena.originalStartingCapital || arena.startingCapital || arena.startingBalance || 5000;
  const criteria: WinningCriteria = arena.winningCriteria || 'Profit Target';
  const minTrades = arena.minTrades ?? 3;
  const ptPct = arena.profitTargetPercent ?? 5;
  const ptAmt =
    arena.profitTargetAmount ??
    calculateCapitalPercentage(baseCap, ptPct, arena.currency || 'USD');
  const tieBreak: TieBreakRule = arena.tieBreakRule || 'HIGHEST_WIN_RATE';

  const hasEnded =
    arena.status === 'completed' ||
    arena.status === 'closed' ||
    arena.state === 'ENDED' ||
    (Boolean(arena.endDate) && nowMs >= arena.endDate);

  // Only consider non-disqualified participants with actual trades
  const eligible = rankedMembers
    .filter((m) => {
      const isDisq = Boolean(m.isDisqualified || m.complianceStatus === 'DISQUALIFIED');
      if (isDisq) return false;
      const memberTradesCount = m.stats?.tradeCount ?? trades.filter((t) => t.userId === m.userId).length;
      return memberTradesCount > 0;
    })
    .map((m, idx) => {
      const memberTrades = trades.filter((t) => t.userId === m.userId);
      const tradeCount = m.stats?.tradeCount ?? memberTrades.length;
      const netPnl =
        m.stats?.netPnl !== undefined
          ? m.stats.netPnl
          : memberTrades.reduce((sum, t) => sum + (Number(t.pnl) || 0), 0);
      const returnPct = baseCap > 0 ? (netPnl / baseCap) * 100 : 0;
      const totalR =
        m.stats?.totalR !== undefined
          ? m.stats.totalR
          : Number(memberTrades.reduce((sum, t) => sum + (Number(t.rMultiple) || 0), 0).toFixed(2));
      const latestTradeTs = memberTrades.reduce((maxTs, t) => Math.max(maxTs, t.date || t.createdAt || 0), 0);
      const hasViolations =
        m.complianceStatus === 'WARNING' ||
        memberTrades.some((t) => Boolean(t.hasViolation)) ||
        (arena.violations || []).some((v) => v.userId === m.userId && v.severity === 'DISQUALIFY');

      return {
        member: m,
        initialRank: idx + 1,
        tradeCount,
        netPnl,
        returnPct,
        totalR,
        latestTradeTs,
        hasViolations
      };
    });

  if (eligible.length === 0) {
    return null;
  }

  // Filter those meeting minimum trades for podium qualification
  const qualifiedByTrades = eligible.filter((e) => e.tradeCount >= minTrades);

  // Criterion: Profit Target or Profit Target + Risk Compliance
  if (criteria === 'Profit Target' || criteria === 'Profit Target + Risk Compliance') {
    const targetAchievers = qualifiedByTrades.filter((e) => {
      const hitTarget = ptAmt > 0 ? e.netPnl >= ptAmt : e.returnPct >= ptPct;
      if (!hitTarget) return false;
      if (criteria === 'Profit Target + Risk Compliance') {
        return !e.hasViolations;
      }
      return true;
    });

    if (targetAchievers.length > 0) {
      targetAchievers.sort((a, b) => {
        if (Math.abs(b.returnPct - a.returnPct) > 0.001) return b.returnPct - a.returnPct;
        return compareTieBreak(a.member, b.member, tieBreak);
      });
      const winner = targetAchievers[0];
      const rank = rankedMembers.findIndex((m) => m.userId === winner.member.userId) + 1 || winner.initialRank;
      return {
        status: hasEnded ? 'Final Winner' : 'Profit Target Achieved',
        member: winner.member,
        rank,
        netPnl: winner.netPnl,
        returnPct: winner.returnPct,
        totalR: winner.totalR,
        tradeCount: winner.tradeCount,
        criterionSatisfied:
          criteria === 'Profit Target + Risk Compliance'
            ? `Reached ${ptPct}% target with full risk compliance & ${winner.tradeCount} trades`
            : `Reached ${ptPct}% profit target (${formatCurrencyWithSymbol(ptAmt, arena.currency || 'USD')})`,
        declaredAt: hasEnded ? arena.endDate : winner.latestTradeTs || arena.updatedAt,
        isFinal: hasEnded
      };
    }
  }

  // Sort by Return % then tie-break
  const pool = qualifiedByTrades.length > 0 ? [...qualifiedByTrades] : [...eligible];
  pool.sort((a, b) => {
    if (Math.abs(b.returnPct - a.returnPct) > 0.001) return b.returnPct - a.returnPct;
    return compareTieBreak(a.member, b.member, tieBreak);
  });

  const top = pool[0];
  const rank = rankedMembers.findIndex((m) => m.userId === top.member.userId) + 1 || top.initialRank;

  // Critical Rule: NEVER finalize Highest Return at Competition End before endDate!
  if (criteria === 'Highest Return at Competition End') {
    if (hasEnded && top.tradeCount >= minTrades) {
      return {
        status: 'Final Winner',
        member: top.member,
        rank,
        netPnl: top.netPnl,
        returnPct: top.returnPct,
        totalR: top.totalR,
        tradeCount: top.tradeCount,
        criterionSatisfied: `Highest verified return (${top.returnPct >= 0 ? '+' : ''}${top.returnPct.toFixed(2)}%) at competition end`,
        declaredAt: arena.endDate,
        isFinal: true
      };
    }

    return {
      status: top.tradeCount >= minTrades ? 'Provisional Winner' : 'Current Leader',
      member: top.member,
      rank,
      netPnl: top.netPnl,
      returnPct: top.returnPct,
      totalR: top.totalR,
      tradeCount: top.tradeCount,
      criterionSatisfied:
        top.tradeCount >= minTrades
          ? `Provisional lead (${top.returnPct.toFixed(2)}%) — finalizes at competition close`
          : `Current leader (${top.tradeCount}/${minTrades} min trades required)`,
      declaredAt: top.latestTradeTs || arena.updatedAt,
      isFinal: false
    };
  }

  // Competition ended for other criteria without target achievers -> highest qualified eligible is final winner
  if (hasEnded && qualifiedByTrades.length > 0) {
    return {
      status: 'Final Winner',
      member: top.member,
      rank,
      netPnl: top.netPnl,
      returnPct: top.returnPct,
      totalR: top.totalR,
      tradeCount: top.tradeCount,
      criterionSatisfied: `Highest standing at competition end (${top.tradeCount} verified trades)`,
      declaredAt: arena.endDate,
      isFinal: true
    };
  }

  return {
    status: 'Current Leader',
    member: top.member,
    rank,
    netPnl: top.netPnl,
    returnPct: top.returnPct,
    totalR: top.totalR,
    tradeCount: top.tradeCount,
    criterionSatisfied: `Target: ${ptPct}% (${formatCurrencyWithSymbol(ptAmt, arena.currency || 'USD')}) • Min ${minTrades} trades`,
    declaredAt: top.latestTradeTs || arena.updatedAt,
    isFinal: false
  };
}

/**
 * Pure, testable extractor returning only real, verified violation/disqualification records.
 * Returns [] if none exist (never fabricates warnings or breaches).
 */
export function extractVerifiedViolations(
  arena: Arena,
  members: ArenaMember[],
  isHost: boolean
): EvaluatedViolationEntry[] {
  const entries: EvaluatedViolationEntry[] = [];
  const seenKeys = new Set<string>();
  const currency = arena.currency || 'USD';

  const formatMetric = (val: number | string | undefined, unit?: string) => {
    if (val === undefined || val === null || val === '') return '—';
    const num = Number(val);
    if (!isNaN(num) && (unit === '$' || unit === currency || unit === 'USD' || unit === 'EUR' || unit === 'GBP' || unit === 'JPY')) {
      return formatCurrencyWithSymbol(num, currency);
    }
    return unit ? `${val} ${unit}` : String(val);
  };

  // 1. Official logged violations on arena.violations
  const rawViolations: CompetitionViolation[] = Array.isArray(arena.violations) ? arena.violations : [];
  for (const v of rawViolations) {
    if (v.status === 'RESOLVED') continue;
    const member = arena.members?.[v.userId] || members.find((m) => m.userId === v.userId);
    const isDisq = Boolean(member?.isDisqualified || member?.complianceStatus === 'DISQUALIFIED' || v.status === 'LOCKED');

    let status: SpotlightViolationStatus = 'Warning';
    if (isDisq) status = 'Disqualified';
    else if (v.actionTaken === 'TRADE_REJECTED' || v.severity === 'DISQUALIFY') status = 'Rule Breach';
    else if (v.severity === 'WARNING') status = 'Warning';

    const dedupKey = `${v.userId}_${v.ruleId}_${v.timestamp}`;
    seenKeys.add(dedupKey);

    entries.push({
      id: v.id || dedupKey,
      userId: v.userId,
      userName: member?.displayName || v.userDisplayName || v.userName || 'Trader',
      userAvatar: member?.photoURL || v.userAvatar,
      status,
      ruleName: v.ruleName || 'Competition Rule',
      timestamp: v.timestamp || arena.updatedAt,
      actualFormatted: formatMetric(v.actualValue, v.unit),
      limitFormatted: formatMetric(v.limitValue, v.unit),
      summary: `${v.ruleName}: ${formatMetric(v.actualValue, v.unit)} vs limit ${formatMetric(v.limitValue, v.unit)}`,
      hostNote: isHost ? v.details : undefined
    });
  }

  // 2. Any member marked disqualified whose violation wasn't duplicated in arena.violations
  for (const m of members) {
    const isDisq = Boolean(m.isDisqualified || m.complianceStatus === 'DISQUALIFIED');
    const alreadyListed = entries.some((e) => e.userId === m.userId && e.status === 'Disqualified');
    if (isDisq && !alreadyListed) {
      entries.push({
        id: `member_disq_${m.userId}`,
        userId: m.userId,
        userName: m.displayName || 'Trader',
        userAvatar: m.photoURL,
        status: 'Disqualified',
        ruleName: m.disqualifiedRuleName || 'Capital Risk Limit',
        timestamp: m.disqualifiedAt || m.firstViolationAt || arena.updatedAt,
        actualFormatted: formatMetric(m.disqualifiedActualValue ?? m.firstViolationValue),
        limitFormatted: formatMetric(m.disqualifiedLimitValue ?? m.firstViolationLimit),
        summary: m.disqualificationReason || `Exceeded ${m.disqualifiedRuleName || 'competition risk parameter'}`,
        hostNote: isHost ? m.disqualificationReason : undefined
      });
    }
  }

  return entries.sort((a, b) => b.timestamp - a.timestamp);
}

export function WinnerSpotlightCard({
  arena,
  rankedMembers,
  trades
}: {
  arena: Arena;
  rankedMembers: ArenaMember[];
  trades: CompetitionTrade[];
}) {
  const spotlight = evaluateWinnerSpotlight(arena, rankedMembers, trades);
  const currency = arena.currency || 'USD';

  if (!spotlight) {
    return (
      <PremiumCard tone="blue" striped={true} glow={false} className="p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-blue-500/20 border border-blue-400/30 text-blue-300 flex items-center justify-center shrink-0">
              <Trophy className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-sky-300 block">
                Winner & Leader Spotlight
              </span>
              <h3 className="text-base font-bold text-white mt-0.5">
                No winner declared yet.
              </h3>
              <p className="text-xs text-slate-300/80 mt-0.5">
                Criteria: {arena.winningCriteria || 'Profit Target'} • Minimum {arena.minTrades || 3} verified trades required for podium eligibility.
              </p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-slate-800/80 text-slate-300 border border-slate-700 self-start sm:self-center">
            Awaiting Verified Trades
          </span>
        </div>
      </PremiumCard>
    );
  }

  const { member, status, rank, netPnl, returnPct, totalR, criterionSatisfied, declaredAt, isFinal } = spotlight;
  const initials = (member.displayName || 'T').substring(0, 2).toUpperCase();

  return (
    <PremiumCard
      tone={isFinal || status === 'Profit Target Achieved' ? 'gold' : 'blue'}
      striped={true}
      glow={true}
      className="p-5 sm:p-6"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-4 min-w-0">
          <div className="relative shrink-0">
            {member.photoURL ? (
              <img
                src={member.photoURL}
                alt={member.displayName || 'Trader'}
                className="w-14 h-14 rounded-2xl object-cover ring-2 ring-amber-400/70 shadow-lg"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-400 to-blue-600 text-white font-black text-base flex items-center justify-center ring-2 ring-amber-400/70 shadow-lg">
                {initials}
              </div>
            )}
            <div className="w-6 h-6 rounded-full bg-amber-400 text-slate-950 font-black text-[11px] flex items-center justify-center absolute -bottom-1.5 -right-1.5 shadow">
              #{rank}
            </div>
          </div>

          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                status === 'Final Winner'
                  ? 'bg-amber-400 text-slate-950'
                  : status === 'Profit Target Achieved'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                  : status === 'Provisional Winner'
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-400/40'
                  : 'bg-blue-500/20 text-blue-200 border border-blue-400/40'
              }`}>
                <Crown className="w-3 h-3" />
                {status}
              </span>
              <span className="text-[11px] text-slate-300 font-medium truncate">
                {arena.name}
              </span>
            </div>

            <h3 className="text-lg sm:text-xl font-black text-white truncate">
              {member.displayName || 'Trader'}
            </h3>

            <p className="text-xs text-amber-200/90 flex items-center gap-1.5 flex-wrap">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>{criterionSatisfied}</span>
              {declaredAt && (
                <span className="text-slate-400 text-[11px]">
                  • {format(new Date(declaredAt), 'MMM d, yyyy HH:mm')}
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5 shrink-0 bg-black/40 border border-white/10 rounded-xl p-3 text-center">
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-400 block">Return</span>
            <span className={`text-sm sm:text-base font-mono font-black ${returnPct >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
              {returnPct >= 0 ? `+${returnPct.toFixed(2)}%` : `${returnPct.toFixed(2)}%`}
            </span>
          </div>
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-400 block">Profit</span>
            <span className={`text-sm sm:text-base font-mono font-black ${netPnl >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
              {netPnl >= 0 ? `+${formatCurrencyWithSymbol(netPnl, currency)}` : `-${formatCurrencyWithSymbol(Math.abs(netPnl), currency)}`}
            </span>
          </div>
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-400 block">Total R</span>
            <span className={`text-sm sm:text-base font-mono font-black ${totalR >= 0 ? 'text-sky-300' : 'text-rose-300'}`}>
              {totalR >= 0 ? `+${totalR}R` : `${totalR}R`}
            </span>
          </div>
        </div>
      </div>
    </PremiumCard>
  );
}

export function ViolationSpotlightCard({
  arena,
  members,
  isHost
}: {
  arena: Arena;
  members: ArenaMember[];
  isHost: boolean;
}) {
  const violations = extractVerifiedViolations(arena, members, isHost);
  if (violations.length === 0) {
    return null;
  }

  return (
    <PremiumCard tone="red" striped={true} glow={true} className="p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-300 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-black text-white">
              Rule Violation & Compliance Spotlight
            </h3>
            <p className="text-xs text-rose-200/80">
              {violations.length} verified infraction{violations.length === 1 ? '' : 's'} detected by competition rules engine
            </p>
          </div>
        </div>
        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-rose-500/25 text-rose-200 border border-rose-400/40">
          Verified Audit Ledger
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {violations.slice(0, 6).map((v) => {
          const initials = (v.userName || 'T').substring(0, 2).toUpperCase();
          return (
            <div
              key={v.id}
              className="p-3.5 rounded-xl bg-black/45 border border-rose-500/30 flex items-start gap-3"
            >
              {v.userAvatar ? (
                <img
                  src={v.userAvatar}
                  alt={v.userName}
                  className="w-9 h-9 rounded-full object-cover shrink-0 border border-rose-400/40"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-9 h-9 rounded-full bg-rose-500/20 text-rose-200 border border-rose-400/40 flex items-center justify-center font-bold text-xs shrink-0">
                  {initials}
                </div>
              )}

              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-bold text-xs text-white truncate">{v.userName}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                    v.status === 'Disqualified'
                      ? 'bg-rose-600 text-white'
                      : v.status === 'Rule Breach'
                      ? 'bg-red-500/25 text-rose-200 border border-rose-400/40'
                      : 'bg-amber-500/25 text-amber-200 border border-amber-400/40'
                  }`}>
                    {v.status}
                  </span>
                </div>

                <div className="text-[11px] font-semibold text-rose-200 flex items-center gap-1.5">
                  <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />
                  <span className="truncate">{v.ruleName}</span>
                </div>

                <div className="text-[11px] font-mono text-slate-300">
                  Recorded: <strong className="text-rose-300">{v.actualFormatted}</strong> • Limit: <strong>{v.limitFormatted}</strong>
                </div>

                <div className="text-[10px] text-slate-400 flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  <span>{format(new Date(v.timestamp), 'MMM d, yyyy HH:mm')}</span>
                </div>

                {isHost && v.hostNote && (
                  <p className="text-[10px] text-amber-200/80 pt-1 border-t border-white/10 break-words">
                    Host audit note: {v.hostNote}
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </PremiumCard>
  );
}
