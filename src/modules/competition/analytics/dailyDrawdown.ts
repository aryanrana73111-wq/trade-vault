import type { Arena } from '@/types';
import { resolveCompetitionTimezone } from '@/lib/minimumTradingDays';
import type { CompetitionAnalyticsTrade } from './types';

export interface DailyDrawdownSnapshotRecord {
  snapshotId: string;
  competitionId: string;
  participantUid: string;
  dateKey: string;
  timeZone: string;
  startingCapital: number;
  startingBalance: number;
  startingEquity: number;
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
  dailyDrawdownUsedPct: number;
  maxIntradayDrawdownToday: number;
  breachedToday: boolean;
  hasHistoricalDailyBreach: boolean;
  breachedAt: number | null;
  nextResetAtMs: number;
}

export interface DailyDrawdownState {
  snapshotId: string;
  competitionId: string;
  participantUid: string;
  dateKey: string;
  timeZone: string;
  startingCapital: number;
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
  dailyDrawdownUsedPct: number;
  maxIntradayDrawdownToday: number;
  breachedToday: boolean;
  hasHistoricalDailyBreach: boolean;
  nextResetAtMs: number;
}

function roundMoney(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

/**
 * Format a UTC millisecond timestamp into YYYY-MM-DD in the given IANA competition timezone.
 */
export function getCompetitionDateKey(timestampMs: number, timeZone: string = 'UTC'): string {
  const tz = resolveCompetitionTimezone(timeZone);
  const date = new Date(timestampMs);
  if (Number.isNaN(date.getTime())) return '';

  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);

    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;

    if (year && month && day) return `${year}-${month}-${day}`;
  } catch {
    // Fallback below
  }
  return date.toISOString().slice(0, 10);
}

function getZonedWallClockAsUtcMs(timestampMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(new Date(timestampMs));

  const getNum = (type: string) => Number(parts.find((p) => p.type === type)?.value || 0);
  const year = getNum('year');
  const month = getNum('month');
  const day = getNum('day');
  const rawHour = getNum('hour');
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = getNum('minute');
  const second = getNum('second');

  return Date.UTC(year, month - 1, day, hour, minute, second, 0);
}

/**
 * Compute the exact UTC millisecond timestamp of the next 00:00:00 reset in `timeZone`,
 * accurately handling DST spring-forward and fall-back transitions.
 */
export function getCompetitionNextResetTimestampMs(
  nowMs: number,
  timeZone: string = 'UTC'
): number {
  const tz = resolveCompetitionTimezone(timeZone);
  const todayKey = getCompetitionDateKey(nowMs, tz);
  const [y, m, d] = todayKey.split('-').map(Number);
  if (!y || !m || !d) return nowMs + 86_400_000;

  const targetWallUtcMs = Date.UTC(y, m - 1, d + 1, 0, 0, 0, 0);
  let guess = targetWallUtcMs;

  // Iterative fixed-point refinement converges in 2-3 steps even across DST jumps
  for (let i = 0; i < 4; i++) {
    const wallAtGuess = getZonedWallClockAsUtcMs(guess, tz);
    const diff = targetWallUtcMs - wallAtGuess;
    if (diff === 0) break;
    guess += diff;
  }

  // Ensure strictly in the future and on the next competition day
  if (guess <= nowMs) {
    guess += 3_600_000;
  }
  return guess;
}

