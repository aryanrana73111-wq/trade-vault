import WebSocket from 'ws';
import { CATALOG_BY_ID, INVESTMENT_ASSET_CATALOG } from '../../../config/investmentCatalog';
import { AssetMetadata, LiveMarketQuote } from '../../../types/investment';
import {
  MarketDataProviderAdapter,
  ProviderStatusEvent,
  ProviderStreamState,
} from '../types';

const CRYPTO_ASSETS = INVESTMENT_ASSET_CATALOG.filter((a) => a.assetClass === 'crypto');
const BY_BINANCE_SYMBOL = new Map<string, AssetMetadata>(
  CRYPTO_ASSETS.map((a) => [a.providerSymbol.toUpperCase(), a])
);
const BY_COINBASE_PRODUCT = new Map<string, AssetMetadata>(
  CRYPTO_ASSETS.map((a) => [`${a.symbol.toUpperCase()}-USD`, a])
);

/**
 * Real-Time 24/7 Cryptocurrency WebSocket Provider Adapter.
 * Primary: Binance Spot Combined Stream (wss://stream.binance.com:9443/stream)
 * Automatic Failover: Coinbase Advanced Trade Public WebSocket (wss://advanced-trade-ws.coinbase.com)
 *
 * Zero fabricated prices, zero setInterval fake ticks.
 * Emits ONLY validated upstream exchange WebSocket trade/ticker events.
 */
export class CryptoWebSocketProvider implements MarketDataProviderAdapter {
  readonly id = 'crypto-ws';
  readonly name = 'Binance Spot WebSocket (24/7 Live)';

  private ws: WebSocket | null = null;
  private activeSource: 'binance' | 'coinbase' = 'binance';
  private subscribedIds = new Set<string>();
  private quoteListeners = new Set<(q: LiveMarketQuote) => void>();
  private statusListeners = new Set<(s: ProviderStatusEvent) => void>();
  private lastTickTimestamps = new Map<string, number>();
  private lastTickPrices = new Map<string, number>();

  private state: ProviderStreamState = 'disconnected';
  private detail = 'Idle (awaiting crypto subscriptions)';
  private lastTickAt: number | null = null;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private intentionalClose = false;
  private activeStreamKey = '';

  async connect(): Promise<void> {
    if (this.subscribedIds.size === 0) {
      // Pre-subscribe core 24/7 crypto instruments so hub is warm for immediate streaming
      ['cr-btc', 'cr-eth', 'cr-doge', 'cr-ltc', 'cr-sol', 'cr-xrp', 'cr-bnb', 'cr-ada', 'cr-avax'].forEach(
        (id) => this.subscribedIds.add(id)
      );
    }
    this.intentionalClose = false;
    this.openSocket();
  }

  subscribe(instrumentIds: string[]): void {
    let added = false;
    for (const id of instrumentIds) {
      const asset = CATALOG_BY_ID.get(id);
      if (asset?.assetClass === 'crypto' && !this.subscribedIds.has(id)) {
        this.subscribedIds.add(id);
        added = true;
      }
    }
    if (!this.ws && this.subscribedIds.size > 0 && !this.intentionalClose) {
      this.openSocket();
    } else if (added && this.ws && this.ws.readyState === WebSocket.OPEN) {
      if (this.activeSource === 'coinbase') {
        this.sendCoinbaseSubscribe();
      } else {
        // Binance combined stream URL encodes stream list; reopen cleanly if a new symbol was added
        const nextKey = this.computeBinanceStreamKey();
        if (nextKey !== this.activeStreamKey) {
          this.reopenCleanly();
        }
      }
    }
  }

  unsubscribe(_instrumentIds: string[]): void {
    // Keep core crypto stream warm while server runs so re-subscribing clients get instant ticks
    this.emitStatus(this.state, this.detail);
  }

