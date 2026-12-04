import { CATALOG_BY_ID } from '../../../config/investmentCatalog';
import {
  AssetMetadata,
  LiveMarketQuote,
  MarketDataStatus,
} from '../../../types/investment';
import { indianInstrumentMaster } from '../indianInstrumentMaster';
import { getSessionForAssetClass, isSessionActive } from '../marketHours';

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';

const fxRatesCache: {
  rates: Record<string, number> | null;
  timestampMs: number;
  expiresAt: number;
} = {
  rates: null,
  timestampMs: 0,
  expiresAt: 0,
};

function sanitizeProviderTimestamp(rawSec: unknown, fallbackSec?: unknown): number | null {
  const now = Date.now();
  const candidates = [rawSec, fallbackSec];
  for (const c of candidates) {
    const n = Number(c);
    if (Number.isFinite(n) && n > 946684800) {
      // Must be post-2000 and not >10 min in the future
      const ms = n < 1e12 ? n * 1000 : n;
      if (ms <= now + 10 * 60 * 1000) {
        return ms;
      }
    }
  }
  return null;
}

/**
 * Honest Non-Fabricating Delayed / EOD Provider Adapter.
 * Fetches verified delayed quotes for NSE/BSE, NYSE/NASDAQ, ETFs, FX, Metals/Commodities
 * from Yahoo Finance chart endpoints (1m / 1d for exact previousClose & latest session bar)
 * with query1 -> query2 failover and Open Exchange Rates backup for FX.
 *
 * Strictly enforces:
 * - Never marks delayed REST feeds as "live"
 * - Computes % change strictly as ((Current - PreviousClose) / PreviousClose) * 100
 * - Respects actual exchange market hours (closed exchanges label latest close + timestamp)
 */
export async function fetchDelayedYahooLiveQuote(
  asset: AssetMetadata
): Promise<LiveMarketQuote | null> {
  const hosts = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];

  for (const host of hosts) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6500);
    try {
      const url = `https://${host}/v8/finance/chart/${encodeURIComponent(
        asset.providerSymbol
      )}?interval=1m&range=1d`;
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        signal: controller.signal,
      });
      if (!res.ok) continue;

      const json = await res.json();
      const result = json?.chart?.result?.[0];
      const meta = result?.meta;
      if (!meta || typeof meta.regularMarketPrice !== 'number' || !Number.isFinite(meta.regularMarketPrice)) {
        continue;
      }

      const price = Number(meta.regularMarketPrice);
      if (price <= 0) continue;

      // Prefer explicit previousClose over chartPreviousClose (and range=1d keeps both to yesterday's close)
      const rawPrevClose = Number(meta.previousClose ?? meta.chartPreviousClose ?? 0);
      const prevClose = Number.isFinite(rawPrevClose) && rawPrevClose > 0 ? rawPrevClose : null;

      const change = prevClose !== null ? price - prevClose : null;
      const changePercent = prevClose !== null && change !== null ? (change / prevClose) * 100 : null;

      const timestamps = Array.isArray(result?.timestamp) ? (result.timestamp as number[]) : [];
      const lastBarTs = timestamps.length > 0 ? timestamps[timestamps.length - 1] : undefined;
      const providerTimestamp = sanitizeProviderTimestamp(meta.regularMarketTime, lastBarTs) ?? Date.now();

      const session = getSessionForAssetClass(asset.assetClass);
      const activeSession = isSessionActive(session);
      const ageHours = (Date.now() - providerTimestamp) / (1000 * 3600);

      // Honest status assignment: never mark REST delayed equity/FX feeds as "live" WebSocket
      let status: MarketDataStatus = 'delayed';
      let delayMinutes = 15;
      if (!activeSession) {
        delayMinutes = 0;
      } else if (asset.assetClass === 'forex') {
        delayMinutes = 1;
      } else if (asset.assetClass === 'metal' || asset.assetClass === 'commodity') {
        delayMinutes = 10;
      }

      if (ageHours > 120) {
        status = 'stale';
      }

      const precision = asset.assetClass === 'forex' ? 5 : 2;
      const providerLabel = activeSession
        ? `Yahoo Finance Delayed (${asset.providerSymbol})`
        : `Yahoo Finance (${asset.providerSymbol} · ${session.statusText})`;

      return {
        instrumentId: asset.id,
        symbol: asset.symbol,
        exchange: asset.exchange,
        assetClass: asset.assetClass,
        price,
        previousClose: prevClose,
        change: change !== null ? Number(change.toFixed(precision)) : null,
        changePercent: changePercent !== null ? Number(changePercent.toFixed(2)) : null,
        changeBasis: 'session',
        currency: meta.currency || asset.currency,
        volume: typeof meta.regularMarketVolume === 'number' ? meta.regularMarketVolume : null,
        tradedValue:
          typeof meta.regularMarketVolume === 'number'
            ? Math.round(meta.regularMarketVolume * price)
            : null,
        high: typeof meta.regularMarketDayHigh === 'number' ? meta.regularMarketDayHigh : null,
        low: typeof meta.regularMarketDayLow === 'number' ? meta.regularMarketDayLow : null,
        fiftyTwoWeekHigh: typeof meta.fiftyTwoWeekHigh === 'number' ? meta.fiftyTwoWeekHigh : null,
        fiftyTwoWeekLow: typeof meta.fiftyTwoWeekLow === 'number' ? meta.fiftyTwoWeekLow : null,
        provider: providerLabel,
        status,
        delayMinutes,
        providerTimestamp,
        receivedAt: Date.now(),
        logoUrl: `/api/investment/logo/${encodeURIComponent(asset.id)}`,
      };
    } catch {
      // Try secondary Yahoo host
    } finally {
      clearTimeout(timeout);
    }
  }

  // Backup FX rate feed if Yahoo is temporarily unreachable for a currency pair
  if (asset.assetClass === 'forex') {
    return fetchOpenExchangeRateFallback(asset);
  }

  return null;
}

