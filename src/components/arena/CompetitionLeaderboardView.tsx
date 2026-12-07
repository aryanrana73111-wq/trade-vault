import React, { useEffect, useMemo, useState } from 'react';
import type {
  Arena,
  ArenaMember,
  CompetitionTrade,
  PrizeFulfillmentStatus,
} from '@/types';
import { PremiumCard, PremiumCardTone } from '@/components/ui/PremiumCard';
import { Button } from '@/components/ui/Button';
import { PrizePoolCard } from '@/components/arena/PrizePoolCard';
import { WinnerSpotlightCard } from '@/components/arena/CompetitionSpotlights';
import { resolveFreshParticipantAvatar } from '@/lib/arenaService';
import { formatCurrencyWithSymbol } from '@/lib/competitionRuleEngine';
import { resolveMinimumTradingDaysRule } from '@/lib/minimumTradingDays';
import {
  computeOfficialLeaderboardRanks,
  getRealizationTs,
  getTopThreePodiumMembers,
  getTradeNetPnl,
  sortLeaderboardEntries,
  type LeaderboardDailyPnlItem,
  type LeaderboardEntry,
  type LeaderboardInstrumentStat,
  type LeaderboardSessionStat,
  type LeaderboardSortOption,
} from '@/lib/competitionRanking';
import { format } from 'date-fns';
import {
  AlertTriangle,
  ArrowUpDown,
  BarChart2,
  Calendar,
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
  Trophy,
  UserCheck,
} from 'lucide-react';

export {
  computeOfficialLeaderboardRanks,
  getTopThreePodiumMembers,
  sortLeaderboardEntries,
  type LeaderboardDailyPnlItem,
  type LeaderboardEntry,
  type LeaderboardInstrumentStat,
  type LeaderboardSessionStat,
  type LeaderboardSortOption,
};

const SORT_LABELS: { value: LeaderboardSortOption; label: string }[] = [
  { value: 'current_rank', label: 'Official Rank' },
  { value: 'highest_pnl', label: 'Highest Net P&L' },
  { value: 'highest_return', label: 'Highest Return %' },
  { value: 'win_rate', label: 'Win Rate %' },
  { value: 'total_trades', label: 'Total Trades' },
  { value: 'target_progress', label: 'Profit Target Progress' },
];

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
    case 'Active / No Trades Yet':
      return 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-600/50';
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
      <div className="competition-glass-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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
            Official Rank orders participants by <strong>Realized Net P&L</strong> (highest to lowest) • Criteria: <strong>{arena.winningCriteria || 'Profit Target'}</strong>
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
            className="h-9 px-3 rounded-xl border border-[var(--comp-glass-border-subtle)] bg-[var(--comp-glass-elevated)] text-xs font-semibold text-slate-900 dark:text-slate-100 cursor-pointer"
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
        <div className="competition-glass-card p-10 text-center text-xs text-slate-400">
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
                          {entry.tradeCount > 0 ? `${entry.winRate}%` : '0%'}
                        </span>
                        {entry.tradeCount === 0 && (
                          <span className="text-[9px] text-slate-400 dark:text-slate-500 block">Not enough data</span>
                        )}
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
