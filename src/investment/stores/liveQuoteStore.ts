import { CATALOG_BY_ID } from '@/config/investmentCatalog';
import {
  LiveMarketQuote,
  MarketQuote,
  MarketSessionInfo,
  StreamConnectionState,
} from '@/types/investment';

export type TickDirection = 'up' | 'down' | null;

export interface LiveQuoteEntry {
  quote: MarketQuote;
  previousPrice: number | null;
  tickDirection: TickDirection;
  tickSeq: number;
  lastTickAt: number;
}

export interface StreamMetaSnapshot {
  connectionState: StreamConnectionState;
  sessions: MarketSessionInfo[];
  lastMessageAt: number | null;
  lastSuccessfulUpdateAt: number | null;
  activeLiveCount: number;
  reconnectAttempts: number;
  isTabVisible: boolean;
}

const CLIENT_STALE_MS = 30_000;

/**
 * Pure helper to merge an incoming LiveMarketQuote into an existing LiveQuoteEntry
 * with strict validation, out-of-order rejection, duplicate rejection, and tick direction diffing.
 */
export function applyIncomingLiveTick(
  existing: LiveQuoteEntry | undefined,
  incoming: LiveMarketQuote
): LiveQuoteEntry | null {
  if (!Number.isFinite(incoming.price) || incoming.price <= 0) {
    return null;
  }

  const prevProviderTs = existing?.quote.providerTimestamp || 0;
  if (incoming.providerTimestamp < prevProviderTs) {
    return null; // Reject out-of-order older tick
  }

  const asset = CATALOG_BY_ID.get(incoming.instrumentId);
  const prevPrice = existing?.quote.price ?? null;
  const priceChanged = prevPrice !== null && incoming.price !== prevPrice;

  // Reject exact duplicate tick (same providerTimestamp & identical price & identical status)
  if (
    existing &&
    incoming.providerTimestamp === prevProviderTs &&
    incoming.price === prevPrice &&
    incoming.status === existing.quote.dataStatus
  ) {
    return null;
  }

  let tickDirection: TickDirection = null;
  let tickSeq = existing?.tickSeq || 0;
  if (priceChanged && prevPrice !== null) {
    tickDirection = incoming.price > prevPrice ? 'up' : 'down';
    tickSeq += 1;
  }

  const prevClose = incoming.previousClose ?? existing?.quote.previousClose ?? null;
  const computedChange =
    incoming.change ??
    (prevClose && prevClose > 0 ? Number((incoming.price - prevClose).toFixed(4)) : existing?.quote.change ?? null);
  const computedChangePct =
    incoming.changePercent ??
    (prevClose && prevClose > 0
      ? Number((((incoming.price - prevClose) / prevClose) * 100).toFixed(2))
      : existing?.quote.changePercent ?? null);

  const merged: MarketQuote = {
    id: incoming.instrumentId,
    symbol: incoming.symbol || asset?.symbol || existing?.quote.symbol || incoming.instrumentId,
    name: asset?.name || existing?.quote.name || incoming.symbol,
    assetClass: incoming.assetClass || asset?.assetClass || existing?.quote.assetClass || 'crypto',
    exchange: incoming.exchange || asset?.exchange || existing?.quote.exchange || '',
    sector: asset?.sector || existing?.quote.sector,
    marketCapTier: asset?.marketCapTier || existing?.quote.marketCapTier,
    price: incoming.price,
    previousClose: prevClose,
    currency: incoming.currency || asset?.currency || existing?.quote.currency || 'USD',
    change: computedChange,
    changePercent: computedChangePct,
    changeBasis: incoming.changeBasis || existing?.quote.changeBasis,
    high24h: incoming.high ?? existing?.quote.high24h ?? null,
    low24h: incoming.low ?? existing?.quote.low24h ?? null,
    fiftyTwoWeekHigh: incoming.fiftyTwoWeekHigh ?? existing?.quote.fiftyTwoWeekHigh ?? null,
    fiftyTwoWeekLow: incoming.fiftyTwoWeekLow ?? existing?.quote.fiftyTwoWeekLow ?? null,
    volume: incoming.volume ?? existing?.quote.volume ?? null,
    tradedValue: incoming.tradedValue ?? existing?.quote.tradedValue ?? null,
    bid: incoming.bid ?? existing?.quote.bid ?? null,
    ask: incoming.ask ?? existing?.quote.ask ?? null,
    marketCap: incoming.marketCap ?? existing?.quote.marketCap ?? null,
    circulatingSupply: incoming.circulatingSupply ?? existing?.quote.circulatingSupply ?? null,
    navDate: incoming.navDate ?? existing?.quote.navDate ?? null,
    provider: incoming.provider,
    dataStatus: incoming.status,
    delayMinutes: incoming.delayMinutes ?? 0,
    timestamp: new Date(incoming.providerTimestamp).toISOString(),
    providerTimestamp: incoming.providerTimestamp,
    receivedAt: incoming.receivedAt || Date.now(),
    logoUrl: incoming.logoUrl || existing?.quote.logoUrl || null,
    errorReason: incoming.errorReason,
  };

  return {
    quote: merged,
    previousPrice: prevPrice,
    tickDirection,
    tickSeq,
    lastTickAt: Date.now(),
  };
}

