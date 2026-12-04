import type { CompetitionTrade } from '@/types';
import { resolveCompetitionTimezone } from '@/lib/minimumTradingDays';
import type { AnalyticsTradeStatus, CompetitionAnalyticsTrade } from './types';

function toFiniteOrNull(val: unknown): number | null {
  if (val === undefined || val === null || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

export function isSoftDeletedCompetitionTrade(raw: any): boolean {
  if (!raw || typeof raw !== 'object') return true;
  if (raw.isDeleted === true) return true;
  if (raw.deletedAt !== undefined && raw.deletedAt !== null && raw.deletedAt !== false) {
    return true;
  }
  const statusStr = String(raw.status || '').trim().toLowerCase();
  const resultStr = String(raw.result || '').trim().toUpperCase();
  return statusStr === 'deleted' || resultStr === 'DELETED';
}

export function getReportingDateKey(timestampMs: number, timeZone: string = 'UTC'): string {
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

/**
 * Derive weekday (0 = Sun .. 6 = Sat) strictly from a YYYY-MM-DD reporting date key
 * so browser-local timezone offsets never shift a trade into the wrong day.
 */
export function getWeekdayFromDateKey(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return 0;
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay();
}

export function getMonthKeyFromDateKey(dateKey: string): string {
  return dateKey.slice(0, 7); // YYYY-MM
}

export function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(new Date(Date.UTC(y, m - 1, 15, 12, 0, 0)));
}

/**
 * Compute Monday-start ISO-like week bucket YYYY-MM-DD (Monday date) from a YYYY-MM-DD key.
 */
export function getWeekStartKeyFromDateKey(dateKey: string): {
  weekStartKey: string;
  weekEndKey: string;
  label: string;
} {
  const [y, m, d] = dateKey.split('-').map(Number);
  const utcNoon = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const dow = utcNoon.getUTCDay(); // 0=Sun..6=Sat
  const offsetToMon = dow === 0 ? -6 : 1 - dow;
  const mon = new Date(utcNoon.getTime() + offsetToMon * 86_400_000);
  const sun = new Date(mon.getTime() + 6 * 86_400_000);

  const fmt = (dt: Date) => dt.toISOString().slice(0, 10);
  const shortFmt = (dt: Date) =>
    new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }).format(dt);
  const yearStr = sun.getUTCFullYear();

  return {
    weekStartKey: fmt(mon),
    weekEndKey: fmt(sun),
    label: `${shortFmt(mon)} – ${shortFmt(sun)}, ${yearStr}`,
  };
}

export function normalizeSessionName(rawSession?: string | null): 'London' | 'New York' | 'Asia' | 'Outside' {
  const s = (rawSession || '').trim().toLowerCase();
  if (!s) return 'Outside';
  if (s.includes('london') || s === 'eu' || s === 'europe') return 'London';
  if (s.includes('new york') || s === 'ny' || s === 'us' || s === 'america') return 'New York';
  if (s.includes('asia') || s === 'tokyo' || s === 'sydney' || s === 'pacific') return 'Asia';
  return 'Outside';
}

function resolveAnalyticsStatus(raw: any): AnalyticsTradeStatus {
  if (isSoftDeletedCompetitionTrade(raw)) return 'cancelled';

  const statusStr = String(raw?.status || '').trim().toLowerCase();
  const resultStr = String(raw?.result || '').trim().toUpperCase();

  if (statusStr === 'draft' || resultStr === 'DRAFT') return 'draft';
  if (statusStr === 'rejected' || resultStr === 'REJECTED') return 'rejected';
  if (
    statusStr === 'cancelled' ||
    statusStr === 'canceled' ||
    statusStr === 'invalidated' ||
    statusStr === 'disputed' ||
    statusStr === 'needs review' ||
    resultStr === 'CANCELLED' ||
    resultStr === 'CANCELED' ||
    resultStr === 'INVALIDATED' ||
    resultStr === 'DISPUTED'
  ) {
    return 'cancelled';
  }
  if (statusStr === 'open' || resultStr === 'PENDING') return 'open';
  return 'closed';
}

