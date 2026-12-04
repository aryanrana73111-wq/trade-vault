import { db, auth } from './firebase';
import {
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDoc,
  getDocs,
  query,
  where,
  writeBatch,
  deleteField,
  arrayUnion,
  runTransaction,
  serverTimestamp
} from 'firebase/firestore';
import {
  Arena,
  ArenaMember,
  ParticipantStats,
  SharedTradeProjection,
  Trade,
  CompetitionTrade,
  CompetitionScoringMode,
  CompetitionState,
  PrivacyMode,
  FairPlayMode,
  MiniChallenge,
  AuditLog,
  CompetitionActivity,
  FinalCompetitionReport,
  Market,
  Direction,
  Session,
  Timeframe,
  Result,
  CompetitionRule,
  CompetitionRuleType,
  CompetitionViolation,
  RuleEvaluationLog,
  RuleSeverity,
  RuleEnforcement,
  RuleHistoryEntry,
  TieBreakRule,
  CompetitionVisibility,
  CompetitionImageMeta,
  PrizePoolConfig,
  PrizeFulfillmentStatus,
  PrizePoolHistoryEntry,
  VerifiedWinnerEvent
} from '@/types';
import { v4 as uuidv4 } from 'uuid';
import { cleanUndefined } from '@/lib/utils';
import { deleteCompetitionImage } from './competitionImageStorage';
import {
  evaluateCompetitionRules,
  generateDefaultCompetitionRules,
  calculateCapitalPercentage,
  calculatePercentageFromAmount,
  syncCapitalRulesToRuleArray
} from './competitionRuleEngine';
import {
  calculateParticipantTradingDays,
  computeMemberScoringMetric,
  determineVerifiedWinner,
  evaluateParticipantEligibility,
  validateMinimumTradingDaysConfig
} from './minimumTradingDays';
import { dispatchCompetitionEvent } from './competitionNotificationService';

function syncMinTradingDaysRuleToArray(
  rules: CompetitionRule[],
  arenaId: string,
  hostId: string,
  enabled: boolean,
  requiredDays?: number
): CompetitionRule[] {
  const now = Date.now();
  const safeDays = Math.max(1, Math.floor(Number(requiredDays) || 1));
  const existingIdx = rules.findIndex((r) => r.type === 'MIN_TRADING_DAYS');

  if (!enabled) {
    if (existingIdx === -1) return rules;
    return rules.map((r, idx) =>
      idx === existingIdx ? { ...r, isActive: false, updatedAt: now } : r
    );
  }

  if (existingIdx !== -1) {
    return rules.map((r, idx) =>
      idx === existingIdx
        ? {
            ...r,
            name: 'Minimum Trading Days',
            description: `Participants must trade on at least ${safeDays} distinct calendar day${safeDays === 1 ? '' : 's'} to be eligible to win.`,
            limitValue: safeDays,
            unit: 'days',
            isActive: true,
            updatedAt: now
          }
        : r
    );
  }

  const newRule: CompetitionRule = {
    id: `min_trading_days_${arenaId}`,
    competitionId: arenaId,
    type: 'MIN_TRADING_DAYS',
    name: 'Minimum Trading Days',
    description: `Participants must trade on at least ${safeDays} distinct calendar day${safeDays === 1 ? '' : 's'} to be eligible to win.`,
    limitValue: safeDays,
    unit: 'days',
    severity: 'WARNING',
    enforcement: 'AUTOMATIC',
    isActive: true,
    version: 1,
    createdAt: now,
    updatedAt: now,
    createdBy: hostId,
    createdByName: 'Host',
    history: []
  };

  return [...rules, newRule];
}

async function evaluateCompetitionServerAuthoritative(
  arena: Arena,
  members: ArenaMember[],
  trades: CompetitionTrade[]
) {
  const localFallback = determineVerifiedWinner(arena, members, trades, Date.now());
  try {
    const resp = await fetch('/api/arena/evaluate-trading-days', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        arena,
        members,
        trades,
        nowMs: Date.now()
      })
    });
    if (resp.ok) {
      const data = await resp.json();
      if (data?.winnerResolution) {
        return {
          ...localFallback,
          ...data.winnerResolution,
          evaluations: Array.isArray(data.winnerResolution.evaluations)
            ? data.winnerResolution.evaluations
            : localFallback.evaluations,
          winner: data.winnerResolution.winner ?? localFallback.winner,
        } as ReturnType<typeof determineVerifiedWinner>;
      }
    }
  } catch {
    // Graceful fallback to shared pure engine
  }
  return localFallback;
}

export async function resolveFreshParticipantAvatar(
  uid: string,
  fallbackUrl?: string
): Promise<string | undefined> {
  const safeFallback =
    fallbackUrl && !fallbackUrl.startsWith('blob:') ? fallbackUrl : undefined;
  if (!uid) return safeFallback;
  try {
    const pubSnap = await getDoc(doc(db, 'users', uid, 'public_profile', 'info'));
    if (pubSnap.exists()) {
      const data = pubSnap.data() as { avatarUrl?: string };
      if (data?.avatarUrl && !data.avatarUrl.startsWith('blob:')) {
        return data.avatarUrl;
      }
    }
  } catch {
    // Graceful fallback to member photoURL
  }
  return safeFallback;
}

export function buildVerifiedWinnerEvent(
  arena: Arena,
  winnerEval: NonNullable<ReturnType<typeof determineVerifiedWinner>['winner']>,
  criterionSatisfied: string,
  now: number,
  verifiedBy: 'system' | 'host' = 'system',
  resolvedAvatar?: string,
  allEvaluations?: ReturnType<typeof determineVerifiedWinner>['evaluations']
): VerifiedWinnerEvent {
  const formattedReturn = `${winnerEval.returnPct >= 0 ? '+' : ''}${winnerEval.returnPct.toFixed(2)}%`;
  const prizeImageUrl =
    arena.prizePool?.enabled &&
    arena.prizePool?.imageUrl &&
    !arena.prizePool.imageUrl.startsWith('blob:')
      ? arena.prizePool.imageUrl
      : undefined;
  const prizeImageStoragePath =
    arena.prizePool?.enabled && arena.prizePool?.imageStoragePath
      ? arena.prizePool.imageStoragePath
      : undefined;

  const configuredWinners = Math.max(1, Number(arena.prizePool?.winnerCount || 1));
  const eligibleOthers = (allEvaluations || [])
    .filter((ev) => ev.isEligibleForWin && ev.userId !== winnerEval.userId)
    .slice(0, configuredWinners > 1 ? configuredWinners - 1 : 0)
    .map((ev, idx) => ({
      userId: ev.userId,
      userName: ev.member.displayName || 'Trader',
      avatar:
        ev.member.photoURL && !ev.member.photoURL.startsWith('blob:')
          ? ev.member.photoURL
          : undefined,
      rank: idx + 2,
      returnPct: Number(ev.returnPct.toFixed(2)),
      netPnl: ev.netPnl,
      totalR: ev.totalR,
      prizeLabel: arena.prizePool?.rankAllocation?.find((r) => r.rank === idx + 2)?.reward,
    }));

  const primaryAvatar =
    resolvedAvatar && !resolvedAvatar.startsWith('blob:')
      ? resolvedAvatar
      : winnerEval.member.photoURL && !winnerEval.member.photoURL.startsWith('blob:')
      ? winnerEval.member.photoURL
      : undefined;

  return {
    eventId: `winner_${arena.id}_${winnerEval.userId}`,
    competitionId: arena.id,
    competitionName: arena.name,
    winnerUserId: winnerEval.userId,
    winnerName: winnerEval.member.displayName || 'Trader',
    winnerAvatar: primaryAvatar,
    officialRank: 1,
    ...(eligibleOthers.length > 0 ? { additionalWinners: eligibleOthers } : {}),
    verifiedResultLabel: formattedReturn,
    finalizedAt: now,
    winningCriteria: arena.winningCriteria || 'Profit Target',
    criteriaSatisfied: criterionSatisfied,
    netPnl: winnerEval.netPnl,
    returnPct: Number(winnerEval.returnPct.toFixed(2)),
    totalR: winnerEval.totalR,
    completedTradingDays: winnerEval.tradingDays.completedTradingDays,
    requiredTradingDays: winnerEval.tradingDays.requiredTradingDays,
    prizeTitle: arena.prizePool?.enabled ? arena.prizePool.title : undefined,
    prizeSummary: arena.prizePool?.enabled ? arena.prizePool.description : undefined,
    prizeImageUrl,
    prizeImageStoragePath,
    verifiedBy,
  };
}

/**
 * Automatically evaluates & persists Verified Winner + ENDED status when a competition's
 * endDate has passed and no winnerEvent has been declared yet (covers Highest Return at Competition End
 * and expired Profit Target competitions when loaded later by any participant).
 */
export async function finalizeExpiredCompetitionIfNeeded(
  arena: Arena,
  allTrades: CompetitionTrade[]
): Promise<VerifiedWinnerEvent | null> {
  const now = Date.now();
  if (!arena?.id || !arena.endDate || arena.endDate > now) return arena?.winnerEvent || null;
  if (arena.state === 'ARCHIVED' || arena.state === 'CANCELLED') return arena.winnerEvent || null;
  if (arena.winnerEvent && arena.state === 'ENDED') return arena.winnerEvent;

  const membersList = Object.values(arena.members || {}).filter((m) => m && m.status === 'accepted');
  if (membersList.length === 0) return arena.winnerEvent || null;

  const endedPreview: Arena = {
    ...arena,
    state: 'ENDED',
    status: 'completed',
  };
  const resolution = await evaluateCompetitionServerAuthoritative(endedPreview, membersList, allTrades);

  const memberUpdates: Record<string, any> = {};
  for (const evalItem of resolution.evaluations || []) {
    memberUpdates[`members.${evalItem.userId}.completedTradingDays`] = evalItem.tradingDays.completedTradingDays;
    memberUpdates[`members.${evalItem.userId}.qualifyingTradingDates`] = evalItem.tradingDays.qualifyingTradingDates;
    memberUpdates[`members.${evalItem.userId}.tradingDaysStatus`] = evalItem.tradingDays.status;
    memberUpdates[`members.${evalItem.userId}.eligibilityStatus`] = evalItem.eligibilityStatus;
  }

  let verifiedWinnerEvent: VerifiedWinnerEvent | undefined = arena.winnerEvent;
  if (!verifiedWinnerEvent && resolution.hasFinalWinner && resolution.winner && resolution.winner.isEligibleForWin) {
    const freshAvatar = await resolveFreshParticipantAvatar(
      resolution.winner.userId,
      resolution.winner.member.photoURL
    );
    verifiedWinnerEvent = buildVerifiedWinnerEvent(
      arena,
      resolution.winner,
      resolution.criterionSatisfied,
      now,
      'system',
      freshAvatar,
      resolution.evaluations
    );
  }

  try {
    const arenaRef = doc(db, 'arenas', arena.id);
    await updateDoc(
      arenaRef,
      cleanUndefined({
        ...memberUpdates,
        state: 'ENDED',
        status: 'completed',
        ...(verifiedWinnerEvent ? { winnerEvent: verifiedWinnerEvent } : {}),
        updatedAt: now,
      })
    );

    if (verifiedWinnerEvent && !arena.winnerEvent) {
      const callerUid = auth.currentUser?.uid || verifiedWinnerEvent.winnerUserId;
      dispatchCompetitionEvent({
        eventId: verifiedWinnerEvent.eventId,
        arena,
        actorUid: callerUid,
        actorName: verifiedWinnerEvent.winnerName,
        type: 'FINAL_WINNER',
        title: 'Official Competition Winner Declared!',
        message: `${verifiedWinnerEvent.winnerName} won ${arena.name} (${verifiedWinnerEvent.criteriaSatisfied}).`,
        link: `/competitions/${arena.id}/overview`,
        winnerName: verifiedWinnerEvent.winnerName,
        verifiedResult: verifiedWinnerEvent.verifiedResultLabel,
        prizeSummary: verifiedWinnerEvent.prizeTitle
          ? `${verifiedWinnerEvent.prizeTitle}${verifiedWinnerEvent.prizeSummary ? ` — ${verifiedWinnerEvent.prizeSummary}` : ''}`
          : undefined,
        criteriaSatisfied: verifiedWinnerEvent.criteriaSatisfied,
        metadata: {
          winnerUserId: verifiedWinnerEvent.winnerUserId,
          winnerName: verifiedWinnerEvent.winnerName,
        },
      }).catch(() => {});
    }
  } catch {
    // Non-fatal if caller lacks write privileges (e.g. guest public viewer)
  }

  return verifiedWinnerEvent || null;
}

// In-memory rate limiting tracker to prevent brute-force 4-digit code guessing
const joinAttempts: Record<string, { count: number; lastAttempt: number }> = {};

export function checkJoinRateLimit(clientKey: string): void {
  const now = Date.now();
  const record = joinAttempts[clientKey];
  if (record && record.count >= 5) {
    const timeRemainingMs = 5 * 60 * 1000 - (now - record.lastAttempt);
    if (timeRemainingMs > 0) {
      const minutesLeft = Math.ceil(timeRemainingMs / 60000);
      throw new Error(
        `Too many invalid join attempts. For competition security, please wait ${minutesLeft} minute${minutesLeft > 1 ? 's' : ''} before trying again.`
      );
    } else {
      joinAttempts[clientKey] = { count: 0, lastAttempt: now };
    }
  }
}

export function recordFailedJoinAttempt(clientKey: string): void {
  const now = Date.now();
  if (!joinAttempts[clientKey]) {
    joinAttempts[clientKey] = { count: 1, lastAttempt: now };
  } else {
    joinAttempts[clientKey].count += 1;
    joinAttempts[clientKey].lastAttempt = now;
  }
}

export function recordSuccessfulJoinAttempt(clientKey: string): void {
  delete joinAttempts[clientKey];
}

/**
 * Generates a cryptographically secure 4-digit numeric string with leading zeros.
 * Example outputs: "0042", "4827", "9103".
 */
export function generateFourDigitCode(): string {
  if (typeof window !== 'undefined' && window.crypto && window.crypto.getRandomValues) {
    const array = new Uint32Array(1);
    window.crypto.getRandomValues(array);
    const num = array[0] % 10000;
    return num.toString().padStart(4, '0');
  }
  return Math.floor(Math.random() * 10000).toString().padStart(4, '0');
}

/**
 * Generates a collision-free 4-digit code among active competitions.
 */
export async function generateUniqueFourDigitCode(): Promise<string> {
  const maxAttempts = 10;
  for (let i = 0; i < maxAttempts; i++) {
    const candidate = generateFourDigitCode();
    try {
      const inviteSnap = await getDoc(doc(db, 'arena_invites', candidate));
      if (!inviteSnap.exists()) {
        return candidate;
      }
      const existing = inviteSnap.data() as any;
      if (existing.status === 'completed' || existing.status === 'closed' || existing.state === 'ENDED') {
        return candidate;
      }
    } catch {
      return candidate;
    }
  }
  return generateFourDigitCode();
}

export async function syncArenaInviteIndex(arena: Pick<Arena, 'id' | 'code' | 'ownerId' | 'name' | 'visibility' | 'status' | 'state' | 'endDate' | 'maxMembers'>): Promise<void> {
  const currentUid = auth.currentUser?.uid;
  if (!arena?.id || !arena?.code) return;
  if (currentUid && arena.ownerId !== currentUid) return;
  const cleanCode = arena.code.trim().toUpperCase();
  if (!cleanCode) return;
  try {
    await setDoc(
      doc(db, 'arena_invites', cleanCode),
      cleanUndefined({
        arenaId: arena.id,
        code: cleanCode,
        ownerId: arena.ownerId,
        name: arena.name,
        visibility: arena.visibility === 'public' ? 'public' : 'private',
        status: arena.status,
        state: arena.state,
        endDate: arena.endDate,
        maxMembers: arena.maxMembers,
        updatedAt: Date.now(),
      }),
      { merge: true }
    );
  } catch {
    // Non-fatal index sync notice
  }
}

export function generateArenaCode(): string {
  return generateFourDigitCode();
}

export function createInitialParticipantStats(): ParticipantStats {
  return {
    netPnl: 0,
    roi: 0,
    totalR: 0,
    avgR: 0,
    winRate: 0,
    profitFactor: 0,
    maxDrawdown: 0,
    tradeCount: 0,
    winCount: 0,
    lossCount: 0,
    breakEvenCount: 0,
    highestSingleTrade: 0,
    worstSingleLoss: 0,
    avgWin: 0,
    avgLoss: 0,
    winStreak: 0,
    maxWinStreak: 0,
    ruleAdherenceAvg: 100,
    journalCompletionRate: 100,
    score: 0,
    qualified: false
  };
}

export interface CreateCompetitionParams {
  id?: string;
  ownerId: string;
  name: string;
  description?: string;
  visibility?: CompetitionVisibility;
  posterUrl?: string;
  posterStoragePath?: string;
  posterMeta?: CompetitionImageMeta;
  durationDays: number;
  startDate?: number;
  endDate?: number;
  scoringMode: CompetitionScoringMode;
  startingMode?: 'Live Journal' | 'Snapshot' | 'Normalized R';
  privacyMode?: PrivacyMode;
  fairPlayMode?: FairPlayMode;
  timezone?: string;
  currency?: string;
  startingBalance?: number;
  startingCapital?: number;
  winningCriteria?: 'Profit Target' | 'Highest Return at Competition End' | 'Profit Target + Risk Compliance';
  tieBreakRule?: TieBreakRule;
  profitTargetPercent?: number;
  profitTargetAmount?: number;
  profitTargetMode?: 'percent' | 'fixed';
  maxDrawdownPercent?: number;
  maxDrawdownAmount?: number;
  maxDrawdownMode?: 'percent' | 'fixed';
  dailyDrawdownEnabled?: boolean;
  dailyDrawdownPercent?: number;
  dailyDrawdownAmount?: number;
  dailyDrawdownMode?: 'percent' | 'fixed';
  minProfitTargetPercent?: number;
  minProfitTargetAmount?: number;
  minProfitTargetMode?: 'percent' | 'fixed';
  allowRuleChangesDuringCompetition?: boolean;
  supportedRuleTypes?: CompetitionRuleType[];
  maxMembers?: number;
  minTrades?: number;
  maxTrades?: number;
  minTradingDaysEnabled?: boolean;
  minTradingDays?: number;
  prizePool?: PrizePoolConfig;
  allowedMarkets?: string[];
  allowedStrategies?: string[];
  allowedSessions?: string[];
  allowedDirections?: ('BUY' | 'SELL')[];
  riskLimits?: {
    maxRiskPercentPerTrade?: number;
    maxDrawdownPercent?: number;
  };
  initialPermissions?: any;
  ownerDisplayName?: string;
  ownerPhotoURL?: string;
}

export async function createArena(
  ownerId: string,
  name: string,
  durationDays: number,
  competitionMode: any = 'Avg R',
  startingMode: any = 'Normalized R',
  initialPermissions: any = { profile: true, performance: true, tradeDetails: true, research: true, psychology: true }
): Promise<Arena> {
  return createCompetition({
    ownerId,
    name,
    durationDays,
    scoringMode: competitionMode as CompetitionScoringMode,
    startingMode,
    initialPermissions
  });
}

