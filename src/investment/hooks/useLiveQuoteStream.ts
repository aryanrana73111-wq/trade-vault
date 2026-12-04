import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { MarketQuote } from '@/types/investment';
import {
  liveQuoteStore,
  LiveQuoteEntry,
  StreamMetaSnapshot,
  TickDirection,
} from '@/investment/stores/liveQuoteStore';

/**
 * Subscribes a workspace/view to a list of instrument IDs over the shared WebSocket connection.
 * Uses reference counting so navigating between sections never drops active streams or opens duplicates.
 */
export function useLiveQuoteStream(instrumentIds: string[]): StreamMetaSnapshot & {
  reconnect: () => void;
} {
  const key = instrumentIds.filter(Boolean).sort().join(',');

  useEffect(() => {
    if (!key) return;
    const ids = key.split(',');
    return liveQuoteStore.subscribeInstruments(ids);
  }, [key]);

  const meta = useSyncExternalStore(
    (cb) => liveQuoteStore.subscribeMetaListener(cb),
    () => liveQuoteStore.getMetaSnapshot(),
    () => liveQuoteStore.getMetaSnapshot()
  );

  const reconnect = useCallback(() => {
    liveQuoteStore.reconnectNow();
  }, []);

  return {
    ...meta,
    reconnect,
  };
}

/**
 * Fine-grained per-instrument quote selector.
 * A live BTC tick ONLY re-renders components calling useLiveQuote('cr-btc') —
 * never re-rendering the parent list or unrelated stock/MF cards.
 */
export function useLiveQuote(
  instrumentId: string,
  fallbackQuote?: MarketQuote
): {
  quote: MarketQuote | undefined;
  tickDirection: TickDirection;
  tickSeq: number;
  previousPrice: number | null;
} {
  const entry: LiveQuoteEntry | undefined = useSyncExternalStore(
    useCallback(
      (cb) => liveQuoteStore.subscribeInstrumentListener(instrumentId, cb),
      [instrumentId]
    ),
    () => liveQuoteStore.getEntry(instrumentId),
    () => liveQuoteStore.getEntry(instrumentId)
  );

  if (entry) {
    return {
      quote: entry.quote,
      tickDirection: entry.tickDirection,
      tickSeq: entry.tickSeq,
      previousPrice: entry.previousPrice,
    };
  }

  return {
    quote: fallbackQuote,
    tickDirection: null,
    tickSeq: 0,
    previousPrice: null,
  };
}

export function useStreamConnectionStatus(): StreamMetaSnapshot & {
  reconnect: () => void;
} {
  const meta = useSyncExternalStore(
    (cb) => liveQuoteStore.subscribeMetaListener(cb),
    () => liveQuoteStore.getMetaSnapshot(),
    () => liveQuoteStore.getMetaSnapshot()
  );
  const reconnect = useCallback(() => {
    liveQuoteStore.reconnectNow();
  }, []);
  return { ...meta, reconnect };
}