function resolveAuthoritativeNetPnl(
  raw: Record<string, any>,
  costs: {
    commission: number | null;
    swap: number | null;
    fees: number | null;
    brokerage: number | null;
    fundingFees: number | null;
    otherFees: number | null;
  }
): number | null {
  // Priority 1: Explicit realizedNetPnl (already net)
  const explicitNet = toFiniteOrNull(raw.realizedNetPnl);
  if (explicitNet !== null) return explicitNet;

  // Priority 2: Authoritative `pnl` field (in TradeVault / MT5 mapper, `pnl` is already net; do NOT double-deduct fees)
  const directPnl = toFiniteOrNull(raw.pnl);
  if (directPnl !== null) return directPnl;

  // Priority 3: grossPnl fallback when neither realizedNetPnl nor pnl is recorded
  const grossPnl = toFiniteOrNull(raw.grossPnl);
  if (grossPnl !== null) {
    const netCosts =
      (costs.commission ?? 0) +
      (costs.swap ?? 0) +
      (costs.fees ?? 0) +
      (costs.brokerage ?? 0) +
      (costs.fundingFees ?? 0) +
      (costs.otherFees ?? 0);
    // Costs stored as negative reduce gross when added; if positive fee magnitude was provided, deduct it
    const normalizedCostAdjustment =
      netCosts > 0 && (costs.fees !== null || costs.brokerage !== null || costs.otherFees !== null)
        ? -netCosts
        : netCosts;
    return grossPnl + normalizedCostAdjustment;
  }

  return null;
}

export function normalizeCompetitionTrade(
  raw: CompetitionTrade & Record<string, any>,
  competitionId: string,
  defaultCurrency: string = 'USD'
): CompetitionAnalyticsTrade | null {
  if (!raw || isSoftDeletedCompetitionTrade(raw)) return null;

  const tradeCompId = raw.competitionId || raw.arenaId;
  if (competitionId && tradeCompId && tradeCompId !== competitionId) {
    return null;
  }

  const participantUid = String(raw.participantUid || raw.userId || '').trim();
  if (!participantUid) {
    return null;
  }

  const executedAt =
    toFiniteOrNull(raw.openTimeUtc) ??
    toFiniteOrNull(raw.openTime) ??
    toFiniteOrNull(raw.executedAt) ??
    toFiniteOrNull(raw.date) ??
    toFiniteOrNull(raw.createdAt);

  const explicitCloseTs =
    toFiniteOrNull(raw.closeTimeUtc) ??
    toFiniteOrNull(raw.closeTime) ??
    toFiniteOrNull(raw.exitTime) ??
    toFiniteOrNull(raw.closedAt);

  const status = resolveAnalyticsStatus(raw);
  const closedAt = status === 'closed' ? explicitCloseTs ?? executedAt : explicitCloseTs;

  let durationSeconds: number | null = null;
  const explicitDuration = toFiniteOrNull(raw.durationSeconds) ?? toFiniteOrNull(raw.duration);
  if (explicitDuration !== null && explicitDuration > 0) {
    durationSeconds = explicitDuration;
  } else if (
    status === 'closed' &&
    executedAt !== null &&
    explicitCloseTs !== null &&
    explicitCloseTs >= executedAt &&
    explicitCloseTs !== executedAt
  ) {
    durationSeconds = Math.round((explicitCloseTs - executedAt) / 1000);
  }

  const commission =
    toFiniteOrNull(raw.commission) ?? toFiniteOrNull(raw.execution?.commission);
  const swap = toFiniteOrNull(raw.swap);
  const fees = toFiniteOrNull(raw.fees) ?? toFiniteOrNull(raw.execution?.fees);
  const brokerage = toFiniteOrNull(raw.brokerage);
  const fundingFees = toFiniteOrNull(raw.fundingFees);
  const otherFees = toFiniteOrNull(raw.otherFees);

  const pnlRaw =
    status === 'closed'
      ? resolveAuthoritativeNetPnl(raw, {
          commission,
          swap,
          fees,
          brokerage,
          fundingFees,
          otherFees,
        })
      : null;

  const unrealizedRaw =
    status === 'open'
      ? toFiniteOrNull(raw.unrealizedPnl) ??
        toFiniteOrNull(raw.floatingPnl) ??
        toFiniteOrNull(raw.openPnl)
      : null;

  const rRaw = toFiniteOrNull(raw.realizedR) ?? toFiniteOrNull(raw.rMultiple);

  const dirLower = String(raw.direction || 'buy').trim().toLowerCase();
  const direction: 'buy' | 'sell' = dirLower === 'sell' || dirLower === 'short' ? 'sell' : 'buy';

  const symbol = String(raw.symbol || raw.pair || raw.market || 'UNKNOWN').trim().toUpperCase();
  const currency = String(raw.accountCurrency || raw.currency || defaultCurrency || 'USD')
    .trim()
    .toUpperCase();

  return {
    id: String(raw.id || raw.originalTradeId || ''),
    competitionId: String(tradeCompId || competitionId),
    participantUid,
    participantName: String(raw.userDisplayName || raw.participantName || 'Trader'),
    symbol,
    direction,
    status,
    executedAt,
    closedAt,
    durationSeconds,
    realizedNetPnl: pnlRaw,
    unrealizedPnl: unrealizedRaw,
    realizedR: status === 'closed' ? rRaw : null,
    commission,
    swap,
    fees,
    brokerage,
    fundingFees,
    otherFees,
    session: raw.session ? String(raw.session) : null,
    initialRisk: toFiniteOrNull(raw.initialRisk) ?? toFiniteOrNull(raw.riskAmount) ?? toFiniteOrNull(raw.risk),
    entryPrice: toFiniteOrNull(raw.entryPrice) ?? toFiniteOrNull(raw.entry),
    exitPrice: toFiniteOrNull(raw.exitPrice) ?? toFiniteOrNull(raw.exit),
    positionSize: toFiniteOrNull(raw.lotSize) ?? toFiniteOrNull(raw.positionSize),
    positionUnit: raw.lotSize !== undefined && raw.lotSize !== null ? 'lots' : raw.positionUnit || null,
    currency,
    result: raw.result ? String(raw.result) : null,
    hasViolation: Boolean(raw.hasViolation),
  };
}

