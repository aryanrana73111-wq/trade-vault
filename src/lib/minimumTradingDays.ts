import type {
  Arena,
  ArenaMember,
  CompetitionTrade,
  ParticipantEligibilityStatus,
  ParticipantTradingDaysProgress,
  TieBreakRule,
  TradingDaysStatus,
  WinningCriteria,
} from '../types';

export interface WinnerEligibility {
  targetReached: boolean;
  minimumTradingDaysMet: boolean;
  minimumTradesMet: boolean;
  maxDrawdownRespected: boolean;
  dailyDrawdownRespected: boolean;
  otherRulesSatisfied: boolean;
}

export function canCelebrateWinner(
  criteria: "profit_target" | "highest_return" | "profit_target_with_compliance",
  competitionFinished: boolean,
  eligibility: WinnerEligibility
): boolean {
  const compliant =
    eligibility.minimumTradingDaysMet &&
    eligibility.minimumTradesMet &&
    eligibility.maxDrawdownRespected &&
    eligibility.dailyDrawdownRespected &&
    eligibility.otherRulesSatisfied;

  if (criteria === "profit_target") {
    return eligibility.targetReached && compliant;
  }

  if (criteria === "profit_target_with_compliance") {
    return eligibility.targetReached && compliant;
  }

  if (criteria === "highest_return") {
    return competitionFinished && compliant;
  }

  return false;
}

/**
 * Resolve a valid IANA timezone string, falling back cleanly to UTC if invalid.
 */
export function resolveCompetitionTimezone(tz?: string): string {
  const candidate = (tz || '').trim() || 'UTC';
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: candidate }).format(new Date());
    return candidate;
  } catch {
    return 'UTC';
  }
}

/**
 * Convert a millisecond timestamp into a calendar date key (`YYYY-MM-DD`) in the given IANA timezone.
 * Properly handles DST transitions and UTC/local offsets.
 */
export function getTradingDateKey(timestampMs: number, timeZone: string = 'UTC'): string {
  const tz = resolveCompetitionTimezone(timeZone);
  const date = new Date(timestampMs);
  if (Number.isNaN(date.getTime())) {
    return '';
  }

  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });

  const parts = formatter.formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;

  if (!year || !month || !day) {
    return date.toISOString().slice(0, 10);
  }
  return `${year}-${month}-${day}`;
}

/**
 * Check if a competition trade is eligible to count toward Minimum Trading Days.
 * Rules:
 * - Must belong to this competition (if trade.arenaId is set)
 * - Must NOT be cancelled, rejected, draft, invalidated, disputed, or duplicate
 * - Must have a valid execution timestamp (`trade.date`, falling back to `trade.createdAt` only if `date` absent)
 * - Must fall within the competition's active window (`startDate`..`endDate`) when defined
 */
export function isTradeEligibleForTradingDay(
  trade: CompetitionTrade,
  arena: Pick<Arena, 'id' | 'startDate' | 'endDate' | 'timezone'>,
  seenDedupeKeys?: Set<string>
): boolean {
  if (!trade) return false;

  // Exclude soft-deleted trades
  const rawAny = trade as any;
  if (
    rawAny.isDeleted === true ||
    (rawAny.deletedAt !== undefined && rawAny.deletedAt !== null && rawAny.deletedAt !== false)
  ) {
    return false;
  }

  // Must match competition if arenaId/competitionId is specified
  if (rawAny.competitionId && arena.id && rawAny.competitionId !== arena.id) {
    return false;
  }
  if (trade.arenaId && arena.id && trade.arenaId !== arena.id) {
    return false;
  }

  // Exclude invalid, disputed, rejected, cancelled, draft, deleted statuses
  const statusStr = String(trade.status || 'Normal').toLowerCase();
  if (
    statusStr === 'deleted' ||
    statusStr === 'invalidated' ||
    statusStr === 'disputed' ||
    statusStr === 'needs review' ||
    statusStr === 'rejected' ||
    statusStr === 'cancelled' ||
    statusStr === 'canceled' ||
    statusStr === 'draft'
  ) {
    return false;
  }

  const resultStr = String(trade.result || '').toUpperCase();
  if (
    resultStr === 'DELETED' ||
    resultStr === 'CANCELLED' ||
    resultStr === 'CANCELED' ||
    resultStr === 'REJECTED' ||
    resultStr === 'DRAFT'
  ) {
    return false;
  }

  // Use execution/entry timestamp (trade.date) rather than edit timestamp (updatedAt)
  const execTs = typeof trade.date === 'number' && Number.isFinite(trade.date) && trade.date > 0
    ? trade.date
    : typeof trade.createdAt === 'number' && Number.isFinite(trade.createdAt) && trade.createdAt > 0
    ? trade.createdAt
    : 0;

  if (execTs <= 0) return false;

  // Enforce competition window boundaries (allow 1 minute grace for clock skew at start)
  if (typeof arena.startDate === 'number' && arena.startDate > 0) {
    if (execTs < arena.startDate - 60_000) return false;
  }
  if (typeof arena.endDate === 'number' && arena.endDate > 0) {
    if (execTs > arena.endDate + 60_000) return false;
  }

  // Deduplicate exact duplicate trade records by id or originalTradeId
  if (seenDedupeKeys) {
    const dedupeKey = trade.id || trade.originalTradeId;
    if (dedupeKey) {
      if (seenDedupeKeys.has(dedupeKey)) return false;
      seenDedupeKeys.add(dedupeKey);
    }
  }

  return true;
}

/**
 * Determine whether Minimum Trading Days rule is enabled and how many days are required.
 */
