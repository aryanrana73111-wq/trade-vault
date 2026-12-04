import {
  LiveMarketQuote,
  MarketDataStatus,
  MarketSessionInfo,
} from '../../types/investment';

export type ProviderStreamState =
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected'
  | 'auth_required';

export interface ProviderStatusEvent {
  providerId: string;
  providerName: string;
  state: ProviderStreamState;
  detail: string;
  lastTickAt: number | null;
  activeSubscriptions: number;
  updatedAt: number;
}

export interface MarketDataProviderAdapter {
  readonly id: string;
  readonly name: string;
  connect(): Promise<void>;
  subscribe(instrumentIds: string[]): void;
  unsubscribe(instrumentIds: string[]): void;
  disconnect(): void;
  onQuote(handler: (quote: LiveMarketQuote) => void): () => void;
  onStatus(handler: (status: ProviderStatusEvent) => void): () => void;
  getStatus(): ProviderStatusEvent;
}

export type WsClientMessage =
  | { type: 'subscribe'; instrumentIds: string[] }
  | { type: 'unsubscribe'; instrumentIds: string[] }
  | { type: 'ping'; ts?: number };

export type WsServerMessage =
  | {
      type: 'connected';
      serverTime: number;
      providers: ProviderStatusEvent[];
      sessions: MarketSessionInfo[];
    }
  | {
      type: 'snapshot';
      quotes: LiveMarketQuote[];
    }
  | {
      type: 'quote';
      quote: LiveMarketQuote;
    }
  | {
      type: 'stale';
      instrumentId: string;
      status: MarketDataStatus;
      detectedAt: number;
    }
  | {
      type: 'provider_status';
      provider: ProviderStatusEvent;
    }
  | {
      type: 'pong';
      ts: number;
      serverTime: number;
    }
  | {
      type: 'error';
      message: string;
    };