  disconnect(): void {
    this.intentionalClose = true;
    this.clearTimers();
    if (this.ws) {
      try {
        this.ws.terminate();
      } catch {
        // ignore close errors
      }
      this.ws = null;
    }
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
      providerName:
        this.activeSource === 'binance'
          ? 'Binance Spot WebSocket (24/7)'
          : 'Coinbase Advanced Trade WebSocket (24/7)',
      state: this.state,
      detail: this.detail,
      lastTickAt: this.lastTickAt,
      activeSubscriptions: this.subscribedIds.size,
      updatedAt: Date.now(),
    };
  }

  private computeBinanceStreamKey(): string {
    const streams = Array.from(this.subscribedIds)
      .map((id) => CATALOG_BY_ID.get(id)?.providerSymbol.toLowerCase())
      .filter(Boolean)
      .sort()
      .map((sym) => `${sym}@ticker`);
    return streams.join('/');
  }

  private clearTimers(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private reopenCleanly(): void {
    this.clearTimers();
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      try {
        old.removeAllListeners();
        old.close();
      } catch {
        // ignore
      }
    }
    this.openSocket();
  }

  private openSocket(): void {
    this.clearTimers();
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const useCoinbase = this.activeSource === 'coinbase';
    const streamKey = this.computeBinanceStreamKey();
    if (!streamKey) return;

    this.activeStreamKey = streamKey;
    const url = useCoinbase
      ? 'wss://advanced-trade-ws.coinbase.com'
      : `wss://stream.binance.com:9443/stream?streams=${streamKey}`;

    this.emitStatus(
      this.reconnectAttempts > 0 ? 'reconnecting' : 'connecting',
      `Connecting to ${useCoinbase ? 'Coinbase' : 'Binance'} 24/7 WebSocket...`
    );

    const socket = new WebSocket(url, { handshakeTimeout: 8000 });
    this.ws = socket;

    socket.on('open', () => {
      if (this.ws !== socket) return;
      this.reconnectAttempts = 0;
      if (useCoinbase) {
        this.sendCoinbaseSubscribe();
      }
      this.emitStatus(
        'connected',
        `Streaming live 24/7 ticks via ${useCoinbase ? 'Coinbase Advanced Trade' : 'Binance Spot'} WebSocket`
      );

      // Keepalive ping every 20 seconds
      this.pingTimer = setInterval(() => {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          try {
            this.ws.ping();
          } catch {
            // handled by error/close
          }
        }
      }, 20_000);
    });

    socket.on('message', (raw: WebSocket.RawData) => {
      if (this.ws !== socket) return;
      try {
        const msg = JSON.parse(raw.toString());
        if (useCoinbase) {
          this.handleCoinbaseMessage(msg);
        } else {
          this.handleBinanceMessage(msg);
        }
      } catch {
        // Ignore malformed frames
      }
    });

    socket.on('error', (err) => {
      if (this.ws !== socket) return;
      console.warn(`[CryptoWS:${this.activeSource}] socket error:`, err.message);
    });

    socket.on('close', () => {
      if (this.ws !== socket) return;
      this.ws = null;
      this.clearTimers();
      if (this.intentionalClose) return;

      this.reconnectAttempts += 1;
      // Fail over between Binance and Coinbase after 2 consecutive failed attempts
      if (this.reconnectAttempts >= 2) {
        this.activeSource = this.activeSource === 'binance' ? 'coinbase' : 'binance';
      }

      const delayMs = Math.min(30_000, 1000 * Math.pow(2, Math.min(this.reconnectAttempts - 1, 5)));
      this.emitStatus(
        'reconnecting',
        `WebSocket closed; reconnecting via ${this.activeSource === 'binance' ? 'Binance' : 'Coinbase'} in ${Math.round(delayMs / 1000)}s`
      );

      this.reconnectTimer = setTimeout(() => {
        if (!this.intentionalClose) {
          this.openSocket();
        }
      }, delayMs);
    });
  }

  private sendCoinbaseSubscribe(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const productIds = Array.from(this.subscribedIds)
      .map((id) => {
        const asset = CATALOG_BY_ID.get(id);
        return asset ? `${asset.symbol.toUpperCase()}-USD` : null;
      })
      .filter(Boolean);

    if (productIds.length > 0) {
      this.ws.send(
        JSON.stringify({
          type: 'subscribe',
          product_ids: productIds,
          channel: 'ticker',
        })
      );
    }
  }

  private handleBinanceMessage(msg: any): void {
    const d = msg?.data;
    if (!d || d.e !== '24hrTicker' || !d.s) return;

    const asset = BY_BINANCE_SYMBOL.get(String(d.s).toUpperCase());
    if (!asset) return;

    const price = parseFloat(d.c);
    const providerTs = Number(d.E);
    if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(providerTs) || providerTs <= 0) {
      return;
    }

    const change = parseFloat(d.p);
    const changePct = parseFloat(d.P);
    const open24h = parseFloat(d.o);
    const high24h = parseFloat(d.h);
    const low24h = parseFloat(d.l);
    const bid = parseFloat(d.b);
    const ask = parseFloat(d.a);
    const quoteVolume = parseFloat(d.q);

    this.dispatchValidatedTick({
      instrumentId: asset.id,
      symbol: asset.symbol,
      exchange: 'Binance Spot',
      assetClass: 'crypto',
      price,
      previousClose: Number.isFinite(open24h) && open24h > 0 ? open24h : null,
      change: Number.isFinite(change) ? change : null,
      changePercent: Number.isFinite(changePct) ? Number(changePct.toFixed(2)) : null,
      changeBasis: '24h',
      currency: 'USD',
      volume: Number.isFinite(quoteVolume) ? quoteVolume : null,
      tradedValue: Number.isFinite(quoteVolume) ? quoteVolume : null,
      high: Number.isFinite(high24h) ? high24h : null,
      low: Number.isFinite(low24h) ? low24h : null,
      bid: Number.isFinite(bid) ? bid : null,
      ask: Number.isFinite(ask) ? ask : null,
      provider: 'Binance Spot WebSocket',
      status: 'live',
      delayMinutes: 0,
      providerTimestamp: providerTs,
      receivedAt: Date.now(),
      logoUrl: `/api/investment/logo/${encodeURIComponent(asset.id)}`,
    });
  }

  private handleCoinbaseMessage(msg: any): void {
    if (msg?.channel !== 'ticker' || !Array.isArray(msg?.events)) return;
    const providerTs = msg.timestamp ? Date.parse(msg.timestamp) : Date.now();
    if (!Number.isFinite(providerTs) || providerTs <= 0) return;

    for (const ev of msg.events) {
      if (!Array.isArray(ev?.tickers)) continue;
      for (const t of ev.tickers) {
        const asset = BY_COINBASE_PRODUCT.get(String(t.product_id || '').toUpperCase());
        if (!asset) continue;
        const price = parseFloat(t.price);
        if (!Number.isFinite(price) || price <= 0) continue;

        const pct24h = parseFloat(t.price_percent_chg_24_h);
        const high24h = parseFloat(t.high_24_h);
        const low24h = parseFloat(t.low_24_h);
        const vol24h = parseFloat(t.volume_24_h);
        const bid = parseFloat(t.best_bid);
        const ask = parseFloat(t.best_ask);
        const prev24h =
          Number.isFinite(pct24h) && pct24h !== -100 ? price / (1 + pct24h / 100) : null;
        const change = prev24h !== null ? price - prev24h : null;

        this.dispatchValidatedTick({
          instrumentId: asset.id,
          symbol: asset.symbol,
          exchange: 'Coinbase Spot',
          assetClass: 'crypto',
          price,
          previousClose: prev24h,
          change,
          changePercent: Number.isFinite(pct24h) ? Number(pct24h.toFixed(2)) : null,
          changeBasis: '24h',
          currency: 'USD',
          volume: Number.isFinite(vol24h) ? vol24h * price : null,
          tradedValue: Number.isFinite(vol24h) ? vol24h * price : null,
          high: Number.isFinite(high24h) ? high24h : null,
          low: Number.isFinite(low24h) ? low24h : null,
          bid: Number.isFinite(bid) ? bid : null,
          ask: Number.isFinite(ask) ? ask : null,
          provider: 'Coinbase Advanced Trade WebSocket',
          status: 'live',
          delayMinutes: 0,
          providerTimestamp: providerTs,
          receivedAt: Date.now(),
          logoUrl: `/api/investment/logo/${encodeURIComponent(asset.id)}`,
        });
      }
    }
  }

  /**
   * Rejects duplicate identical timestamp/price packets and out-of-order stale ticks.
   */
  private dispatchValidatedTick(quote: LiveMarketQuote): void {
    const prevTs = this.lastTickTimestamps.get(quote.instrumentId) || 0;
    const prevPrice = this.lastTickPrices.get(quote.instrumentId);

    // Reject out-of-order older ticks
    if (quote.providerTimestamp < prevTs) {
      return;
    }
    // Reject exact duplicate tick (same providerTimestamp and identical price)
    if (quote.providerTimestamp === prevTs && prevPrice === quote.price) {
      return;
    }

    this.lastTickTimestamps.set(quote.instrumentId, quote.providerTimestamp);
    this.lastTickPrices.set(quote.instrumentId, quote.price);
    this.lastTickAt = quote.receivedAt;

    for (const listener of this.quoteListeners) {
      listener(quote);
    }
  }

  private emitStatus(state: ProviderStreamState, detail: string): void {
    this.state = state;
    this.detail = detail;
    const status = this.getStatus();
    for (const listener of this.statusListeners) {
      listener(status);
    }
  }
}