/**
 * Fine-Grained Singleton WebSocket Store for TradeVault Investment Center.
 * Each asset card subscribes ONLY to its own instrumentId listener, so high-frequency
 * BTC/ETH/DOGE/LTC ticks never trigger whole-page React re-renders.
 */
class LiveQuoteStore {
  private ws: WebSocket | null = null;
  private entries = new Map<string, LiveQuoteEntry>();
  private instrumentListeners = new Map<string, Set<() => void>>();
  private metaListeners = new Set<() => void>();
  private refCounts = new Map<string, number>();

  private connectionState: StreamConnectionState = 'disconnected';
  private sessions: MarketSessionInfo[] = [];
  private lastMessageAt: number | null = null;
  private lastSuccessfulUpdateAt: number | null = null;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private staleTimer: ReturnType<typeof setInterval> | null = null;
  private throttledMetaTimer: ReturnType<typeof setTimeout> | null = null;
  private isTabVisible = typeof document !== 'undefined' ? document.visibilityState !== 'hidden' : true;

  private cachedMeta: StreamMetaSnapshot = {
    connectionState: 'disconnected',
    sessions: [],
    lastMessageAt: null,
    lastSuccessfulUpdateAt: null,
    activeLiveCount: 0,
    reconnectAttempts: 0,
    isTabVisible: this.isTabVisible,
  };