export function buildDailySnapshotId(
  competitionId: string,
  participantUid: string,
  dateKey: string
): string {
  const cleanComp = String(competitionId || 'comp').replace(/[^a-zA-Z0-9_-]/g, '_');
  const cleanUid = String(participantUid || 'all').replace(/[^a-zA-Z0-9_-]/g, '_');
  const cleanDate = String(dateKey || 'unknown').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${cleanComp}_${cleanUid}_${cleanDate}`.slice(0, 128);
}

export function computeDailyDrawdownState(params: {
  arena: Pick<
    Arena,
    | 'id'
    | 'originalStartingCapital'
    | 'startingCapital'
    | 'startingBalance'
    | 'dailyDrawdownEnabled'
    | 'dailyDrawdownPercent'
    | 'dailyDrawdownAmount'
    | 'timezone'
  >;
  closedTrades: CompetitionAnalyticsTrade[];
  openTrades?: CompetitionAnalyticsTrade[];
  timeZone?: string;
  participantUid?: string;
  nowMs?: number;
  existingSnapshot?: Partial<DailyDrawdownSnapshotRecord> | null;
}): DailyDrawdownState {
  const {
    arena,
    closedTrades,
    openTrades = [],
    participantUid = '',
    nowMs = Date.now(),
    existingSnapshot,
  } = params;

  const tz = resolveCompetitionTimezone(params.timeZone || arena.timezone);
  const todayKey = getCompetitionDateKey(nowMs, tz);
  const nextResetAtMs = getCompetitionNextResetTimestampMs(nowMs, tz);
  const startingCapital =
    arena.originalStartingCapital || arena.startingCapital || arena.startingBalance || 5000;

  const dailyDrawdownEnabled = arena.dailyDrawdownEnabled !== false;
  const dailyDdPercent = arena.dailyDrawdownPercent ?? 2;
  const dailyDrawdownLimit = dailyDrawdownEnabled
    ? arena.dailyDrawdownAmount !== undefined && arena.dailyDrawdownAmount > 0
      ? arena.dailyDrawdownAmount
      : (startingCapital * dailyDdPercent) / 100
    : 0;

  // Attribute every closed trade strictly to the competition-timezone day of realization (closedAt ?? executedAt)
  const priorClosedTrades: CompetitionAnalyticsTrade[] = [];
  const todayClosedTrades: CompetitionAnalyticsTrade[] = [];
  const dailyRealizedMap: Record<string, CompetitionAnalyticsTrade[]> = {};

  const sortedClosed = [...closedTrades]
    .filter((t) => t.status === 'closed' && t.realizedNetPnl !== null && Number.isFinite(t.realizedNetPnl))
    .sort((a, b) => (a.closedAt ?? a.executedAt ?? 0) - (b.closedAt ?? b.executedAt ?? 0));

  for (const t of sortedClosed) {
    const realizationTs = t.closedAt ?? t.executedAt;
    if (realizationTs === null || !Number.isFinite(realizationTs)) continue;
    const tradeDayKey = getCompetitionDateKey(realizationTs, tz);
    if (!tradeDayKey) continue;

    if (!dailyRealizedMap[tradeDayKey]) dailyRealizedMap[tradeDayKey] = [];
    dailyRealizedMap[tradeDayKey].push(t);

    if (tradeDayKey < todayKey) {
      priorClosedTrades.push(t);
    } else if (tradeDayKey === todayKey) {
      todayClosedTrades.push(t);
    }
  }

  // Historical daily drawdown breach tracking (for compliance/audit, NEVER leaks into today's remaining buffer)
  let hasHistoricalDailyBreach = false;
  if (dailyDrawdownEnabled && dailyDrawdownLimit > 0) {
    for (const [dayKey, dayTrades] of Object.entries(dailyRealizedMap)) {
      if (dayKey >= todayKey) continue;
      let running = 0;
      let minRunning = 0;
      for (const dt of dayTrades) {
        running += dt.realizedNetPnl ?? 0;
        if (running < minRunning) minRunning = running;
      }
      if (minRunning < 0 && Math.abs(minRunning) > dailyDrawdownLimit + 1e-6) {
        hasHistoricalDailyBreach = true;
        break;
      }
    }
  }

  const priorRealizedPnl = priorClosedTrades.reduce(
    (sum, t) => sum + (t.realizedNetPnl ?? 0),
    0
  );
  const computedTodayStartingBalance = roundMoney(startingCapital + priorRealizedPnl);

  // If a day-start snapshot exists for today and matches prior ledger balance, preserve high-water startingEquity
  const snapshotMatchesToday =
    existingSnapshot &&
    existingSnapshot.dateKey === todayKey &&
    typeof existingSnapshot.startingBalance === 'number' &&
    Math.abs(existingSnapshot.startingBalance - computedTodayStartingBalance) < 0.01;

  const todayStartingBalance = computedTodayStartingBalance;
  const todayStartingEquity = snapshotMatchesToday
    ? roundMoney(Math.max(computedTodayStartingBalance, existingSnapshot!.startingEquity ?? computedTodayStartingBalance))
    : computedTodayStartingBalance;
  const todayStartingBase = Math.max(todayStartingBalance, todayStartingEquity);

  const realizedPnlToday = roundMoney(
    todayClosedTrades.reduce((sum, t) => sum + (t.realizedNetPnl ?? 0), 0)
  );
  const unrealizedPnlToday = roundMoney(
    openTrades.reduce(
      (sum, t) => sum + (t.unrealizedPnl !== null && Number.isFinite(t.unrealizedPnl) ? t.unrealizedPnl : 0),
      0
    )
  );

  const todayNetPnl = roundMoney(realizedPnlToday + unrealizedPnlToday);
  const currentBalance = roundMoney(todayStartingBalance + realizedPnlToday);
  const currentEquity = roundMoney(currentBalance + unrealizedPnlToday);

  // Track worst intraday excursion strictly within today (never includes prior days!)
  let runningTodayPnl = 0;
  let minIntradayTodayPnl = 0;
  for (const t of todayClosedTrades) {
    runningTodayPnl += t.realizedNetPnl ?? 0;
    if (runningTodayPnl < minIntradayTodayPnl) {
      minIntradayTodayPnl = runningTodayPnl;
    }
  }
  if (todayNetPnl < minIntradayTodayPnl) {
    minIntradayTodayPnl = todayNetPnl;
  }

  const maxIntradayDrawdownToday = roundMoney(
    minIntradayTodayPnl < 0 ? Math.abs(minIntradayTodayPnl) : 0
  );
  const dailyDrawdownUsed = roundMoney(todayNetPnl < 0 ? Math.abs(todayNetPnl) : 0);
  const dailyFloor = roundMoney(todayStartingBase - dailyDrawdownLimit);
  const dailyDrawdownRemaining = dailyDrawdownEnabled
    ? roundMoney(dailyDrawdownLimit - dailyDrawdownUsed)
    : 0;

  const dailyDrawdownUsedPct =
    dailyDrawdownEnabled && dailyDrawdownLimit > 0
      ? Math.min(100, Math.max(0, (dailyDrawdownUsed / dailyDrawdownLimit) * 100))
      : 0;

  const breachedToday =
    dailyDrawdownEnabled &&
    dailyDrawdownLimit > 0 &&
    (dailyDrawdownUsed > dailyDrawdownLimit + 1e-6 ||
      maxIntradayDrawdownToday > dailyDrawdownLimit + 1e-6 ||
      currentEquity < dailyFloor - 1e-6);

  return {
    snapshotId: buildDailySnapshotId(arena.id, participantUid || 'all', todayKey),
    competitionId: arena.id,
    participantUid: participantUid || 'all',
    dateKey: todayKey,
    timeZone: tz,
    startingCapital: roundMoney(startingCapital),
    todayStartingBalance,
    todayStartingEquity,
    dailyDrawdownEnabled,
    dailyDrawdownLimit: roundMoney(dailyDrawdownLimit),
    dailyFloor,
    currentBalance,
    currentEquity,
    realizedPnlToday,
    unrealizedPnlToday,
    todayNetPnl,
    dailyDrawdownUsed,
    dailyDrawdownRemaining,
    dailyDrawdownUsedPct,
    maxIntradayDrawdownToday,
    breachedToday,
    hasHistoricalDailyBreach,
    nextResetAtMs,
  };
}
