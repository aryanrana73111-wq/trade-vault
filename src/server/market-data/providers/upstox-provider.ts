import { CATALOG_BY_ID } from '../../../config/investmentCatalog';
import { AssetMetadata, LiveMarketQuote } from '../../../types/investment';
import { indianInstrumentMaster } from '../indianInstrumentMaster';
import { getIndiaMarketSession, isSessionActive } from '../marketHours';
import {
  MarketDataProviderAdapter,
  ProviderStatusEvent,
  ProviderStreamState,
} from '../types';

const INDEX_INSTRUMENT_KEYS: Record<string, string> = {
  'idx-nifty50': 'NSE_INDEX|Nifty 50',
  'idx-niftybank': 'NSE_INDEX|Nifty Bank',
  'idx-sensex': 'BSE_INDEX|SENSEX',
  'idx-niftyit': 'NSE_INDEX|Nifty IT',
  'idx-niftyfin': 'NSE_INDEX|Nifty Fin Service',
  'idx-niftymid': 'NSE_INDEX|NIFTY MIDCAP 100',
  'idx-niftysmall': 'NSE_INDEX|NIFTY SMLCAP 100',
  'idx-indiavix': 'NSE_INDEX|India VIX',
};

function resolveUpstoxKey(asset: AssetMetadata): string | null {
  if (INDEX_INSTRUMENT_KEYS[asset.id]) return INDEX_INSTRUMENT_KEYS[asset.id];
  if (asset.providerInstrumentKey) return asset.providerInstrumentKey;
  if (asset.isin) {
    const prefix = asset.exchange?.toUpperCase() === 'BSE' ? 'BSE_EQ' : 'NSE_EQ';
    return `${prefix}|${asset.isin}`;
  }
  return null;
}

/**
 * Upstox Developer API v2 Adapter (Indian NSE/BSE Entitled Live Feed).
 * Credentials live strictly in server environment (UPSTOX_ACCESS_TOKEN).
 * When authenticated & market is open/pre-open, polls entitled Upstox v2 quotes
 * in batches for subscribed Indian equities/indices and emits real-time quotes.
 * Never fabricates live NSE/BSE prices when unauthenticated or outside market hours.
 */
export class UpstoxMarketProvider implements MarketDataProviderAdapter {
  readonly id = 'upstox';
  readonly name = 'Upstox Developer API v2 (NSE/BSE)';

  private subscribedIds = new Set<string>();
  private quoteListeners = new Set<(q: LiveMarketQuote) => void>();
  private statusListeners = new Set<(s: ProviderStatusEvent) => void>();
  private state: ProviderStreamState = 'auth_required';
  private detail = 'UPSTOX_ACCESS_TOKEN not configured on server (using delayed exchange quotes)';
  private lastTickAt: number | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private pollingInFlight = false;