export function resolveMinimumTradingDaysRule(arena: Pick<Arena, 'minTradingDaysEnabled' | 'minTradingDays' | 'rules'>): {
  enabled: boolean;
  requiredDays: number;
} {
  // Primary explicit field
  if (arena.minTradingDaysEnabled === true) {
    const days = Math.max(1, Math.floor(Number(arena.minTradingDays) || 1));
    return { enabled: true, requiredDays: days };
  }
  if (arena.minTradingDaysEnabled === false) {
    return { enabled: false, requiredDays: 0 };
  }

  // Fallback: check legacy/rules array for an active MIN_TRADING_DAYS rule
  const rule = (arena.rules || []).find((r) => r.type === 'MIN_TRADING_DAYS' && r.isActive !== false);
  if (rule) {
    const num = Math.floor(Number(rule.limitValue) || 0);
    if (num >= 1) {
      return { enabled: true, requiredDays: num };
    }
  }

  return { enabled: false, requiredDays: 0 };
}

/**
 * Validate that configured minimum trading days is a positive integer compatible with competition duration.
 */
export function validateMinimumTradingDaysConfig(
  enabled: boolean,
  requiredDays: number,
  durationDays: number
): string | null {
  if (!enabled) return null;
  if (!Number.isInteger(requiredDays) || requiredDays < 1) {
    return 'Minimum trading days must be a positive whole number (at least 1 day).';
  }
  const safeDuration = Math.max(1, Math.ceil(durationDays || 1));
  if (requiredDays > safeDuration) {
    return `Minimum trading days (${requiredDays}) cannot exceed the competition duration (${safeDuration} day${safeDuration === 1 ? '' : 's'}).`;
  }
  return null;
}

/**
 * Authoritatively calculate a participant's completed unique trading days and progress.
 */
export function calculateParticipantTradingDays(
  trades: CompetitionTrade[],
  arena: Pick<Arena, 'id' | 'startDate' | 'endDate' | 'timezone' | 'status' | 'state' | 'minTradingDaysEnabled' | 'minTradingDays' | 'rules'>,
  participantUid: string,
  nowMs: number = Date.now()
): ParticipantTradingDaysProgress {
  const tz = resolveCompetitionTimezone(arena.timezone);
  const { enabled, requiredDays } = resolveMinimumTradingDaysRule(arena);

  const participantTrades = (trades || []).filter((t) => t.userId === participantUid);
  const seenIds = new Set<string>();
  const dateSet = new Set<string>();
  let hasUnderReviewTrade = false;

  for (const trade of participantTrades) {
    if (trade.status === 'Needs Review' || trade.status === 'Disputed') {
      hasUnderReviewTrade = true;
    }
    if (!isTradeEligibleForTradingDay(trade, arena, seenIds)) {
      continue;
    }
    const execTs = typeof trade.date === 'number' && trade.date > 0 ? trade.date : trade.createdAt;
    const key = getTradingDateKey(execTs, tz);
    if (key) {
      dateSet.add(key);
    }
  }

  const qualifyingTradingDates = Array.from(dateSet).sort();
  const completedTradingDays = qualifyingTradingDates.length;
  const remainingTradingDays = enabled ? Math.max(0, requiredDays - completedTradingDays) : 0;
  const isMet = !enabled || completedTradingDays >= requiredDays;

  const hasEnded =
    arena.status === 'completed' ||
    arena.status === 'closed' ||
    arena.state === 'ENDED' ||
    (typeof arena.endDate === 'number' && arena.endDate > 0 && nowMs >= arena.endDate);

  let status: TradingDaysStatus;
  if (!enabled) {
    status = completedTradingDays > 0 ? 'Completed' : 'Not Started';
  } else if (completedTradingDays >= requiredDays) {
    status = 'Completed';
  } else if (hasEnded) {
    status = hasUnderReviewTrade ? 'Under Review' : 'Insufficient Trading Days';
  } else if (hasUnderReviewTrade && completedTradingDays === 0) {
    status = 'Under Review';
  } else if (completedTradingDays === 0) {
    status = 'Not Started';
  } else {
    status = 'In Progress';
  }

  return {
    userId: participantUid,
    isEnabled: enabled,
    requiredTradingDays: requiredDays,
    completedTradingDays,
    remainingTradingDays,
    qualifyingTradingDates,
    isMet,
    status,
    timezone: tz,
  };
}

export interface EvaluatedParticipantEligibility {
  userId: string;
  member: ArenaMember;
  tradingDays: ParticipantTradingDaysProgress;
  tradeCount: number;
  wins: number;
  losses: number;
  breakeven: number;
  winRate: number;
  netPnl: number;
  returnPct: number;
  totalR: number;
  avgR: number;
  maxDrawdown: number;
  ruleAdherenceAvg: number;
  maxWinStreak: number;
  targetHitTs: number;
  scoringMetric: number;
  hasHitProfitTarget: boolean;
  meetsMinTrades: boolean;
  maxDrawdownRespected: boolean;
  dailyDrawdownRespected: boolean;
  isDisqualified: boolean;
  hasViolations: boolean;
  isEligibleForWin: boolean;
  eligibilityBreakdown: WinnerEligibility;
  eligibilityStatus: ParticipantEligibilityStatus;
  latestTradeTs: number;
}

export interface ScoringMetricInput {
  netPnl: number;
  returnPct: number;
  totalR: number;
  avgR: number;
  winRate: number;
  maxDrawdown: number;
  ruleAdherenceAvg?: number;
  maxWinStreak?: number;
  startingCapital?: number;
}