export function normalizeCompetitionTrades(
  rawTrades: (CompetitionTrade & Record<string, any>)[],
  competitionId: string,
  defaultCurrency: string = 'USD',
  participantUid?: string
): {
  validTrades: CompetitionAnalyticsTrade[];
  closedTrades: CompetitionAnalyticsTrade[];
  openTrades: CompetitionAnalyticsTrade[];
  currencies: string[];
  hasMixedCurrencies: boolean;
  dataIntegrity: {
    invalidClosedTradeCount: number;
    invalidClosedTradeIds: string[];
    excludedMissingOwnerCount: number;
  };
} {
  const seenKeys = new Set<string>();
  const validTrades: CompetitionAnalyticsTrade[] = [];
  const invalidClosedTradeIds: string[] = [];
  let excludedMissingOwnerCount = 0;

  for (const raw of rawTrades || []) {
    if (!raw || isSoftDeletedCompetitionTrade(raw)) continue;

    const rawOwner = String(raw.participantUid || raw.userId || '').trim();
    if (!rawOwner) {
      excludedMissingOwnerCount += 1;
      continue;
    }

    const norm = normalizeCompetitionTrade(raw, competitionId, defaultCurrency);
    if (!norm) continue;
    if (participantUid && norm.participantUid !== participantUid) continue;

    // Exclude drafts, cancelled, rejected, deleted/invalidated, or duplicate records
    if (norm.status === 'draft' || norm.status === 'cancelled' || norm.status === 'rejected') {
      continue;
    }

    // Never coerce missing/invalid realized P&L on a closed trade to 0 — flag & exclude cleanly
    if (norm.status === 'closed' && (norm.realizedNetPnl === null || !Number.isFinite(norm.realizedNetPnl))) {
      invalidClosedTradeIds.push(norm.id || `${norm.participantUid}_${norm.executedAt || 'unknown'}`);
      continue;
    }

    const dedupeKey = norm.id || `${norm.participantUid}_${norm.executedAt}_${norm.symbol}_${norm.realizedNetPnl}`;
    if (dedupeKey && seenKeys.has(dedupeKey)) continue;
    if (dedupeKey) seenKeys.add(dedupeKey);

    validTrades.push(norm);
  }

  const closedTrades = validTrades
    .filter((t) => t.status === 'closed' && t.realizedNetPnl !== null && Number.isFinite(t.realizedNetPnl))
    .sort((a, b) => (a.closedAt ?? a.executedAt ?? 0) - (b.closedAt ?? b.executedAt ?? 0));

  const openTrades = validTrades
    .filter((t) => t.status === 'open')
    .sort((a, b) => (b.executedAt ?? 0) - (a.executedAt ?? 0));

  const currencies = Array.from(new Set(closedTrades.map((t) => t.currency).filter(Boolean)));
  const hasMixedCurrencies = currencies.length > 1;

  return {
    validTrades,
    closedTrades,
    openTrades,
    currencies: currencies.length > 0 ? currencies : [defaultCurrency || 'USD'],
    hasMixedCurrencies,
    dataIntegrity: {
      invalidClosedTradeCount: invalidClosedTradeIds.length,
      invalidClosedTradeIds,
      excludedMissingOwnerCount,
    },
  };
}

/**
 * Strictly isolate a single participant's eligible competition trades.
 */
export function getParticipantCompetitionTrades(
  rawTrades: (CompetitionTrade & Record<string, any>)[],
  competitionId: string,
  participantUid: string,
  defaultCurrency: string = 'USD'
) {
  return normalizeCompetitionTrades(rawTrades, competitionId, defaultCurrency, participantUid);
}