  async connect(): Promise<void> {
    const token = process.env.UPSTOX_ACCESS_TOKEN;
    if (!token) {
      this.stopPolling();
      this.emitStatus(
        'auth_required',
        'Authentication Required: Set UPSTOX_ACCESS_TOKEN on server with valid NSE/BSE display license'
      );
      return;
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6000);
      const res = await fetch('https://api.upstox.com/v2/user/profile', {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (res.ok) {
        this.emitStatus('connected', 'Authenticated with Upstox v2 (entitled NSE/BSE feed active)');
        this.startPolling();
      } else if (res.status === 401 || res.status === 403) {
        this.stopPolling();
        this.emitStatus('auth_required', `Upstox session expired or invalid (HTTP ${res.status})`);
      } else {
        this.emitStatus('disconnected', `Upstox profile check returned HTTP ${res.status}`);
      }
    } catch (err: any) {
      this.emitStatus('disconnected', `Upstox connection check error: ${err?.message || 'unreachable'}`);
    }
  }

  subscribe(instrumentIds: string[]): void {
    let added = false;
    for (const id of instrumentIds) {
      const asset = CATALOG_BY_ID.get(id) || indianInstrumentMaster.resolveAssetMetadata(id);
      if (asset && (asset.assetClass === 'indian_equity' || asset.assetClass === 'indian_index')) {
        if (!this.subscribedIds.has(id)) {
          this.subscribedIds.add(id);
          added = true;
        }
      }
    }
    if (added && this.state === 'connected') {
      void this.pollSubscribedQuotes();
    }
  }

  unsubscribe(instrumentIds: string[]): void {
    instrumentIds.forEach((id) => this.subscribedIds.delete(id));
  }

  disconnect(): void {
    this.stopPolling();
    this.emitStatus('disconnected', 'Disconnected');
  }

  onQuote(handler: (quote: LiveMarketQuote) => void): () => void {
    this.quoteListeners.add(handler);
    return () => this.quoteListeners.delete(handler);
  }

  onStatus(handler: (status: ProviderStatusEvent) => void): () => void {
    this.statusListeners.add(handler);
    return () => this.statusListeners.delete(handler);
  }

  getStatus(): ProviderStatusEvent {
    return {
      providerId: this.id,
      providerName: this.name,
      state: this.state,
      detail: this.detail,
      lastTickAt: this.lastTickAt,
      activeSubscriptions: this.subscribedIds.size,
      updatedAt: Date.now(),
    };
  }

  private startPolling(): void {
    if (this.pollTimer) return;
    this.pollTimer = setInterval(() => {
      void this.pollSubscribedQuotes();
    }, 3000);
    void this.pollSubscribedQuotes();
  }

  private stopPolling(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private async pollSubscribedQuotes(): Promise<void> {
    if (this.pollingInFlight || this.state !== 'connected' || this.subscribedIds.size === 0) return;
    const token = process.env.UPSTOX_ACCESS_TOKEN;
    if (!token) return;

    const session = getIndiaMarketSession();
    if (!isSessionActive(session)) return;

    this.pollingInFlight = true;
    try {
      const keyToAsset = new Map<string, AssetMetadata>();
      for (const id of this.subscribedIds) {
        const asset = CATALOG_BY_ID.get(id) || indianInstrumentMaster.resolveAssetMetadata(id);
        if (!asset) continue;
        const key = resolveUpstoxKey(asset);
        if (key) keyToAsset.set(key, asset);
      }

      const allKeys = Array.from(keyToAsset.keys());
      for (let i = 0; i < allKeys.length; i += 40) {
        const chunk = allKeys.slice(i, i + 40);
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);
        try {
          const url = `https://api.upstox.com/v2/market-quote/quotes?instrument_key=${encodeURIComponent(chunk.join(','))}`;
          const res = await fetch(url, {
            headers: {
              Authorization: `Bearer ${token}`,
              Accept: 'application/json',
            },
            signal: controller.signal,
          });
          if (res.status === 401 || res.status === 403) {
            this.stopPolling();
            this.emitStatus('auth_required', `Upstox authorization failed (HTTP ${res.status})`);
            return;
          }
          if (!res.ok) continue;

          const json = await res.json();
          const dataMap = json?.data || {};
          const now = Date.now();

          for (const key of chunk) {
            // Upstox response keys replace '|' with ':' in response JSON map
            const respKey = key.replace('|', ':');
            const item = dataMap[respKey] || dataMap[key];
            const asset = keyToAsset.get(key);
            if (!item || !asset) continue;

            const price = Number(item.last_price);
            if (!Number.isFinite(price) || price <= 0) continue;

            const netChange = Number(item.net_change);
            const ohlcClose = Number(item.ohlc?.close);
            const prevClose =
              Number.isFinite(ohlcClose) && ohlcClose > 0
                ? ohlcClose
                : Number.isFinite(netChange)
                  ? price - netChange
                  : null;
            const change =
              prevClose !== null && prevClose > 0
                ? price - prevClose
                : Number.isFinite(netChange)
                  ? netChange
                  : null;
            const changePercent =
              prevClose !== null && prevClose > 0 && change !== null
                ? (change / prevClose) * 100
                : null;
            const providerTs = item.last_trade_time ? Number(item.last_trade_time) : now;

            this.lastTickAt = now;
            const quote: LiveMarketQuote = {
              instrumentId: asset.id,
              symbol: asset.symbol,
              exchange: asset.exchange,
              assetClass: asset.assetClass,
              price,
              previousClose: prevClose,
              change: change !== null ? Number(change.toFixed(2)) : null,
              changePercent: changePercent !== null ? Number(changePercent.toFixed(2)) : null,
              changeBasis: 'session',
              currency: asset.currency || 'INR',
              volume: typeof item.volume === 'number' ? item.volume : null,
              high: typeof item.ohlc?.high === 'number' ? item.ohlc.high : null,
              low: typeof item.ohlc?.low === 'number' ? item.ohlc.low : null,
              provider: 'Upstox Developer API v2 (NSE/BSE)',
              status: 'live',
              delayMinutes: 0,
              providerTimestamp: Number.isFinite(providerTs) && providerTs > 0 ? providerTs : now,
              receivedAt: now,
              logoUrl: `/api/investment/logo/${encodeURIComponent(asset.id)}`,
            };

            for (const l of this.quoteListeners) l(quote);
          }
        } finally {
          clearTimeout(timeout);
        }
      }
    } catch {
      // transient network failure handled next cycle
    } finally {
      this.pollingInFlight = false;
    }
  }

  private emitStatus(state: ProviderStreamState, detail: string): void {
    this.state = state;
    this.detail = detail;
    const s = this.getStatus();
    for (const l of this.statusListeners) l(s);
  }
}