export function computeMemberScoringMetric(
  arena: Pick<Arena, 'scoringMode' | 'competitionMode' | 'startingCapital' | 'startingBalance' | 'originalStartingCapital'>,
  m: ScoringMetricInput
): number {
  const mode = String(arena.scoringMode || arena.competitionMode || 'Total R').trim().toLowerCase();
  const baseCap =
    m.startingCapital ||
    arena.originalStartingCapital ||
    arena.startingCapital ||
    arena.startingBalance ||
    10000;
  const adherence = m.ruleAdherenceAvg ?? 100;
  const streak = m.maxWinStreak ?? 0;

  if (mode === 'p&l' || mode === 'pnl' || mode === 'net p&l' || mode === 'net p&l ($)' || mode === 'net_pnl') {
    return m.netPnl;
  }
  if (mode === 'roi' || mode === 'return %' || mode === 'return_pct' || mode === 'roi (%)') {
    return m.returnPct;
  }
  if (mode === 'total r' || mode === 'total_r') {
    return m.totalR;
  }
  if (mode === 'avg r' || mode === 'avg_r') {
    return m.avgR;
  }
  if (mode === 'discipline' || mode === 'rule adherence' || mode === 'risk discipline') {
    return adherence;
  }
  if (mode === 'consistency') {
    return adherence * 0.5 + m.winRate * 0.5;
  }
  if (mode === 'risk-adjusted' || mode === 'risk_adjusted') {
    const ddPct = baseCap > 0 ? (m.maxDrawdown / baseCap) * 100 : 0;
    return Number((m.totalR - ddPct * 0.25).toFixed(4));
  }
  if (
    mode === 'custom composite' ||
    mode === 'composite' ||
    mode === 'composite score' ||
    mode === 'execution'
  ) {
    // Allow negative values rather than clamping to 0 so negative leaders rank truthfully without false 0-ties
    const rComponent = m.totalR * 50;
    const winRateComponent = m.winRate * 3;
    const ruleComponent = adherence * 2;
    const streakBonus = Math.min(100, streak * 20);
    const ddPenalty = m.maxDrawdown > 0 && baseCap > 0 ? (m.maxDrawdown / baseCap) * 200 : 0;
    return Number((rComponent + winRateComponent + ruleComponent + streakBonus - ddPenalty).toFixed(2));
  }

  return m.totalR;
}

export function formatArenaLeaderMetric(
  arena: Pick<Arena, 'scoringMode' | 'competitionMode' | 'currency' | 'startingCapital' | 'startingBalance' | 'originalStartingCapital'>,
  m: ScoringMetricInput
): string {
  const mode = String(arena.scoringMode || arena.competitionMode || 'Total R').trim().toLowerCase();
  const currency = arena.currency || 'USD';
  const symbol = currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : currency === 'JPY' ? '¥' : currency === 'INR' ? '₹' : '$';

  if (mode === 'p&l' || mode === 'pnl' || mode === 'net p&l' || mode === 'net p&l ($)' || mode === 'net_pnl') {
    const absStr = Math.abs(m.netPnl).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return m.netPnl >= 0 ? `+${symbol}${absStr}` : `-${symbol}${absStr}`;
  }
  if (mode === 'roi' || mode === 'return %' || mode === 'return_pct' || mode === 'roi (%)') {
    return `${m.returnPct >= 0 ? '+' : ''}${m.returnPct.toFixed(2)}%`;
  }
  if (mode === 'avg r' || mode === 'avg_r') {
    return `${m.avgR >= 0 ? '+' : ''}${m.avgR.toFixed(2)}R avg`;
  }
  if (mode === 'discipline' || mode === 'rule adherence' || mode === 'risk discipline') {
    return `${Math.round(m.ruleAdherenceAvg ?? 100)}% disc.`;
  }
  if (mode === 'consistency' || mode === 'custom composite' || mode === 'composite' || mode === 'composite score' || mode === 'execution') {
    const val = computeMemberScoringMetric(arena, m);
    return `${Math.round(val)} pts`;
  }
  if (mode === 'risk-adjusted' || mode === 'risk_adjusted') {
    const val = computeMemberScoringMetric(arena, m);
    return `${val >= 0 ? '+' : ''}${val.toFixed(2)} adj`;
  }
  return `${m.totalR > 0 ? '+' : ''}${Number(m.totalR.toFixed(2))}R`;
}

export interface ArenaCardLeaderResolution {
  member: ArenaMember;
  metricValue: number;
  metricLabel: string;
}

function formatSignedNetPnlLabel(netPnl: number, currency: string = 'USD'): string {
  const symbol = currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : currency === 'JPY' ? '¥' : currency === 'INR' ? '₹' : '$';
  const absStr = Math.abs(netPnl).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return netPnl >= 0 ? `+${symbol}${absStr}` : `-${symbol}${absStr}`;
}

/**
 * Resolve the current leader for Competition Arena overview cards strictly by realized Net P&L
 * (highest to lowest), ignoring stale composite scores and disqualified / zero-trade participants.
 */
