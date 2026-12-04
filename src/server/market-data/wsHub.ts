import type http from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { CATALOG_BY_ID } from '../../config/investmentCatalog';
import { AssetMetadata, LiveMarketQuote } from '../../types/investment';
import { indianInstrumentMaster } from './indianInstrumentMaster';
import { getAllMarketSessions, getSessionForAssetClass, isSessionActive } from './marketHours';
import { triggerBackgroundLogoWarmup } from './logoService';
import { CryptoWebSocketProvider } from './providers/crypto-provider';
import { fetchDelayedBatchLiveQuotes } from './providers/fallback-provider';
import { UpstoxMarketProvider } from './providers/upstox-provider';
import { TwelveDataProvider } from './providers/twelve-data-provider';
import { ProviderStatusEvent, WsClientMessage, WsServerMessage } from './types';

interface ClientContext {
  ws: WebSocket;
  subscriptions: Set<string>;
  isAlive: boolean;
}

const LIVE_STALE_THRESHOLD_MS = 30_000; // 30s without a tick marks an active live WS quote stale
const DELAYED_EQUITY_POLL_MS = 20_000; // 20s refresh for open equity/index exchanges
const DELAYED_FX_METALS_POLL_MS = 15_000; // 15s refresh for open 24/5 Forex & COMEX Metals

function resolveAnyAsset(id: string): AssetMetadata | null {
  return CATALOG_BY_ID.get(id) || indianInstrumentMaster.resolveAssetMetadata(id);
}

/**
 * Shared Real-Time Market Data WebSocket Hub mounted on /ws/market-data.
 * - Single shared upstream provider connection per exchange (reference-counted)
 * - Broadcasts verified real-time WebSocket ticks (Crypto, optional Upstox/TwelveData)
 *   AND market-hours-aware batched exchange-delayed refreshes (India, US, Forex, Metals)
 * - Enforces duplicate/out-of-order rejection and stale quote detection
 * - Never fabricates prices or claims frozen/delayed feeds are live
 */
export class MarketDataWebSocketHub {
  private wss: WebSocketServer | null = null;
  private clients = new Set<ClientContext>();
  private instrumentRefCounts = new Map<string, number>();
  private latestQuotes = new Map<string, LiveMarketQuote>();
  private lastDelayedPollAt = new Map<string, number>();

  private cryptoProvider = new CryptoWebSocketProvider();
  private upstoxProvider = new UpstoxMarketProvider();
  private twelveDataProvider = new TwelveDataProvider();

  private heartbeatInterval: ReturnType<typeof setInterval> | null = null;
  private staleInterval: ReturnType<typeof setInterval> | null = null;
  private delayedPollInterval: ReturnType<typeof setInterval> | null = null;
  private delayedPollInFlight = false;
  private started = false;

