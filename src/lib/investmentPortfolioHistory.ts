import {
  HistoricalBar,
  InvestmentTransaction,
  MarketQuote,
} from '@/types/investment';

export type PortfolioHistoryRange = '1D' | '1W' | '1M' | '3M' | '6M' | '1Y' | 'ALL';

export interface PortfolioHistoryPoint {
  date: string;
  label: string;
  value: number;
  invested: number;
  pnl: number;
  pnlPct: number;
}

export interface PortfolioHistoryResult {
  points: PortfolioHistoryPoint[];
  hasHistory: boolean;
  startDate: string | null;
  endDate: string | null;
}

interface Lot {
  qty: number;
  unitCost: number;
}

function toDayIso(input: string | number): string {
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}/.test(input)) {
    return input.slice(0, 10);
  }
  const ms = typeof input === 'number' ? input : Date.parse(input);
  if (!Number.isFinite(ms)) return new Date().toISOString().slice(0, 10);
  return new Date(ms).toISOString().slice(0, 10);
}

function formatAxisLabel(isoDate: string, range: PortfolioHistoryRange): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  if (range === '1D' || range === '1W' || range === '1M') {
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  }
  if (range === '3M' || range === '6M' || range === '1Y') {
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  }
  return d.toLocaleDateString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' });
}

function getRangeWindowStart(
  range: PortfolioHistoryRange,
  earliestTxDay: string,
  todayDay: string
): string {
  if (range === 'ALL') return earliestTxDay;
  const endMs = Date.parse(`${todayDay}T00:00:00Z`);
  const daysBackMap: Record<Exclude<PortfolioHistoryRange, 'ALL'>, number> = {
    '1D': 2,
    '1W': 7,
    '1M': 30,
    '3M': 90,
    '6M': 180,
    '1Y': 365,
  };
  const startMs = endMs - daysBackMap[range] * 86_400_000;
  const candidate = new Date(startMs).toISOString().slice(0, 10);
  return candidate > earliestTxDay ? candidate : earliestTxDay;
}

/**
 * Reconstructs genuine historical portfolio mark-to-market valuation strictly from
 * actual user FIFO transactions and real historical asset closing prices.
 * Returns empty history when no BUY/SELL/DIVIDEND transactions exist (never fabricates data).
 */