export function resolveArenaCardLeader(arena: Arena): ArenaCardLeaderResolution | null {
  const activeMembers = Object.values(arena.members || {}).filter(
    (m) => m && (!m.status || m.status === 'accepted') && !m.isDisqualified && m.complianceStatus !== 'DISQUALIFIED'
  );
  if (activeMembers.length === 0) return null;

  const currency = arena.currency || 'USD';

  // Verified declared winner takes authoritative precedence if still active & non-disqualified
  if (arena.winnerEvent?.winnerUserId) {
    const declaredWinner = activeMembers.find((m) => m.userId === arena.winnerEvent?.winnerUserId);
    if (declaredWinner) {
      const winnerNetPnl = Number(declaredWinner.stats?.netPnl ?? arena.winnerEvent.netPnl ?? 0);
      return {
        member: declaredWinner,
        metricValue: winnerNetPnl,
        metricLabel: formatSignedNetPnlLabel(winnerNetPnl, currency),
      };
    }
  }

  const tradingMembers = activeMembers.filter((m) => (m.stats?.tradeCount || 0) > 0);
  if (tradingMembers.length === 0) return null;

  const tieBreak: TieBreakRule = arena.tieBreakRule || 'HIGHEST_WIN_RATE';

  const scored = tradingMembers.map((member) => ({
    member,
    netPnl: Number(member.stats?.netPnl || 0),
    winRate: Number(member.stats?.winRate || 0),
    maxDrawdown: Number(member.stats?.maxDrawdown || 0),
    tradeCount: Number(member.stats?.tradeCount || 0),
  }));

  scored.sort((a, b) => {
    if (Math.abs(b.netPnl - a.netPnl) > 0.0001) {
      return b.netPnl - a.netPnl;
    }
    if (tieBreak === 'LOWEST_DRAWDOWN' && Math.abs(a.maxDrawdown - b.maxDrawdown) > 0.0001) {
      return a.maxDrawdown - b.maxDrawdown;
    }
    if (tieBreak === 'MOST_TRADES' && b.tradeCount !== a.tradeCount) {
      return b.tradeCount - a.tradeCount;
    }
    if (tieBreak === 'EARLIEST_TARGET') {
      return (a.member.joinedAt || 0) - (b.member.joinedAt || 0);
    }
    if (Math.abs(b.winRate - a.winRate) > 0.0001) {
      return b.winRate - a.winRate;
    }
    return (a.member.joinedAt || 0) - (b.member.joinedAt || 0);
  });

  const top = scored[0];
  return {
    member: top.member,
    metricValue: top.netPnl,
    metricLabel: formatSignedNetPnlLabel(top.netPnl, currency),
  };
}

export function computeParticipantDrawdownCompliance(
  memberTrades: CompetitionTrade[],
  arena: Pick<
    Arena,
    | 'originalStartingCapital'
    | 'startingCapital'
    | 'startingBalance'
    | 'maxDrawdownPercent'
    | 'maxDrawdownAmount'
    | 'dailyDrawdownEnabled'
    | 'dailyDrawdownPercent'
    | 'dailyDrawdownAmount'
    | 'timezone'
  >
): {
  maxDrawdownRespected: boolean;
  dailyDrawdownRespected: boolean;
  actualMaxDrawdown: number;
  worstDailyDrawdown: number;
} {
  const baseCap = arena.originalStartingCapital || arena.startingCapital || arena.startingBalance || 5000;
  const tz = resolveCompetitionTimezone(arena.timezone);

  const maxDdLimit =
    arena.maxDrawdownAmount !== undefined && arena.maxDrawdownAmount > 0
      ? arena.maxDrawdownAmount
      : arena.maxDrawdownPercent !== undefined && arena.maxDrawdownPercent > 0
      ? (baseCap * arena.maxDrawdownPercent) / 100
      : 0;

  const dailyDdEnabled = arena.dailyDrawdownEnabled !== false;
  const dailyDdLimit =
    dailyDdEnabled && arena.dailyDrawdownAmount !== undefined && arena.dailyDrawdownAmount > 0
      ? arena.dailyDrawdownAmount
      : dailyDdEnabled && arena.dailyDrawdownPercent !== undefined && arena.dailyDrawdownPercent > 0
      ? (baseCap * arena.dailyDrawdownPercent) / 100
      : 0;

  const getRealizationTs = (t: CompetitionTrade): number => {
    const anyT = t as any;
    const candidates = [anyT.closeTimeUtc, anyT.closeTime, anyT.exitTime, anyT.closedAt, t.date, t.createdAt];
    for (const c of candidates) {
      const n = Number(c);
      if (Number.isFinite(n) && n > 0) return n;
    }
    return 0;
  };

  const getAuthoritativePnl = (t: CompetitionTrade): number | null => {
    const anyT = t as any;
    const candidate = anyT.realizedNetPnl !== undefined && anyT.realizedNetPnl !== null && anyT.realizedNetPnl !== ''
      ? anyT.realizedNetPnl
      : t.pnl;
    if (candidate === undefined || candidate === null || candidate === '') return null;
    const n = Number(candidate);
    return Number.isFinite(n) ? n : null;
  };

  const closedSorted = (memberTrades || [])
    .filter((t) => {
      if (!t) return false;
      const anyT = t as any;
      if (anyT.isDeleted === true || (anyT.deletedAt !== undefined && anyT.deletedAt !== null && anyT.deletedAt !== false)) {
        return false;
      }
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
      return getAuthoritativePnl(t) !== null;
    })
    .sort((a, b) => getRealizationTs(a) - getRealizationTs(b));

  let runningPnl = 0;
  let peakPnl = 0;
  let maxDd = 0;
  const dailyPnlMap: Record<string, number> = {};

  for (const t of closedSorted) {
    const pnl = getAuthoritativePnl(t);
    if (pnl === null) continue;
    runningPnl += pnl;
    if (runningPnl > peakPnl) peakPnl = runningPnl;
    const dd = peakPnl - runningPnl;
    if (dd > maxDd) maxDd = dd;

    const ts = getRealizationTs(t);
    if (ts > 0) {
      const dayKey = getTradingDateKey(ts, tz);
      if (dayKey) {
        dailyPnlMap[dayKey] = (dailyPnlMap[dayKey] || 0) + pnl;
      }
    }
  }

  let worstDailyLoss = 0;
  for (const dayNet of Object.values(dailyPnlMap)) {
    if (dayNet < 0 && Math.abs(dayNet) > worstDailyLoss) {
      worstDailyLoss = Math.abs(dayNet);
    }
  }

  const maxDrawdownRespected = maxDdLimit <= 0 ? true : maxDd <= maxDdLimit + 1e-6;
  const dailyDrawdownRespected = !dailyDdEnabled || dailyDdLimit <= 0 ? true : worstDailyLoss <= dailyDdLimit + 1e-6;

  return {
    maxDrawdownRespected,
    dailyDrawdownRespected,
    actualMaxDrawdown: Number(maxDd.toFixed(2)),
    worstDailyDrawdown: Number(worstDailyLoss.toFixed(2)),
  };
}