export async function createCompetition(params: CreateCompetitionParams): Promise<Arena> {
  const arenaRef = params.id ? doc(db, 'arenas', params.id) : doc(collection(db, 'arenas'));
  const now = Date.now();
  const startDate = params.startDate || now;
  const endDate = params.endDate || (startDate + params.durationDays * 24 * 60 * 60 * 1000);
  const startingCapital = params.startingCapital || params.startingBalance || 10000;
  if (!Number.isFinite(startingCapital) || startingCapital <= 0) {
    throw new Error('Starting capital must be a positive number.');
  }
  const currency = params.currency || 'USD';

  const initialPermissions = params.initialPermissions || {
    profile: true,
    performance: true,
    tradeDetails: true,
    research: true,
    psychology: true,
    screenshots: true
  };

  const member: ArenaMember = {
    userId: params.ownerId,
    joinedAt: now,
    status: 'accepted',
    role: 'owner',
    displayName: params.ownerDisplayName || 'Competition Host',
    photoURL: params.ownerPhotoURL,
    sharingPermissions: initialPermissions,
    stats: createInitialParticipantStats()
  };

  const isLiveNow = now >= startDate && now < endDate;
  const state: CompetitionState = isLiveNow ? 'LIVE' : (now < startDate ? 'WAITING' : 'ENDED');

  // Resolve exact percentage & fixed limits using integer minor-unit math
  const ptPct = params.profitTargetPercent ?? (
    params.profitTargetAmount !== undefined
      ? calculatePercentageFromAmount(startingCapital, params.profitTargetAmount, currency)
      : 5
  );
  const ptAmt = params.profitTargetMode === 'fixed' && params.profitTargetAmount !== undefined
    ? params.profitTargetAmount
    : calculateCapitalPercentage(startingCapital, ptPct, currency);

  const mdPct = params.maxDrawdownPercent ?? (
    params.maxDrawdownAmount !== undefined
      ? calculatePercentageFromAmount(startingCapital, params.maxDrawdownAmount, currency)
      : 5
  );
  const mdAmt = params.maxDrawdownMode === 'fixed' && params.maxDrawdownAmount !== undefined
    ? params.maxDrawdownAmount
    : calculateCapitalPercentage(startingCapital, mdPct, currency);

  const ddEnabled = params.dailyDrawdownEnabled !== undefined ? params.dailyDrawdownEnabled : true;
  const ddPct = ddEnabled
    ? (params.dailyDrawdownPercent ?? (
        params.dailyDrawdownAmount !== undefined
          ? calculatePercentageFromAmount(startingCapital, params.dailyDrawdownAmount, currency)
          : 2
      ))
    : undefined;
  const ddAmt = ddEnabled && ddPct !== undefined
    ? (params.dailyDrawdownMode === 'fixed' && params.dailyDrawdownAmount !== undefined
        ? params.dailyDrawdownAmount
        : calculateCapitalPercentage(startingCapital, ddPct, currency))
    : undefined;

  const minDaysEnabled = Boolean(params.minTradingDaysEnabled);
  const minDaysCount = minDaysEnabled ? Math.floor(Number(params.minTradingDays) || 0) : undefined;
  const minDaysError = validateMinimumTradingDaysConfig(
    minDaysEnabled,
    minDaysCount || 0,
    params.durationDays
  );
  if (minDaysError) {
    throw new Error(minDaysError);
  }

  const baseRules = generateDefaultCompetitionRules(arenaRef.id, params.ownerId);
  let initialRules = syncCapitalRulesToRuleArray(baseRules, arenaRef.id, params.ownerId, {
    startingCapital,
    currency,
    profitTargetAmount: ptAmt,
    profitTargetPercent: ptPct,
    maxDrawdownAmount: mdAmt,
    maxDrawdownPercent: mdPct,
    dailyDrawdownEnabled: ddEnabled,
    dailyDrawdownAmount: ddAmt,
    dailyDrawdownPercent: ddPct
  });

  if (params.supportedRuleTypes && params.supportedRuleTypes.length > 0) {
    const allowedSet = new Set<CompetitionRuleType>([
      'PROFIT_TARGET',
      'MAX_DRAWDOWN',
      ...(ddEnabled ? (['MAX_DAILY_LOSS'] as CompetitionRuleType[]) : []),
      ...(minDaysEnabled ? (['MIN_TRADING_DAYS'] as CompetitionRuleType[]) : []),
      ...params.supportedRuleTypes
    ]);
    initialRules = initialRules.map((r) => ({
      ...r,
      isActive: allowedSet.has(r.type)
    }));
  }

  initialRules = syncMinTradingDaysRuleToArray(
    initialRules,
    arenaRef.id,
    params.ownerId,
    minDaysEnabled,
    minDaysCount
  );

  const normalizedPrizePool: PrizePoolConfig | undefined = params.prizePool
    ? {
        ...params.prizePool,
        enabled: Boolean(params.prizePool.enabled),
        fulfillmentStatus: params.prizePool.fulfillmentStatus || 'pending',
        version: 1,
        updatedAt: now,
        updatedBy: params.ownerId,
        history: params.prizePool.enabled
          ? [
              {
                version: 1,
                changedBy: params.ownerId,
                changedByName: params.ownerDisplayName || 'Host',
                timestamp: now,
                summary: `Configured prize pool: ${params.prizePool.title || params.prizePool.prizeType}`,
                newTitle: params.prizePool.title
              }
            ]
          : []
      }
    : undefined;

  const code = await generateUniqueFourDigitCode();

  const safePosterUrl = params.posterUrl && !params.posterUrl.startsWith('blob:') ? params.posterUrl : undefined;

  const arena: Arena = {
    id: arenaRef.id,
    name: params.name,
    description: params.description || '',
    visibility: params.visibility || 'private',
    posterUrl: safePosterUrl,
    posterStoragePath: safePosterUrl ? params.posterStoragePath : undefined,
    posterMeta: safePosterUrl ? params.posterMeta : undefined,
    posterImageVersion: safePosterUrl ? (params.posterMeta?.imageVersion || 1) : undefined,
    code,
    ownerId: params.ownerId,
    createdAt: now,
    updatedAt: now,
    startDate,
    endDate,
    durationDays: params.durationDays,
    status: state === 'LIVE' ? 'active' : (state === 'WAITING' ? 'upcoming' : 'completed'),
    state,
    competitionMode: params.scoringMode,
    scoringMode: params.scoringMode,
    startingMode: params.startingMode || 'Normalized R',
    privacyMode: params.privacyMode || 'Standard',
    fairPlayMode: params.fairPlayMode || 'Fair Play',
    timezone: params.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    currency,
    startingBalance: startingCapital,
    startingCapital,
    originalStartingCapital: startingCapital,
    winningCriteria: params.winningCriteria || 'Profit Target',
    tieBreakRule: params.tieBreakRule || 'HIGHEST_WIN_RATE',
    profitTargetPercent: ptPct,
    profitTargetAmount: ptAmt,
    profitTargetMode: params.profitTargetMode || 'percent',
    maxDrawdownPercent: mdPct,
    maxDrawdownAmount: mdAmt,
    maxDrawdownMode: params.maxDrawdownMode || 'percent',
    dailyDrawdownEnabled: ddEnabled,
    dailyDrawdownPercent: ddPct,
    dailyDrawdownAmount: ddAmt,
    dailyDrawdownMode: ddEnabled ? (params.dailyDrawdownMode || 'percent') : undefined,
    minProfitTargetPercent: params.minProfitTargetPercent,
    minProfitTargetAmount: params.minProfitTargetAmount,
    minProfitTargetMode: params.minProfitTargetMode || 'percent',
    maxMembers: params.maxMembers,
    minTrades: params.minTrades || 3,
    maxTrades: params.maxTrades,
    minTradingDaysEnabled: minDaysEnabled,
    minTradingDays: minDaysEnabled ? minDaysCount : undefined,
    prizePool: normalizedPrizePool,
    allowedMarkets: params.allowedMarkets || [],
    allowedStrategies: params.allowedStrategies || [],
    allowedSessions: params.allowedSessions || [],
    allowedDirections: params.allowedDirections || [],
    riskLimits: params.riskLimits,
    rules: initialRules,
    rulesVersion: 1,
    rulesSnapshot: initialRules,
    allowRuleChangesDuringCompetition: Boolean(params.allowRuleChangesDuringCompetition),
    violations: [],
    evaluationLogs: [],
    members: {
      [params.ownerId]: {
        ...member,
        complianceStatus: 'ACTIVE',
        isDisqualified: false,
        ruleVersionAccepted: 1,
        ruleAcceptedAt: now
      }
    },
    memberIds: [params.ownerId],
    challenges: [],
    auditTrail: [
      {
        id: uuidv4(),
        timestamp: now,
        userId: params.ownerId,
        userName: params.ownerDisplayName || 'Host',
        action: 'CREATED_COMPETITION',
        details: `Created competition "${params.name}" (${currency} ${startingCapital}, Visibility: ${(params.visibility || 'private').toUpperCase()}, Winning Criteria: ${params.winningCriteria || 'Profit Target'}, Scoring: ${params.scoringMode})`
      }
    ],
    activities: [
      {
        id: uuidv4(),
        timestamp: now,
        userId: params.ownerId,
        userName: params.ownerDisplayName || 'Host',
        type: 'system',
        message: `Competition created and initialized.`
      }
    ],
    settings: {
      fairPlayEnabled: true,
      compositeWeights: {
        rPerformance: 40,
        riskDiscipline: 20,
        ruleAdherence: 15,
        consistency: 10,
        execution: 10,
        journalCompletion: 5
      }
    }
  };

  await setDoc(arenaRef, cleanUndefined(arena));
  await syncArenaInviteIndex(arena);
  return arena;
}

export async function updateCompetitionVisibility(
  competitionId: string,
  hostId: string,
  visibility: CompetitionVisibility,
  hostProfile?: { displayName?: string }
): Promise<void> {
  const now = Date.now();
  const arenaRef = doc(db, 'arenas', competitionId);
  const snap = await getDoc(arenaRef);
  if (!snap.exists()) throw new Error('Competition not found.');
  const arena = snap.data() as Arena;

  if (arena.ownerId !== hostId) {
    throw new Error('Only the competition host can change competition visibility.');
  }

  const hostName = hostProfile?.displayName || arena.members[hostId]?.displayName || 'Host';
  const auditEntry: AuditLog = {
    id: uuidv4(),
    timestamp: now,
    userId: hostId,
    userName: hostName,
    action: 'UPDATED_VISIBILITY',
    details: `Changed competition visibility to ${visibility.toUpperCase()}.`
  };
  const activityEntry: CompetitionActivity = {
    id: uuidv4(),
    timestamp: now,
    userId: hostId,
    userName: hostName,
    type: 'system',
    message: `Updated competition visibility to ${visibility === 'public' ? 'Public' : 'Private'}.`
  };

  await updateDoc(arenaRef, cleanUndefined({
    visibility,
    auditTrail: [auditEntry, ...(arena.auditTrail || [])].slice(0, 100),
    activities: [activityEntry, ...(arena.activities || [])].slice(0, 50),
    updatedAt: now
  }));

  await syncArenaInviteIndex({ ...arena, visibility });
}

export async function updateCompetitionPoster(
  competitionId: string,
  hostId: string,
  poster: { posterUrl?: string; posterStoragePath?: string; posterMeta?: CompetitionImageMeta } | null,
  hostProfile?: { displayName?: string }
): Promise<void> {
  const now = Date.now();
  const arenaRef = doc(db, 'arenas', competitionId);
  const snap = await getDoc(arenaRef);
  if (!snap.exists()) throw new Error('Competition not found.');
  const arena = snap.data() as Arena;

  if (arena.ownerId !== hostId) {
    throw new Error('Only the competition host can update the competition poster.');
  }

  const hostName = hostProfile?.displayName || arena.members[hostId]?.displayName || 'Host';
  const previousPath = arena.posterStoragePath;

  const nextPosterVersion = (arena.posterImageVersion || 0) + 1;
  const updatePayload: Record<string, any> = {
    updatedAt: now,
    posterImageVersion: nextPosterVersion,
    auditTrail: [
      {
        id: uuidv4(),
        timestamp: now,
        userId: hostId,
        userName: hostName,
        action: poster?.posterUrl ? 'UPDATED_POSTER' : 'REMOVED_POSTER',
        details: poster?.posterUrl ? 'Updated competition poster image.' : 'Removed competition poster image.'
      },
      ...(arena.auditTrail || [])
    ].slice(0, 100)
  };

  if (poster?.posterUrl && !poster.posterUrl.startsWith('blob:')) {
    updatePayload.posterUrl = poster.posterUrl;
    updatePayload.posterStoragePath = poster.posterStoragePath || deleteField();
    updatePayload.posterMeta = poster.posterMeta
      ? cleanUndefined({ ...poster.posterMeta, imageVersion: nextPosterVersion, kind: 'poster' })
      : deleteField();
  } else {
    updatePayload.posterUrl = deleteField();
    updatePayload.posterStoragePath = deleteField();
    updatePayload.posterMeta = deleteField();
  }

  await updateDoc(arenaRef, updatePayload);

  // Verify Firestore persistence succeeded before removing any replaced Storage object
  const verifySnap = await getDoc(arenaRef).catch(() => null);
  const committed = verifySnap?.exists() ? (verifySnap.data() as Arena) : null;
  const expectedPath = poster?.posterUrl && !poster.posterUrl.startsWith('blob:') ? poster.posterStoragePath : undefined;
  const persistenceVerified = Boolean(
    committed &&
      committed.posterStoragePath === expectedPath &&
      committed.posterUrl === (poster?.posterUrl && !poster.posterUrl.startsWith('blob:') ? poster.posterUrl : undefined)
  );

  if (persistenceVerified && previousPath && previousPath !== poster?.posterStoragePath) {
    deleteCompetitionImage(previousPath).catch(() => {});
  }
}

export async function joinArena(userId: string, code: string, permissions: any, userProfile?: any) {
  return joinCompetition(userId, code, permissions, userProfile);
}

async function reportJoinAttemptToServer(code: string, userId: string, reportOutcome?: 'failed' | 'succeeded'): Promise<void> {
  try {
    const resp = await fetch('/api/arena/join-by-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, userId, ...(reportOutcome ? { reportOutcome } : {}) }),
    });
    if (!reportOutcome && resp.status === 429) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error || 'Too many invalid invite code attempts. Please wait before trying again.');
    }
    if (!reportOutcome && resp.status === 400) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error || 'Please enter a valid 4-digit competition invitation code.');
    }
  } catch (err: any) {
    if (err?.message?.includes('Too many invalid') || err?.message?.includes('valid 4-digit')) {
      throw err;
    }
    // Fail-open if backend server is unreachable in offline/dev conditions; local checkJoinRateLimit still protects
  }
}

export async function joinCompetition(userId: string, code: string, permissions: any, userProfile?: any) {
  const rateLimitKey = `${userId || 'client'}_join`;
  checkJoinRateLimit(rateLimitKey);

  const cleanCode = code.trim().toUpperCase();
  await reportJoinAttemptToServer(cleanCode, userId);

  let targetArenaId: string | null = null;
  let knownArena: Arena | null = null;

  // 1. Primary secure lookup via /arena_invites/{code} (supports BOTH public and private competitions cleanly)
  try {
    const inviteSnap = await getDoc(doc(db, 'arena_invites', cleanCode));
    if (inviteSnap.exists()) {
      const invite = inviteSnap.data() as any;
      if (
        invite.status === 'completed' ||
        invite.status === 'closed' ||
        invite.state === 'ENDED' ||
        invite.state === 'CANCELLED' ||
        (invite.endDate && invite.endDate < Date.now())
      ) {
        recordFailedJoinAttempt(rateLimitKey);
        reportJoinAttemptToServer(cleanCode, userId, 'failed').catch(() => {});
        throw new Error('This competition has already completed or expired and is no longer accepting new participants.');
      }
      targetArenaId = invite.arenaId || null;
    }
  } catch (err: any) {
    if (err?.message?.includes('already completed')) {
      throw err;
    }
  }

  // 2. Fallback discovery ONLY on public competitions when an older competition hasn't indexed arena_invites yet
  if (!targetArenaId) {
    try {
      const q = query(
        collection(db, 'arenas'),
        where('code', '==', cleanCode),
        where('visibility', '==', 'public')
      );
      const snapshot = await getDocs(q);
      if (!snapshot.empty) {
        const docSnap = snapshot.docs[0];
        targetArenaId = docSnap.id;
        knownArena = { ...(docSnap.data() as Arena), id: docSnap.id };
      }
    } catch {
      // Non-fatal fallback notice
    }
  }

  if (!targetArenaId) {
    recordFailedJoinAttempt(rateLimitKey);
    reportJoinAttemptToServer(cleanCode, userId, 'failed').catch(() => {});
    throw new Error('Invalid competition invite code. Please check the 4-digit code and try again.');
  }

  // 3. Try reading arena if already visible (public or existing member), otherwise self-join directly on private arena
  const arenaRef = doc(db, 'arenas', targetArenaId);
  if (!knownArena) {
    try {
      const snap = await getDoc(arenaRef);
      if (snap.exists()) {
        knownArena = { ...(snap.data() as Arena), id: snap.id };
      }
    } catch {
      // Expected for private competitions when caller is not yet a participant
      knownArena = null;
    }
  }

  if (knownArena) {
    if (
      knownArena.status === 'completed' ||
      knownArena.status === 'closed' ||
      knownArena.state === 'ENDED' ||
      knownArena.state === 'CANCELLED' ||
      (knownArena.endDate && knownArena.endDate < Date.now())
    ) {
      recordFailedJoinAttempt(rateLimitKey);
      reportJoinAttemptToServer(cleanCode, userId, 'failed').catch(() => {});
      throw new Error('This competition has already completed or expired and is no longer accepting new participants.');
    }

    if (knownArena.members?.[userId]?.status === 'accepted') {
      throw new Error('You have already joined this competition.');
    }

    if (knownArena.maxMembers && (knownArena.memberIds?.length || 0) >= knownArena.maxMembers) {
      throw new Error(`This competition is full (maximum ${knownArena.maxMembers} participants).`);
    }
  }

  const now = Date.now();
  const member: ArenaMember = {
    userId,
    joinedAt: now,
    status: 'accepted',
    role: 'member',
    displayName: userProfile?.fullName || userProfile?.name || 'Trader',
    photoURL: userProfile?.avatarUrl,
    sharingPermissions: permissions || {
      profile: true,
      performance: true,
      tradeDetails: true,
      research: true,
      psychology: true,
      screenshots: true
    },
    complianceStatus: 'ACTIVE',
    isDisqualified: false,
    ruleVersionAccepted: knownArena?.rulesVersion || 1,
    ruleAcceptedAt: now,
    stats: createInitialParticipantStats()
  };

  const joinActivity: CompetitionActivity = {
    id: uuidv4(),
    timestamp: now,
    userId,
    userName: member.displayName || 'Trader',
    type: 'system',
    message: `${member.displayName || 'A trader'} joined the competition.`
  };

  await updateDoc(
    arenaRef,
    cleanUndefined({
      [`members.${userId}`]: member,
      memberIds: arrayUnion(userId),
      activities: knownArena
        ? [joinActivity, ...(knownArena.activities || [])].slice(0, 50)
        : arrayUnion(joinActivity),
      updatedAt: now
    })
  );

  recordSuccessfulJoinAttempt(rateLimitKey);
  reportJoinAttemptToServer(cleanCode, userId, 'succeeded').catch(() => {});

  // Now that userId is in memberIds, reading the arena succeeds for both public and private competitions
  let updatedArena: Arena;
  try {
    const joinedSnap = await getDoc(arenaRef);
    updatedArena = joinedSnap.exists()
      ? ({ ...(joinedSnap.data() as Arena), id: joinedSnap.id })
      : ({
          ...(knownArena || ({} as Arena)),
          id: targetArenaId,
          members: { ...(knownArena?.members || {}), [userId]: member },
          memberIds: Array.from(new Set([...(knownArena?.memberIds || []), userId])),
        });
  } catch {
    updatedArena = {
      ...(knownArena || ({} as Arena)),
      id: targetArenaId,
      members: { ...(knownArena?.members || {}), [userId]: member },
      memberIds: Array.from(new Set([...(knownArena?.memberIds || []), userId])),
    };
  }

  dispatchCompetitionEvent({
    eventId: `join_${updatedArena.id}_${userId}_${member.joinedAt}`,
    arena: updatedArena,
    actorUid: userId,
    actorName: member.displayName || 'Trader',
    type: 'PARTICIPANT_JOINED',
    title: 'New Participant Joined',
    message: `${member.displayName || 'A trader'} joined ${updatedArena.name || 'the competition'}.`,
    link: `/competitions/${updatedArena.id}/participants`
  }).catch(() => {});

  return updatedArena;
}

