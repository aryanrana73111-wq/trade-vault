import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Database,
  RefreshCw,
  Search,
  Star,
} from 'lucide-react';
import {
  AssetMetadata,
  IndianUniverseStats,
  InvestmentInstrument,
  MarketQuote,
} from '@/types/investment';
import { marketDataService } from '@/services/marketDataProvider';
import { useLiveQuote, useLiveQuoteStream } from '@/investment/hooks/useLiveQuoteStream';
import { liveQuoteStore } from '@/investment/stores/liveQuoteStore';
import { AssetLogo } from './AssetLogo';
import { formatAssetPrice, getFreshnessMeta } from '@/lib/investmentFormat';

interface IndianUniverseExplorerProps {
  onOpenAsset: (asset: AssetMetadata, quote?: MarketQuote) => void;
  isWatchlisted: (assetId: string) => boolean;
  onQuickToggleWatchlist: (assetId: string) => void;
}

export const IndianUniverseExplorer: React.FC<IndianUniverseExplorerProps> = ({
  onOpenAsset,
  isWatchlisted,
  onQuickToggleWatchlist,
}) => {
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [exchange, setExchange] = useState<'ALL' | 'NSE' | 'BSE'>('ALL');
  const [board, setBoard] = useState<'ALL' | 'Mainboard' | 'SME' | 'Newly Listed'>('ALL');
  const [page, setPage] = useState(1);
  const limit = 24;

  const [items, setItems] = useState<InvestmentInstrument[]>([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState<IndianUniverseStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [pageQuotes, setPageQuotes] = useState<Record<string, MarketQuote>>({});

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
      setPage(1);
    }, 220);
    return () => window.clearTimeout(t);
  }, [query]);

  const loadUniverse = useCallback(async () => {
    setLoading(true);
    try {
      const res = await marketDataService.getIndianUniverse({
        q: debouncedQuery,
        exchange,
        board,
        page,
        limit,
      });
      setItems(res.results || []);
      setTotal(res.total || 0);
      setStats(res.stats || null);

      const ids = (res.results || []).map((r) => r.assetId);
      if (ids.length > 0) {
        marketDataService
          .getBatchQuotes({ ids })
          .then((quotes) => {
            liveQuoteStore.seedQuotes(quotes);
            const m: Record<string, MarketQuote> = {};
            quotes.forEach((q) => {
              m[q.id] = q;
            });
            setPageQuotes(m);
          })
          .catch(() => {});
      } else {
        setPageQuotes({});
      }
    } catch (err) {
      console.warn('Indian universe load warning:', err);
    } finally {
      setLoading(false);
    }
  }, [debouncedQuery, exchange, board, page]);

  useEffect(() => {
    loadUniverse();
  }, [loadUniverse]);

  useLiveQuoteStream(items.map((it) => it.assetId));

  const handleManualSync = async () => {
    setSyncing(true);
    try {
      const nextStats = await marketDataService.syncIndianUniverse();
      if (nextStats) setStats(nextStats);
      await loadUniverse();
    } finally {
      setSyncing(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / limit));

  const toAssetMeta = (item: InvestmentInstrument): AssetMetadata => ({
    id: item.assetId,
    symbol: item.symbol,
    providerSymbol: item.providerSymbol,
    name: item.name,
    shortName: item.shortName,
    assetClass: 'indian_equity',
    exchange: item.exchange || 'NSE',
    isin: item.isin || undefined,
    bseCode: item.bseCode,
    segment: item.segment,
    board: item.board,
    listingDate: item.listingDate,
    faceValue: item.faceValue,
    lotSize: item.lotSize,
    tickSize: item.tickSize,
    providerInstrumentKey: item.providerInstrumentKey,
    listingStatus: item.listingStatus,
    currency: item.currency || 'INR',
    sector: item.sector,
    industry: item.industry,
    website: item.website,
  });

  return (
    <div className="space-y-4">
      {/* Header & Official Exchange Master Telemetry */}
      <div className="tv-premium-card rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#171d2c] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
              Complete Indian Listed Stock Universe (NSE &amp; BSE)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Synchronized authoritative exchange equity master — Mainboard, SME &amp; newly listed IPOs (ETFs, debt &amp; derivatives excluded).
            </p>
          </div>
          <button
            type="button"
            onClick={handleManualSync}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#131824] hover:border-[var(--accent)] cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing Master...' : 'Refresh Master'}
          </button>
        </div>

        {/* Clean Unboxed Sync Stats Strip */}
        {stats && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] font-mono text-slate-600 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-white/5">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
              <Database className="w-3.5 h-3.5 text-[var(--accent)]" />
              {stats.totalActiveEquities.toLocaleString()} Active Listings
            </span>
            <span aria-hidden="true">·</span>
            <span>NSE Mainboard: <strong className="text-slate-900 dark:text-white">{stats.nseMainboardCount.toLocaleString()}</strong></span>
            <span aria-hidden="true">·</span>
            <span>NSE SME: <strong className="text-slate-900 dark:text-white">{stats.nseSmeCount.toLocaleString()}</strong></span>
            <span aria-hidden="true">·</span>
            <span>BSE Mainboard: <strong className="text-slate-900 dark:text-white">{stats.bseMainboardCount.toLocaleString()}</strong></span>
            <span aria-hidden="true">·</span>
            <span>BSE SME: <strong className="text-slate-900 dark:text-white">{stats.bseSmeCount.toLocaleString()}</strong></span>
            <span aria-hidden="true">·</span>
            <span>Recent Listings: <strong className="text-emerald-600 dark:text-emerald-400">{stats.newlyListedCount}</strong></span>
            {stats.lastSyncAt && (
              <>
                <span aria-hidden="true">·</span>
                <span>Synced {new Date(stats.lastSyncAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
              </>
            )}
          </div>
        )}

        {/* Filter Controls */}
        <div className="flex flex-col md:flex-row md:items-center gap-3 pt-1">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter all NSE/BSE equities by name, symbol, BSE code, or ISIN (e.g. Jio, VI, INE002A01018)..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#131824] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-0.5 p-1 rounded-xl bg-slate-100 dark:bg-[#131824] border border-slate-200 dark:border-white/10">
              {(['ALL', 'NSE', 'BSE'] as const).map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => {
                    setExchange(ex);
                    setPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    exchange === ex
                      ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {ex === 'ALL' ? 'All Exchanges' : ex}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-0.5 p-1 rounded-xl bg-slate-100 dark:bg-[#131824] border border-slate-200 dark:border-white/10">
              {(['ALL', 'Mainboard', 'SME', 'Newly Listed'] as const).map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => {
                    setBoard(b);
                    setPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                    board === b
                      ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {b === 'ALL' ? 'All Boards' : b}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Results Grid */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {Array.from({ length: 9 }).map((_, idx) => (
            <div
              key={idx}
              className="h-24 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#151d32] animate-pulse"
            />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="p-8 text-center rounded-2xl border border-dashed border-slate-300 dark:border-white/15 text-xs text-slate-500 dark:text-slate-400">
          No active Indian equity listings matched the current filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {items.map((item) => (
            <IndianUniverseCard
              key={`${item.assetId}-${item.exchange}`}
              item={item}
              fallbackQuote={pageQuotes[item.assetId]}
              watched={isWatchlisted(item.assetId)}
              onOpenAsset={onOpenAsset}
              onQuickToggleWatchlist={onQuickToggleWatchlist}
              toAssetMeta={toAssetMeta}
            />
          ))}
        </div>
      )}

      {/* Server-Side Pagination Controls */}
      <div className="flex items-center justify-between gap-3 pt-2 text-xs text-slate-500 dark:text-slate-400">
        <span>
          Showing {items.length > 0 ? (page - 1) * limit + 1 : 0}–
          {Math.min(page * limit, total)} of <strong className="text-slate-900 dark:text-white">{total.toLocaleString()}</strong> active equities
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#171d2c] disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" /> Prev
          </button>
          <span className="px-2 font-mono font-semibold text-slate-800 dark:text-slate-200">
            {page} / {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#171d2c] disabled:opacity-40 cursor-pointer"
          >
            Next <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};

const IndianUniverseCard: React.FC<{
  item: InvestmentInstrument;
  fallbackQuote?: MarketQuote;
  watched: boolean;
  onOpenAsset: (asset: AssetMetadata, quote?: MarketQuote) => void;
  onQuickToggleWatchlist: (assetId: string) => void;
  toAssetMeta: (item: InvestmentInstrument) => AssetMetadata;
}> = ({ item, fallbackQuote, watched, onOpenAsset, onQuickToggleWatchlist, toAssetMeta }) => {
  const { quote: liveQuote, tickDirection, tickSeq } = useLiveQuote(item.assetId, fallbackQuote);
  const q = liveQuote || fallbackQuote;
  const pct = q?.changePercent ?? null;
  const freshness = getFreshnessMeta(q?.dataStatus || 'unavailable', q?.delayMinutes);
  const flashClass =
    tickDirection === 'up' ? 'price-flash-up' : tickDirection === 'down' ? 'price-flash-down' : '';
  const assetMeta = toAssetMeta(item);

  return (
    <div
      onClick={() => onOpenAsset(assetMeta, q)}
      className="financial-card p-3.5 hover:border-[var(--accent)] transition-all cursor-pointer flex flex-col justify-between gap-2.5"
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <AssetLogo
            assetId={item.assetId}
            symbol={item.symbol}
            name={item.name}
            assetClass="indian_equity"
            size="sm"
          />
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
              {item.name}
            </div>
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
              {item.symbol} · {item.exchange}
              {item.board ? ` · ${item.board}` : ''}
              {item.bseCode ? ` · BSE ${item.bseCode}` : ''}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onQuickToggleWatchlist(item.assetId);
          }}
          aria-label={watched ? 'Remove from watchlist' : 'Add to watchlist'}
          className={`p-1.5 rounded-lg cursor-pointer shrink-0 transition-colors ${
            watched
              ? 'text-amber-500 bg-amber-500/10'
              : 'text-slate-400 hover:text-amber-500'
          }`}
        >
          <Star className={`w-3.5 h-3.5 ${watched ? 'fill-amber-400 text-amber-500' : ''}`} />
        </button>
      </div>

      <div className="flex items-end justify-between gap-2 pt-2 border-t border-slate-100 dark:border-white/5">
        <div className="text-[10px] font-mono text-slate-400 dark:text-slate-500 truncate">
          {item.isin || 'Active Equity'}
          {item.listingDate ? ` · Listed ${item.listingDate}` : ''}
        </div>
        <div className="text-right font-mono tabular-nums shrink-0 flex items-center gap-2">
          <div>
            <div key={tickSeq} className={`text-xs sm:text-sm font-bold text-slate-900 dark:text-white rounded px-0.5 ${flashClass}`}>
              {formatAssetPrice(q?.price ?? null, 'INR', 'indian_equity')}
            </div>
            {pct !== null && (
              <div
                className={`text-[10px] font-bold ${
                  pct >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {pct >= 0 ? '+' : ''}
                {pct.toFixed(2)}% · {freshness.label}
              </div>
            )}
          </div>
          <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" />
        </div>
      </div>
    </div>
  );
};