function mapWinningCriteriaKey(
  criteria: WinningCriteria
): 'profit_target' | 'highest_return' | 'profit_target_with_compliance' {
  if (criteria === 'Highest Return at Competition End') return 'highest_return';
  if (criteria === 'Profit Target + Risk Compliance') return 'profit_target_with_compliance';
  return 'profit_target';
}

/**
 * Evaluate full participant eligibility combining Profit Target, Risk Compliance,
 * Minimum Trades, and Minimum Trading Days.
 */
export function evaluateParticipantEligibility(
  arena: Arena,
  member: ArenaMember,
  trades: CompetitionTrade[],
  nowMs: number = Date.now()
): EvaluatedParticipantEligibility {
  const baseCap = arena.originalStartingCapital || arena.startingCapital || arena.startingBalance || 5000;
  const minTrades = arena.minTrades ?? 3;
  const ptPct = arena.profitTargetPercent ?? 5;
  const ptAmt = arena.profitTargetAmount ?? (baseCap * ptPct) / 100;
  const hasEnded =
    arena.status === 'completed' ||
    arena.status === 'closed' ||
    arena.state === 'ENDED' ||
    (typeof arena.endDate === 'number' && arena.endDate > 0 && nowMs >= arena.endDate);

  const memberTrades = (trades || []).filter((t) => {
    if (!t || t.userId !== member.userId) return false;
    const anyT = t as any;
    if (anyT.isDeleted === true || (anyT.deletedAt !== undefined && anyT.deletedAt !== null && anyT.deletedAt !== false)) {
      return false;
    }
    const tradeCompId = anyT.competitionId || t.arenaId;
    if (tradeCompId && arena.id && tradeCompId !== arena.id) return false;
    const statusStr = String(t.status || 'Normal').toLowerCase();
    const resultStr = String(t.result || '').toUpperCase();
    return (
      statusStr !== 'deleted' &&
      statusStr !== 'invalidated' &&
      statusStr !== 'disputed' &&
      statusStr !== 'rejected' &&
      statusStr !== 'cancelled' &&
      statusStr !== 'canceled' &&
      statusStr !== 'draft' &&
      resultStr !== 'DELETED'
    );
  });
  const tradingDays = calculateParticipantTradingDays(trades, arena, member.userId, nowMs);

  const getRealizationTs = (t: CompetitionTrade): number => {
    const anyT = t as any;
    const candidates = [anyT.closeTimeUtc, anyT.closeTime, anyT.exitTime, anyT.closedAt, t.date, t.createdAt];
    for (const c of candidates) {
      const n = Number(c);
      if (Number.isFinite(n) && n > 0) return n;
    }
    return 0;
  };

  const getRawPnlOrNull = (t: CompetitionTrade): number | null => {
    const anyT = t as any;
    if (anyT.realizedNetPnl !== undefined && anyT.realizedNetPnl !== null && anyT.realizedNetPnl !== '') {
      const n = Number(anyT.realizedNetPnl);
      if (Number.isFinite(n)) return n;
    }
    if (t.pnl !== undefined && t.pnl !== null && (t.pnl as any) !== '') {
      const n = Number(t.pnl);
      if (Number.isFinite(n)) return n;
    }
    if (anyT.grossPnl !== undefined && anyT.grossPnl !== null && anyT.grossPnl !== '') {
      const gross = Number(anyT.grossPnl);
      if (Number.isFinite(gross)) {
        const feeVal = (v: unknown) => {
          const n = Number(v);
          return v !== undefined && v !== null && v !== '' && Number.isFinite(n) ? n : null;
        };
        const commission = feeVal(anyT.commission) ?? feeVal(anyT.execution?.commission);
        const swap = feeVal(anyT.swap);
        const fees = feeVal(anyT.fees) ?? feeVal(anyT.execution?.fees);
        const brokerage = feeVal(anyT.brokerage);
        const fundingFees = feeVal(anyT.fundingFees);
        const otherFees = feeVal(anyT.otherFees);
        const netCosts =
          (commission ?? 0) +
          (swap ?? 0) +
          (fees ?? 0) +
          (brokerage ?? 0) +
          (fundingFees ?? 0) +
          (otherFees ?? 0);
        const costAdj =
          netCosts > 0 && (fees !== null || brokerage !== null || otherFees !== null)
            ? -netCosts
            : netCosts;
        return gross + costAdj;
      }
    }
    return null;
  };

  const getRawPnl = (t: CompetitionTrade): number => getRawPnlOrNull(t) ?? 0;

  const seenTradeIds = new Set<string>();
  const closedMemberTrades = memberTrades
    .filter((t) => {
      const statusStr = String(t.status || 'Normal').toLowerCase();
      const resultStr = String(t.result || '').toUpperCase();
      if (statusStr === 'open' || resultStr === 'PENDING') return false;
      if (getRawPnlOrNull(t) === null) return false;
      if (t.id) {
        if (seenTradeIds.has(t.id)) return false;
        seenTradeIds.add(t.id);
      }
      return true;
    })
    .sort((a, b) => getRealizationTs(a) - getRealizationTs(b));

  // Always compute live authoritative metrics from eligible closed competition trades rather than trusting stale member.stats
  const tradeCount = closedMemberTrades.length;
  let netPnl = 0;
  let totalR = 0;
  let wins = 0;
  let losses = 0;
  let breakeven = 0;
  let currentStreak = 0;
  let maxWinStreak = 0;
  let adherenceSum = 0;
  let adherenceCount = 0;
  let targetHitTs = 0;

  for (const t of closedMemberTrades) {
    const pnl = getRawPnl(t);
    const r = Number.isFinite(Number(t.rMultiple))
      ? Number(t.rMultiple)
      : pnl !== 0 && t.riskAmount && t.riskAmount > 0
      ? pnl / t.riskAmount
      : 0;
    netPnl += pnl;
    totalR += r;

    if (ptAmt > 0 && targetHitTs === 0 && netPnl >= ptAmt) {
      targetHitTs = getRealizationTs(t);
    }

    const resUpper = String(t.result || '').toUpperCase();
    if (resUpper === 'WIN' || (resUpper !== 'LOSS' && resUpper !== 'BREAK EVEN' && resUpper !== 'BE' && pnl > 0)) {
      wins++;
      currentStreak = currentStreak >= 0 ? currentStreak + 1 : 1;
      if (currentStreak > maxWinStreak) maxWinStreak = currentStreak;
    } else if (resUpper === 'LOSS' || (resUpper !== 'WIN' && resUpper !== 'BREAK EVEN' && resUpper !== 'BE' && pnl < 0)) {
      losses++;
      currentStreak = currentStreak <= 0 ? currentStreak - 1 : -1;
    } else {
      breakeven++;
      currentStreak = 0;
    }

    if (t.ruleAdherence !== undefined && !Number.isNaN(Number(t.ruleAdherence))) {
      adherenceSum += Number(t.ruleAdherence);
      adherenceCount++;
    }
  }

  netPnl = Number(netPnl.toFixed(2));
  totalR = Number(totalR.toFixed(2));
  const avgR = tradeCount > 0 ? Number((totalR / tradeCount).toFixed(2)) : 0;
  const winRate = tradeCount > 0 ? Number(((wins / tradeCount) * 100).toFixed(1)) : 0;
  const ruleAdherenceAvg = adherenceCount > 0 ? Math.round(adherenceSum / adherenceCount) : 100;
  const returnPct = baseCap > 0 ? (netPnl / baseCap) * 100 : 0;
  const latestTradeTs = memberTrades.reduce((max, t) => Math.max(max, getRealizationTs(t)), 0);

  const ddCompliance = computeParticipantDrawdownCompliance(memberTrades, arena);
  const maxDrawdown = ddCompliance.actualMaxDrawdown;
  const scoringMetric = computeMemberScoringMetric(arena, {
    netPnl,
    returnPct,
    totalR,
    avgR,
    winRate,
    maxDrawdown,
    ruleAdherenceAvg,
    maxWinStreak,
    startingCapital: baseCap,
  });

  const isDisqualified = Boolean(member.isDisqualified || member.complianceStatus === 'DISQUALIFIED');
  const hasRuleViolations =
    isDisqualified ||
    member.complianceStatus === 'WARNING' ||
    memberTrades.some((t) => Boolean(t.hasViolation)) ||
    (arena.violations || []).some((v) => v.userId === member.userId && v.severity === 'DISQUALIFY');

  const criteria: WinningCriteria = arena.winningCriteria || 'Profit Target';
  const strictComplianceRequired = criteria === 'Profit Target + Risk Compliance';
  const maxDrawdownRespected = strictComplianceRequired ? ddCompliance.maxDrawdownRespected : !isDisqualified;
  const dailyDrawdownRespected = strictComplianceRequired ? ddCompliance.dailyDrawdownRespected : !isDisqualified;
  const otherRulesSatisfied = strictComplianceRequired
    ? !hasRuleViolations && tradingDays.status !== 'Under Review'
    : !isDisqualified && tradingDays.status !== 'Under Review';

  const hasViolations = hasRuleViolations || !ddCompliance.maxDrawdownRespected || !ddCompliance.dailyDrawdownRespected;
  const meetsMinTrades = tradeCount >= minTrades;
  const hasHitProfitTarget = ptAmt > 0 ? netPnl >= ptAmt : returnPct >= ptPct;

  const eligibilityBreakdown: WinnerEligibility = {
    targetReached: hasHitProfitTarget,
    minimumTradingDaysMet: tradingDays.isMet,
    minimumTradesMet: meetsMinTrades,
    maxDrawdownRespected,
    dailyDrawdownRespected,
    otherRulesSatisfied,
  };

  let eligibilityStatus: ParticipantEligibilityStatus;
  let isEligibleForWin = false;

  if (isDisqualified) {
    eligibilityStatus = 'Disqualified';
    isEligibleForWin = false;
  } else if (tradingDays.status === 'Under Review') {
    eligibilityStatus = 'Under Review';
    isEligibleForWin = false;
  } else if (tradingDays.isEnabled && !tradingDays.isMet) {
    if (hasEnded) {
      eligibilityStatus = 'Not Eligible — Minimum Trading Days Not Completed';
    } else if (hasHitProfitTarget && (criteria === 'Profit Target' || criteria === 'Profit Target + Risk Compliance')) {
      eligibilityStatus = 'Target Achieved — Eligibility Pending';
    } else if (tradingDays.completedTradingDays === 0) {
      eligibilityStatus = 'Not Started';
    } else {
      eligibilityStatus = 'In Progress';
    }
    isEligibleForWin = false;
  } else if (!meetsMinTrades) {
    if (!hasEnded && hasHitProfitTarget && (criteria === 'Profit Target' || criteria === 'Profit Target + Risk Compliance')) {
      eligibilityStatus = 'Target Achieved — Eligibility Pending';
    } else {
      eligibilityStatus = tradeCount === 0 ? 'Not Started' : 'In Progress';
    }
    isEligibleForWin = false;
  } else if (strictComplianceRequired && (!maxDrawdownRespected || !dailyDrawdownRespected || hasRuleViolations)) {
    eligibilityStatus = 'Under Review';
    isEligibleForWin = false;
  } else {
    eligibilityStatus = 'Eligible';
    isEligibleForWin = true;
  }

  return {
    userId: member.userId,
    member,
    tradingDays,
    tradeCount,
    wins,
    losses,
    breakeven,
    winRate,
    netPnl,
    returnPct,
    totalR,
    avgR,
    maxDrawdown,
    ruleAdherenceAvg,
    maxWinStreak,
    targetHitTs,
    scoringMetric,
    hasHitProfitTarget,
    meetsMinTrades,
    maxDrawdownRespected,
    dailyDrawdownRespected,
    isDisqualified,
    hasViolations,
    isEligibleForWin,
    eligibilityBreakdown,
    eligibilityStatus,
    latestTradeTs,
  };
}