  attach(httpServer: http.Server): void {
    if (this.wss) return;

    this.wss = new WebSocketServer({
      server: httpServer,
      path: '/ws/market-data',
    });

    this.startProviders();
    triggerBackgroundLogoWarmup();

    this.wss.on('connection', (ws: WebSocket) => {
      const ctx: ClientContext = {
        ws,
        subscriptions: new Set<string>(),
        isAlive: true,
      };
      this.clients.add(ctx);

      ws.on('pong', () => {
        ctx.isAlive = true;
      });

      this.sendJson(ws, {
        type: 'connected',
        serverTime: Date.now(),
        providers: this.getProviderStatuses(),
        sessions: getAllMarketSessions(),
      });

      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString()) as WsClientMessage;
          this.handleClientMessage(ctx, msg);
        } catch {
          this.sendJson(ws, { type: 'error', message: 'Invalid JSON frame' });
        }
      });

      ws.on('close', () => {
        this.cleanupClient(ctx);
      });

      ws.on('error', () => {
        this.cleanupClient(ctx);
      });
    });

    // Server-side WebSocket heartbeat every 20s
    this.heartbeatInterval = setInterval(() => {
      for (const ctx of this.clients) {
        if (!ctx.isAlive) {
          ctx.ws.terminate();
          this.cleanupClient(ctx);
          continue;
        }
        ctx.isAlive = false;
        try {
          ctx.ws.ping();
        } catch {
          this.cleanupClient(ctx);
        }
      }
    }, 20_000);

    // Stale quote detector every 10s (applies to live WS feeds only)
    this.staleInterval = setInterval(() => {
      const now = Date.now();
      for (const [instrumentId, quote] of this.latestQuotes.entries()) {
        if (quote.status === 'live' && now - quote.receivedAt > LIVE_STALE_THRESHOLD_MS) {
          const staleQuote: LiveMarketQuote = {
            ...quote,
            status: 'stale',
          };
          this.latestQuotes.set(instrumentId, staleQuote);
          this.broadcastToSubscribers(instrumentId, {
            type: 'stale',
            instrumentId,
            status: 'stale',
            detectedAt: now,
          });
        }
      }
    }, 10_000);

    // Market-hours-aware delayed exchange poller every 5s (polls due open markets only when clients connected)
    this.delayedPollInterval = setInterval(() => {
      void this.pollDueDelayedInstruments();
    }, 5_000);
  }

  private startProviders(): void {
    if (this.started) return;
    this.started = true;

    const handleQuote = (quote: LiveMarketQuote) => {
      this.ingestAndBroadcastQuote(quote);
    };

    const handleStatus = (provider: ProviderStatusEvent) => {
      this.broadcastAll({
        type: 'provider_status',
        provider,
      });
    };

    this.cryptoProvider.onQuote(handleQuote);
    this.cryptoProvider.onStatus(handleStatus);
    this.upstoxProvider.onQuote(handleQuote);
    this.upstoxProvider.onStatus(handleStatus);
    this.twelveDataProvider.onQuote(handleQuote);
    this.twelveDataProvider.onStatus(handleStatus);

    this.cryptoProvider.connect().catch((err) => {
      console.warn('CryptoWebSocketProvider connect warning:', err);
    });
    this.upstoxProvider.connect().catch(() => {});
    this.twelveDataProvider.connect().catch(() => {});
  }

  private ingestAndBroadcastQuote(quote: LiveMarketQuote): void {
    if (!Number.isFinite(quote.price) || quote.price <= 0) return;

    const existing = this.latestQuotes.get(quote.instrumentId);
    if (existing) {
      // Never let a delayed REST poll overwrite a fresh live WebSocket tick
      if (
        quote.status !== 'live' &&
        existing.status === 'live' &&
        Date.now() - existing.receivedAt < LIVE_STALE_THRESHOLD_MS
      ) {
        return;
      }
      // Out-of-order guard
      if (quote.providerTimestamp < existing.providerTimestamp) {
        return;
      }
      // Deduplicate identical delayed snapshot frames so clients don't get flooded unnecessarily
      if (
        quote.status !== 'live' &&
        quote.price === existing.price &&
        quote.providerTimestamp === existing.providerTimestamp &&
        quote.status === existing.status
      ) {
        return;
      }
    }

    this.latestQuotes.set(quote.instrumentId, quote);
    this.broadcastToSubscribers(quote.instrumentId, {
      type: 'quote',
      quote,
    });
  }

  private async pollDueDelayedInstruments(explicitIds?: string[]): Promise<void> {
    if (this.clients.size === 0) return;
    if (this.delayedPollInFlight && !explicitIds) return;

    const now = Date.now();
    const candidateIds = explicitIds || Array.from(this.instrumentRefCounts.keys());
    const dueIds: string[] = [];

    for (const id of candidateIds) {
      if ((this.instrumentRefCounts.get(id) || 0) <= 0) continue;
      const asset = resolveAnyAsset(id);
      if (!asset || asset.assetClass === 'crypto' || asset.assetClass === 'mutual_fund') continue;

      const existing = this.latestQuotes.get(id);
      // Skip if an active live WebSocket feed (Upstox/TwelveData) is streaming this instrument
      if (existing && existing.status === 'live' && now - existing.receivedAt < LIVE_STALE_THRESHOLD_MS) {
        continue;
      }

      const session = getSessionForAssetClass(asset.assetClass);
      const isOpen = isSessionActive(session);

      // If market is closed, fetch initial snapshot once if missing; never waste requests polling closed markets
      if (!isOpen) {
        if (!existing && !this.lastDelayedPollAt.has(id)) {
          dueIds.push(id);
        }
        continue;
      }

      const lastPoll = this.lastDelayedPollAt.get(id) || 0;
      const intervalMs =
        asset.assetClass === 'forex' || asset.assetClass === 'metal' || asset.assetClass === 'commodity'
          ? DELAYED_FX_METALS_POLL_MS
          : DELAYED_EQUITY_POLL_MS;

      if (!existing || now - lastPoll >= intervalMs) {
        dueIds.push(id);
      }
    }

    if (dueIds.length === 0) return;

    // Limit batch size per cycle so upstream isn't saturated
    const slice = dueIds.slice(0, 24);
    slice.forEach((id) => this.lastDelayedPollAt.set(id, now));

    this.delayedPollInFlight = true;
    try {
      const fetched = await fetchDelayedBatchLiveQuotes(slice);
      for (const q of fetched) {
        this.ingestAndBroadcastQuote(q);
      }
    } catch {
      // handled silently; next cycle retries
    } finally {
      this.delayedPollInFlight = false;
    }
  }

  private handleClientMessage(ctx: ClientContext, msg: WsClientMessage): void {
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'ping') {
      ctx.isAlive = true;
      this.sendJson(ctx.ws, {
        type: 'pong',
        ts: msg.ts || Date.now(),
        serverTime: Date.now(),
      });
      return;
    }

    if (msg.type === 'subscribe' && Array.isArray(msg.instrumentIds)) {
      const validIds = msg.instrumentIds
        .map((id) => String(id).trim())
        .filter((id) => Boolean(resolveAnyAsset(id)));

      const newlyAddedForHub: string[] = [];
      const missingSnapshotIds: string[] = [];
      const snapshotQuotes: LiveMarketQuote[] = [];

      for (const id of validIds) {
        if (!ctx.subscriptions.has(id)) {
          ctx.subscriptions.add(id);
          const nextCount = (this.instrumentRefCounts.get(id) || 0) + 1;
          this.instrumentRefCounts.set(id, nextCount);
          if (nextCount === 1) {
            newlyAddedForHub.push(id);
          }
        }
        const latest = this.latestQuotes.get(id);
        if (latest) {
          snapshotQuotes.push(latest);
        } else {
          missingSnapshotIds.push(id);
        }
      }

      if (newlyAddedForHub.length > 0) {
        this.cryptoProvider.subscribe(newlyAddedForHub);
        this.upstoxProvider.subscribe(newlyAddedForHub);
        this.twelveDataProvider.subscribe(newlyAddedForHub);
      }

      if (snapshotQuotes.length > 0) {
        this.sendJson(ctx.ws, {
          type: 'snapshot',
          quotes: snapshotQuotes,
        });
      }

      if (missingSnapshotIds.length > 0) {
        void this.pollDueDelayedInstruments(missingSnapshotIds);
      }
      return;
    }

    if (msg.type === 'unsubscribe' && Array.isArray(msg.instrumentIds)) {
      const removedFromHub: string[] = [];
      for (const rawId of msg.instrumentIds) {
        const id = String(rawId).trim();
        if (ctx.subscriptions.delete(id)) {
          const nextCount = Math.max(0, (this.instrumentRefCounts.get(id) || 1) - 1);
          if (nextCount === 0) {
            this.instrumentRefCounts.delete(id);
            removedFromHub.push(id);
          } else {
            this.instrumentRefCounts.set(id, nextCount);
          }
        }
      }
      if (removedFromHub.length > 0) {
        this.cryptoProvider.unsubscribe(removedFromHub);
        this.upstoxProvider.unsubscribe(removedFromHub);
        this.twelveDataProvider.unsubscribe(removedFromHub);
      }
    }
  }

  private cleanupClient(ctx: ClientContext): void {
    if (!this.clients.delete(ctx)) return;
    const removed: string[] = [];
    for (const id of ctx.subscriptions) {
      const nextCount = Math.max(0, (this.instrumentRefCounts.get(id) || 1) - 1);
      if (nextCount === 0) {
        this.instrumentRefCounts.delete(id);
        removed.push(id);
      } else {
        this.instrumentRefCounts.set(id, nextCount);
      }
    }
    ctx.subscriptions.clear();
    if (removed.length > 0) {
      this.cryptoProvider.unsubscribe(removed);
      this.upstoxProvider.unsubscribe(removed);
      this.twelveDataProvider.unsubscribe(removed);
    }
  }

  private broadcastToSubscribers(instrumentId: string, msg: WsServerMessage): void {
    const payload = JSON.stringify(msg);
    for (const ctx of this.clients) {
      if (ctx.ws.readyState === WebSocket.OPEN && ctx.subscriptions.has(instrumentId)) {
        try {
          ctx.ws.send(payload);
        } catch {
          // cleaned up on close/error
        }
      }
    }
  }

  private broadcastAll(msg: WsServerMessage): void {
    const payload = JSON.stringify(msg);
    for (const ctx of this.clients) {
      if (ctx.ws.readyState === WebSocket.OPEN) {
        try {
          ctx.ws.send(payload);
        } catch {
          // ignore
        }
      }
    }
  }

  private sendJson(ws: WebSocket, msg: WsServerMessage): void {
    if (ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify(msg));
      } catch {
        // ignore
      }
    }
  }

  getLatestLiveQuote(instrumentId: string): LiveMarketQuote | undefined {
    return this.latestQuotes.get(instrumentId);
  }

  getAllLatestLiveQuotes(): LiveMarketQuote[] {
    return Array.from(this.latestQuotes.values());
  }

  getProviderStatuses(): ProviderStatusEvent[] {
    return [
      this.cryptoProvider.getStatus(),
      this.upstoxProvider.getStatus(),
      this.twelveDataProvider.getStatus(),
    ];
  }

  getClientCount(): number {
    return this.clients.size;
  }

  shutdown(): void {
    if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
    if (this.staleInterval) clearInterval(this.staleInterval);
    if (this.delayedPollInterval) clearInterval(this.delayedPollInterval);
    this.cryptoProvider.disconnect();
    this.upstoxProvider.disconnect();
    this.twelveDataProvider.disconnect();
    this.wss?.close();
    this.wss = null;
  }
}

export const marketDataWsHub = new MarketDataWebSocketHub();

export function attachMarketDataWebSocket(httpServer: http.Server): MarketDataWebSocketHub {
  marketDataWsHub.attach(httpServer);
  return marketDataWsHub;
}