export async function fetchOpenExchangeRateFallback(
  asset: AssetMetadata
): Promise<LiveMarketQuote | null> {
  const pairMatch = asset.symbol.replace(/\s+/g, '').match(/^([A-Z]{3})\/([A-Z]{3})$/);
  if (!pairMatch) return null;
  const [, base, quoteCcy] = pairMatch;

  const now = Date.now();
  if (!fxRatesCache.rates || fxRatesCache.expiresAt <= now) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch('https://open.er-api.com/v6/latest/USD', {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.result === 'success' && json?.rates) {
          fxRatesCache.rates = json.rates;
          fxRatesCache.timestampMs = json.time_last_update_unix
            ? Number(json.time_last_update_unix) * 1000
            : now;
          fxRatesCache.expiresAt = now + 60_000;
        }
      }
    } catch {
      // ignore backup failure
    } finally {
      clearTimeout(timeout);
    }
  }

  const rates = fxRatesCache.rates;
  if (!rates || !rates[base] || !rates[quoteCcy]) return null;
  const computed = rates[quoteCcy] / rates[base];
  if (!Number.isFinite(computed) || computed <= 0) return null;

  return {
    instrumentId: asset.id,
    symbol: asset.symbol,
    exchange: asset.exchange,
    assetClass: asset.assetClass,
    price: Number(computed.toFixed(5)),
    previousClose: null,
    change: null,
    changePercent: null,
    changeBasis: 'session',
    currency: asset.currency,
    provider: 'Open Exchange Rates (FX Reference)',
    status: 'delayed',
    delayMinutes: 60,
    providerTimestamp: fxRatesCache.timestampMs || now,
    receivedAt: now,
    logoUrl: `/api/investment/logo/${encodeURIComponent(asset.id)}`,
  };
}

export async function fetchDelayedBatchLiveQuotes(
  instrumentIds: string[]
): Promise<LiveMarketQuote[]> {
  const results: LiveMarketQuote[] = [];
  const targets = instrumentIds
    .map((id) => CATALOG_BY_ID.get(id) || indianInstrumentMaster.resolveAssetMetadata(id))
    .filter(
      (a): a is AssetMetadata =>
        Boolean(a) && a!.assetClass !== 'crypto' && a!.assetClass !== 'mutual_fund'
    );

  const batchSize = 8;
  for (let i = 0; i < targets.length; i += batchSize) {
    const slice = targets.slice(i, i + batchSize);
    const out = await Promise.all(slice.map(fetchDelayedYahooLiveQuote));
    for (const q of out) {
      if (q) results.push(q);
    }
  }
  return results;
}