function compareEvaluatedTieBreak(
  a: EvaluatedParticipantEligibility,
  b: EvaluatedParticipantEligibility,
  tieBreak: TieBreakRule = 'HIGHEST_WIN_RATE'
): number {
  switch (tieBreak) {
    case 'LOWEST_DRAWDOWN':
      if (Math.abs(a.maxDrawdown - b.maxDrawdown) > 0.0001) {
        return a.maxDrawdown - b.maxDrawdown;
      }
      break;
    case 'MOST_TRADES':
      if (b.tradeCount !== a.tradeCount) {
        return b.tradeCount - a.tradeCount;
      }
      break;
    case 'EARLIEST_TARGET': {
      const tsA = a.targetHitTs > 0 ? a.targetHitTs : Number.MAX_SAFE_INTEGER;
      const tsB = b.targetHitTs > 0 ? b.targetHitTs : Number.MAX_SAFE_INTEGER;
      if (tsA !== tsB) return tsA - tsB;
      return (a.member.joinedAt || 0) - (b.member.joinedAt || 0);
    }
    case 'HIGHEST_WIN_RATE':
    default:
      if (Math.abs(b.winRate - a.winRate) > 0.0001) {
        return b.winRate - a.winRate;
      }
      break;
  }
  if (Math.abs(b.netPnl - a.netPnl) > 0.0001) {
    return b.netPnl - a.netPnl;
  }
  return (a.member.joinedAt || 0) - (b.member.joinedAt || 0);
}