export function calculateParticipantStats(
  trades: CompetitionTrade[],
  startingBalance: number = 10000,
  minTrades: number = 3
): ParticipantStats {
  const stats = createInitialParticipantStats();
  if (!trades || trades.length === 0) {
    stats.qualified = stats.tradeCount >= minTrades;
    return stats;
  }

  const eligibleClosedTrades = trades.filter((t) => {
    if (!t) return false;
    const anyT = t as any;
    if (
      anyT.isDeleted === true ||
      (anyT.deletedAt !== undefined && anyT.deletedAt !== null && anyT.deletedAt !== false)
    ) {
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
    const rawPnl =
      anyT.realizedNetPnl !== undefined && anyT.realizedNetPnl !== null && anyT.realizedNetPnl !== ''
        ? anyT.realizedNetPnl
        : t.pnl;
    return rawPnl !== undefined && rawPnl !== null && rawPnl !== '' && Number.isFinite(Number(rawPnl));
  });

  if (eligibleClosedTrades.length === 0) {
    stats.qualified = false;
    return stats;
  }

  stats.tradeCount = eligibleClosedTrades.length;
  let totalPnl = 0;
  let totalR = 0;
  let grossWins = 0;
  let grossLosses = 0;
  let totalWinR = 0;
  let totalLossR = 0;
  let peakPnl = 0;
  let maxDD = 0;
  let currentStreak = 0;
  let maxStreak = 0;
  let ruleAdherenceSum = 0;
  let ruleCount = 0;
  let completedJournalCount = 0;

  const getRealizationTs = (t: CompetitionTrade): number => {
    const anyT = t as any;
    const candidates = [anyT.closeTimeUtc, anyT.closeTime, anyT.exitTime, anyT.closedAt, t.date, t.createdAt];
    for (const c of candidates) {
      const n = Number(c);
      if (Number.isFinite(n) && n > 0) return n;
    }
    return 0;
  };

  // Sort trades chronologically by realization timestamp to compute streaks and drawdown accurately
  const sortedTrades = [...eligibleClosedTrades].sort(
    (a, b) => getRealizationTs(a) - getRealizationTs(b)
  );

  sortedTrades.forEach((trade) => {
    const anyT = trade as any;
    const pnl = Number(
      anyT.realizedNetPnl !== undefined && anyT.realizedNetPnl !== null && anyT.realizedNetPnl !== ''
        ? anyT.realizedNetPnl
        : trade.pnl
    );
    const r = Number.isFinite(Number(trade.rMultiple))
      ? Number(trade.rMultiple)
      : pnl !== 0 && trade.riskAmount && trade.riskAmount > 0
      ? pnl / trade.riskAmount
      : 0;

    totalPnl += pnl;
    totalR += r;

    if (pnl > stats.highestSingleTrade) {
      stats.highestSingleTrade = pnl;
    }
    if (pnl < stats.worstSingleLoss) {
      stats.worstSingleLoss = pnl;
    }

    if (pnl > 0 || (pnl === 0 && trade.result === 'WIN')) {
      stats.winCount++;
      grossWins += pnl;
      totalWinR += r;
      currentStreak = currentStreak >= 0 ? currentStreak + 1 : 1;
      if (currentStreak > maxStreak) maxStreak = currentStreak;
    } else if (pnl < 0 || (pnl === 0 && trade.result === 'LOSS')) {
      stats.lossCount++;
      grossLosses += Math.abs(pnl);
      totalLossR += Math.abs(r);
      currentStreak = currentStreak <= 0 ? currentStreak - 1 : -1;
    } else {
      stats.breakEvenCount++;
      currentStreak = 0;
    }

    // Drawdown calculation
    if (totalPnl > peakPnl) {
      peakPnl = totalPnl;
    }
    const currentDD = peakPnl - totalPnl;
    if (currentDD > maxDD) {
      maxDD = currentDD;
    }

    // Rule adherence
    if (trade.ruleAdherence !== undefined && !isNaN(Number(trade.ruleAdherence))) {
      ruleAdherenceSum += Number(trade.ruleAdherence);
      ruleCount++;
    }

    // Journal completion (notes, mistake, learning, strategy)
    if (trade.sharedNotes || trade.strategy) {
      completedJournalCount++;
    }
  });

  stats.netPnl = totalPnl;
  stats.roi = startingBalance > 0 ? (totalPnl / startingBalance) * 100 : 0;
  stats.totalR = Number(totalR.toFixed(2));
  stats.avgR = stats.tradeCount > 0 ? Number((totalR / stats.tradeCount).toFixed(2)) : 0;
  stats.winRate = stats.tradeCount > 0 ? Number(((stats.winCount / stats.tradeCount) * 100).toFixed(1)) : 0;
  stats.profitFactor = grossLosses > 0 ? Number((grossWins / grossLosses).toFixed(2)) : (grossWins > 0 ? 'MAX' : 0);
  stats.maxDrawdown = Number(maxDD.toFixed(2));
  stats.avgWin = stats.winCount > 0 ? Number((grossWins / stats.winCount).toFixed(2)) : 0;
  stats.avgLoss = stats.lossCount > 0 ? Number((grossLosses / stats.lossCount).toFixed(2)) : 0;
  stats.winStreak = currentStreak;
  stats.maxWinStreak = maxStreak;
  stats.ruleAdherenceAvg = ruleCount > 0 ? Math.round(ruleAdherenceSum / ruleCount) : 100;
  stats.journalCompletionRate = stats.tradeCount > 0 ? Math.round((completedJournalCount / stats.tradeCount) * 100) : 100;
  stats.qualified = stats.tradeCount >= minTrades;

  // Composite scoring model (0 - 1000 scale)
  const rComponent = Math.max(0, stats.totalR * 50);
  const winRateComponent = stats.winRate * 3;
  const ruleComponent = stats.ruleAdherenceAvg * 2;
  const streakBonus = Math.min(100, stats.maxWinStreak * 20);
  const ddPenalty = stats.maxDrawdown > 0 && startingBalance > 0 ? (stats.maxDrawdown / startingBalance) * 200 : 0;

  stats.score = Math.max(0, Math.round(rComponent + winRateComponent + ruleComponent + streakBonus - ddPenalty));

  return stats;
}

export interface AddCompetitionTradeInput {
  competitionId: string;
  userId: string;
  userDisplayName?: string;
  userAvatar?: string;
  trade: {
    id?: string;
    date: number;
    time?: string;
    market: string;
    direction: 'BUY' | 'SELL';
    entry: number;
    exit?: number;
    stopLoss: number;
    takeProfit: number;
    positionSize: number;
    riskAmount: number;
    riskPercent?: number;
    result?: 'WIN' | 'LOSS' | 'BREAK EVEN' | 'PENDING';
    pnl?: number;
    rMultiple?: number;
    setupQuality?: 'A+' | 'B' | 'C';
    setupQualityReason?: string;
    strategy?: string;
    session?: string;
    timeframe?: string;
    screenshot?: string;
    entryScreenshot?: string;
    exitScreenshot?: string;
    sharedNotes?: string;
    ruleAdherence?: number;
    mistake?: string;
    learning?: string;
  };
  addToPersonalJournal: boolean;
  dashboardId?: string;
}

export async function addCompetitionTrade(input: AddCompetitionTradeInput): Promise<CompetitionTrade> {
  const { competitionId, userId, userDisplayName, userAvatar, trade, addToPersonalJournal, dashboardId } = input;
  const now = Date.now();

  const arenaDocRef = doc(db, 'arenas', competitionId);
  const arenaSnap = await getDoc(arenaDocRef);
  if (!arenaSnap.exists()) {
    throw new Error('Competition not found.');
  }

  const arena = arenaSnap.data() as Arena;
  const member = arena.members[userId];
  if (!member || member.status !== 'accepted') {
    throw new Error('You are not an active member of this competition.');
  }

  // Check state
  if (arena.state === 'ENDED' || arena.state === 'ARCHIVED' || arena.status === 'completed') {
    throw new Error('This competition has concluded. New trades cannot be logged.');
  }

  // Auto-heal legacy or erroneous trade-parameter disqualification (e.g. Maximum Risk Per Trade)
  if (
    member.isDisqualified &&
    (member.disqualifiedRuleName === 'Maximum Risk Per Trade' ||
      member.disqualificationReason?.includes('Maximum Risk Per Trade'))
  ) {
    member.isDisqualified = false;
    member.complianceStatus = 'ACTIVE';
    try {
      await updateDoc(arenaDocRef, cleanUndefined({
        [`members.${userId}.isDisqualified`]: false,
        [`members.${userId}.complianceStatus`]: 'ACTIVE',
        [`members.${userId}.disqualificationReason`]: undefined,
        [`members.${userId}.disqualifiedRuleName`]: undefined,
        updatedAt: now
      }));
    } catch (e) {
      console.warn('Auto-healed disqualification sync notice:', e);
    }
  } else if (member.isDisqualified || member.complianceStatus === 'DISQUALIFIED') {
    throw new Error(
      `COMPETITION_PARTICIPANT_DISQUALIFIED: You are disqualified from this competition (${member.disqualificationReason || 'Rule violation'}) and cannot add new trades.`
    );
  }

  // Canonical trade ID
  const canonicalTradeId = trade.id || uuidv4();
  const projectionId = `${competitionId}_${canonicalTradeId}`;
  const projectionRef = doc(db, 'arenas', competitionId, 'shared_trades', projectionId);

  // Check if projection already exists (e.g. updating trade synced from journal)
  const existingDocSnap = await getDoc(projectionRef);
  const isExisting = existingDocSnap.exists();
  const existingData = isExisting ? (existingDocSnap.data() as CompetitionTrade) : null;

  // Backfill detection: if trade date is > 2 hours in the past compared to real submit time
  const isBackfilled = isExisting && existingData?.isBackfilled !== undefined
    ? existingData.isBackfilled
    : Math.abs(now - trade.date) > 2 * 60 * 60 * 1000;
  const status = isExisting && existingData?.status ? existingData.status : (isBackfilled ? 'Needs Review' : 'Normal');

  // Calculate R multiple if not explicit
  let rMultiple = trade.rMultiple;
  if (rMultiple === undefined && trade.riskAmount > 0 && trade.pnl !== undefined) {
    rMultiple = Number((trade.pnl / trade.riskAmount).toFixed(2));
  }

  const permissions = member.sharingPermissions || {
    profile: true,
    performance: true,
    tradeDetails: true,
    research: true,
    psychology: true,
    screenshots: true
  };

  const projection: CompetitionTrade = {
    id: projectionId,
    arenaId: competitionId,
    competitionId: competitionId,
    originalTradeId: canonicalTradeId,
    userId,
    userDisplayName: permissions.profile ? (userDisplayName || member.displayName || 'Trader') : 'Anonymous Trader',
    userAvatar: permissions.profile ? (userAvatar || member.photoURL) : undefined,
    createdAt: isExisting && existingData?.createdAt ? existingData.createdAt : (trade.date || now),
    updatedAt: now,
    submittedAt: isExisting && existingData?.submittedAt ? existingData.submittedAt : now,
    isBackfilled,
    status,
    verificationStatus: isExisting && existingData?.verificationStatus ? existingData.verificationStatus : 'Manual',
    inPersonalJournal: addToPersonalJournal || (isExisting && existingData?.inPersonalJournal) || false,
    personalTradeId: addToPersonalJournal ? canonicalTradeId : (isExisting ? existingData?.personalTradeId : undefined),
    editsCount: isExisting ? ((existingData?.editsCount || 0) + 1) : 0,
    tradeSource: (trade as any).tradeSource || (isExisting ? existingData?.tradeSource : 'competition_manual'),
    tradingAccountId: (trade as any).tradingAccountId || (isExisting ? existingData?.tradingAccountId : undefined),
    mt5AccountId: (trade as any).mt5AccountId || (isExisting ? existingData?.mt5AccountId : undefined),
    durationSeconds: (trade as any).durationSeconds || (isExisting ? existingData?.durationSeconds : undefined)
  };

  if (permissions.performance) {
    projection.pnl = trade.pnl;
    projection.rMultiple = rMultiple;
    projection.result = trade.result;
    projection.riskAmount = trade.riskAmount;
    projection.riskPercent = trade.riskPercent;
  }

  if (permissions.tradeDetails) {
    projection.date = trade.date;
    projection.time = trade.time;
    projection.market = trade.market;
    projection.direction = trade.direction;
    projection.entry = trade.entry;
    projection.exit = trade.exit;
    projection.stopLoss = trade.stopLoss;
    projection.takeProfit = trade.takeProfit;
    projection.positionSize = trade.positionSize;
  }

  if (permissions.research) {
    projection.strategy = trade.strategy;
    projection.session = trade.session;
    projection.timeframe = trade.timeframe;
  }

  if (permissions.psychology) {
    projection.ruleAdherence = trade.ruleAdherence ? trade.ruleAdherence.toString() : undefined;
    projection.sharedNotes = trade.sharedNotes;
    if (trade.mistake) projection.mistakes = [trade.mistake];
  }

  if (permissions.screenshots) {
    if (trade.entryScreenshot) projection.entryScreenshot = trade.entryScreenshot;
    if (trade.exitScreenshot) projection.exitScreenshot = trade.exitScreenshot;
    if (trade.screenshot || trade.entryScreenshot) {
      projection.screenshot = trade.screenshot || trade.entryScreenshot;
    }
  }

  const batch = writeBatch(db);
  batch.set(projectionRef, cleanUndefined(projection));

  // If user requested to add to Personal Journal, save canonical trade to user's dashboard trades subcollection
  if (addToPersonalJournal && dashboardId) {
    const personalTradeRef = doc(db, 'users', userId, 'dashboards', dashboardId, 'trades', canonicalTradeId);
    const personalTradeData: Trade = {
      id: canonicalTradeId,
      userId,
      dashboardId,
      date: trade.date,
      time: trade.time,
      market: trade.market,
      direction: trade.direction,
      entry: trade.entry,
      exitPrice: trade.exit,
      stopLoss: trade.stopLoss,
      takeProfit: trade.takeProfit,
      positionSize: trade.positionSize,
      risk: trade.riskAmount,
      riskPercent: trade.riskPercent,
      result: trade.result,
      pnl: trade.pnl,
      rMultiple: rMultiple,
      strategy: trade.strategy || '',
      session: trade.session || '',
      timeframe: trade.timeframe || '',
      notes: trade.sharedNotes || '',
      mistake: trade.mistake || '',
      learning: trade.learning || '',
      screenshot: trade.entryScreenshot || trade.screenshot,
      entryScreenshot: trade.entryScreenshot,
      exitScreenshot: trade.exitScreenshot,
      screenshots: {
        before: trade.entryScreenshot,
        after: trade.exitScreenshot
      },
      ruleAdherence: trade.ruleAdherence,
      emotions: [],
      createdAt: isExisting && existingData?.createdAt ? existingData.createdAt : now,
      updatedAt: now
    };
    batch.set(personalTradeRef, cleanUndefined(personalTradeData), { merge: true });
  }

  // Append to Audit Trail & Activities
  const auditEntry: AuditLog = {
    id: uuidv4(),
    timestamp: now,
    userId,
    userName: userDisplayName || member.displayName || 'Trader',
    action: isExisting ? 'EDITED_TRADE' : (isBackfilled ? 'LOGGED_TRADE_BACKFILLED' : 'LOGGED_TRADE'),
    details: isExisting 
      ? `Updated trade ${trade.direction} ${trade.market} | Result: ${trade.result || 'Pending'} | P&L: ${trade.pnl !== undefined ? '$' + trade.pnl : 'N/A'} (Edit #${projection.editsCount})`
      : `${trade.direction} ${trade.market} | Result: ${trade.result || 'Pending'} | P&L: ${trade.pnl !== undefined ? '$' + trade.pnl : 'N/A'}`,
    tradeId: canonicalTradeId,
    flagged: isBackfilled
  };

  const activityEntry: CompetitionActivity = {
    id: uuidv4(),
    timestamp: now,
    userId,
    userName: userDisplayName || member.displayName || 'Trader',
    type: 'trade',
    message: isExisting
      ? `Updated ${trade.direction} on ${trade.market} (${trade.result || 'OPEN'}).`
      : `Logged ${trade.direction} on ${trade.market} (${trade.result || 'OPEN'}).`,
    metadata: {
      market: trade.market,
      result: trade.result,
      rMultiple
    }
  };

  const newAuditTrail = [auditEntry, ...(arena.auditTrail || [])].slice(0, 100);
  const newActivities = [activityEntry, ...(arena.activities || [])].slice(0, 50);

  // Read existing trades for this user to recalculate stats and evaluate competition rules
  const qUserTrades = query(
    collection(db, 'arenas', competitionId, 'shared_trades'),
    where('userId', '==', userId)
  );
  const userTradesSnap = await getDocs(qUserTrades);
  const allUserTrades: CompetitionTrade[] = [];
  userTradesSnap.forEach((d) => {
    if (d.id !== projectionId) {
      allUserTrades.push(d.data() as CompetitionTrade);
    }
  });

  // Determine if trade originates from automated MT5 synchronization
  const isMT5Trade =
    projection.tradeSource === 'mt5' ||
    projection.tradeSource === 'competition_mt5' ||
    (trade as any).tradeSource === 'mt5' ||
    (trade as any).tradeSource === 'competition_mt5' ||
    Boolean(projection.tradingAccountId || projection.mt5AccountId);

  // Evaluate all active competition rules against candidate trade
  const ruleEvaluation = evaluateCompetitionRules(arena, userId, allUserTrades, projection);

  // 1. Pre-trade protection for MANUAL competition trades:
  // If a manual trade breaches a trade-level limit (e.g. max risk %, max lot size, restricted symbol, trading outside session),
  // reject the candidate trade before commitment so the participant can correct their parameters.
  if (!isMT5Trade && ruleEvaluation.firstTradeRejectionViolation) {
    const rej = ruleEvaluation.firstTradeRejectionViolation;
    throw new Error(
      `TRADE_REJECTED: Trade violated competition rule "${rej.ruleName}". Allowed: ${rej.limitValue} ${rej.unit}, Actual: ${rej.actualValue} ${rej.unit}. Please adjust your trade parameters to submit.`
    );
  }

  // Determine active disqualifying violation (checking explicit DQ or MT5 hard rule violation)
  const activeDqViolation = ruleEvaluation.firstDisqualifyingViolation || (
    isMT5Trade && ruleEvaluation.firstTradeRejectionViolation?.severity === 'DISQUALIFY'
      ? ruleEvaluation.firstTradeRejectionViolation
      : undefined
  );

  // 2. Disqualifying violation breached (MT5 or Manual):
  // Retain the trade in shared_trades as immutable evidence, write to immutable violation log, and lock participant status.
  if (activeDqViolation || (!ruleEvaluation.isCompliant && ruleEvaluation.firstDisqualifyingViolation)) {
    const dqViolation = (activeDqViolation || ruleEvaluation.firstDisqualifyingViolation)!;
    const dqBatch = writeBatch(db);
    const breachDateKey = new Date(now).toISOString().slice(0, 10);
    const deterministicBreachId = `dq_${competitionId}_${userId}_${dqViolation.ruleType}_${breachDateKey}`;
    const breachResultStatus =
      dqViolation.ruleType === 'MAX_DAILY_LOSS'
        ? 'daily_loss_breached'
        : dqViolation.ruleType === 'MAX_DRAWDOWN' || dqViolation.ruleType === 'MAX_TOTAL_LOSS'
        ? 'maximum_loss_breached'
        : 'disqualified';
    const normalizedViolation = { ...dqViolation, id: deterministicBreachId };

    // Flag trade with violation metadata and save as evidence
    projection.hasViolation = true;
    projection.violationRuleName = normalizedViolation.ruleName;
    projection.violationSeverity = normalizedViolation.severity;
    projection.violationDetails = normalizedViolation.details;
    dqBatch.set(projectionRef, cleanUndefined(projection));

    // Write idempotently using deterministic breachEventId
    const violationLogRef = doc(db, 'arenas', competitionId, 'violation_log', deterministicBreachId);
    dqBatch.set(violationLogRef, cleanUndefined(normalizedViolation), { merge: true });

    const existingViolationIds = new Set((arena.violations || []).map((v) => v.id));
    const updatedViolations = existingViolationIds.has(deterministicBreachId)
      ? (arena.violations || [])
      : [normalizedViolation, ...(arena.violations || [])];
    const dqAuditEntry: AuditLog = {
      id: uuidv4(),
      timestamp: now,
      userId,
      userName: userDisplayName || member.displayName || 'Trader',
      action: 'DISQUALIFIED_RULE_VIOLATION',
      details: `Disqualified: ${normalizedViolation.ruleName} (Limit: ${normalizedViolation.limitValue} ${normalizedViolation.unit}, Actual: ${normalizedViolation.actualValue} ${normalizedViolation.unit}) [Source: ${isMT5Trade ? 'MT5 Sync' : 'Manual Entry'}]`,
      tradeId: canonicalTradeId,
      flagged: true
    };
    const dqActivityEntry: CompetitionActivity = {
      id: uuidv4(),
      timestamp: now,
      userId,
      userName: userDisplayName || member.displayName || 'Trader',
      type: 'dispute',
      message: `Disqualified from competition: breached ${normalizedViolation.ruleName} limit (${isMT5Trade ? 'MT5 Auto-Sync' : 'Trade Entry'}).`
    };

    dqBatch.update(arenaDocRef, cleanUndefined({
      [`members.${userId}.isDisqualified`]: true,
      [`members.${userId}.complianceStatus`]: 'DISQUALIFIED',
      [`members.${userId}.resultStatus`]: breachResultStatus,
      [`members.${userId}.disqualifiedAt`]: now,
      [`members.${userId}.disqualificationReason`]: normalizedViolation.details || `Violated rule ${normalizedViolation.ruleName}`,
      [`members.${userId}.disqualifiedRuleId`]: normalizedViolation.ruleId,
      [`members.${userId}.disqualifiedRuleName`]: normalizedViolation.ruleName,
      [`members.${userId}.disqualifiedRuleType`]: normalizedViolation.ruleType,
      [`members.${userId}.disqualifiedActualValue`]: normalizedViolation.actualValue,
      [`members.${userId}.disqualifiedLimitValue`]: normalizedViolation.limitValue,
      [`members.${userId}.breachEventId`]: deterministicBreachId,
      [`members.${userId}.firstViolationAt`]: member.firstViolationAt || now,
      [`members.${userId}.firstViolationRuleId`]: member.firstViolationRuleId || normalizedViolation.ruleId,
      [`members.${userId}.firstViolationType`]: member.firstViolationType || normalizedViolation.ruleType,
      [`members.${userId}.firstViolationValue`]: member.firstViolationValue || Number(normalizedViolation.actualValue) || 0,
      [`members.${userId}.firstViolationLimit`]: member.firstViolationLimit || Number(normalizedViolation.limitValue) || 0,
      violations: updatedViolations,
      auditTrail: [dqAuditEntry, ...(arena.auditTrail || [])].slice(0, 100),
      activities: [dqActivityEntry, ...(arena.activities || [])].slice(0, 50),
      updatedAt: now
    }));

    await dqBatch.commit();

    dispatchCompetitionEvent({
      eventId: deterministicBreachId,
      arena,
      actorUid: userId,
      actorName: userDisplayName || member.displayName || 'Trader',
      type: 'PARTICIPANT_DISQUALIFIED',
      title: 'Participant Disqualified',
      message: `${userDisplayName || member.displayName || 'Trader'} breached ${normalizedViolation.ruleName} and was disqualified.`,
      link: `/competitions/${competitionId}/rules`,
      affectedUid: userId,
      notifyAffectedEvenIfOptedOut: true
    }).catch(() => {});

    throw new Error(
      `COMPETITION_PARTICIPANT_DISQUALIFIED: Trade violated competition rule "${normalizedViolation.ruleName}". Allowed: ${normalizedViolation.limitValue} ${normalizedViolation.unit}, Actual: ${normalizedViolation.actualValue} ${normalizedViolation.unit}. You have been disqualified from logging trades in this competition.`
    );
  }

  // Include candidate trade in final stats using competition's authoritative starting capital
  allUserTrades.push(projection);
  const startingCap = arena.originalStartingCapital || arena.startingCapital || arena.startingBalance || 10000;
  const updatedStats = calculateParticipantStats(allUserTrades, startingCap, arena.minTrades || 3);

  // Compute authoritative Minimum Trading Days progress & participant eligibility
  const tradingDaysProgress = calculateParticipantTradingDays(allUserTrades, arena, userId, now);
  const updatedMemberPreview: ArenaMember = {
    ...member,
    stats: updatedStats,
    complianceStatus: ruleEvaluation.complianceStatus,
    completedTradingDays: tradingDaysProgress.completedTradingDays,
    qualifyingTradingDates: tradingDaysProgress.qualifyingTradingDates,
    tradingDaysStatus: tradingDaysProgress.status
  };
  const eligibilityEval = evaluateParticipantEligibility(arena, updatedMemberPreview, allUserTrades, now);

  // If there are warnings, log each into the immutable violation_log subcollection as well
  if (ruleEvaluation.warnings.length > 0) {
    for (const w of ruleEvaluation.warnings) {
      const warnRef = doc(db, 'arenas', competitionId, 'violation_log', w.id);
      batch.set(warnRef, cleanUndefined(w));
    }
  }

  const updatedViolations = ruleEvaluation.warnings.length > 0
    ? [...ruleEvaluation.warnings, ...(arena.violations || [])].slice(0, 100)
    : (arena.violations || []);

  // Evaluate whether this trade completes all verified winner criteria (Profit Target + Min Trading Days + Risk Compliance)
  let verifiedWinnerEvent: VerifiedWinnerEvent | undefined;
  let achievedTargetPendingDays = false;
  const updatedMembersMap: Record<string, ArenaMember> = {
    ...arena.members,
    [userId]: {
      ...updatedMemberPreview,
      eligibilityStatus: eligibilityEval.eligibilityStatus
    }
  };

  if (
    !arena.winnerEvent &&
    (arena.winningCriteria === 'Profit Target' || arena.winningCriteria === 'Profit Target + Risk Compliance')
  ) {
    const allCompTrades = await fetchCompetitionTrades(competitionId).catch(() => allUserTrades);
    const mergedCompTrades = [
      ...allCompTrades.filter((t) => t.id !== projection.id),
      projection,
    ];
    const winnerRes = await evaluateCompetitionServerAuthoritative(
      { ...arena, members: updatedMembersMap },
      Object.values(updatedMembersMap),
      mergedCompTrades
    );

    if (winnerRes.hasFinalWinner && winnerRes.winner && winnerRes.winner.userId === userId && winnerRes.winner.isEligibleForWin) {
      const freshAvatar = await resolveFreshParticipantAvatar(
        winnerRes.winner.userId,
        winnerRes.winner.member.photoURL
      );
      verifiedWinnerEvent = buildVerifiedWinnerEvent(
        arena,
        winnerRes.winner,
        winnerRes.criterionSatisfied,
        now,
        'system',
        freshAvatar,
        winnerRes.evaluations
      );
    } else if (
      winnerRes.statusLabel === 'Target Achieved — Eligibility Pending' &&
      winnerRes.winner?.userId === userId
    ) {
      achievedTargetPendingDays = true;
    }
  }

  const nextAddResultStatus = verifiedWinnerEvent
    ? 'winner'
    : achievedTargetPendingDays
    ? 'eligibility_pending'
    : 'active';

  batch.update(arenaDocRef, cleanUndefined({
    [`members.${userId}.stats`]: updatedStats,
    [`members.${userId}.complianceStatus`]: ruleEvaluation.complianceStatus,
    [`members.${userId}.resultStatus`]: nextAddResultStatus,
    [`members.${userId}.completedTradingDays`]: tradingDaysProgress.completedTradingDays,
    [`members.${userId}.qualifyingTradingDates`]: tradingDaysProgress.qualifyingTradingDates,
    [`members.${userId}.tradingDaysStatus`]: tradingDaysProgress.status,
    [`members.${userId}.eligibilityStatus`]: eligibilityEval.eligibilityStatus,
    ...(verifiedWinnerEvent ? { winnerEvent: verifiedWinnerEvent } : {}),
    violations: updatedViolations,
    auditTrail: newAuditTrail,
    activities: newActivities,
    updatedAt: now
  }));

  try {
    await batch.commit();
  } catch (err: any) {
    console.error('Firestore Error adding competition trade:', {
      operationType: 'write',
      path: `arenas/${competitionId}/shared_trades/${projectionId}`,
      authUid: auth.currentUser?.uid,
      code: err?.code,
      message: err?.message,
    });
    throw err;
  }

  // Dispatch idempotent competition activity notifications AFTER primary write succeeds
  const actorLabel = userDisplayName || member.displayName || 'Trader';
  dispatchCompetitionEvent({
    eventId: `${isExisting ? 'trade_upd' : 'trade_add'}_${competitionId}_${projectionId}_${projection.editsCount || 0}`,
    arena: { ...arena, members: updatedMembersMap },
    actorUid: userId,
    actorName: actorLabel,
    type: isExisting ? 'TRADE_EDITED' : 'TRADE_ADDED',
    title: isExisting ? 'Competition Trade Updated' : 'New Competition Trade Added',
    message: `${actorLabel} ${isExisting ? 'updated' : 'added'} ${trade.direction} on ${trade.market} (${trade.result || 'PENDING'}).`,
    link: `/competitions/${competitionId}/tradebook`,
    tradeId: projectionId,
    symbol: trade.market,
    direction: trade.direction,
  }).catch(() => {});

  if (achievedTargetPendingDays) {
    dispatchCompetitionEvent({
      eventId: `target_pending_${competitionId}_${userId}_${tradingDaysProgress.completedTradingDays}`,
      arena: { ...arena, members: updatedMembersMap },
      actorUid: userId,
      actorName: actorLabel,
      type: 'TARGET_ACHIEVED',
      title: 'Profit Target Reached — Eligibility Pending',
      message: `${actorLabel} reached the profit target, with ${tradingDaysProgress.remainingTradingDays} trading day${tradingDaysProgress.remainingTradingDays === 1 ? '' : 's'} remaining for final eligibility.`,
      link: `/competitions/${competitionId}/overview`
    }).catch(() => {});
  }

  if (verifiedWinnerEvent) {
    dispatchCompetitionEvent({
      eventId: verifiedWinnerEvent.eventId,
      arena: { ...arena, members: updatedMembersMap },
      actorUid: userId,
      actorName: actorLabel,
      type: 'FINAL_WINNER',
      title: 'Verified Final Winner Declared!',
      message: `${verifiedWinnerEvent.winnerName} satisfied all competition criteria (${verifiedWinnerEvent.criteriaSatisfied}).`,
      link: `/competitions/${competitionId}/overview`,
      winnerName: verifiedWinnerEvent.winnerName,
      verifiedResult: verifiedWinnerEvent.verifiedResultLabel,
      prizeSummary: verifiedWinnerEvent.prizeTitle
        ? `${verifiedWinnerEvent.prizeTitle}${verifiedWinnerEvent.prizeSummary ? ` — ${verifiedWinnerEvent.prizeSummary}` : ''}`
        : undefined,
      criteriaSatisfied: verifiedWinnerEvent.criteriaSatisfied,
      metadata: {
        winnerUserId: verifiedWinnerEvent.winnerUserId,
        winnerName: verifiedWinnerEvent.winnerName,
      },
    }).catch(() => {});
  }

  return projection;
}

export interface UpdateCompetitionTradeInput {
  competitionId: string;
  tradeId: string;
  userId: string;
  userDisplayName?: string;
  userAvatar?: string;
  updates: {
    date?: number;
    time?: string;
    market?: string;
    direction?: Direction;
    entry?: number;
    exit?: number;
    stopLoss?: number;
    takeProfit?: number;
    positionSize?: number;
    riskAmount?: number;
    riskPercent?: number;
    result?: Result | 'PENDING';
    pnl?: number;
    rMultiple?: number;
    setupQuality?: 'A+' | 'B' | 'C';
    setupQualityReason?: string;
    strategy?: string;
    session?: string;
    timeframe?: string;
    screenshot?: string;
    entryScreenshot?: string;
    exitScreenshot?: string;
    sharedNotes?: string;
    ruleAdherence?: number;
    mistake?: string;
    learning?: string;
  };
  syncToPersonalJournal?: boolean;
  dashboardId?: string;
}

export async function updateCompetitionTrade(input: UpdateCompetitionTradeInput): Promise<CompetitionTrade> {
  const { competitionId, tradeId, userId, updates, syncToPersonalJournal, dashboardId } = input;
  const now = Date.now();

  const arenaDocRef = doc(db, 'arenas', competitionId);
  const arenaSnap = await getDoc(arenaDocRef);
  if (!arenaSnap.exists()) {
    throw new Error('Competition not found.');
  }

  const arena = arenaSnap.data() as Arena;
  if (arena.state === 'ARCHIVED' || arena.status === 'closed') {
    throw new Error('This competition is closed or archived. Trades cannot be edited.');
  }

  // Find the trade doc: either by tradeId directly or by ${competitionId}_${tradeId}
  let tradeDocRef = doc(db, 'arenas', competitionId, 'shared_trades', tradeId);
  let tradeSnap = await getDoc(tradeDocRef);
  if (!tradeSnap.exists()) {
    const projectionId = `${competitionId}_${tradeId}`;
    tradeDocRef = doc(db, 'arenas', competitionId, 'shared_trades', projectionId);
    tradeSnap = await getDoc(tradeDocRef);
  }

  if (!tradeSnap.exists()) {
    throw new Error('Trade not found in this competition.');
  }

  const currentTrade = tradeSnap.data() as CompetitionTrade;
  if (currentTrade.userId !== userId && arena.ownerId !== userId) {
    throw new Error('You can only edit your own trades.');
  }

  const member = arena.members[userId];
  if (member?.isDisqualified || member?.complianceStatus === 'DISQUALIFIED') {
    throw new Error(
      'DISQUALIFIED_PARTICIPANT_READ_ONLY: Prohibited modification. Disqualified participants have read-only access to historical trades.'
    );
  }

  // Recalculate R-multiple if needed
  let rMultiple = updates.rMultiple !== undefined ? updates.rMultiple : currentTrade.rMultiple;
  const effectiveRisk = updates.riskAmount !== undefined ? updates.riskAmount : currentTrade.riskAmount;
  const effectivePnl = updates.pnl !== undefined ? updates.pnl : currentTrade.pnl;
  if (updates.rMultiple === undefined && effectiveRisk && effectiveRisk > 0 && effectivePnl !== undefined) {
    rMultiple = Number((effectivePnl / effectiveRisk).toFixed(2));
  }

  const updatedProjection: CompetitionTrade = {
    ...currentTrade,
    arenaId: currentTrade.arenaId || competitionId,
    competitionId: currentTrade.competitionId || competitionId,
    updatedAt: now,
    editsCount: (currentTrade.editsCount || 0) + 1,
    date: updates.date !== undefined ? updates.date : currentTrade.date,
    time: updates.time !== undefined ? updates.time : currentTrade.time,
    market: updates.market !== undefined ? updates.market : currentTrade.market,
    direction: updates.direction !== undefined ? updates.direction : currentTrade.direction,
    result: updates.result !== undefined ? updates.result : currentTrade.result,
    entry: updates.entry !== undefined ? updates.entry : currentTrade.entry,
    exit: updates.exit !== undefined ? updates.exit : currentTrade.exit,
    stopLoss: updates.stopLoss !== undefined ? updates.stopLoss : currentTrade.stopLoss,
    takeProfit: updates.takeProfit !== undefined ? updates.takeProfit : currentTrade.takeProfit,
    positionSize: updates.positionSize !== undefined ? updates.positionSize : currentTrade.positionSize,
    riskAmount: updates.riskAmount !== undefined ? updates.riskAmount : currentTrade.riskAmount,
    riskPercent: updates.riskPercent !== undefined ? updates.riskPercent : currentTrade.riskPercent,
    pnl: updates.pnl !== undefined ? updates.pnl : currentTrade.pnl,
    rMultiple: rMultiple,
    strategy: updates.strategy !== undefined ? updates.strategy : currentTrade.strategy,
    session: updates.session !== undefined ? updates.session : currentTrade.session,
    timeframe: updates.timeframe !== undefined ? updates.timeframe : currentTrade.timeframe,
    ruleAdherence: updates.ruleAdherence !== undefined ? updates.ruleAdherence.toString() : currentTrade.ruleAdherence,
    sharedNotes: updates.sharedNotes !== undefined ? updates.sharedNotes : currentTrade.sharedNotes,
    screenshot: updates.screenshot !== undefined 
      ? updates.screenshot 
      : (updates.entryScreenshot !== undefined ? updates.entryScreenshot : currentTrade.screenshot),
    entryScreenshot: updates.entryScreenshot !== undefined ? updates.entryScreenshot : currentTrade.entryScreenshot,
    exitScreenshot: updates.exitScreenshot !== undefined ? updates.exitScreenshot : currentTrade.exitScreenshot,
    mistakes: updates.mistake !== undefined ? (updates.mistake ? [updates.mistake] : []) : currentTrade.mistakes
  };

  const batch = writeBatch(db);
  batch.set(tradeDocRef, updatedProjection);

  // Sync to personal journal if requested and dashboardId is provided
  const canonicalTradeId = currentTrade.personalTradeId || currentTrade.originalTradeId;
  if (syncToPersonalJournal && canonicalTradeId && dashboardId) {
    const personalTradeRef = doc(db, 'users', userId, 'dashboards', dashboardId, 'trades', canonicalTradeId);
    try {
      const personalSnap = await getDoc(personalTradeRef);
      if (personalSnap.exists()) {
        const personalData = personalSnap.data() as Trade;
        const updatedPersonalTrade: Trade = {
          ...personalData,
          date: updatedProjection.date || personalData.date,
          time: updatedProjection.time || personalData.time,
          market: (updatedProjection.market || personalData.market) as Market,
          direction: (updatedProjection.direction || personalData.direction) as Direction,
          entry: updatedProjection.entry !== undefined ? updatedProjection.entry : personalData.entry,
          exitPrice: updatedProjection.exit !== undefined ? updatedProjection.exit : personalData.exitPrice,
          stopLoss: updatedProjection.stopLoss !== undefined ? updatedProjection.stopLoss : personalData.stopLoss,
          takeProfit: updatedProjection.takeProfit !== undefined ? updatedProjection.takeProfit : personalData.takeProfit,
          positionSize: updatedProjection.positionSize !== undefined ? updatedProjection.positionSize : personalData.positionSize,
          risk: updatedProjection.riskAmount !== undefined ? updatedProjection.riskAmount : personalData.risk,
          riskPercent: updatedProjection.riskPercent !== undefined ? updatedProjection.riskPercent : personalData.riskPercent,
          result: updatedProjection.result as any,
          pnl: updatedProjection.pnl,
          rMultiple: updatedProjection.rMultiple,
          strategy: updatedProjection.strategy || personalData.strategy,
          session: (updatedProjection.session || personalData.session) as Session,
          timeframe: (updatedProjection.timeframe || personalData.timeframe) as Timeframe,
          notes: updatedProjection.sharedNotes || personalData.notes,
          mistake: updates.mistake !== undefined ? updates.mistake : personalData.mistake,
          learning: updates.learning !== undefined ? updates.learning : personalData.learning,
          screenshot: updatedProjection.screenshot !== undefined ? updatedProjection.screenshot : personalData.screenshot,
          entryScreenshot: updatedProjection.entryScreenshot !== undefined ? updatedProjection.entryScreenshot : personalData.entryScreenshot,
          exitScreenshot: updatedProjection.exitScreenshot !== undefined ? updatedProjection.exitScreenshot : personalData.exitScreenshot,
          screenshots: {
            before: updatedProjection.entryScreenshot !== undefined ? updatedProjection.entryScreenshot : personalData.screenshots?.before,
            after: updatedProjection.exitScreenshot !== undefined ? updatedProjection.exitScreenshot : personalData.screenshots?.after
          },
          ruleAdherence: updates.ruleAdherence !== undefined ? updates.ruleAdherence : personalData.ruleAdherence,
          updatedAt: now
        };
        batch.set(personalTradeRef, updatedPersonalTrade);
      }
    } catch (e) {
      console.warn('Could not sync update to personal trade:', e);
    }
  }

  // Audit log & activity
  const auditEntry: AuditLog = {
    id: uuidv4(),
    timestamp: now,
    userId,
    userName: member?.displayName || input.userDisplayName || 'Trader',
    action: 'EDITED_TRADE',
    details: `Updated ${updatedProjection.direction} ${updatedProjection.market} | Result: ${updatedProjection.result || 'Pending'} | P&L: ${updatedProjection.pnl !== undefined ? '$' + updatedProjection.pnl : 'N/A'} (Edit #${updatedProjection.editsCount})`,
    tradeId: currentTrade.id
  };

  const activityEntry: CompetitionActivity = {
    id: uuidv4(),
    timestamp: now,
    userId,
    userName: member?.displayName || input.userDisplayName || 'Trader',
    type: 'trade',
    message: `Updated trade on ${updatedProjection.market} (${updatedProjection.result || 'OPEN'}).`,
    metadata: {
      market: updatedProjection.market,
      result: updatedProjection.result,
      rMultiple: updatedProjection.rMultiple
    }
  };

  const newAuditTrail = [auditEntry, ...(arena.auditTrail || [])].slice(0, 100);
  const newActivities = [activityEntry, ...(arena.activities || [])].slice(0, 50);

  // Recalculate stats and evaluate competition rules for this participant
  const qUserTrades = query(
    collection(db, 'arenas', competitionId, 'shared_trades'),
    where('userId', '==', currentTrade.userId)
  );
  const userTradesSnap = await getDocs(qUserTrades);
  const existingOtherUserTrades: CompetitionTrade[] = [];
  userTradesSnap.forEach((d) => {
    if (d.id !== tradeDocRef.id) {
      existingOtherUserTrades.push(d.data() as CompetitionTrade);
    }
  });

  const ruleEvaluation = evaluateCompetitionRules(arena, currentTrade.userId, existingOtherUserTrades, updatedProjection);
  const updateDqViolation = ruleEvaluation.firstDisqualifyingViolation;
  if (updateDqViolation) {
    const dqBatch = writeBatch(db);
    const breachDateKey = new Date(now).toISOString().slice(0, 10);
    const deterministicBreachId = `dq_${competitionId}_${currentTrade.userId}_${updateDqViolation.ruleType}_${breachDateKey}`;
    const breachResultStatus =
      updateDqViolation.ruleType === 'MAX_DAILY_LOSS'
        ? 'daily_loss_breached'
        : updateDqViolation.ruleType === 'MAX_DRAWDOWN' || updateDqViolation.ruleType === 'MAX_TOTAL_LOSS'
        ? 'maximum_loss_breached'
        : 'disqualified';
    const normalizedViolation = { ...updateDqViolation, id: deterministicBreachId };
    const targetMemberRef = arena.members[currentTrade.userId] || member;

    updatedProjection.hasViolation = true;
    updatedProjection.violationRuleName = normalizedViolation.ruleName;
    updatedProjection.violationSeverity = normalizedViolation.severity;
    updatedProjection.violationDetails = normalizedViolation.details;
    dqBatch.set(tradeDocRef, cleanUndefined(updatedProjection));

    const violationLogRef = doc(db, 'arenas', competitionId, 'violation_log', deterministicBreachId);
    dqBatch.set(violationLogRef, cleanUndefined(normalizedViolation), { merge: true });

    const existingViolationIds = new Set((arena.violations || []).map((v) => v.id));
    const updatedViolations = existingViolationIds.has(deterministicBreachId)
      ? (arena.violations || [])
      : [normalizedViolation, ...(arena.violations || [])];

    dqBatch.update(arenaDocRef, cleanUndefined({
      [`members.${currentTrade.userId}.isDisqualified`]: true,
      [`members.${currentTrade.userId}.complianceStatus`]: 'DISQUALIFIED',
      [`members.${currentTrade.userId}.resultStatus`]: breachResultStatus,
      [`members.${currentTrade.userId}.disqualifiedAt`]: now,
      [`members.${currentTrade.userId}.disqualificationReason`]: normalizedViolation.details || `Violated rule ${normalizedViolation.ruleName}`,
      [`members.${currentTrade.userId}.disqualifiedRuleId`]: normalizedViolation.ruleId,
      [`members.${currentTrade.userId}.disqualifiedRuleName`]: normalizedViolation.ruleName,
      [`members.${currentTrade.userId}.disqualifiedRuleType`]: normalizedViolation.ruleType,
      [`members.${currentTrade.userId}.disqualifiedActualValue`]: normalizedViolation.actualValue,
      [`members.${currentTrade.userId}.disqualifiedLimitValue`]: normalizedViolation.limitValue,
      [`members.${currentTrade.userId}.breachEventId`]: deterministicBreachId,
      [`members.${currentTrade.userId}.firstViolationAt`]: targetMemberRef?.firstViolationAt || now,
      [`members.${currentTrade.userId}.firstViolationRuleId`]: targetMemberRef?.firstViolationRuleId || normalizedViolation.ruleId,
      [`members.${currentTrade.userId}.firstViolationType`]: targetMemberRef?.firstViolationType || normalizedViolation.ruleType,
      [`members.${currentTrade.userId}.firstViolationValue`]: targetMemberRef?.firstViolationValue || Number(normalizedViolation.actualValue) || 0,
      [`members.${currentTrade.userId}.firstViolationLimit`]: targetMemberRef?.firstViolationLimit || Number(normalizedViolation.limitValue) || 0,
      violations: updatedViolations,
      auditTrail: newAuditTrail,
      activities: newActivities,
      updatedAt: now
    }));

    await dqBatch.commit();

    dispatchCompetitionEvent({
      eventId: deterministicBreachId,
      arena,
      actorUid: currentTrade.userId,
      actorName: targetMemberRef?.displayName || input.userDisplayName || 'Trader',
      type: 'PARTICIPANT_DISQUALIFIED',
      title: 'Participant Disqualified',
      message: `${targetMemberRef?.displayName || 'Trader'} breached ${normalizedViolation.ruleName} and was disqualified.`,
      link: `/competitions/${competitionId}/rules`,
      affectedUid: currentTrade.userId,
      notifyAffectedEvenIfOptedOut: true
    }).catch(() => {});

    throw new Error(
      `COMPETITION_PARTICIPANT_DISQUALIFIED: Trade update breached competition rule "${normalizedViolation.ruleName}". Allowed: ${normalizedViolation.limitValue} ${normalizedViolation.unit}, Actual: ${normalizedViolation.actualValue} ${normalizedViolation.unit}. You have been disqualified from logging trades in this competition.`
    );
  }

  const allUserTrades: CompetitionTrade[] = [...existingOtherUserTrades, updatedProjection];
  const startingCap = arena.originalStartingCapital || arena.startingCapital || arena.startingBalance || 10000;
  const updatedStats = calculateParticipantStats(allUserTrades, startingCap, arena.minTrades || 3);
  const tradingDaysProgress = calculateParticipantTradingDays(allUserTrades, arena, currentTrade.userId, now);
  const targetMember = arena.members[currentTrade.userId] || member;
  const eligibilityEval = targetMember
    ? evaluateParticipantEligibility(
        arena,
        { ...targetMember, stats: updatedStats },
        allUserTrades,
        now
      )
    : null;

  const isClosingTrade =
    (currentTrade.result === 'PENDING' || !currentTrade.result) &&
    updatedProjection.result &&
    updatedProjection.result !== 'PENDING';

  const updatedMemberPreview: ArenaMember = {
    ...(targetMember || ({ userId: currentTrade.userId, status: 'accepted' } as ArenaMember)),
    stats: updatedStats,
    completedTradingDays: tradingDaysProgress.completedTradingDays,
    qualifyingTradingDates: tradingDaysProgress.qualifyingTradingDates,
    tradingDaysStatus: tradingDaysProgress.status,
    ...(eligibilityEval ? { eligibilityStatus: eligibilityEval.eligibilityStatus } : {}),
  };
  const updatedMembersMap: Record<string, ArenaMember> = {
    ...arena.members,
    [currentTrade.userId]: updatedMemberPreview,
  };

  let verifiedWinnerEvent: VerifiedWinnerEvent | undefined;
  let clearStaleWinner = false;
  let achievedTargetPendingDays = false;

  if (arena.winningCriteria === 'Profit Target' || arena.winningCriteria === 'Profit Target + Risk Compliance') {
    const allCompTrades = await fetchCompetitionTrades(competitionId).catch(() => allUserTrades);
    const mergedCompTrades = [
      ...allCompTrades.filter((t) => t.id !== tradeDocRef.id),
      updatedProjection,
    ];
    const winnerRes = await evaluateCompetitionServerAuthoritative(
      { ...arena, members: updatedMembersMap },
      Object.values(updatedMembersMap),
      mergedCompTrades
    );

    if (winnerRes.hasFinalWinner && winnerRes.winner && winnerRes.winner.isEligibleForWin) {
      if (!arena.winnerEvent || arena.winnerEvent.winnerUserId !== winnerRes.winner.userId) {
        const freshAvatar = await resolveFreshParticipantAvatar(
          winnerRes.winner.userId,
          winnerRes.winner.member.photoURL
        );
        verifiedWinnerEvent = buildVerifiedWinnerEvent(
          arena,
          winnerRes.winner,
          winnerRes.criterionSatisfied,
          now,
          'system',
          freshAvatar,
          winnerRes.evaluations
        );
      }
    } else if (arena.winnerEvent) {
      clearStaleWinner = true;
    }

    if (
      winnerRes.statusLabel === 'Target Achieved — Eligibility Pending' &&
      winnerRes.winner?.userId === currentTrade.userId
    ) {
      achievedTargetPendingDays = true;
    }
  }

  const nextUpdateResultStatus = verifiedWinnerEvent
    ? 'winner'
    : achievedTargetPendingDays
    ? 'eligibility_pending'
    : 'active';

  batch.update(arenaDocRef, cleanUndefined({
    [`members.${currentTrade.userId}.stats`]: updatedStats,
    [`members.${currentTrade.userId}.complianceStatus`]: ruleEvaluation.complianceStatus,
    [`members.${currentTrade.userId}.resultStatus`]: nextUpdateResultStatus,
    [`members.${currentTrade.userId}.completedTradingDays`]: tradingDaysProgress.completedTradingDays,
    [`members.${currentTrade.userId}.qualifyingTradingDates`]: tradingDaysProgress.qualifyingTradingDates,
    [`members.${currentTrade.userId}.tradingDaysStatus`]: tradingDaysProgress.status,
    ...(eligibilityEval ? { [`members.${currentTrade.userId}.eligibilityStatus`]: eligibilityEval.eligibilityStatus } : {}),
    ...(verifiedWinnerEvent ? { winnerEvent: verifiedWinnerEvent } : clearStaleWinner ? { winnerEvent: deleteField() } : {}),
    auditTrail: newAuditTrail,
    activities: newActivities,
    updatedAt: now
  }));

  await batch.commit();

  const actorLabel = member?.displayName || input.userDisplayName || 'Trader';
  dispatchCompetitionEvent({
    eventId: `${isClosingTrade ? 'trade_end' : 'trade_upd'}_${competitionId}_${updatedProjection.id}_${updatedProjection.editsCount || 1}`,
    arena: { ...arena, members: updatedMembersMap },
    actorUid: userId,
    actorName: actorLabel,
    type: isClosingTrade ? 'TRADE_ENDED' : 'TRADE_EDITED',
    title: isClosingTrade ? 'Competition Trade Closed' : 'Competition Trade Updated',
    message: `${actorLabel} ${isClosingTrade ? 'closed' : 'updated'} ${updatedProjection.market} (${updatedProjection.result || 'OPEN'}).`,
    link: `/competitions/${competitionId}/tradebook`,
    tradeId: updatedProjection.id,
    symbol: updatedProjection.market,
    direction: String(updatedProjection.direction || '').toLowerCase() === 'sell' ? 'sell' : 'buy',
  }).catch(() => {});

  if (achievedTargetPendingDays) {
    dispatchCompetitionEvent({
      eventId: `target_pending_${competitionId}_${currentTrade.userId}_${tradingDaysProgress.completedTradingDays}`,
      arena: { ...arena, members: updatedMembersMap },
      actorUid: currentTrade.userId,
      actorName: actorLabel,
      type: 'TARGET_ACHIEVED',
      title: 'Profit Target Reached — Eligibility Pending',
      message: `${actorLabel} reached the profit target, with ${tradingDaysProgress.remainingTradingDays} trading day${tradingDaysProgress.remainingTradingDays === 1 ? '' : 's'} remaining for final eligibility.`,
      link: `/competitions/${competitionId}/overview`,
    }).catch(() => {});
  }

  if (verifiedWinnerEvent) {
    dispatchCompetitionEvent({
      eventId: verifiedWinnerEvent.eventId,
      arena: { ...arena, members: updatedMembersMap },
      actorUid: userId,
      actorName: actorLabel,
      type: 'FINAL_WINNER',
      title: 'Verified Final Winner Declared!',
      message: `${verifiedWinnerEvent.winnerName} satisfied all competition criteria (${verifiedWinnerEvent.criteriaSatisfied}).`,
      link: `/competitions/${competitionId}/overview`,
      winnerName: verifiedWinnerEvent.winnerName,
      verifiedResult: verifiedWinnerEvent.verifiedResultLabel,
      prizeSummary: verifiedWinnerEvent.prizeTitle
        ? `${verifiedWinnerEvent.prizeTitle}${verifiedWinnerEvent.prizeSummary ? ` — ${verifiedWinnerEvent.prizeSummary}` : ''}`
        : undefined,
      criteriaSatisfied: verifiedWinnerEvent.criteriaSatisfied,
      metadata: {
        winnerUserId: verifiedWinnerEvent.winnerUserId,
        winnerName: verifiedWinnerEvent.winnerName,
      },
    }).catch(() => {});
  }

  return updatedProjection;
}

export async function endCompetitionTrade(params: {
  competitionId: string;
  tradeId: string;
  userId: string;
  result: 'WIN' | 'LOSS' | 'BREAK EVEN';
  pnl: number;
  exitPrice?: number;
  userDisplayName?: string;
}): Promise<CompetitionTrade> {
  return updateCompetitionTrade({
    competitionId: params.competitionId,
    tradeId: params.tradeId,
    userId: params.userId,
    userDisplayName: params.userDisplayName,
    updates: {
      result: params.result,
      pnl: params.pnl,
      ...(params.exitPrice !== undefined ? { exit: params.exitPrice } : {})
    }
  });
}

export async function deleteCompetitionTrade(
  competitionId: string,
  tradeId: string,
  actorUid: string,
  actorName: string
): Promise<void> {
  const now = Date.now();
  const arenaDocRef = doc(db, 'arenas', competitionId);
  const arenaSnap = await getDoc(arenaDocRef);
  if (!arenaSnap.exists()) throw new Error('Competition not found.');
  const arena = arenaSnap.data() as Arena;

  if (
    arena.state === 'ENDED' ||
    arena.state === 'ARCHIVED' ||
    arena.status === 'completed' ||
    arena.status === 'closed'
  ) {
    throw new Error('This competition has ended or been archived. Executed trades cannot be deleted.');
  }

  let tradeRef = doc(db, 'arenas', competitionId, 'shared_trades', tradeId);
  let tradeSnap = await getDoc(tradeRef);
  if (!tradeSnap.exists()) {
    tradeRef = doc(db, 'arenas', competitionId, 'shared_trades', `${competitionId}_${tradeId}`);
    tradeSnap = await getDoc(tradeRef);
  }
  if (!tradeSnap.exists()) throw new Error('Executed trade not found in this competition.');

  const targetTrade = tradeSnap.data() as CompetitionTrade;
  // Strict trade-owner authorization: another participant or host cannot delete a participant's executed trade
  if (targetTrade.userId !== actorUid) {
    throw new Error('Unauthorized: You can only delete your own executed competition trades.');
  }

  const ownerMember = arena.members[targetTrade.userId];
  if (!ownerMember || ownerMember.status !== 'accepted') {
    throw new Error('You must be an active participant in this competition to delete a trade.');
  }
  if (ownerMember.isDisqualified || ownerMember.complianceStatus === 'DISQUALIFIED') {
    throw new Error('Disqualified participants cannot modify or delete competition trade records.');
  }

  const isMT5 = Boolean(
    targetTrade.tradeSource === 'mt5' ||
    targetTrade.tradeSource === 'competition_mt5' ||
    targetTrade.tradingAccountId ||
    targetTrade.mt5AccountId
  );
  if (isMT5) {
    throw new Error('Broker-verified MT5 trades cannot be manually deleted.');
  }

  // Delete ONLY the competition trade projection; preserve any linked Personal Journal record untouched
  await deleteDoc(tradeRef);

  // Fetch ALL remaining competition trades to recalculate stats, trading days, eligibility & winner status
  const remainingCompTrades = (await fetchCompetitionTrades(competitionId).catch(() => []))
    .filter((t) => t.id !== tradeRef.id);
  const remainingUserTrades = remainingCompTrades.filter((t) => t.userId === targetTrade.userId);

  const startingCap = arena.originalStartingCapital || arena.startingCapital || arena.startingBalance || 10000;
  const updatedStats = calculateParticipantStats(remainingUserTrades, startingCap, arena.minTrades || 3);
  const tradingDays = calculateParticipantTradingDays(remainingUserTrades, arena, targetTrade.userId, now);
  const eligibility = evaluateParticipantEligibility(
    arena,
    {
      ...ownerMember,
      stats: updatedStats,
      completedTradingDays: tradingDays.completedTradingDays,
      qualifyingTradingDates: tradingDays.qualifyingTradingDates,
      tradingDaysStatus: tradingDays.status,
    },
    remainingUserTrades,
    now
  );

  const updatedMembersMap: Record<string, ArenaMember> = {
    ...arena.members,
    [targetTrade.userId]: {
      ...ownerMember,
      stats: updatedStats,
      completedTradingDays: tradingDays.completedTradingDays,
      qualifyingTradingDates: tradingDays.qualifyingTradingDates,
      tradingDaysStatus: tradingDays.status,
      eligibilityStatus: eligibility.eligibilityStatus,
    },
  };

  let winnerUpdate: Record<string, any> = {};
  if (arena.winnerEvent) {
    const winnerRes = await evaluateCompetitionServerAuthoritative(
      { ...arena, members: updatedMembersMap },
      Object.values(updatedMembersMap),
      remainingCompTrades
    );
    if (!winnerRes.hasFinalWinner || !winnerRes.winner || winnerRes.winner.userId !== arena.winnerEvent.winnerUserId) {
      if (winnerRes.hasFinalWinner && winnerRes.winner && winnerRes.winner.isEligibleForWin) {
        winnerUpdate = {
          winnerEvent: buildVerifiedWinnerEvent(
            arena,
            winnerRes.winner,
            winnerRes.criterionSatisfied,
            now,
            'system'
          ),
        };
      } else {
        winnerUpdate = { winnerEvent: deleteField() };
      }
    }
  }

  const auditEntry: AuditLog = {
    id: uuidv4(),
    timestamp: now,
    userId: actorUid,
    userName: actorName,
    action: 'TRADE_DELETED',
    details: `Deleted executed competition trade ${tradeRef.id.slice(0, 12)} (${targetTrade.direction || ''} ${targetTrade.market || ''}); recalculated competition standings and trading days.`,
    tradeId: tradeRef.id
  };
  const activityEntry: CompetitionActivity = {
    id: uuidv4(),
    timestamp: now,
    userId: actorUid,
    userName: actorName,
    type: 'trade',
    message: `${actorName} deleted an executed competition trade (${targetTrade.market || 'tradebook'}).`
  };

  await updateDoc(arenaDocRef, cleanUndefined({
    [`members.${targetTrade.userId}.stats`]: updatedStats,
    [`members.${targetTrade.userId}.completedTradingDays`]: tradingDays.completedTradingDays,
    [`members.${targetTrade.userId}.qualifyingTradingDates`]: tradingDays.qualifyingTradingDates,
    [`members.${targetTrade.userId}.tradingDaysStatus`]: tradingDays.status,
    [`members.${targetTrade.userId}.eligibilityStatus`]: eligibility.eligibilityStatus,
    ...winnerUpdate,
    auditTrail: [auditEntry, ...(arena.auditTrail || [])].slice(0, 100),
    activities: [activityEntry, ...(arena.activities || [])].slice(0, 50),
    updatedAt: now
  }));

  dispatchCompetitionEvent({
    eventId: `trade_del_${competitionId}_${tradeRef.id}_${now}`,
    arena: { ...arena, members: updatedMembersMap },
    actorUid,
    actorName,
    type: 'TRADE_DELETED',
    title: 'Competition Trade Removed',
    message: `${actorName} deleted an executed ${targetTrade.market || ''} trade from the competition tradebook.`,
    link: `/competitions/${competitionId}/tradebook`,
    tradeId: tradeRef.id,
    symbol: targetTrade.market,
    direction: String(targetTrade.direction || '').toLowerCase() === 'sell' ? 'sell' : 'buy',
  }).catch(() => {});
}

export async function removeCompetitionParticipant(
  competitionId: string,
  targetUserId: string,
  hostUid: string,
  hostName: string,
  reason?: string
): Promise<void> {
  const now = Date.now();
  const arenaRef = doc(db, 'arenas', competitionId);
  const snap = await getDoc(arenaRef);
  if (!snap.exists()) throw new Error('Competition not found.');
  const arena = snap.data() as Arena;

  if (arena.ownerId !== hostUid) {
    throw new Error('Only the competition host can remove participants.');
  }
  if (targetUserId === arena.ownerId) {
    throw new Error('The competition host cannot be removed.');
  }
  const targetMember = arena.members[targetUserId];
  if (!targetMember) throw new Error('Participant not found.');

  const updatedMemberIds = (arena.memberIds || []).filter((id) => id !== targetUserId);
  const auditEntry: AuditLog = {
    id: uuidv4(),
    timestamp: now,
    userId: hostUid,
    userName: hostName,
    action: 'REMOVED_PARTICIPANT',
    details: `Removed ${targetMember.displayName || targetUserId} from competition.${reason ? ` Reason: ${reason}` : ''}`,
    flagged: true
  };
  const activityEntry: CompetitionActivity = {
    id: uuidv4(),
    timestamp: now,
    userId: hostUid,
    userName: hostName,
    type: 'system',
    message: `Removed ${targetMember.displayName || 'a participant'} from the competition.`
  };

  await updateDoc(arenaRef, cleanUndefined({
    [`members.${targetUserId}.status`]: 'removed',
    memberIds: updatedMemberIds,
    auditTrail: [auditEntry, ...(arena.auditTrail || [])].slice(0, 100),
    activities: [activityEntry, ...(arena.activities || [])].slice(0, 50),
    updatedAt: now
  }));

  dispatchCompetitionEvent({
    eventId: `remove_${competitionId}_${targetUserId}_${now}`,
    arena,
    actorUid: hostUid,
    actorName: hostName,
    type: 'PARTICIPANT_REMOVED',
    title: 'Participant Removed',
    message: `${targetMember.displayName || 'A participant'} was removed from ${arena.name}.${reason ? ` Reason: ${reason}` : ''}`,
    link: `/competitions/${competitionId}/participants`,
    affectedUid: targetUserId,
    notifyAffectedEvenIfOptedOut: true
  }).catch(() => {});
}

export async function disqualifyCompetitionParticipant(
  competitionId: string,
  targetUserId: string,
  hostUid: string,
  hostName: string,
  reason: string
): Promise<void> {
  const now = Date.now();
  const arenaRef = doc(db, 'arenas', competitionId);
  const snap = await getDoc(arenaRef);
  if (!snap.exists()) throw new Error('Competition not found.');
  const arena = snap.data() as Arena;

  if (arena.ownerId !== hostUid) {
    throw new Error('Only the competition host can disqualify participants.');
  }
  const targetMember = arena.members[targetUserId];
  if (!targetMember) throw new Error('Participant not found.');

  const cleanReason = reason.trim() || 'Host governance disqualification';
  const violation: CompetitionViolation = {
    id: uuidv4(),
    competitionId,
    ruleId: 'host_manual_dq',
    ruleVersion: arena.rulesVersion || 1,
    ruleName: 'Host Governance Action',
    ruleType: 'CUSTOM_RULE',
    comparisonOperator: '==',
    userId: targetUserId,
    userName: targetMember.displayName || 'Trader',
    userDisplayName: targetMember.displayName || 'Trader',
    userAvatar: targetMember.photoURL,
    timestamp: now,
    actualValue: 'Manual DQ',
    limitValue: 'Compliance',
    unit: '',
    severity: 'DISQUALIFY',
    actionTaken: 'PARTICIPANT_DISQUALIFIED',
    status: 'LOCKED',
    details: cleanReason
  };

  const auditEntry: AuditLog = {
    id: uuidv4(),
    timestamp: now,
    userId: hostUid,
    userName: hostName,
    action: 'HOST_DISQUALIFIED_PARTICIPANT',
    details: `Disqualified ${targetMember.displayName || targetUserId}. Reason: ${cleanReason}`,
    flagged: true
  };
  const activityEntry: CompetitionActivity = {
    id: uuidv4(),
    timestamp: now,
    userId: hostUid,
    userName: hostName,
    type: 'dispute',
    message: `Disqualified ${targetMember.displayName || 'participant'}: ${cleanReason}`
  };

  await updateDoc(arenaRef, cleanUndefined({
    [`members.${targetUserId}.isDisqualified`]: true,
    [`members.${targetUserId}.complianceStatus`]: 'DISQUALIFIED',
    [`members.${targetUserId}.eligibilityStatus`]: 'Disqualified',
    [`members.${targetUserId}.disqualifiedAt`]: now,
    [`members.${targetUserId}.disqualificationReason`]: cleanReason,
    [`members.${targetUserId}.disqualifiedRuleName`]: 'Host Governance Action',
    violations: [violation, ...(arena.violations || [])].slice(0, 100),
    auditTrail: [auditEntry, ...(arena.auditTrail || [])].slice(0, 100),
    activities: [activityEntry, ...(arena.activities || [])].slice(0, 50),
    updatedAt: now
  }));

  dispatchCompetitionEvent({
    eventId: `host_dq_${competitionId}_${targetUserId}_${now}`,
    arena,
    actorUid: hostUid,
    actorName: hostName,
    type: 'PARTICIPANT_DISQUALIFIED',
    title: 'Participant Disqualified',
    message: `${targetMember.displayName || 'A participant'} was disqualified by the host (${cleanReason}).`,
    link: `/competitions/${competitionId}/rules`,
    affectedUid: targetUserId,
    notifyAffectedEvenIfOptedOut: true
  }).catch(() => {});
}

export async function updateCompetitionPrizePool(
  competitionId: string,
  hostId: string,
  prizePool: PrizePoolConfig,
  hostProfile?: { displayName?: string },
  changeSummary?: string
): Promise<PrizePoolConfig> {
  const now = Date.now();
  const arenaRef = doc(db, 'arenas', competitionId);
  const snap = await getDoc(arenaRef);
  if (!snap.exists()) throw new Error('Competition not found.');
  const arena = snap.data() as Arena;

  if (arena.ownerId !== hostId) {
    throw new Error('Only the competition host can edit the Prize Pool.');
  }

  if (prizePool.enabled && !prizePool.title.trim()) {
    throw new Error('Prize title is required when Prize Pool is enabled.');
  }
  if (prizePool.amount !== undefined && (!Number.isFinite(prizePool.amount) || prizePool.amount < 0)) {
    throw new Error('Prize amount must be a valid non-negative number.');
  }

  const prevVersion = arena.prizePool?.version || 0;
  const nextVersion = prevVersion + 1;
  const hostName = hostProfile?.displayName || 'Host';

  const historyEntry: PrizePoolHistoryEntry = {
    version: nextVersion,
    changedBy: hostId,
    changedByName: hostName,
    timestamp: now,
    summary:
      changeSummary?.trim() ||
      (prizePool.enabled
        ? `Updated prize pool to "${prizePool.title.trim()}"`
        : 'Disabled competition prize pool'),
    previousTitle: arena.prizePool?.title,
    newTitle: prizePool.title.trim()
  };

  const safePrizeImgUrl =
    prizePool.imageUrl && !prizePool.imageUrl.startsWith('blob:') ? prizePool.imageUrl : undefined;
  const nextPrizePool: PrizePoolConfig = cleanUndefined({
    ...prizePool,
    title: prizePool.title.trim(),
    description: prizePool.description.trim(),
    imageUrl: safePrizeImgUrl,
    imageStoragePath: safePrizeImgUrl ? prizePool.imageStoragePath : undefined,
    imageMeta: safePrizeImgUrl ? prizePool.imageMeta : undefined,
    imageContentType: safePrizeImgUrl ? (prizePool.imageContentType || prizePool.imageMeta?.contentType) : undefined,
    imageFileSize: safePrizeImgUrl ? (prizePool.imageFileSize || prizePool.imageMeta?.fileSize) : undefined,
    imageUploadedBy: safePrizeImgUrl ? (prizePool.imageUploadedBy || prizePool.imageMeta?.ownerUid || hostId) : undefined,
    imageUploadedAt: safePrizeImgUrl ? (prizePool.imageUploadedAt || prizePool.imageMeta?.uploadedAt || now) : undefined,
    imageVersion: safePrizeImgUrl ? (prizePool.imageVersion || prizePool.imageMeta?.imageVersion || ((arena.prizePool?.imageVersion || 0) + 1)) : undefined,
    fulfillmentStatus: prizePool.fulfillmentStatus || arena.prizePool?.fulfillmentStatus || 'pending',
    version: nextVersion,
    updatedAt: now,
    updatedBy: hostId,
    history: [historyEntry, ...(arena.prizePool?.history || [])].slice(0, 25)
  });

  const auditEntry: AuditLog = {
    id: uuidv4(),
    timestamp: now,
    userId: hostId,
    userName: hostName,
    action: 'UPDATED_PRIZE_POOL',
    details: `Prize Pool v${nextVersion}: ${historyEntry.summary}`
  };
  const activityEntry: CompetitionActivity = {
    id: uuidv4(),
    timestamp: now,
    userId: hostId,
    userName: hostName,
    type: 'system',
    message: historyEntry.summary
  };

  const previousImagePath = arena.prizePool?.imageStoragePath;

  await updateDoc(arenaRef, cleanUndefined({
    prizePool: nextPrizePool,
    auditTrail: [auditEntry, ...(arena.auditTrail || [])].slice(0, 100),
    activities: [activityEntry, ...(arena.activities || [])].slice(0, 50),
    updatedAt: now
  }));

  // Verify Firestore persistence succeeded before removing replaced prize Storage object
  const verifySnap = await getDoc(arenaRef).catch(() => null);
  const committedPrize = verifySnap?.exists() ? (verifySnap.data() as Arena)?.prizePool : null;
  const committedPath = committedPrize?.imageStoragePath;
  const expectedPath = nextPrizePool.imageStoragePath;

  if (committedPrize && committedPath === expectedPath && previousImagePath && previousImagePath !== expectedPath) {
    deleteCompetitionImage(previousImagePath).catch(() => {});
  }

  dispatchCompetitionEvent({
    eventId: `prize_upd_${competitionId}_v${nextVersion}`,
    arena,
    actorUid: hostId,
    actorName: hostName,
    type: 'PRIZE_POOL_UPDATED',
    title: 'Competition Prize Pool Updated',
    message: nextPrizePool.enabled
      ? `${hostName} updated the prize pool: ${nextPrizePool.title}${nextPrizePool.amount ? ` (${nextPrizePool.currency || arena.currency || 'USD'} ${nextPrizePool.amount.toLocaleString()})` : ''}.`
      : `${hostName} updated the prize pool configuration.`,
    link: `/competitions/${competitionId}/overview`
  }).catch(() => {});

  return nextPrizePool;
}

export async function updatePrizeFulfillmentStatus(
  competitionId: string,
  hostId: string,
  status: PrizeFulfillmentStatus,
  hostProfile?: { displayName?: string }
): Promise<void> {
  const now = Date.now();
  const arenaRef = doc(db, 'arenas', competitionId);
  const snap = await getDoc(arenaRef);
  if (!snap.exists()) throw new Error('Competition not found.');
  const arena = snap.data() as Arena;

  if (arena.ownerId !== hostId) {
    throw new Error('Only the competition host can confirm prize fulfillment.');
  }
  if (!arena.prizePool) {
    throw new Error('No prize pool is configured for this competition.');
  }

  const hostName = hostProfile?.displayName || 'Host';
  const nextPrizePool: PrizePoolConfig = {
    ...arena.prizePool,
    fulfillmentStatus: status,
    fulfilledAt: status === 'fulfilled' ? now : arena.prizePool.fulfilledAt,
    fulfilledBy: status === 'fulfilled' ? hostId : arena.prizePool.fulfilledBy,
    updatedAt: now,
    updatedBy: hostId
  };

  const auditEntry: AuditLog = {
    id: uuidv4(),
    timestamp: now,
    userId: hostId,
    userName: hostName,
    action: 'UPDATED_PRIZE_FULFILLMENT',
    details: `Host confirmed prize fulfillment status: ${status.toUpperCase()}`
  };

  await updateDoc(arenaRef, cleanUndefined({
    prizePool: nextPrizePool,
    auditTrail: [auditEntry, ...(arena.auditTrail || [])].slice(0, 100),
    updatedAt: now
  }));

  dispatchCompetitionEvent({
    eventId: `prize_fulfill_${competitionId}_${status}_${now}`,
    arena,
    actorUid: hostId,
    actorName: hostName,
    type: 'PRIZE_POOL_UPDATED',
    title: 'Prize Fulfillment Status Updated',
    message: `Host marked the competition prize ("${arena.prizePool.title}") as ${status}.`,
    link: `/competitions/${competitionId}/overview`
  }).catch(() => {});
}

export async function fetchCompetitionTrades(competitionId: string): Promise<CompetitionTrade[]> {
  const tradesRef = collection(db, 'arenas', competitionId, 'shared_trades');
  const snap = await getDocs(tradesRef);
  const trades: CompetitionTrade[] = [];
  snap.forEach((doc) => {
    trades.push({ ...(doc.data() as CompetitionTrade), id: doc.id });
  });
  return trades.sort((a, b) => (b.date || b.createdAt) - (a.date || a.createdAt));
}

export async function disputeCompetitionTrade(
  competitionId: string,
  tradeId: string,
  disputedByUserId: string,
  disputedByName: string,
  reason: string
) {
  const now = Date.now();
  const tradeRef = doc(db, 'arenas', competitionId, 'shared_trades', tradeId);
  const arenaRef = doc(db, 'arenas', competitionId);

  const arenaSnap = await getDoc(arenaRef);
  if (!arenaSnap.exists()) throw new Error('Competition not found');
  const arena = arenaSnap.data() as Arena;

  await updateDoc(tradeRef, cleanUndefined({
    status: 'Disputed',
    updatedAt: now
  }));

  const auditEntry: AuditLog = {
    id: uuidv4(),
    timestamp: now,
    userId: disputedByUserId,
    userName: disputedByName,
    action: 'DISPUTED_TRADE',
    details: `Trade flagged for review: ${reason}`,
    tradeId,
    flagged: true
  };

  const activityEntry: CompetitionActivity = {
    id: uuidv4(),
    timestamp: now,
    userId: disputedByUserId,
    userName: disputedByName,
    type: 'dispute',
    message: `Flagged a trade for review: "${reason}".`
  };

  await updateDoc(arenaRef, cleanUndefined({
    auditTrail: [auditEntry, ...(arena.auditTrail || [])].slice(0, 100),
    activities: [activityEntry, ...(arena.activities || [])].slice(0, 50),
    updatedAt: now
  }));
}

export async function createMiniChallenge(
  competitionId: string,
  challenge: Omit<MiniChallenge, 'id' | 'competitionId' | 'createdAt' | 'status'>
) {
  const arenaRef = doc(db, 'arenas', competitionId);
  const arenaSnap = await getDoc(arenaRef);
  if (!arenaSnap.exists()) throw new Error('Competition not found');
  const arena = arenaSnap.data() as Arena;

  const newChallenge: MiniChallenge = {
    ...challenge,
    id: uuidv4(),
    competitionId,
    status: 'active',
    createdAt: Date.now()
  };

  const updatedChallenges = [...(arena.challenges || []), newChallenge];
  const activity: CompetitionActivity = {
    id: uuidv4(),
    timestamp: Date.now(),
    userId: challenge.creatorId,
    userName: challenge.creatorName,
    type: 'challenge',
    message: `Launched new challenge: "${challenge.title}"!`
  };

  await updateDoc(arenaRef, cleanUndefined({
    challenges: updatedChallenges,
    activities: [activity, ...(arena.activities || [])].slice(0, 50),
    updatedAt: Date.now()
  }));

  return newChallenge;
}

export async function endCompetition(competitionId: string, ownerId: string): Promise<FinalCompetitionReport> {
  const arenaRef = doc(db, 'arenas', competitionId);
  const arenaSnap = await getDoc(arenaRef);
  if (!arenaSnap.exists()) throw new Error('Competition not found');
  const arena = arenaSnap.data() as Arena;

  if (arena.ownerId !== ownerId) {
    throw new Error('Only the competition creator can conclude this competition.');
  }

  const now = Date.now();
  const allTrades = await fetchCompetitionTrades(competitionId).catch(() => [] as CompetitionTrade[]);
  const membersList = Object.values(arena.members).filter((m) => m.status === 'accepted');

  // Authoritative Minimum Trading Days & Winner evaluation with competition marked ENDED
  const endedArenaPreview: Arena = {
    ...arena,
    state: 'ENDED',
    status: 'completed',
    endDate: Math.min(arena.endDate || now, now)
  };
  const winnerResolution = await evaluateCompetitionServerAuthoritative(
    endedArenaPreview,
    membersList,
    allTrades
  );

  // Sync final trading days & eligibility status for every participant
  const baseCap = arena.originalStartingCapital || arena.startingCapital || arena.startingBalance || 10000;
  const minTrades = arena.minTrades || 3;
  const liveMembersList: ArenaMember[] = membersList.map((m) => {
    const memberTrades = allTrades.filter((t) => t.userId === m.userId);
    const liveStats = calculateParticipantStats(memberTrades, baseCap, minTrades);
    return { ...m, stats: liveStats };
  });

  const memberEligibilityUpdates: Record<string, any> = {};
  for (const m of liveMembersList) {
    if (m.stats) {
      memberEligibilityUpdates[`members.${m.userId}.stats`] = m.stats;
    }
  }
  for (const evalItem of winnerResolution.evaluations) {
    memberEligibilityUpdates[`members.${evalItem.userId}.completedTradingDays`] = evalItem.tradingDays.completedTradingDays;
    memberEligibilityUpdates[`members.${evalItem.userId}.qualifyingTradingDates`] = evalItem.tradingDays.qualifyingTradingDates;
    memberEligibilityUpdates[`members.${evalItem.userId}.tradingDaysStatus`] = evalItem.tradingDays.status;
    memberEligibilityUpdates[`members.${evalItem.userId}.eligibilityStatus`] = evalItem.eligibilityStatus;
  }

  // Calculate podium based on authoritative scoring mode + eligibility + disqualification exclusion
  const evalMap = new Map(winnerResolution.evaluations.map((e) => [e.userId, e]));
  const eligiblePodiumMembers = liveMembersList.filter(
    (m) => !m.isDisqualified && m.complianceStatus !== 'DISQUALIFIED' && (m.stats?.tradeCount || 0) > 0
  );
  const sorted = [...eligiblePodiumMembers].sort((a, b) => {
    const winnerId = winnerResolution.winner?.userId || arena.winnerEvent?.winnerUserId;
    if (winnerResolution.hasFinalWinner && winnerId) {
      if (a.userId === winnerId) return -1;
      if (b.userId === winnerId) return 1;
    }
    const eligA = evalMap.get(a.userId)?.isEligibleForWin ? 1 : 0;
    const eligB = evalMap.get(b.userId)?.isEligibleForWin ? 1 : 0;
    if (eligA !== eligB) return eligB - eligA;

    const sA = a.stats || createInitialParticipantStats();
    const sB = b.stats || createInitialParticipantStats();
    const mA = computeMemberScoringMetric(arena, {
      netPnl: sA.netPnl,
      returnPct: sA.roi,
      totalR: sA.totalR,
      avgR: sA.avgR,
      winRate: sA.winRate,
      maxDrawdown: sA.maxDrawdown,
      ruleAdherenceAvg: sA.ruleAdherenceAvg,
      maxWinStreak: sA.maxWinStreak,
      startingCapital: baseCap,
    });
    const mB = computeMemberScoringMetric(arena, {
      netPnl: sB.netPnl,
      returnPct: sB.roi,
      totalR: sB.totalR,
      avgR: sB.avgR,
      winRate: sB.winRate,
      maxDrawdown: sB.maxDrawdown,
      ruleAdherenceAvg: sB.ruleAdherenceAvg,
      maxWinStreak: sB.maxWinStreak,
      startingCapital: baseCap,
    });
    if (Math.abs(mB - mA) > 0.0001) return mB - mA;
    return (sB.winRate || 0) - (sA.winRate || 0);
  });

  const podium = sorted.slice(0, 3).map((m, idx) => ({
    rank: idx + 1,
    userId: m.userId,
    userName: m.displayName || 'Trader',
    score: m.stats?.score || 0,
    totalR: m.stats?.totalR || 0,
    pnl: m.stats?.netPnl || 0,
    winRate: m.stats?.winRate || 0,
    tradeCount: m.stats?.tradeCount || 0
  }));

  // Metric leaders computed from live trades (only non-disqualified active traders)
  const tradingActive = eligiblePodiumMembers;
  const pnlLeader = [...tradingActive].sort((a, b) => (b.stats?.netPnl || 0) - (a.stats?.netPnl || 0))[0];
  const rLeader = [...tradingActive].sort((a, b) => (b.stats?.totalR || 0) - (a.stats?.totalR || 0))[0];
  const winRateLeader = [...tradingActive].sort((a, b) => (b.stats?.winRate || 0) - (a.stats?.winRate || 0))[0];
  const ddLeader = [...tradingActive].sort((a, b) => (a.stats?.maxDrawdown || 0) - (b.stats?.maxDrawdown || 0))[0];
  const disciplineLeader = [...tradingActive].sort((a, b) => (b.stats?.ruleAdherenceAvg || 0) - (a.stats?.ruleAdherenceAvg || 0))[0];

  const metricLeaders = [
    { metric: 'Highest P&L', leaderName: pnlLeader?.displayName || 'N/A', value: pnlLeader?.stats ? `$${pnlLeader.stats.netPnl.toLocaleString()}` : '$0' },
    { metric: 'Highest Total R', leaderName: rLeader?.displayName || 'N/A', value: rLeader?.stats ? `${rLeader.stats.totalR}R` : '0R' },
    { metric: 'Best Win Rate', leaderName: winRateLeader?.displayName || 'N/A', value: winRateLeader?.stats ? `${winRateLeader.stats.winRate}%` : '0%' },
    { metric: 'Lowest Drawdown', leaderName: ddLeader?.displayName || 'N/A', value: ddLeader?.stats ? `$${ddLeader.stats.maxDrawdown}` : '$0' },
    { metric: 'Best Discipline', leaderName: disciplineLeader?.displayName || 'N/A', value: disciplineLeader?.stats ? `${disciplineLeader.stats.ruleAdherenceAvg}%` : '100%' }
  ];

  // Create Verified Final Winner Event ONLY if an eligible verified winner exists
  let verifiedWinnerEvent: VerifiedWinnerEvent | undefined = arena.winnerEvent;
  if (!verifiedWinnerEvent && winnerResolution.hasFinalWinner && winnerResolution.winner) {
    const freshAvatar = await resolveFreshParticipantAvatar(
      winnerResolution.winner.userId,
      winnerResolution.winner.member.photoURL
    );
    verifiedWinnerEvent = buildVerifiedWinnerEvent(
      arena,
      winnerResolution.winner,
      winnerResolution.criterionSatisfied,
      now,
      'host',
      freshAvatar,
      winnerResolution.evaluations
    );
  }

  const report: FinalCompetitionReport = {
    endedAt: now,
    podium,
    metricLeaders,
    whatDecided: verifiedWinnerEvent
      ? `Verified Winner: ${verifiedWinnerEvent.winnerName} — ${verifiedWinnerEvent.criteriaSatisfied}.`
      : winnerResolution.criterionSatisfied
  };

  await updateDoc(arenaRef, cleanUndefined({
    ...memberEligibilityUpdates,
    state: 'ENDED',
    status: 'completed',
    finalReport: report,
    ...(verifiedWinnerEvent ? { winnerEvent: verifiedWinnerEvent } : {}),
    updatedAt: now
  }));

  await syncArenaInviteIndex({
    ...arena,
    state: 'ENDED',
    status: 'completed',
  });

  const hostName = arena.members[ownerId]?.displayName || 'Host';
  dispatchCompetitionEvent({
    eventId: `comp_end_${competitionId}_${now}`,
    arena,
    actorUid: ownerId,
    actorName: hostName,
    type: 'COMPETITION_ENDED',
    title: 'Competition Concluded',
    message: verifiedWinnerEvent
      ? `${arena.name} has concluded. Final Winner: ${verifiedWinnerEvent.winnerName}.`
      : `${arena.name} has concluded. ${winnerResolution.criterionSatisfied}`,
    link: `/competitions/${competitionId}/overview`
  }).catch(() => {});

  if (verifiedWinnerEvent) {
    dispatchCompetitionEvent({
      eventId: verifiedWinnerEvent.eventId,
      arena,
      actorUid: ownerId,
      actorName: hostName,
      type: 'FINAL_WINNER',
      title: 'Official Competition Winner Declared!',
      message: `${verifiedWinnerEvent.winnerName} won ${arena.name} (${verifiedWinnerEvent.criteriaSatisfied}).`,
      link: `/competitions/${competitionId}/overview`,
      winnerName: verifiedWinnerEvent.winnerName,
      verifiedResult: verifiedWinnerEvent.verifiedResultLabel,
      prizeSummary: verifiedWinnerEvent.prizeSummary,
      criteriaSatisfied: verifiedWinnerEvent.criteriaSatisfied,
      metadata: {
        winnerUserId: verifiedWinnerEvent.winnerUserId,
        winnerName: verifiedWinnerEvent.winnerName,
      },
    }).catch(() => {});
  }

  return report;
}

export async function archiveCompetition(competitionId: string) {
  const arenaRef = doc(db, 'arenas', competitionId);
  await updateDoc(arenaRef, cleanUndefined({
    state: 'ARCHIVED',
    status: 'closed',
    updatedAt: Date.now()
  }));
  try {
    const snap = await getDoc(arenaRef);
    if (snap.exists()) {
      await syncArenaInviteIndex({ ...(snap.data() as Arena), id: snap.id, state: 'ARCHIVED', status: 'closed' });
    }
  } catch {
    // Non-fatal invite index sync
  }
}

export async function deleteCompetition(competitionId: string, userId?: string) {
  const currentUid = userId || auth.currentUser?.uid;
  const arenaRef = doc(db, 'arenas', competitionId);
  const arenaSnap = await getDoc(arenaRef);
  
  if (!arenaSnap.exists()) {
    return;
  }
  
  const arenaData = arenaSnap.data() as Arena;
  if (currentUid && arenaData.ownerId && arenaData.ownerId !== currentUid) {
    throw new Error('Only the competition host can delete this arena');
  }

  // Clean up any shared trades subcollection
  try {
    const tradesRef = collection(db, 'arenas', competitionId, 'shared_trades');
    const tradesSnap = await getDocs(tradesRef);
    if (!tradesSnap.empty) {
      const batch = writeBatch(db);
      tradesSnap.docs.forEach((d) => {
        batch.delete(d.ref);
      });
      await batch.commit();
    }
  } catch (err) {
    console.warn('Non-fatal: could not clean up shared_trades subcollection:', err);
  }

  await deleteDoc(arenaRef);

  if (arenaData.code) {
    deleteDoc(doc(db, 'arena_invites', arenaData.code.trim().toUpperCase())).catch(() => {});
  }
  if (arenaData.posterStoragePath) {
    deleteCompetitionImage(arenaData.posterStoragePath).catch(() => {});
  }
  if (arenaData.prizePool?.imageStoragePath) {
    deleteCompetitionImage(arenaData.prizePool.imageStoragePath).catch(() => {});
  }
}

export async function syncTradeToArenas(userId: string, trade: Trade, activeArenas?: Arena[]) {
  if (!activeArenas) {
    activeArenas = await getUserActiveArenas(userId);
  }
  if (activeArenas.length === 0) return;

  for (const arena of activeArenas) {
    if (arena.state !== 'LIVE' && arena.status !== 'active') continue;
    if (trade.date < arena.startDate || trade.date > arena.endDate) continue;

    // Check market / strategy restrictions
    if (arena.allowedMarkets && arena.allowedMarkets.length > 0 && !arena.allowedMarkets.includes(trade.market)) {
      continue;
    }

    try {
      await addCompetitionTrade({
        competitionId: arena.id,
        userId,
        userDisplayName: arena.members[userId]?.displayName,
        trade: {
          id: trade.id,
          date: trade.date,
          time: trade.time,
          market: trade.market,
          direction: trade.direction,
          entry: trade.entry,
          exit: trade.exitPrice,
          stopLoss: trade.stopLoss,
          takeProfit: trade.takeProfit,
          positionSize: trade.positionSize,
          riskAmount: trade.risk,
          riskPercent: trade.riskPercent,
          result: (trade.result || undefined) as any,
          pnl: trade.pnl,
          rMultiple: trade.rMultiple,
          strategy: trade.strategy,
          session: trade.session,
          timeframe: trade.timeframe,
          screenshot: trade.screenshot,
          sharedNotes: trade.notes,
          ruleAdherence: trade.ruleAdherence,
          mistake: trade.mistake,
          learning: trade.learning
        },
        addToPersonalJournal: false // already in personal journal
      });
    } catch (err) {
      console.warn(`Could not sync trade ${trade.id} to arena ${arena.id}:`, err);
    }
  }
}

export async function getUserActiveArenas(userId: string): Promise<Arena[]> {
  const q = query(collection(db, 'arenas'), where('memberIds', 'array-contains', userId));
  const snapshot = await getDocs(q);

  const arenas: Arena[] = [];
  snapshot.forEach((doc) => {
    const data = { ...(doc.data() as Arena), id: doc.id };
    if (data.members && data.members[userId] && data.members[userId].status === 'accepted') {
      arenas.push(data);
    }
  });

  return arenas;
}

export async function createCompetitionRule(
  competitionId: string,
  ruleData: Omit<CompetitionRule, 'id' | 'competitionId' | 'createdAt' | 'updatedAt' | 'version' | 'history' | 'createdBy' | 'createdByName'>,
  user: { uid: string; displayName?: string | null }
): Promise<CompetitionRule> {
  const arenaRef = doc(db, 'arenas', competitionId);
  const snap = await getDoc(arenaRef);
  if (!snap.exists()) throw new Error('Competition not found');
  const arena = snap.data() as Arena;

  if (arena.ownerId !== user.uid) {
    throw new Error('Only the competition creator can add rules.');
  }

  const now = Date.now();
  const newVersion = (arena.rulesVersion || 1) + 1;
  const newRule: CompetitionRule = {
    ...ruleData,
    id: uuidv4(),
    competitionId,
    version: 1,
    createdAt: now,
    updatedAt: now,
    createdBy: user.uid,
    createdByName: user.displayName || 'Host',
    history: []
  };

  const updatedRules = [...(arena.rules || []), newRule];
  const auditEntry: AuditLog = {
    id: uuidv4(),
    timestamp: now,
    userId: user.uid,
    userName: user.displayName || 'Host',
    action: 'CREATED_RULE',
    details: `Created rule: ${newRule.name} (${newRule.type}: Limit ${typeof newRule.limitValue === 'object' ? JSON.stringify(newRule.limitValue) : newRule.limitValue} ${newRule.unit}, Severity: ${newRule.severity})`
  };

  await updateDoc(arenaRef, cleanUndefined({
    rules: updatedRules,
    rulesVersion: newVersion,
    auditTrail: [auditEntry, ...(arena.auditTrail || [])].slice(0, 100),
    updatedAt: now
  }));

  dispatchCompetitionEvent({
    eventId: `rule_add_${competitionId}_${newRule.id}`,
    arena,
    actorUid: user.uid,
    actorName: user.displayName || 'Host',
    type: 'RULES_UPDATED',
    title: 'New Competition Rule Added',
    message: `${user.displayName || 'Host'} added rule "${newRule.name}" (${newRule.severity}).`,
    link: `/competitions/${competitionId}/rules`
  }).catch(() => {});

  return newRule;
}

export async function updateCompetitionRule(
  competitionId: string,
  ruleId: string,
  updates: Partial<CompetitionRule>,
  reason: string,
  user: { uid: string; displayName?: string | null }
): Promise<CompetitionRule> {
  const arenaRef = doc(db, 'arenas', competitionId);
  const snap = await getDoc(arenaRef);
  if (!snap.exists()) throw new Error('Competition not found');
  const arena = snap.data() as Arena;

  if (arena.ownerId !== user.uid) {
    throw new Error('Only the competition creator can modify rules.');
  }

  const existingRules = arena.rules || [];
  const ruleIdx = existingRules.findIndex((r) => r.id === ruleId);
  if (ruleIdx === -1) throw new Error('Rule not found in competition');

  const currentRule = existingRules[ruleIdx];
  const now = Date.now();
  const nextVersion = (currentRule.version || 1) + 1;

  const historyEntry: RuleHistoryEntry = {
    version: currentRule.version,
    changedBy: user.uid,
    changedByName: user.displayName || 'Host',
    timestamp: now,
    oldLimit: currentRule.limitValue,
    newLimit: updates.limitValue !== undefined ? updates.limitValue : currentRule.limitValue,
    oldSeverity: currentRule.severity,
    newSeverity: updates.severity !== undefined ? updates.severity : currentRule.severity,
    changeSummary: reason || 'Updated rule parameters'
  };

  const updatedRule: CompetitionRule = {
    ...currentRule,
    ...updates,
    version: nextVersion,
    updatedAt: now,
    history: [historyEntry, ...(currentRule.history || [])]
  };

  const updatedRules = [...existingRules];
  updatedRules[ruleIdx] = updatedRule;

  const auditEntry: AuditLog = {
    id: uuidv4(),
    timestamp: now,
    userId: user.uid,
    userName: user.displayName || 'Host',
    action: 'UPDATED_RULE',
    details: `Updated rule ${currentRule.name}: v${currentRule.version} -> v${nextVersion}. ${reason ? `Reason: ${reason}` : ''}`
  };

  await updateDoc(arenaRef, cleanUndefined({
    rules: updatedRules,
    rulesVersion: (arena.rulesVersion || 1) + 1,
    auditTrail: [auditEntry, ...(arena.auditTrail || [])].slice(0, 100),
    updatedAt: now
  }));

  dispatchCompetitionEvent({
    eventId: `rule_upd_${competitionId}_${ruleId}_v${nextVersion}`,
    arena,
    actorUid: user.uid,
    actorName: user.displayName || 'Host',
    type: 'RULES_UPDATED',
    title: 'Competition Rule Updated',
    message: `${user.displayName || 'Host'} updated rule "${updatedRule.name}" to v${nextVersion}.`,
    link: `/competitions/${competitionId}/rules`
  }).catch(() => {});

  return updatedRule;
}

export async function toggleCompetitionRule(
  competitionId: string,
  ruleId: string,
  isActive: boolean,
  user: { uid: string; displayName?: string | null }
) {
  const arenaRef = doc(db, 'arenas', competitionId);
  const snap = await getDoc(arenaRef);
  if (!snap.exists()) throw new Error('Competition not found');
  const arena = snap.data() as Arena;

  if (arena.ownerId !== user.uid) {
    throw new Error('Only the competition creator can toggle rules.');
  }

  const existingRules = arena.rules || [];
  const ruleIdx = existingRules.findIndex((r) => r.id === ruleId);
  if (ruleIdx === -1) throw new Error('Rule not found');

  const currentRule = existingRules[ruleIdx];
  const now = Date.now();

  const updatedRule: CompetitionRule = {
    ...currentRule,
    isActive,
    updatedAt: now
  };

  const updatedRules = [...existingRules];
  updatedRules[ruleIdx] = updatedRule;

  const auditEntry: AuditLog = {
    id: uuidv4(),
    timestamp: now,
    userId: user.uid,
    userName: user.displayName || 'Host',
    action: isActive ? 'ENABLED_RULE' : 'DISABLED_RULE',
    details: `${isActive ? 'Enabled' : 'Disabled'} rule "${currentRule.name}"`
  };

  await updateDoc(arenaRef, cleanUndefined({
    rules: updatedRules,
    auditTrail: [auditEntry, ...(arena.auditTrail || [])].slice(0, 100),
    updatedAt: now
  }));

  dispatchCompetitionEvent({
    eventId: `rule_toggle_${competitionId}_${ruleId}_${now}`,
    arena,
    actorUid: user.uid,
    actorName: user.displayName || 'Host',
    type: 'RULES_UPDATED',
    title: isActive ? 'Competition Rule Enabled' : 'Competition Rule Disabled',
    message: `${user.displayName || 'Host'} ${isActive ? 'enabled' : 'disabled'} rule "${currentRule.name}".`,
    link: `/competitions/${competitionId}/rules`
  }).catch(() => {});
}

export async function deleteCompetitionRule(
  competitionId: string,
  ruleId: string,
  user: { uid: string; displayName?: string | null }
) {
  const arenaRef = doc(db, 'arenas', competitionId);
  const snap = await getDoc(arenaRef);
  if (!snap.exists()) throw new Error('Competition not found');
  const arena = snap.data() as Arena;

  if (arena.ownerId !== user.uid) {
    throw new Error('Only the competition creator can delete rules.');
  }

  const ruleToDelete = (arena.rules || []).find((r) => r.id === ruleId);
  const updatedRules = (arena.rules || []).filter((r) => r.id !== ruleId);
  const now = Date.now();

  const auditEntry: AuditLog = {
    id: uuidv4(),
    timestamp: now,
    userId: user.uid,
    userName: user.displayName || 'Host',
    action: 'DELETED_RULE',
    details: `Removed rule "${ruleToDelete?.name || ruleId}"`
  };

  await updateDoc(arenaRef, cleanUndefined({
    rules: updatedRules,
    auditTrail: [auditEntry, ...(arena.auditTrail || [])].slice(0, 100),
    updatedAt: now
  }));

  dispatchCompetitionEvent({
    eventId: `rule_del_${competitionId}_${ruleId}_${now}`,
    arena,
    actorUid: user.uid,
    actorName: user.displayName || 'Host',
    type: 'RULES_UPDATED',
    title: 'Competition Rule Removed',
    message: `${user.displayName || 'Host'} removed rule "${ruleToDelete?.name || 'Rule'}".`,
    link: `/competitions/${competitionId}/rules`
  }).catch(() => {});
}

export async function initializeDefaultCompetitionRules(
  competitionId: string,
  user: { uid: string; displayName?: string | null }
): Promise<CompetitionRule[]> {
  const arenaRef = doc(db, 'arenas', competitionId);
  const snap = await getDoc(arenaRef);
  if (!snap.exists()) throw new Error('Competition not found');
  const arena = snap.data() as Arena;

  if (arena.rules && arena.rules.length > 0) {
    return arena.rules;
  }

  const defaultRules = generateDefaultCompetitionRules(competitionId, user.uid);
  const now = Date.now();

  const auditEntry: AuditLog = {
    id: uuidv4(),
    timestamp: now,
    userId: user.uid,
    userName: user.displayName || 'Host',
    action: 'INITIALIZED_RULES',
    details: `Initialized standard competition rules and governance framework.`
  };

  await updateDoc(arenaRef, cleanUndefined({
    rules: defaultRules,
    rulesVersion: 1,
    rulesSnapshot: defaultRules,
    auditTrail: [auditEntry, ...(arena.auditTrail || [])].slice(0, 100),
    updatedAt: now
  }));

  return defaultRules;
}

export async function overrideParticipantDisqualification(
  competitionId: string,
  targetUserId: string,
  reason: string,
  reviewer: { uid: string; displayName?: string | null }
) {
  const arenaRef = doc(db, 'arenas', competitionId);
  const snap = await getDoc(arenaRef);
  if (!snap.exists()) throw new Error('Competition not found');
  const arena = snap.data() as Arena;

  const member = arena.members[targetUserId];
  if (!member) throw new Error('Participant not found');

  const isTradeRiskError =
    member.disqualifiedRuleName === 'Maximum Risk Per Trade' ||
    member.disqualificationReason?.includes('Maximum Risk Per Trade');

  if (arena.ownerId !== reviewer.uid && !isTradeRiskError) {
    throw new Error('Only the competition creator can override disqualifications.');
  }

  const now = Date.now();
  const auditEntry: AuditLog = {
    id: uuidv4(),
    timestamp: now,
    userId: reviewer.uid,
    userName: reviewer.displayName || 'Host',
    action: 'ADMIN_OVERRIDE_DISQUALIFICATION',
    details: `Reinstated participant ${member.displayName || targetUserId} from disqualification. Reason: ${reason || 'Approved review'}`
  };

  await updateDoc(arenaRef, cleanUndefined({
    [`members.${targetUserId}.isDisqualified`]: false,
    [`members.${targetUserId}.complianceStatus`]: 'ACTIVE',
    [`members.${targetUserId}.disqualificationReason`]: undefined,
    auditTrail: [auditEntry, ...(arena.auditTrail || [])].slice(0, 100),
    updatedAt: now
  }));

  dispatchCompetitionEvent({
    eventId: `reinstate_${competitionId}_${targetUserId}_${now}`,
    arena,
    actorUid: reviewer.uid,
    actorName: reviewer.displayName || 'Host',
    type: 'PARTICIPANT_REINSTATED',
    title: 'Participant Reinstated',
    message: `${member.displayName || 'Participant'} was reinstated by the host.`,
    link: `/competitions/${competitionId}/rules`,
    affectedUid: targetUserId,
    notifyAffectedEvenIfOptedOut: true
  }).catch(() => {});
}

export interface UpdateCapitalRulesParams {
  startingCapital: number;
  currency?: string;
  profitTargetPercent?: number;
  profitTargetAmount?: number;
  profitTargetMode?: 'percent' | 'fixed';
  maxDrawdownPercent?: number;
  maxDrawdownAmount?: number;
  maxDrawdownMode?: 'percent' | 'fixed';
  dailyDrawdownEnabled?: boolean;
  dailyDrawdownPercent?: number;
  dailyDrawdownAmount?: number;
  dailyDrawdownMode?: 'percent' | 'fixed';
  minProfitTargetPercent?: number;
  minProfitTargetAmount?: number;
  minProfitTargetMode?: 'percent' | 'fixed';
  minTradingDaysEnabled?: boolean;
  minTradingDays?: number;
  winningCriteria?: 'Profit Target' | 'Highest Return at Competition End' | 'Profit Target + Risk Compliance';
  tieBreakRule?: TieBreakRule;
}

export async function updateCompetitionCapitalRules(
  competitionId: string,
  hostId: string,
  params: UpdateCapitalRulesParams,
  hostProfile?: { displayName?: string }
): Promise<void> {
  const arenaRef = doc(db, 'arenas', competitionId);
  const snap = await getDoc(arenaRef);
  if (!snap.exists()) {
    throw new Error('Competition not found.');
  }
  const arena = snap.data() as Arena;
  if (arena.ownerId !== hostId) {
    throw new Error('Unauthorized: Only the competition host can modify capital & percentage rules.');
  }

  const now = Date.now();
  const hasEnded = arena.status === 'completed' || arena.status === 'closed' || arena.state === 'ENDED';
  if (hasEnded) {
    throw new Error('Competition has already ended. Capital & winning criteria rules are permanently locked.');
  }

  const hasStarted = arena.status === 'active' && now >= (arena.startDate || 0);
  if (hasStarted && !arena.allowRuleChangesDuringCompetition) {
    throw new Error('Capital & eligibility rules are locked once the competition has started.');
  }

  const startingCapital = Number(params.startingCapital);
  if (!Number.isFinite(startingCapital) || startingCapital <= 0) {
    throw new Error('Starting capital must be greater than 0.');
  }

  const currency = params.currency || arena.currency || 'USD';
  const baseCap = hasStarted
    ? (arena.originalStartingCapital || arena.startingCapital || startingCapital)
    : startingCapital;

  const profitTargetMode = params.profitTargetMode || 'percent';
  const resolvedPtPct =
    profitTargetMode === 'fixed' && params.profitTargetAmount !== undefined
      ? calculatePercentageFromAmount(baseCap, params.profitTargetAmount, currency)
      : Number(params.profitTargetPercent ?? arena.profitTargetPercent ?? 5);
  if (!Number.isFinite(resolvedPtPct) || resolvedPtPct < 0) {
    throw new Error('Profit target must be 0 or greater.');
  }
  const resolvedPtAmt =
    profitTargetMode === 'fixed' && params.profitTargetAmount !== undefined
      ? params.profitTargetAmount
      : calculateCapitalPercentage(baseCap, resolvedPtPct, currency);

  const maxDrawdownMode = params.maxDrawdownMode || 'percent';
  const resolvedMdPct =
    maxDrawdownMode === 'fixed' && params.maxDrawdownAmount !== undefined
      ? calculatePercentageFromAmount(baseCap, params.maxDrawdownAmount, currency)
      : Number(params.maxDrawdownPercent ?? arena.maxDrawdownPercent ?? 5);
  if (!Number.isFinite(resolvedMdPct) || resolvedMdPct <= 0 || resolvedMdPct > 100) {
    throw new Error('Maximum drawdown must be greater than 0% and at most 100%.');
  }
  const resolvedMdAmt =
    maxDrawdownMode === 'fixed' && params.maxDrawdownAmount !== undefined
      ? params.maxDrawdownAmount
      : calculateCapitalPercentage(baseCap, resolvedMdPct, currency);

  const ddEnabled = params.dailyDrawdownEnabled !== undefined ? params.dailyDrawdownEnabled : true;
  const dailyDrawdownMode = params.dailyDrawdownMode || 'percent';
  let resolvedDdPct: number | undefined;
  let resolvedDdAmt: number | undefined;
  if (ddEnabled) {
    resolvedDdPct =
      dailyDrawdownMode === 'fixed' && params.dailyDrawdownAmount !== undefined
        ? calculatePercentageFromAmount(baseCap, params.dailyDrawdownAmount, currency)
        : Number(params.dailyDrawdownPercent ?? arena.dailyDrawdownPercent ?? 2);
    if (!Number.isFinite(resolvedDdPct) || resolvedDdPct < 0 || resolvedDdPct > resolvedMdPct) {
      throw new Error('Daily drawdown limit cannot exceed maximum total drawdown.');
    }
    resolvedDdAmt =
      dailyDrawdownMode === 'fixed' && params.dailyDrawdownAmount !== undefined
        ? params.dailyDrawdownAmount
        : calculateCapitalPercentage(baseCap, resolvedDdPct, currency);
  }

  const hasMinTarget =
    params.minProfitTargetPercent !== undefined && Number(params.minProfitTargetPercent) > 0;
  const resolvedMinPtPct = hasMinTarget ? Number(params.minProfitTargetPercent) : undefined;
  const resolvedMinPtAmt =
    hasMinTarget && resolvedMinPtPct !== undefined
      ? (params.minProfitTargetMode === 'fixed' && params.minProfitTargetAmount !== undefined
          ? params.minProfitTargetAmount
          : calculateCapitalPercentage(baseCap, resolvedMinPtPct, currency))
      : undefined;

  const nextMinDaysEnabled =
    params.minTradingDaysEnabled !== undefined
      ? Boolean(params.minTradingDaysEnabled)
      : Boolean(arena.minTradingDaysEnabled);
  const nextMinDaysCount = nextMinDaysEnabled
    ? Math.floor(Number(params.minTradingDays ?? arena.minTradingDays ?? 1))
    : undefined;
  const minDaysError = validateMinimumTradingDaysConfig(
    nextMinDaysEnabled,
    nextMinDaysCount || 0,
    arena.durationDays || 14
  );
  if (minDaysError) {
    throw new Error(minDaysError);
  }

  let syncedRules = syncCapitalRulesToRuleArray(
    arena.rules || [],
    competitionId,
    hostId,
    {
      startingCapital: baseCap,
      currency,
      profitTargetAmount: resolvedPtAmt,
      profitTargetPercent: resolvedPtPct,
      maxDrawdownAmount: resolvedMdAmt,
      maxDrawdownPercent: resolvedMdPct,
      dailyDrawdownEnabled: ddEnabled,
      dailyDrawdownAmount: resolvedDdAmt,
      dailyDrawdownPercent: resolvedDdPct
    }
  );
  syncedRules = syncMinTradingDaysRuleToArray(
    syncedRules,
    competitionId,
    hostId,
    nextMinDaysEnabled,
    nextMinDaysCount
  );

  const nextWinningCriteria = params.winningCriteria || arena.winningCriteria || 'Profit Target';
  const nextTieBreakRule = params.tieBreakRule || arena.tieBreakRule || 'HIGHEST_WIN_RATE';
  const nextRulesVersion = (arena.rulesVersion || 1) + 1;

  const auditEntry: AuditLog = {
    id: uuidv4(),
    timestamp: now,
    userId: hostId,
    userName: hostProfile?.displayName || 'Host',
    action: 'UPDATED_CAPITAL_RULES',
    details: `Updated Capital & Winning Rules (v${nextRulesVersion}): Capital ${currency} ${baseCap}, Target ${resolvedPtPct}% (${currency} ${resolvedPtAmt}), Max DD ${resolvedMdPct}% (${currency} ${resolvedMdAmt}), Daily DD ${ddEnabled ? `${resolvedDdPct}% (${currency} ${resolvedDdAmt})` : 'Disabled'}, Min Trading Days: ${nextMinDaysEnabled ? `${nextMinDaysCount}d` : 'Disabled'}, Criteria: ${nextWinningCriteria}, Tie-Break: ${nextTieBreakRule}`
  };

  const basePayload = cleanUndefined({
    startingCapital: baseCap,
    startingBalance: baseCap,
    originalStartingCapital: arena.originalStartingCapital || baseCap,
    currency,
    profitTargetPercent: resolvedPtPct,
    profitTargetAmount: resolvedPtAmt,
    profitTargetMode,
    maxDrawdownPercent: resolvedMdPct,
    maxDrawdownAmount: resolvedMdAmt,
    maxDrawdownMode,
    dailyDrawdownEnabled: ddEnabled,
    minTradingDaysEnabled: nextMinDaysEnabled,
    winningCriteria: nextWinningCriteria,
    tieBreakRule: nextTieBreakRule,
    rules: syncedRules,
    rulesVersion: nextRulesVersion,
    legacyCapitalWarning: false,
    auditTrail: [auditEntry, ...(arena.auditTrail || [])].slice(0, 100),
    updatedAt: now
  });

  const updatePayload: Record<string, any> = {
    ...basePayload,
    minTradingDays: nextMinDaysEnabled && nextMinDaysCount !== undefined ? nextMinDaysCount : deleteField(),
    dailyDrawdownPercent: ddEnabled && resolvedDdPct !== undefined ? resolvedDdPct : deleteField(),
    dailyDrawdownAmount: ddEnabled && resolvedDdAmt !== undefined ? resolvedDdAmt : deleteField(),
    dailyDrawdownMode: ddEnabled ? dailyDrawdownMode : deleteField(),
    minProfitTargetPercent:
      hasMinTarget && resolvedMinPtPct !== undefined ? resolvedMinPtPct : deleteField(),
    minProfitTargetAmount:
      hasMinTarget && resolvedMinPtAmt !== undefined ? resolvedMinPtAmt : deleteField(),
    minProfitTargetMode:
      hasMinTarget ? (params.minProfitTargetMode || 'percent') : deleteField()
  };

  await updateDoc(arenaRef, updatePayload);

  const minDaysChanged =
    nextMinDaysEnabled !== Boolean(arena.minTradingDaysEnabled) ||
    nextMinDaysCount !== arena.minTradingDays;
  const criteriaChanged = nextWinningCriteria !== arena.winningCriteria;

  dispatchCompetitionEvent({
    eventId: `rules_upd_${competitionId}_v${nextRulesVersion}`,
    arena,
    actorUid: hostId,
    actorName: hostProfile?.displayName || 'Host',
    type: minDaysChanged
      ? 'MIN_TRADING_DAYS_UPDATED'
      : criteriaChanged
      ? 'WINNING_CRITERIA_UPDATED'
      : 'RULES_UPDATED',
    title: minDaysChanged
      ? 'Minimum Trading Days Rule Updated'
      : criteriaChanged
      ? 'Winning Criteria Updated'
      : 'Competition Rules Updated',
    message: `${hostProfile?.displayName || 'Host'} updated competition rules (v${nextRulesVersion})${nextMinDaysEnabled ? ` — Minimum ${nextMinDaysCount} trading day${nextMinDaysCount === 1 ? '' : 's'} required.` : '.'}`,
    link: `/competitions/${competitionId}/rules`
  }).catch(() => {});
}

export async function deleteExecutedCompetitionTrade(
  competitionId: string,
  tradeId: string
) {
  const currentUser = auth.currentUser;
  const token = typeof window !== 'undefined' && currentUser ? await currentUser.getIdToken() : null;

  try {
    const response = await fetch(
      `/api/competitions/${encodeURIComponent(competitionId)}/trades/${encodeURIComponent(tradeId)}`,
      {
        method: 'DELETE',
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        credentials: 'include',
      }
    );

    const contentType = response.headers.get('content-type') || '';
    const isJson = contentType.includes('application/json');
    const result = isJson ? await response.json().catch(() => null) : null;

    if (response.ok) {
      return result || { success: true };
    }

    // Starter-tier or headless client fallback ONLY when Admin SDK is unavailable or route is not mounted
    if (
      (response.status === 503 && result?.code === 'ADMIN_SDK_UNAVAILABLE') ||
      (!isJson && response.status >= 404)
    ) {
      if (!currentUser?.uid) {
        throw new Error('Authentication required to delete competition trade.');
      }
      await deleteCompetitionTrade(
        competitionId,
        tradeId,
        currentUser.uid,
        currentUser.displayName || 'Trader'
      );
      return { success: true, fallback: 'client_sdk' };
    }

    throw new Error(
      result?.message || result?.error || 'Unable to delete competition trade'
    );
  } catch (err: any) {
    // Network unreachable fallback (e.g. static SPA hosting without Express server)
    if (err instanceof TypeError && currentUser?.uid) {
      await deleteCompetitionTrade(
        competitionId,
        tradeId,
        currentUser.uid,
        currentUser.displayName || 'Trader'
      );
      return { success: true, fallback: 'client_sdk' };
    }
    throw err;
  }
}

export interface DailyDrawdownSnapshotSyncInput {
  snapshotId: string;
  competitionId: string;
  participantUid: string;
  dateKey: string;
  timeZone: string;
  todayStartingBalance: number;
  todayStartingEquity: number;
  dailyDrawdownEnabled: boolean;
  dailyDrawdownLimit: number;
  dailyFloor: number;
  currentBalance: number;
  currentEquity: number;
  realizedPnlToday: number;
  unrealizedPnlToday: number;
  todayNetPnl: number;
  dailyDrawdownUsed: number;
  dailyDrawdownRemaining: number;
  maxIntradayDrawdownToday: number;
  breachedToday: boolean;
}

/**
 * Idempotently create or update today's Daily Drawdown Snapshot in Firestore.
 * Uses runTransaction so startingBalance, startingEquity, dailyFloor, dateKey,
 * competitionId, participantUid, and createdAt remain immutable once initialized for the day.
 */
export async function syncDailyDrawdownSnapshot(
  arena: Arena,
  participantUid: string,
  ddState: DailyDrawdownSnapshotSyncInput
): Promise<void> {
  if (!arena?.id || !participantUid || !ddState?.dateKey) return;
  if (!auth.currentUser || auth.currentUser.uid !== participantUid) return;
  if (!arena.members?.[participantUid] && arena.ownerId !== participantUid) return;

  const snapshotId = ddState.snapshotId.slice(0, 128);
  const snapRef = doc(db, 'arenas', arena.id, 'daily_drawdown_snapshots', snapshotId);

  try {
    await runTransaction(db, async (tx) => {
      const existing = await tx.get(snapRef);
      if (!existing.exists()) {
        tx.set(snapRef, {
          snapshotId,
          competitionId: arena.id,
          participantUid,
          dateKey: ddState.dateKey,
          timeZone: ddState.timeZone,
          startingBalance: ddState.todayStartingBalance,
          startingEquity: ddState.todayStartingEquity,
          dailyDrawdownEnabled: ddState.dailyDrawdownEnabled,
          dailyDrawdownLimit: ddState.dailyDrawdownLimit,
          dailyFloor: ddState.dailyFloor,
          currentBalance: ddState.currentBalance,
          currentEquity: ddState.currentEquity,
          realizedPnlToday: ddState.realizedPnlToday,
          unrealizedPnlToday: ddState.unrealizedPnlToday,
          todayNetPnl: ddState.todayNetPnl,
          dailyDrawdownUsed: ddState.dailyDrawdownUsed,
          dailyDrawdownRemaining: ddState.dailyDrawdownRemaining,
          maxIntradayDrawdownToday: ddState.maxIntradayDrawdownToday,
          breachedToday: ddState.breachedToday,
          breachedAt: ddState.breachedToday ? Date.now() : null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return;
      }

      const prev = existing.data() || {};
      const prevBreached = Boolean(prev.breachedToday);
      const nextBreached = prevBreached || ddState.breachedToday;
      const nextMaxIntraday = Math.max(
        Number(prev.maxIntradayDrawdownToday) || 0,
        ddState.maxIntradayDrawdownToday
      );

      // Skip redundant write if values already match
      if (
        prev.currentBalance === ddState.currentBalance &&
        prev.currentEquity === ddState.currentEquity &&
        prev.realizedPnlToday === ddState.realizedPnlToday &&
        prev.unrealizedPnlToday === ddState.unrealizedPnlToday &&
        prev.dailyDrawdownUsed === ddState.dailyDrawdownUsed &&
        prev.dailyDrawdownRemaining === ddState.dailyDrawdownRemaining &&
        prevBreached === nextBreached &&
        Number(prev.maxIntradayDrawdownToday) === nextMaxIntraday
      ) {
        return;
      }

      tx.update(snapRef, {
        currentBalance: ddState.currentBalance,
        currentEquity: ddState.currentEquity,
        realizedPnlToday: ddState.realizedPnlToday,
        unrealizedPnlToday: ddState.unrealizedPnlToday,
        todayNetPnl: ddState.todayNetPnl,
        dailyDrawdownUsed: ddState.dailyDrawdownUsed,
        dailyDrawdownRemaining: ddState.dailyDrawdownRemaining,
        maxIntradayDrawdownToday: nextMaxIntraday,
        breachedToday: nextBreached,
        breachedAt: prev.breachedAt ?? (nextBreached ? Date.now() : null),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    // Non-fatal client sync (rules or network failure should not break analytics rendering)
    console.debug('Daily drawdown snapshot sync skipped:', err);
  }
}

/**
 * Non-destructively reconcile a participant's cached `member.stats` and trading days
 * from strictly their own eligible closed competition trades without touching any trade docs.
 */
export async function reconcileParticipantStatsIfNeeded(
  arena: Arena,
  participantUid: string,
  allCompetitionTrades: CompetitionTrade[]
): Promise<boolean> {
  if (!arena?.id || !participantUid) return false;
  if (!auth.currentUser || (auth.currentUser.uid !== participantUid && arena.ownerId !== auth.currentUser.uid)) {
    return false;
  }

  const member = arena.members?.[participantUid];
  if (!member || member.status !== 'accepted') return false;

  const participantTrades = (allCompetitionTrades || []).filter((t) => {
    if (!t || t.userId !== participantUid) return false;
    const tradeCompId = (t as any).competitionId || t.arenaId;
    return !tradeCompId || tradeCompId === arena.id;
  });

  const baseCap =
    arena.originalStartingCapital || arena.startingCapital || arena.startingBalance || 5000;
  const freshStats = calculateParticipantStats(participantTrades, baseCap, arena.minTrades ?? 3);
  const progress = calculateParticipantTradingDays(participantTrades, arena, participantUid);
  const elig = evaluateParticipantEligibility(arena, { ...member, stats: freshStats }, participantTrades);

  const prevStats = member.stats;
  const statsDrifted =
    !prevStats ||
    Math.abs((prevStats.netPnl ?? 0) - freshStats.netPnl) > 0.01 ||
    (prevStats.tradeCount ?? 0) !== freshStats.tradeCount ||
    (prevStats.winCount ?? 0) !== freshStats.winCount ||
    (prevStats.lossCount ?? 0) !== freshStats.lossCount ||
    Math.abs((prevStats.maxDrawdown ?? 0) - freshStats.maxDrawdown) > 0.01 ||
    (member.completedTradingDays ?? -1) !== progress.completedTradingDays ||
    member.eligibilityStatus !== elig.eligibilityStatus;

  if (!statsDrifted) return false;

  try {
    const arenaRef = doc(db, 'arenas', arena.id);
    await updateDoc(arenaRef, {
      [`members.${participantUid}.stats`]: freshStats,
      [`members.${participantUid}.completedTradingDays`]: progress.completedTradingDays,
      [`members.${participantUid}.qualifyingTradingDates`]: progress.qualifyingTradingDates,
      [`members.${participantUid}.tradingDaysStatus`]: progress.status,
      [`members.${participantUid}.eligibilityStatus`]: elig.eligibilityStatus,
      updatedAt: Date.now(),
    });
    return true;
  } catch (err) {
    console.debug('Participant stats reconciliation skipped:', err);
    return false;
  }
}

/**
 * Reconciles drifted participant aggregate stats (`members.*.stats`, `completedTradingDays`,
 * `eligibilityStatus`) across accepted competition members against live eligible `shared_trades`
 * without modifying or deleting any trade documents.
 */
export async function reconcileCompetitionAggregatesIfNeeded(
  arena: Arena,
  allCompetitionTrades: CompetitionTrade[],
  currentUid?: string
): Promise<boolean> {
  if (!arena?.id || !currentUid || !auth.currentUser || auth.currentUser.uid !== currentUid) {
    return false;
  }
  const isHost = arena.ownerId === currentUid;
  const isMember = Boolean(arena.members?.[currentUid]?.status === 'accepted');
  if (!isHost && !isMember) return false;

  const baseCap =
    arena.originalStartingCapital || arena.startingCapital || arena.startingBalance || 5000;
  const minTrades = arena.minTrades ?? 3;
  const now = Date.now();
  const targetMembers = Object.values(arena.members || {}).filter(
    (m) => m && m.status === 'accepted' && (isHost || m.userId === currentUid)
  );
  if (targetMembers.length === 0) return false;

  const updates: Record<string, any> = {};
  const reconciledNames: string[] = [];

  for (const member of targetMembers) {
    const participantTrades = (allCompetitionTrades || []).filter((t) => {
      if (!t || t.userId !== member.userId) return false;
      const anyT = t as any;
      if (anyT.isDeleted === true || (anyT.deletedAt !== undefined && anyT.deletedAt !== null && anyT.deletedAt !== false)) {
        return false;
      }
      const tradeCompId = anyT.competitionId || t.arenaId;
      return !tradeCompId || tradeCompId === arena.id;
    });

    const freshStats = calculateParticipantStats(participantTrades, baseCap, minTrades);
    const progress = calculateParticipantTradingDays(participantTrades, arena, member.userId, now);
    const elig = evaluateParticipantEligibility(arena, { ...member, stats: freshStats }, participantTrades, now);
    const prevStats = member.stats;

    const drifted =
      !prevStats ||
      Math.abs((prevStats.netPnl ?? 0) - freshStats.netPnl) > 0.01 ||
      (prevStats.tradeCount ?? 0) !== freshStats.tradeCount ||
      (prevStats.winCount ?? 0) !== freshStats.winCount ||
      (prevStats.lossCount ?? 0) !== freshStats.lossCount ||
      Math.abs((prevStats.totalR ?? 0) - freshStats.totalR) > 0.01 ||
      Math.abs((prevStats.maxDrawdown ?? 0) - freshStats.maxDrawdown) > 0.01 ||
      (member.completedTradingDays ?? -1) !== progress.completedTradingDays ||
      member.eligibilityStatus !== elig.eligibilityStatus;

    if (drifted) {
      updates[`members.${member.userId}.stats`] = freshStats;
      updates[`members.${member.userId}.completedTradingDays`] = progress.completedTradingDays;
      updates[`members.${member.userId}.qualifyingTradingDates`] = progress.qualifyingTradingDates;
      updates[`members.${member.userId}.tradingDaysStatus`] = progress.status;
      updates[`members.${member.userId}.eligibilityStatus`] = elig.eligibilityStatus;
      reconciledNames.push(member.displayName || member.userId);
    }
  }

  if (Object.keys(updates).length === 0) {
    return false;
  }

  try {
    const actorName = arena.members?.[currentUid]?.displayName || auth.currentUser.displayName || 'Participant';
    const auditEntry: AuditLog = {
      id: uuidv4(),
      timestamp: now,
      userId: currentUid,
      userName: actorName,
      action: 'RECONCILED_COMPETITION_STATS',
      details: `Reconciled live competition aggregates from eligible trades for: ${reconciledNames.join(', ')}.`,
    };
    const arenaRef = doc(db, 'arenas', arena.id);
    await updateDoc(arenaRef, cleanUndefined({
      ...updates,
      auditTrail: [auditEntry, ...(arena.auditTrail || [])].slice(0, 100),
      updatedAt: now,
    }));
    return true;
  } catch (err) {
    console.debug('Competition aggregates reconciliation skipped:', err);
    return false;
  }
}




