import React from 'react';
import {
  Arena,
  ArenaMember,
  CompetitionTrade,
  CompetitionViolation,
} from '@/types';
import { PremiumCard } from '@/components/ui/PremiumCard';
import { formatCurrencyWithSymbol } from '@/lib/competitionRuleEngine';
import {
  determineVerifiedWinner,
  resolveMinimumTradingDaysRule
} from '@/lib/minimumTradingDays';
import {
  computeOfficialLeaderboardRanks,
  type LeaderboardEntry
} from '@/lib/competitionRanking';
import { resolveFreshParticipantAvatar } from '@/lib/arenaService';
import { resolveCompetitionImageAccess } from '@/lib/competitionImageStorage';
import { Trophy, Crown, ShieldAlert, AlertTriangle, CheckCircle2, Clock, Gift, Sparkles, Target } from 'lucide-react';
import { format } from 'date-fns';

export type WinnerSpotlightStatus =
  | 'Current Leader'
  | 'Profit Target Achieved'
  | 'Target Achieved — Eligibility Pending'
  | 'Provisional Winner'
  | 'Final Winner'
  | 'No Eligible Winner';

export interface EvaluatedWinnerSpotlight {
  status: WinnerSpotlightStatus;
  member: ArenaMember;
  rank: number;
  officialRankLabel: string;
  netPnl: number;
  returnPct: number;
  totalR: number;
  tradeCount: number;
  targetEnabled: boolean;
  targetRequired: number;
  targetAchieved: number;
  targetRemaining: number;
  targetPct: number;
  eligibilityStatus: string;
  leaderboardStatusLabel: LeaderboardEntry['statusLabel'];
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

/**
 * Pure, testable evaluator that derives official winner / leader spotlight strictly
 * from the shared Official Leaderboard ranking engine (Realized Net P&L highest to lowest),
 * competition criteria, Minimum Trading Days, and ending state.
 * Returns null when no verified trades exist (never fabricates mock winners).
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

  const officialEntries = computeOfficialLeaderboardRanks(arena, rankedMembers, trades, nowMs);
  const eligibleEntries = officialEntries.filter((e) => !e.isDisqualified);
  if (eligibleEntries.length === 0 || eligibleEntries.every((e) => e.tradeCount === 0)) {
    return null;
  }

  const resolution = determineVerifiedWinner(arena, rankedMembers, trades, nowMs);
  const rank1Entry = eligibleEntries[0];

  // Finalized winner or verified end-of-competition winner takes priority when legitimately finalized;
  // during live competition, Official Rank #1 by Realized Net P&L is ALWAYS the Current Leader.
  const chosenEntry =
    (arena.winnerEvent?.winnerUserId &&
      eligibleEntries.find((e) => e.userId === arena.winnerEvent?.winnerUserId)) ||
    (resolution.hasFinalWinner &&
      resolution.winner &&
      eligibleEntries.find((e) => e.userId === resolution.winner!.userId)) ||
    rank1Entry;

  if (!chosenEntry) {
    return null;
  }

  const hasEnded =
    arena.status === 'completed' ||
    arena.status === 'closed' ||
    arena.state === 'ENDED' ||
    (typeof arena.endDate === 'number' && arena.endDate > 0 && nowMs >= arena.endDate);

  if (hasEnded && !resolution.hasFinalWinner && !arena.winnerEvent) {
    return null;
  }

  const matchesResolutionWinner = resolution.winner?.userId === chosenEntry.userId;
  let status: WinnerSpotlightStatus = matchesResolutionWinner
    ? resolution.statusLabel
    : chosenEntry.eligibility.hasHitProfitTarget && !chosenEntry.eligibility.isEligibleForWin
    ? 'Target Achieved — Eligibility Pending'
    : 'Current Leader';

  if (status === 'No Eligible Winner') {
    status = 'Current Leader';
  }

  const currency = arena.currency || 'USD';
  const signedNet =
    chosenEntry.netPnl >= 0
      ? `+${formatCurrencyWithSymbol(chosenEntry.netPnl, currency)}`
      : `-${formatCurrencyWithSymbol(Math.abs(chosenEntry.netPnl), currency)}`;

  const criterionSatisfied = matchesResolutionWinner
    ? resolution.criterionSatisfied
    : `Current leader by Realized Net P&L (${signedNet} • ${chosenEntry.tradeCount} trade${chosenEntry.tradeCount === 1 ? '' : 's'} — ${chosenEntry.eligibility.eligibilityStatus})`;

  return {
    status,
    member: chosenEntry.member,
    rank: chosenEntry.officialRank || 1,
    officialRankLabel: chosenEntry.officialRankLabel || '#1',
    netPnl: chosenEntry.netPnl,
    returnPct: chosenEntry.returnPct,
    totalR: chosenEntry.totalR,
    tradeCount: chosenEntry.tradeCount,
    targetEnabled: chosenEntry.targetEnabled,
    targetRequired: chosenEntry.targetRequired,
    targetAchieved: chosenEntry.targetAchieved,
    targetRemaining: chosenEntry.targetRemaining,
    targetPct: chosenEntry.targetPct,
    eligibilityStatus: chosenEntry.eligibility.eligibilityStatus,
    leaderboardStatusLabel: chosenEntry.statusLabel,
    criterionSatisfied,
    declaredAt: resolution.hasFinalWinner
      ? arena.winnerEvent?.finalizedAt || arena.endDate
      : chosenEntry.recentTrades[0]?.date || chosenEntry.recentTrades[0]?.createdAt || arena.updatedAt,
    isFinal: Boolean(arena.winnerEvent) || resolution.hasFinalWinner,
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
  const verifiedEvent = arena.winnerEvent;
  const currency = arena.currency || 'USD';
  const minDaysRule = resolveMinimumTradingDaysRule(arena);
  const hasEnded =
    arena.status === 'completed' ||
    arena.status === 'closed' ||
    arena.state === 'ENDED' ||
    (Boolean(arena.endDate) && Date.now() >= arena.endDate);

  const primaryWinnerUid = verifiedEvent?.winnerUserId || spotlight?.member.userId;
  const primaryFallbackAvatar = verifiedEvent
    ? verifiedEvent.winnerAvatar
    : spotlight?.member.photoURL;

  const [freshAvatar, setFreshAvatar] = React.useState<string | undefined>(primaryFallbackAvatar);
  const [avatarFailed, setAvatarFailed] = React.useState(false);
  const [prizeImageFailed, setPrizeImageFailed] = React.useState(false);
  const rawFallbackPrizeUrl =
    (verifiedEvent?.prizeImageUrl && !verifiedEvent.prizeImageUrl.startsWith('blob:')
      ? verifiedEvent.prizeImageUrl
      : arena.prizePool?.enabled && arena.prizePool?.imageUrl && !arena.prizePool.imageUrl.startsWith('blob:')
      ? arena.prizePool.imageUrl
      : undefined);
  const prizeStoragePath =
    (arena.prizePool?.enabled ? arena.prizePool?.imageStoragePath : undefined) ||
    verifiedEvent?.prizeImageStoragePath;
  const [resolvedPrizeImage, setResolvedPrizeImage] = React.useState<string | undefined>(rawFallbackPrizeUrl);

  React.useEffect(() => {
    setAvatarFailed(false);
    setFreshAvatar(primaryFallbackAvatar);
    if (!primaryWinnerUid) return;
    let cancelled = false;
    resolveFreshParticipantAvatar(primaryWinnerUid, primaryFallbackAvatar).then((url) => {
      if (!cancelled && url) setFreshAvatar(url);
    });
    return () => {
      cancelled = true;
    };
  }, [primaryWinnerUid, primaryFallbackAvatar]);

  React.useEffect(() => {
    setPrizeImageFailed(false);
    if (!prizeStoragePath || !arena.id) {
      setResolvedPrizeImage(rawFallbackPrizeUrl);
      return;
    }
    let cancelled = false;
    resolveCompetitionImageAccess(arena.id, prizeStoragePath, rawFallbackPrizeUrl)
      .then((url) => {
        if (!cancelled) setResolvedPrizeImage(url || undefined);
      })
      .catch(() => {
        if (!cancelled) setResolvedPrizeImage(rawFallbackPrizeUrl);
      });
    return () => {
      cancelled = true;
    };
  }, [arena.id, prizeStoragePath, rawFallbackPrizeUrl]);

  if (!spotlight && !verifiedEvent) {
    return (
      <PremiumCard tone="blue" striped={true} glow={false} className="p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-blue-500/15 dark:bg-blue-500/20 border border-blue-500/30 dark:border-blue-400/30 text-blue-600 dark:text-blue-300 flex items-center justify-center shrink-0">
              <Trophy className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-sky-700 dark:text-sky-300 block">
                Winner & Leader Spotlight
              </span>
              <h3 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                {hasEnded ? 'No Eligible Winner' : 'No winner declared yet.'}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300/80 mt-0.5">
                Criteria: {arena.winningCriteria || 'Profit Target'} • Minimum {arena.minTrades || 3} verified trades
                {minDaysRule.enabled ? ` • Minimum ${minDaysRule.requiredDays} trading day${minDaysRule.requiredDays === 1 ? '' : 's'}` : ''} required.
              </p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 self-start sm:self-center">
            {hasEnded ? 'Eligibility Unmet' : 'Awaiting Verified Trades'}
          </span>
        </div>
      </PremiumCard>
    );
  }

  const displayName = verifiedEvent?.winnerName || spotlight?.member.displayName || 'Trader';
  const status = verifiedEvent ? 'Final Winner' : spotlight!.status;
  const rank = verifiedEvent?.officialRank || spotlight?.rank || 1;
  const rankBadgeLabel = verifiedEvent ? `#${rank}` : spotlight!.officialRankLabel || `#${rank}`;
  const netPnl = verifiedEvent ? verifiedEvent.netPnl : spotlight!.netPnl;
  const returnPct = verifiedEvent ? verifiedEvent.returnPct : spotlight!.returnPct;
  const totalR = verifiedEvent ? verifiedEvent.totalR : spotlight!.totalR;
  const criterionSatisfied = verifiedEvent?.criteriaSatisfied || spotlight!.criterionSatisfied;
  const declaredAt = verifiedEvent?.finalizedAt || spotlight?.declaredAt;
  const isFinal = Boolean(verifiedEvent) || Boolean(spotlight?.isFinal);
  const eligibilityStatus = verifiedEvent ? 'Winner' : spotlight?.eligibilityStatus;
  const targetEnabled = spotlight?.targetEnabled ?? false;
  const targetRequired = spotlight?.targetRequired ?? 0;
  const targetAchieved = spotlight?.targetAchieved ?? Math.max(0, netPnl);
  const targetRemaining = spotlight?.targetRemaining ?? Math.max(0, targetRequired - netPnl);
  const targetPct = spotlight?.targetPct ?? 0;
  const initials = (displayName || 'T').substring(0, 2).toUpperCase();

  const resolvedPrizeTitle = verifiedEvent?.prizeTitle || (arena.prizePool?.enabled ? arena.prizePool.title : undefined);
  const resolvedPrizeAmount =
    arena.prizePool?.enabled && typeof arena.prizePool.amount === 'number' && arena.prizePool.amount > 0
      ? formatCurrencyWithSymbol(arena.prizePool.amount, arena.prizePool.currency || currency)
      : undefined;

  return (
    <PremiumCard
      tone={isFinal || status === 'Profit Target Achieved' ? 'gold' : 'blue'}
      striped={true}
      glow={true}
      className="relative overflow-hidden p-5 sm:p-6 border border-amber-400/35"
    >
      {/* Subtle championship petal/confetti SVG accents */}
      {isFinal && (
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute right-2 top-2 w-40 h-28 opacity-20"
          viewBox="0 0 160 110"
          fill="none"
        >
          <circle cx="28" cy="22" r="3" fill="#F5C451" />
          <rect x="64" y="14" width="7" height="3.5" rx="1.5" transform="rotate(24 64 14)" fill="#F59E0B" />
          <path d="M112 24 C118 16, 126 22, 120 30 C114 34, 108 30, 112 24Z" fill="#F472B6" />
          <circle cx="142" cy="48" r="2.5" fill="#34D399" />
          <rect x="92" y="56" width="8" height="3.5" rx="1.5" transform="rotate(-18 92 56)" fill="#FDE68A" />
          <circle cx="48" cy="74" r="2" fill="#60A5FA" />
        </svg>
      )}

      <div className="relative z-10 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-4 min-w-0">
            <div className="relative shrink-0">
              {freshAvatar && !freshAvatar.startsWith('blob:') && !avatarFailed ? (
                <img
                  src={freshAvatar}
                  alt={displayName}
                  onError={() => setAvatarFailed(true)}
                  className="w-16 h-16 rounded-2xl object-cover ring-2 ring-amber-400/80 shadow-lg bg-slate-900"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-400 to-blue-600 text-white font-black text-lg flex items-center justify-center ring-2 ring-amber-400/80 shadow-lg">
                  {initials}
                </div>
              )}
              <div className="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 font-black text-[10px] flex items-center justify-center absolute -bottom-1.5 -right-1.5 shadow">
                {rankBadgeLabel}
              </div>
            </div>

            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                  status === 'Final Winner'
                    ? 'bg-amber-400 text-slate-950'
                    : status === 'Profit Target Achieved'
                    ? 'bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35 dark:border-emerald-400/40'
                    : status === 'Target Achieved — Eligibility Pending'
                    ? 'bg-amber-500/15 dark:bg-amber-500/20 text-amber-800 dark:text-amber-200 border border-amber-500/35 dark:border-amber-400/40'
                    : status === 'Provisional Winner'
                    ? 'bg-sky-500/15 dark:bg-sky-500/20 text-sky-700 dark:text-sky-300 border border-sky-500/35 dark:border-sky-400/40'
                    : 'bg-blue-500/15 dark:bg-blue-500/20 text-blue-700 dark:text-blue-200 border border-blue-500/35 dark:border-blue-400/40'
                }`}>
                  {isFinal ? <Trophy className="w-3 h-3" /> : <Crown className="w-3 h-3" />}
                  {status}
                </span>
                {eligibilityStatus && !isFinal && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-black/35 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/15">
                    {eligibilityStatus}
                  </span>
                )}
                <span className="text-[11px] text-slate-600 dark:text-slate-300 font-medium truncate">
                  {arena.name}
                </span>
              </div>

              <h3 className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white truncate flex items-center gap-2">
                <span>{displayName}</span>
                {isFinal && <Sparkles className="w-4 h-4 text-amber-500 dark:text-amber-300 shrink-0" />}
              </h3>

              <p className="text-xs text-amber-700 dark:text-amber-200/90 flex items-center gap-1.5 flex-wrap">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>{criterionSatisfied}</span>
                {declaredAt && (
                  <span className="text-slate-500 dark:text-slate-400 text-[11px]">
                    • {format(new Date(declaredAt), 'MMM d, yyyy HH:mm')}
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5 shrink-0 bg-slate-50/90 dark:bg-black/45 border border-slate-200 dark:border-white/10 rounded-xl p-3 text-center tabular-nums">
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block">Return</span>
              <span className={`text-sm sm:text-base font-mono font-black ${returnPct >= 0 ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-300'}`}>
                {returnPct >= 0 ? `+${returnPct.toFixed(2)}%` : `${returnPct.toFixed(2)}%`}
              </span>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block">
                {isFinal ? 'Verified Profit' : 'Net P&L'}
              </span>
              <span className={`text-sm sm:text-base font-mono font-black ${netPnl >= 0 ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-300'}`}>
                {netPnl >= 0 ? `+${formatCurrencyWithSymbol(netPnl, currency)}` : `-${formatCurrencyWithSymbol(Math.abs(netPnl), currency)}`}
              </span>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block">Total R</span>
              <span className={`text-sm sm:text-base font-mono font-black ${totalR >= 0 ? 'text-sky-600 dark:text-sky-300' : 'text-rose-600 dark:text-rose-300'}`}>
                {totalR >= 0 ? `+${totalR}R` : `${totalR}R`}
              </span>
            </div>
          </div>
        </div>

        {/* Synchronized Profit Target Progress Strip matching Official Rank #1 */}
        {targetEnabled && targetRequired > 0 && (
          <div className="rounded-xl bg-slate-50/90 dark:bg-black/35 border border-slate-200/80 dark:border-white/10 px-3.5 py-2.5 space-y-1.5 tabular-nums">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                Profit Target Progress
              </span>
              <span className="font-mono font-black text-emerald-600 dark:text-emerald-300">{targetPct.toFixed(1)}%</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 dark:to-teal-300 transition-all duration-300"
                style={{ width: `${targetPct}%` }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-600 dark:text-slate-300 font-mono">
              <span>Required: <strong>{formatCurrencyWithSymbol(targetRequired, currency)}</strong></span>
              <span>Achieved: <strong>{formatCurrencyWithSymbol(targetAchieved, currency)}</strong></span>
              <span>Remaining: <strong>{formatCurrencyWithSymbol(targetRemaining, currency)}</strong></span>
            </div>
          </div>
        )}

        {/* Separate Prize Reward Card (distinct from Winner Profile Avatar) */}
        {(resolvedPrizeTitle || (resolvedPrizeImage && !prizeImageFailed)) && isFinal && (
          <div className="rounded-xl bg-amber-50/80 dark:bg-black/40 border border-amber-300/60 dark:border-amber-400/25 p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {resolvedPrizeImage && !prizeImageFailed ? (
                <img
                  src={resolvedPrizeImage}
                  alt={resolvedPrizeTitle || 'Competition Prize'}
                  onError={() => setPrizeImageFailed(true)}
                  className="w-12 h-12 rounded-xl object-cover border border-amber-400/50 dark:border-amber-300/40 shrink-0"
                />
              ) : (
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 dark:bg-amber-400/15 border border-amber-400/40 dark:border-amber-300/35 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
                  <Gift className="w-5 h-5" />
                </div>
              )}
              <div className="min-w-0">
                <span className="text-[10px] uppercase font-extrabold tracking-wider text-amber-700 dark:text-amber-300 block">
                  Awarded Prize Reward
                </span>
                <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate block">
                  {resolvedPrizeTitle || 'Official Competition Prize'}
                  {resolvedPrizeAmount ? ` • ${resolvedPrizeAmount}` : ''}
                </span>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 dark:bg-amber-400/15 border border-amber-400/40 dark:border-amber-300/30 text-[10px] font-bold uppercase text-amber-800 dark:text-amber-200">
              {arena.winningCriteria || 'Profit Target'}
            </span>
          </div>
        )}

        {/* Additional Verified Multi-Winners / Tie Podium Winners */}
        {verifiedEvent?.additionalWinners && verifiedEvent.additionalWinners.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            {verifiedEvent.additionalWinners.map((w) => (
              <div
                key={w.userId}
                className="flex items-center justify-between gap-3 rounded-xl bg-slate-50/90 dark:bg-black/35 border border-slate-200 dark:border-white/10 px-3 py-2.5"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-amber-800 dark:text-amber-200 text-[10px] font-black shrink-0">
                    #{w.rank}
                  </span>
                  {w.avatar && !w.avatar.startsWith('blob:') ? (
                    <img
                      src={w.avatar}
                      alt={w.userName}
                      className="w-8 h-8 rounded-full object-cover border border-slate-300 dark:border-white/20 shrink-0"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-8 h-8 rounded-full bg-slate-700 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                      {(w.userName || 'T').slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{w.userName}</div>
                    {w.prizeLabel && (
                      <div className="text-[10px] text-amber-700 dark:text-amber-300 truncate">{w.prizeLabel}</div>
                    )}
                  </div>
                </div>
                <div className="text-right text-xs font-mono font-bold text-emerald-600 dark:text-emerald-300 shrink-0">
                  {w.returnPct >= 0 ? `+${w.returnPct.toFixed(2)}%` : `${w.returnPct.toFixed(2)}%`}
                </div>
              </div>
            ))}
          </div>
        )}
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
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-white/10 pb-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-500/15 dark:bg-rose-500/20 border border-rose-500/35 dark:border-rose-400/40 text-rose-600 dark:text-rose-300 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
              Rule Violation & Compliance Spotlight
            </h3>
            <p className="text-xs text-rose-700 dark:text-rose-200/80">
              {violations.length} verified infraction{violations.length === 1 ? '' : 's'} detected by competition rules engine
            </p>
          </div>
        </div>
        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-rose-500/15 dark:bg-rose-500/25 text-rose-700 dark:text-rose-200 border border-rose-500/35 dark:border-rose-400/40">
          Verified Audit Ledger
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {violations.slice(0, 6).map((v) => {
          const initials = (v.userName || 'T').substring(0, 2).toUpperCase();
          return (
            <div
              key={v.id}
              className="p-3.5 rounded-xl bg-rose-50/80 dark:bg-black/45 border border-rose-200 dark:border-rose-500/30 flex items-start gap-3"
            >
              {v.userAvatar ? (
                <img
                  src={v.userAvatar}
                  alt={v.userName}
                  className="w-9 h-9 rounded-full object-cover shrink-0 border border-rose-400/40"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-9 h-9 rounded-full bg-rose-500/15 dark:bg-rose-500/20 text-rose-700 dark:text-rose-200 border border-rose-400/40 flex items-center justify-center font-bold text-xs shrink-0">
                  {initials}
                </div>
              )}

              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-bold text-xs text-slate-900 dark:text-white truncate">{v.userName}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                    v.status === 'Disqualified'
                      ? 'bg-rose-600 text-white'
                      : v.status === 'Rule Breach'
                      ? 'bg-red-500/15 dark:bg-red-500/25 text-rose-700 dark:text-rose-200 border border-rose-400/40'
                      : 'bg-amber-500/15 dark:bg-amber-500/25 text-amber-800 dark:text-amber-200 border border-amber-400/40'
                  }`}>
                    {v.status}
                  </span>
                </div>

                <div className="text-[11px] font-semibold text-rose-700 dark:text-rose-200 flex items-center gap-1.5">
                  <AlertTriangle className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span className="truncate">{v.ruleName}</span>
                </div>

                <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300">
                  Recorded: <strong className="text-rose-700 dark:text-rose-300">{v.actualFormatted}</strong> • Limit: <strong>{v.limitFormatted}</strong>
                </div>

                <div className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  <span>{format(new Date(v.timestamp), 'MMM d, yyyy HH:mm')}</span>
                </div>

                {isHost && v.hostNote && (
                  <p className="text-[10px] text-amber-800 dark:text-amber-200/80 pt-1 border-t border-rose-200/70 dark:border-white/10 break-words">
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