export interface VerifiedWinnerResolution {
  hasFinalWinner: boolean;
  winner: EvaluatedParticipantEligibility | null;
  statusLabel:
    | 'Final Winner'
    | 'Profit Target Achieved'
    | 'Target Achieved — Eligibility Pending'
    | 'Provisional Winner'
    | 'Current Leader'
    | 'No Eligible Winner';
  criterionSatisfied: string;
  evaluations: EvaluatedParticipantEligibility[];
}

/**
 * Authoritative winner & current leader determination ordered strictly by Realized Net P&L
 * (highest to lowest) and integrated with Minimum Trading Days across all 3 winning criteria:
 * - Profit Target
 * - Highest Return at Competition End
 * - Profit Target + Risk Compliance
 */
export function determineVerifiedWinner(
  arena: Arena,
  members: ArenaMember[],
  trades: CompetitionTrade[],
  nowMs: number = Date.now()
): VerifiedWinnerResolution {
  const seenUids = new Set<string>();
  const acceptedMembers: ArenaMember[] = [];
  for (const m of members || []) {
    if (!m || !m.userId) continue;
    if (m.status && m.status !== 'accepted') continue;
    if (seenUids.has(m.userId)) continue;
    seenUids.add(m.userId);
    acceptedMembers.push(m);
  }
  const rawEvaluations = acceptedMembers.map((m) => evaluateParticipantEligibility(arena, m, trades, nowMs));

  const criteria: WinningCriteria = arena.winningCriteria || 'Profit Target';
  const criteriaKey = mapWinningCriteriaKey(criteria);
  const tieBreak: TieBreakRule = arena.tieBreakRule || 'HIGHEST_WIN_RATE';
  const ptPct = arena.profitTargetPercent ?? 5;
  const minTrades = arena.minTrades ?? 3;
  const currency = arena.currency || 'USD';
  const { enabled: minDaysEnabled, requiredDays } = resolveMinimumTradingDaysRule(arena);

  const hasEnded =
    arena.status === 'completed' ||
    arena.status === 'closed' ||
    arena.state === 'ENDED' ||
    (typeof arena.endDate === 'number' && arena.endDate > 0 && nowMs >= arena.endDate);

  // Authoritative primary sort: Realized Net P&L highest to lowest; tie-break only on equal Net P&L
  const sortByNetPnl = (list: EvaluatedParticipantEligibility[]) =>
    [...list].sort((a, b) => {
      if (Math.abs(b.netPnl - a.netPnl) > 0.0001) {
        return b.netPnl - a.netPnl;
      }
      return compareEvaluatedTieBreak(a, b, tieBreak);
    });

  const activeAll = sortByNetPnl(rawEvaluations.filter((e) => !e.isDisqualified));
  const disqualifiedAll = sortByNetPnl(rawEvaluations.filter((e) => e.isDisqualified));
  const evaluations = [...activeAll, ...disqualifiedAll];

  const activeWithTrades = activeAll.filter((e) => e.tradeCount > 0);
  if (activeWithTrades.length === 0) {
    return {
      hasFinalWinner: false,
      winner: null,
      statusLabel: 'No Eligible Winner',
      criterionSatisfied: 'No verified trades recorded yet.',
      evaluations,
    };
  }

  // Method A & C: Profit Target / Profit Target + Risk Compliance
  if (criteria === 'Profit Target' || criteria === 'Profit Target + Risk Compliance') {
    const verifiedTargetWinners = sortByNetPnl(
      activeWithTrades.filter((e) => canCelebrateWinner(criteriaKey, hasEnded, e.eligibilityBreakdown))
    );

    if (verifiedTargetWinners.length > 0) {
      const top = verifiedTargetWinners[0];
      const daysNote = minDaysEnabled ? ` and ${top.tradingDays.completedTradingDays}/${requiredDays} trading days` : '';
      return {
        hasFinalWinner: true,
        winner: top,
        statusLabel: hasEnded ? 'Final Winner' : 'Profit Target Achieved',
        criterionSatisfied:
          criteria === 'Profit Target + Risk Compliance'
            ? `Reached ${ptPct}% target with full risk compliance${daysNote} (${top.tradeCount} trades)`
            : `Reached ${ptPct}% profit target${daysNote} (${top.tradeCount} trades)`,
        evaluations,
      };
    }

    // Check if Rank #1 (or a target achiever) hit Profit Target BEFORE completing Minimum Trading Days or Minimum Trades
    const pendingTargetHitters = sortByNetPnl(
      activeWithTrades.filter(
        (e) =>
          e.hasHitProfitTarget &&
          (!e.meetsMinTrades || (e.tradingDays.isEnabled && !e.tradingDays.isMet)) &&
          (criteria !== 'Profit Target + Risk Compliance' ||
            (e.maxDrawdownRespected && e.dailyDrawdownRespected && e.eligibilityBreakdown.otherRulesSatisfied))
      )
    );

    if (pendingTargetHitters.length > 0 && !hasEnded) {
      const topPending = pendingTargetHitters[0];
      const blockers: string[] = [];
      if (topPending.tradingDays.isEnabled && !topPending.tradingDays.isMet) {
        blockers.push(
          `${topPending.tradingDays.remainingTradingDays} more trading day${topPending.tradingDays.remainingTradingDays === 1 ? '' : 's'} required (${topPending.tradingDays.completedTradingDays}/${requiredDays})`
        );
      }
      if (!topPending.meetsMinTrades) {
        const remTrades = Math.max(0, minTrades - topPending.tradeCount);
        blockers.push(`${remTrades} more trade${remTrades === 1 ? '' : 's'} required (${topPending.tradeCount}/${minTrades})`);
      }
      return {
        hasFinalWinner: false,
        winner: topPending,
        statusLabel: 'Target Achieved — Eligibility Pending',
        criterionSatisfied: `Target reached (${formatSignedNetPnlLabel(topPending.netPnl, currency)}) — ${blockers.join(' & ')}`,
        evaluations,
      };
    }
  }

  // Method B: Highest Return at Competition End (or end-of-competition fallback for A/C)
  if (hasEnded) {
    // Only participants with positive Net P&L and real executed trades meeting all eligibility rules can win;
    // zero-trade or negative-P&L participants are NEVER declared Final Winner.
    const endWinners = sortByNetPnl(
      activeWithTrades.filter(
        (e) =>
          e.netPnl > 0 &&
          canCelebrateWinner('highest_return', true, {
            ...e.eligibilityBreakdown,
            maxDrawdownRespected: criteria === 'Profit Target + Risk Compliance' ? e.maxDrawdownRespected : !e.isDisqualified,
            dailyDrawdownRespected: criteria === 'Profit Target + Risk Compliance' ? e.dailyDrawdownRespected : !e.isDisqualified,
          })
      )
    );
    if (endWinners.length > 0) {
      const winner = endWinners[0];
      const daysNote = minDaysEnabled ? ` • ${winner.tradingDays.completedTradingDays}/${requiredDays} trading days` : '';
      return {
        hasFinalWinner: true,
        winner,
        statusLabel: 'Final Winner',
        criterionSatisfied: `Highest eligible Net P&L (${formatSignedNetPnlLabel(winner.netPnl, currency)} / ${winner.returnPct >= 0 ? '+' : ''}${winner.returnPct.toFixed(2)}%) at competition end${daysNote}`,
        evaluations,
      };
    }

    return {
      hasFinalWinner: false,
      winner: null,
      statusLabel: 'No Eligible Winner',
      criterionSatisfied: minDaysEnabled
        ? `No participant met all eligibility requirements (including ${requiredDays} minimum trading days and ${minTrades} minimum trades).`
        : `No participant met the minimum ${minTrades} trades eligibility requirement.`,
      evaluations,
    };
  }

  // Competition still active — Current Leader ALWAYS matches Official Rank #1 by Realized Net P&L
  const leader = activeAll[0];
  const leaderPnlStr = formatSignedNetPnlLabel(leader.netPnl, currency);
  const minDaysSuffix =
    minDaysEnabled && !leader.tradingDays.isMet
      ? ` • ${leader.tradingDays.completedTradingDays}/${requiredDays} trading days`
      : minDaysEnabled
      ? ` • ${leader.tradingDays.completedTradingDays}/${requiredDays} trading days`
      : '';

  if (leader.tradeCount === 0) {
    return {
      hasFinalWinner: false,
      winner: leader,
      statusLabel: 'Current Leader',
      criterionSatisfied: `Current leader by Net P&L (${leaderPnlStr} • Active / No Trades Yet — Eligibility Pending)`,
      evaluations,
    };
  }

  if (criteria === 'Highest Return at Competition End' && leader.isEligibleForWin) {
    return {
      hasFinalWinner: false,
      winner: leader,
      statusLabel: 'Provisional Winner',
      criterionSatisfied: `Provisional leader (${leaderPnlStr} • ${leader.tradeCount} trades${minDaysSuffix}) — finalizes at competition close`,
      evaluations,
    };
  }

  if (leader.isEligibleForWin) {
    return {
      hasFinalWinner: false,
      winner: leader,
      statusLabel: 'Current Leader',
      criterionSatisfied: `Current leader (${leaderPnlStr} • ${leader.tradeCount} trades${minDaysSuffix} • target ${ptPct}%)`,
      evaluations,
    };
  }

  return {
    hasFinalWinner: false,
    winner: leader,
    statusLabel: 'Current Leader',
    criterionSatisfied: `Current leader (${leaderPnlStr} • ${leader.tradeCount}/${minTrades} min trades${minDaysSuffix} — Eligibility Pending)`,
    evaluations,
  };
}