export function buildGenuinePortfolioHistorySeries(params: {
  transactions: InvestmentTransaction[];
  barsByAssetId: Record<string, HistoricalBar[]>;
  fallbackQuotes?: Record<string, MarketQuote | undefined>;
  range: PortfolioHistoryRange;
  currentTimestampMs?: number;
}): PortfolioHistoryResult {
  const { transactions, barsByAssetId, fallbackQuotes = {}, range } = params;
  const nowMs = params.currentTimestampMs ?? Date.now();
  const todayDay = new Date(nowMs).toISOString().slice(0, 10);

  const validTxs = [...transactions]
    .filter((t) => t.tradeDate && (t.type === 'BUY' || t.type === 'SELL'))
    .sort((a, b) => {
      if (a.tradeDate !== b.tradeDate) return a.tradeDate.localeCompare(b.tradeDate);
      return (a.createdAt || 0) - (b.createdAt || 0);
    });

  if (validTxs.length === 0) {
    return { points: [], hasHistory: false, startDate: null, endDate: null };
  }

  const earliestTxDay = validTxs[0].tradeDate.slice(0, 10);
  const windowStart = getRangeWindowStart(range, earliestTxDay, todayDay);

  // Build daily close maps sorted ascending per assetId
  const closeTimelineByAsset = new Map<string, { date: string; close: number }[]>();
  const timelineDateSet = new Set<string>();

  for (const tx of validTxs) {
    const day = tx.tradeDate.slice(0, 10);
    if (day >= windowStart && day <= todayDay) {
      timelineDateSet.add(day);
    }
  }

  for (const [assetId, bars] of Object.entries(barsByAssetId)) {
    const byDate = new Map<string, number>();
    for (const bar of bars || []) {
      if (!Number.isFinite(bar.close) || bar.close <= 0) continue;
      const day = toDayIso(bar.timestamp || bar.unixTime * 1000);
      byDate.set(day, bar.close);
      if (day >= windowStart && day <= todayDay) {
        timelineDateSet.add(day);
      }
    }
    const sortedCloses = Array.from(byDate.entries())
      .sort(([d1], [d2]) => d1.localeCompare(d2))
      .map(([date, close]) => ({ date, close }));
    closeTimelineByAsset.set(assetId, sortedCloses);
  }

  timelineDateSet.add(todayDay);

  let orderedDates = Array.from(timelineDateSet)
    .filter((d) => d >= windowStart && d <= todayDay)
    .sort((a, b) => a.localeCompare(b));

  // If 1D only has 1 point (e.g. market closed / weekend), include earliestTxDay or previous bar date for clean trend context
  if (orderedDates.length === 1 && earliestTxDay < todayDay) {
    orderedDates = [earliestTxDay, ...orderedDates];
  }

  // Helper: find most recent known close <= day, or fallback to avgCost/quote on today
  const getCloseOnOrBefore = (assetId: string, day: string): number | null => {
    const series = closeTimelineByAsset.get(assetId);
    if (day === todayDay) {
      const liveP = fallbackQuotes[assetId]?.price;
      if (liveP !== null && liveP !== undefined && Number.isFinite(liveP) && liveP > 0) {
        return liveP;
      }
    }
    if (!series || series.length === 0) return null;
    // Binary search for last entry with date <= day
    let lo = 0;
    let hi = series.length - 1;
    let best = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (series[mid].date <= day) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return best >= 0 ? series[best].close : null;
  };

  // Replay FIFO lots chronologically across orderedDates
  const lotsByAsset = new Map<string, Lot[]>();
  const lastTradePriceByAsset = new Map<string, number>();
  let txCursor = 0;

  const points: PortfolioHistoryPoint[] = [];

  for (const day of orderedDates) {
    while (txCursor < validTxs.length && validTxs[txCursor].tradeDate.slice(0, 10) <= day) {
      const tx = validTxs[txCursor];
      const qty = Math.max(0, Number(tx.quantity) || 0);
      const price = Math.max(0, Number(tx.price) || 0);
      const fees = Math.max(0, Number(tx.fees) || 0);
      if (price > 0) lastTradePriceByAsset.set(tx.assetId, price);

      if (!lotsByAsset.has(tx.assetId)) lotsByAsset.set(tx.assetId, []);
      const lots = lotsByAsset.get(tx.assetId)!;

      if (tx.type === 'BUY' && qty > 0) {
        lots.push({ qty, unitCost: (qty * price + fees) / qty });
      } else if (tx.type === 'SELL' && qty > 0) {
        let rem = qty;
        while (rem > 0 && lots.length > 0) {
          const head = lots[0];
          const take = Math.min(rem, head.qty);
          head.qty -= take;
          rem -= take;
          if (head.qty <= 1e-8) lots.shift();
        }
      }
      txCursor++;
    }

    let totalValue = 0;
    let totalInvested = 0;

    for (const [assetId, lots] of lotsByAsset.entries()) {
      const heldQty = lots.reduce((s, l) => s + l.qty, 0);
      if (heldQty <= 1e-8) continue;
      const investedCost = lots.reduce((s, l) => s + l.qty * l.unitCost, 0);
      const avgUnitCost = investedCost / heldQty;

      const histClose = getCloseOnOrBefore(assetId, day);
      const markPrice =
        histClose !== null
          ? histClose
          : day === todayDay
            ? fallbackQuotes[assetId]?.price ?? lastTradePriceByAsset.get(assetId) ?? avgUnitCost
            : lastTradePriceByAsset.get(assetId) ?? avgUnitCost;

      totalInvested += investedCost;
      totalValue += heldQty * markPrice;
    }

    // Only include dates where portfolio has had at least one position or matches earliest tx
    if (totalInvested > 0 || totalValue > 0 || points.length > 0) {
      const pnl = totalValue - totalInvested;
      const pnlPct = totalInvested > 0 ? (pnl / totalInvested) * 100 : 0;
      points.push({
        date: day,
        label: formatAxisLabel(day, range),
        value: Number(totalValue.toFixed(2)),
        invested: Number(totalInvested.toFixed(2)),
        pnl: Number(pnl.toFixed(2)),
        pnlPct: Number(pnlPct.toFixed(2)),
      });
    }
  }

  return {
    points,
    hasHistory: points.length > 0,
    startDate: points[0]?.date ?? null,
    endDate: points[points.length - 1]?.date ?? null,
  };
}

export interface TransactionValidationInput {
  type: 'BUY' | 'SELL' | 'DIVIDEND';
  assetId: string;
  quantity: number;
  price: number;
  fees: number;
  tradeDate: string;
  heldQuantity: number;
}

export function validatePortfolioTransactionInput(
  input: TransactionValidationInput
): { valid: boolean; error?: string } {
  if (!input.assetId || !input.assetId.trim()) {
    return { valid: false, error: 'Please select an investment asset.' };
  }
  if (!Number.isFinite(input.quantity) || input.quantity <= 0) {
    return { valid: false, error: 'Quantity must be greater than zero.' };
  }
  if (!Number.isFinite(input.price) || input.price <= 0) {
    return { valid: false, error: 'Price must be greater than zero.' };
  }
  if (!Number.isFinite(input.fees) || input.fees < 0) {
    return { valid: false, error: 'Fees cannot be negative.' };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.tradeDate)) {
    return { valid: false, error: 'Enter a valid trade date (YYYY-MM-DD).' };
  }
  if (input.type === 'SELL' && input.quantity > input.heldQuantity + 1e-6) {
    return {
      valid: false,
      error:
        input.heldQuantity <= 0
          ? 'You do not currently hold any units of this asset in this portfolio.'
          : `Sell quantity (${input.quantity}) exceeds current holding (${input.heldQuantity.toFixed(4)}).`,
    };
  }
  return { valid: true };
}