  constructor() {
    if (typeof window !== 'undefined') {
      this.startStaleWatchdog();
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', this.handleVisibilityChange);
      }
    }
  }

  private handleVisibilityChange = (): void => {
    const visible = document.visibilityState !== 'hidden';
    if (visible === this.isTabVisible) return;
    this.isTabVisible = visible;
    this.emitMeta();

    if (visible && this.refCounts.size > 0) {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        this.reconnectNow();
      } else {
        // Re-sync ping + refresh subscriptions immediately when returning to tab
        this.send({ type: 'ping', ts: Date.now() });
      }
    }
  };

  private getWsUrl(): string {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws/market-data`;
  }

  ensureConnected(): void {
    if (typeof window === 'undefined') return;
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    this.setConnectionState(this.reconnectAttempts > 0 ? 'reconnecting' : 'connecting');

    try {
      const socket = new WebSocket(this.getWsUrl());
      this.ws = socket;

      socket.onopen = () => {
        if (this.ws !== socket) return;
        this.reconnectAttempts = 0;
        this.setConnectionState('connected');

        // Restore all active instrument subscriptions immediately
        const activeIds = Array.from(this.refCounts.keys());
        if (activeIds.length > 0) {
          this.send({ type: 'subscribe', instrumentIds: activeIds });
        }

        // Start heartbeat ping every 20s
        if (this.pingTimer) clearInterval(this.pingTimer);
        this.pingTimer = setInterval(() => {
          if (this.ws?.readyState === WebSocket.OPEN && this.isTabVisible) {
            this.send({ type: 'ping', ts: Date.now() });
          }
        }, 20_000);
      };

      socket.onmessage = (event) => {
        if (this.ws !== socket) return;
        try {
          const msg = JSON.parse(event.data);
          this.handleMessage(msg);
        } catch {
          // ignore malformed messages
        }
      };

      socket.onerror = () => {
        // handled cleanly by onclose
      };

      socket.onclose = () => {
        if (this.ws !== socket) return;
        this.ws = null;
        if (this.pingTimer) {
          clearInterval(this.pingTimer);
          this.pingTimer = null;
        }

        if (this.refCounts.size === 0) {
          this.setConnectionState('disconnected');
          return;
        }

        this.reconnectAttempts += 1;
        this.setConnectionState('reconnecting');
        const backoff = Math.min(30_000, 1000 * Math.pow(2, Math.min(this.reconnectAttempts - 1, 5)));
        if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
        this.reconnectTimer = setTimeout(() => {
          if (this.refCounts.size > 0) {
            this.ensureConnected();
          }
        }, backoff);
      };
    } catch {
      this.setConnectionState('disconnected');
    }
  }

  reconnectNow(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.reconnectAttempts = 0;
    this.ensureConnected();
  }

  subscribeInstruments(instrumentIds: string[]): () => void {
    const unique = Array.from(new Set(instrumentIds.filter(Boolean)));
    const newlyAdded: string[] = [];

    for (const id of unique) {
      const next = (this.refCounts.get(id) || 0) + 1;
      this.refCounts.set(id, next);
      if (next === 1) {
        newlyAdded.push(id);
      }
    }

    if (unique.length > 0) {
      this.ensureConnected();
      if (newlyAdded.length > 0 && this.ws?.readyState === WebSocket.OPEN) {
        this.send({ type: 'subscribe', instrumentIds: newlyAdded });
      }
    }

    let released = false;
    return () => {
      if (released) return;
      released = true;
      const toRemove: string[] = [];
      for (const id of unique) {
        const cur = this.refCounts.get(id) || 0;
        if (cur <= 1) {
          this.refCounts.delete(id);
          toRemove.push(id);
        } else {
          this.refCounts.set(id, cur - 1);
        }
      }
      if (toRemove.length > 0 && this.ws?.readyState === WebSocket.OPEN) {
        this.send({ type: 'unsubscribe', instrumentIds: toRemove });
      }
    };
  }

  /**
   * Seeds REST batch quotes into the store WITHOUT overwriting fresher live WebSocket ticks.
   */
  seedQuotes(quotes: MarketQuote[]): void {
    let anySuccess = false;
    for (const q of quotes) {
      if (q.price !== null && Number.isFinite(q.price) && q.price > 0) {
        anySuccess = true;
      }
      const existing = this.entries.get(q.id);
      // Do not clobber a fresher active live WebSocket quote with an older REST response
      if (
        existing &&
        existing.quote.dataStatus === 'live' &&
        (existing.quote.receivedAt || 0) > (q.receivedAt || 0) - 5000
      ) {
        const enriched: LiveQuoteEntry = {
          ...existing,
          quote: {
            ...existing.quote,
            marketCap: q.marketCap ?? existing.quote.marketCap,
            circulatingSupply: q.circulatingSupply ?? existing.quote.circulatingSupply,
            logoUrl: q.logoUrl || existing.quote.logoUrl,
          },
        };
        this.entries.set(q.id, enriched);
        this.notifyInstrument(q.id);
        continue;
      }

      const prevPrice = existing?.quote.price ?? null;
      const changed =
        prevPrice !== null &&
        q.price !== null &&
        Number.isFinite(q.price) &&
        q.price !== prevPrice;

      this.entries.set(q.id, {
        quote: q,
        previousPrice: prevPrice,
        tickDirection: changed ? (q.price! > prevPrice! ? 'up' : 'down') : null,
        tickSeq: changed ? (existing?.tickSeq || 0) + 1 : existing?.tickSeq || 0,
        lastTickAt: existing?.lastTickAt || Date.now(),
      });
      this.notifyInstrument(q.id);
    }
    if (anySuccess) {
      this.lastSuccessfulUpdateAt = Date.now();
    }
    this.emitMeta();
  }

  getEntry(instrumentId: string): LiveQuoteEntry | undefined {
    return this.entries.get(instrumentId);
  }

  getAllQuotesMap(): Map<string, MarketQuote> {
    const out = new Map<string, MarketQuote>();
    for (const [id, entry] of this.entries.entries()) {
      out.set(id, entry.quote);
    }
    return out;
  }

  getMetaSnapshot(): StreamMetaSnapshot {
    return this.cachedMeta;
  }

  subscribeInstrumentListener(instrumentId: string, listener: () => void): () => void {
    let set = this.instrumentListeners.get(instrumentId);
    if (!set) {
      set = new Set();
      this.instrumentListeners.set(instrumentId, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
      if (set && set.size === 0) {
        this.instrumentListeners.delete(instrumentId);
      }
    };
  }

  subscribeMetaListener(listener: () => void): () => void {
    this.metaListeners.add(listener);
    return () => {
      this.metaListeners.delete(listener);
    };
  }

  private handleMessage(msg: any): void {
    this.lastMessageAt = Date.now();

    if (msg.type === 'connected') {
      if (Array.isArray(msg.sessions)) {
        this.sessions = msg.sessions;
      }
      this.emitMeta();
      return;
    }

    if (msg.type === 'snapshot' && Array.isArray(msg.quotes)) {
      for (const q of msg.quotes as LiveMarketQuote[]) {
        const next = applyIncomingLiveTick(this.entries.get(q.instrumentId), q);
        if (next) {
          this.entries.set(q.instrumentId, next);
          this.notifyInstrument(q.instrumentId);
        }
      }
      if (msg.quotes.length > 0) {
        this.lastSuccessfulUpdateAt = Date.now();
      }
      this.emitMeta();
      return;
    }

    if (msg.type === 'quote' && msg.quote) {
      const q = msg.quote as LiveMarketQuote;
      const next = applyIncomingLiveTick(this.entries.get(q.instrumentId), q);
      if (next) {
        this.entries.set(q.instrumentId, next);
        this.lastSuccessfulUpdateAt = Date.now();
        this.notifyInstrument(q.instrumentId);
        const liveCount = this.countLiveQuotes();
        if (liveCount !== this.cachedMeta.activeLiveCount) {
          this.emitMeta();
        } else {
          this.scheduleMetaEmit();
        }
      }
      return;
    }

    if (msg.type === 'stale' && msg.instrumentId) {
      const existing = this.entries.get(msg.instrumentId);
      if (existing && existing.quote.dataStatus === 'live') {
        this.entries.set(msg.instrumentId, {
          ...existing,
          tickDirection: null,
          quote: {
            ...existing.quote,
            dataStatus: 'stale',
          },
        });
        this.notifyInstrument(msg.instrumentId);
        this.emitMeta();
      }
      return;
    }
  }

  private scheduleMetaEmit(): void {
    if (this.throttledMetaTimer) return;
    this.throttledMetaTimer = setTimeout(() => {
      this.throttledMetaTimer = null;
      this.emitMeta();
    }, 1500);
  }

  private startStaleWatchdog(): void {
    if (this.staleTimer) return;
    this.staleTimer = setInterval(() => {
      if (!this.isTabVisible) return;
      const now = Date.now();
      let changed = false;
      for (const [id, entry] of this.entries.entries()) {
        if (entry.quote.dataStatus === 'live' && now - entry.lastTickAt > CLIENT_STALE_MS) {
          this.entries.set(id, {
            ...entry,
            tickDirection: null,
            quote: {
              ...entry.quote,
              dataStatus: 'stale',
            },
          });
          this.notifyInstrument(id);
          changed = true;
        }
      }
      if (changed) this.emitMeta();
    }, 10_000);
  }

  private countLiveQuotes(): number {
    let count = 0;
    for (const entry of this.entries.values()) {
      if (entry.quote.dataStatus === 'live') count++;
    }
    return count;
  }

  private send(payload: object): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(payload));
      } catch {
        // handled by close/reconnect
      }
    }
  }

  private setConnectionState(state: StreamConnectionState): void {
    if (this.connectionState === state) return;
    this.connectionState = state;
    this.emitMeta();
  }

  private notifyInstrument(id: string): void {
    const set = this.instrumentListeners.get(id);
    if (!set) return;
    for (const cb of set) cb();
  }

  private emitMeta(): void {
    this.cachedMeta = {
      connectionState: this.connectionState,
      sessions: this.sessions,
      lastMessageAt: this.lastMessageAt,
      lastSuccessfulUpdateAt: this.lastSuccessfulUpdateAt,
      activeLiveCount: this.countLiveQuotes(),
      reconnectAttempts: this.reconnectAttempts,
      isTabVisible: this.isTabVisible,
    };
    for (const cb of this.metaListeners) cb();
  }
}

export const liveQuoteStore = new LiveQuoteStore();
