import WebSocket from 'ws';
import { CATALOG_BY_ID } from '../../../config/investmentCatalog';
import { AssetMetadata, LiveMarketQuote } from '../../../types/investment';
import {
  MarketDataProviderAdapter,
  ProviderStatusEvent,
  ProviderStreamState,
} from '../types';

function toTwelveDataSymbol(asset: AssetMetadata): string | null {
  if (asset.assetClass === 'us_equity' || asset.assetClass === 'us_etf') {
    return asset.symbol.toUpperCase();
  }
  if (asset.assetClass === 'forex') {
    return asset.symbol.replace(/\s+/g, '').toUpperCase(); // e.g. EUR/USD
  }
  if (asset.assetClass === 'metal') {
    if (asset.id === 'met-gold') return 'XAU/USD';
    if (asset.id === 'met-silver') return 'XAG/USD';
    return null;
  }
  return null;
}

/**
 * Twelve Data WebSocket Adapter (US Equities, ETFs, Forex, Precious Metals).
 * Requires TWELVE_DATA_API_KEY configured strictly on the Node server.
 * When unconfigured, transparently reports Authentication Required without fabricating data.
 */
export class TwelveDataProvider implements MarketDataProviderAdapter {
  readonly id = 'twelvedata';
  readonly name = 'Twelve Data Global WebSocket';

  private ws: WebSocket | null = null;
  private subscribedIds = new Set<string>();
  private symbolToId = new Map<string, string>();
  private quoteListeners = new Set<(q: LiveMarketQuote) => void>();
  private statusListeners = new Set<(s: ProviderStatusEvent) => void>();
  private state: ProviderStreamState = 'auth_required';
  private detail = 'TWELVE_DATA_API_KEY not configured on server (optional real-time US/FX/Metals upgrade)';
  private lastTickAt: number | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts = 0;
  private manuallyDisconnected = false;

  async connect(): Promise<void> {
    const apiKey = process.env.TWELVE_DATA_API_KEY;
    if (!apiKey) {
      this.emitStatus(
        'auth_required',
        'Authentication Required: Set TWELVE_DATA_API_KEY on server to enable real-time US/FX/Metals WebSocket'
      );
      return;
    }

    this.manuallyDisconnected = false;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.emitStatus(
      this.reconnectAttempts > 0 ? 'reconnecting' : 'connecting',
      this.reconnectAttempts > 0
        ? `Reconnecting Twelve Data WebSocket (attempt ${this.reconnectAttempts})...`
        : 'Connecting to Twelve Data WebSocket...'
    );

    const socket = new WebSocket(
      `wss://ws.twelvedata.com/v1/quotes/price?apikey=${encodeURIComponent(apiKey)}`,
      { handshakeTimeout: 8000 }
    );
    this.ws = socket;

    socket.on('open', () => {
      if (this.ws !== socket) return;
      this.reconnectAttempts = 0;
      this.emitStatus('connected', 'Connected to Twelve Data WebSocket');
      this.pushSubscriptions();
      if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = setInterval(() => {
        if (this.ws?.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ action: 'heartbeat' }));
        }
      }, 15_000);
    });

    socket.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg?.event === 'price' && msg.symbol && Number.isFinite(Number(msg.price))) {
          const id = this.symbolToId.get(String(msg.symbol).toUpperCase());
          if (!id) return;
          const asset = CATALOG_BY_ID.get(id);
          if (!asset) return;
          const price = Number(msg.price);
          if (price <= 0) return;

          const now = Date.now();
          const providerTs = msg.timestamp ? Number(msg.timestamp) * 1000 : now;
          this.lastTickAt = now;

          const quote: LiveMarketQuote = {
            instrumentId: asset.id,
            symbol: asset.symbol,
            exchange: asset.exchange,
            assetClass: asset.assetClass,
            price,
            change: null,
            changePercent: null,
            changeBasis: 'session',
            currency: asset.currency,
            volume: msg.day_volume ? Number(msg.day_volume) : null,
            provider: 'Twelve Data WebSocket',
            status: 'live',
            delayMinutes: 0,
            providerTimestamp: providerTs,
            receivedAt: now,
            logoUrl: `/api/investment/logo/${encodeURIComponent(asset.id)}`,
          };
          for (const l of this.quoteListeners) l(quote);
        }
      } catch {
        // ignore invalid frames
      }
    });

    socket.on('close', () => {
      if (this.ws !== socket) return;
      if (this.heartbeatTimer) {
        clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = null;
      }
      this.ws = null;
      if (!this.manuallyDisconnected && process.env.TWELVE_DATA_API_KEY) {
        this.scheduleReconnect();
      } else {
        this.emitStatus('disconnected', 'Twelve Data WebSocket closed');
      }
    });

    socket.on('error', () => {
      this.emitStatus('reconnecting', 'Twelve Data WebSocket connection issue');
    });
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer || this.manuallyDisconnected) return;
    this.reconnectAttempts += 1;
    const delay = Math.min(30_000, 1500 * Math.pow(2, Math.min(this.reconnectAttempts - 1, 4)));
    this.emitStatus('reconnecting', `Reconnecting Twelve Data in ${Math.round(delay / 1000)}s`);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect();
    }, delay);
  }

  subscribe(instrumentIds: string[]): void {
    const newSymbols: string[] = [];
    for (const id of instrumentIds) {
      const asset = CATALOG_BY_ID.get(id);
      if (!asset) continue;
      const tdSym = toTwelveDataSymbol(asset);
      if (tdSym && !this.subscribedIds.has(id)) {
        this.subscribedIds.add(id);
        this.symbolToId.set(tdSym, id);
        newSymbols.push(tdSym);
      }
    }
    if (newSymbols.length > 0 && this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          action: 'subscribe',
          params: { symbols: newSymbols.join(',') },
        })
      );
    }
  }

  unsubscribe(instrumentIds: string[]): void {
    const removedSymbols: string[] = [];
    for (const id of instrumentIds) {
      if (this.subscribedIds.delete(id)) {
        const asset = CATALOG_BY_ID.get(id);
        const tdSym = asset ? toTwelveDataSymbol(asset) : null;
        if (tdSym) {
          this.symbolToId.delete(tdSym);
          removedSymbols.push(tdSym);
        }
      }
    }
    if (removedSymbols.length > 0 && this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          action: 'unsubscribe',
          params: { symbols: removedSymbols.join(',') },
        })
      );
    }
  }

  disconnect(): void {
    this.manuallyDisconnected = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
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
      providerName: this.name,
      state: this.state,
      detail: this.detail,
      lastTickAt: this.lastTickAt,
      activeSubscriptions: this.subscribedIds.size,
      updatedAt: Date.now(),
    };
  }

  private pushSubscriptions(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const symbols = Array.from(this.symbolToId.keys());
    if (symbols.length > 0) {
      this.ws.send(
        JSON.stringify({
          action: 'subscribe',
          params: { symbols: symbols.join(',') },
        })
      );
    }
  }

  private emitStatus(state: ProviderStreamState, detail: string): void {
    this.state = state;
    this.detail = detail;
    const s = this.getStatus();
    for (const l of this.statusListeners) l(s);
  }
}
