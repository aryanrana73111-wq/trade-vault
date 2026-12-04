import React, { useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Bell,
  Clock,
  Scale,
  Edit3,
  Check,
  RefreshCw,
  Radio,
  TrendingUp,
  Flame,
  Layers,
  Globe,
  Coins,
  Landmark,
  BarChart3,
  ArrowRight,
} from 'lucide-react';
import { INVESTMENT_ASSET_CATALOG, CATALOG_BY_ID } from '@/config/investmentCatalog';
import { AssetMetadata, InvestmentAlertRule, InvestmentCategoryId } from '@/types/investment';
import { AssetCard } from '../AssetCard';
import { AssetLogo } from '../AssetLogo';
import { formatAssetPrice, formatShortTimestamp } from '@/lib/investmentFormat';
import { marketDataService } from '@/services/marketDataProvider';
import { InvestmentWorkspaceProps } from './workspaceTypes';

const PULSE_IDS = [
  'idx-nifty50',
  'idx-sensex',
  'idx-sp500',
  'idx-nasdaq',
  'met-gold',
  'met-silver',
  'cr-btc',
  'cr-eth',
  'cr-doge',
  'cr-ltc',
  'fx-usdinr',
  'fx-eurusd',
];

const LIVE_CRYPTO_SPOTLIGHT_IDS = ['cr-btc', 'cr-eth', 'cr-doge', 'cr-ltc', 'cr-sol', 'cr-xrp'];

type MoverFilterId = 'gainers' | 'losers' | 'most_active' | 'large_cap' | 'mid_cap' | 'small_cap';

const MOVER_FILTERS: { id: MoverFilterId; label: string }[] = [
  { id: 'gainers', label: 'Gainers' },
  { id: 'losers', label: 'Losers' },
  { id: 'most_active', label: 'Most Active' },
  { id: 'large_cap', label: 'Large Cap' },
  { id: 'mid_cap', label: 'Mid Cap' },
  { id: 'small_cap', label: 'Small Cap' },
];

const MAIN_CATEGORY_CARDS: {
  id: InvestmentCategoryId;
  featureId: string;
  title: string;
  subtitle: string;
  tone: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  {
    id: 'indian-markets',
    featureId: 'in-stocks',
    title: 'Indian Stocks (NSE & BSE)',
    subtitle: 'Complete synchronized NSE & BSE Mainboard, SME & Newly Listed IPO universe.',
    tone: 'tv-premium-card--green',
    icon: Landmark,
  },
  {
    id: 'us-markets',
    featureId: 'us-indices',
    title: 'US Stocks & ETFs',
    subtitle: 'NASDAQ & NYSE leaders, S&P 500, QQQ, VOO & 11 GICS sector ETFs.',
    tone: 'tv-premium-card--blue',
    icon: BarChart3,
  },
  {
    id: 'cryptocurrency',
    featureId: 'cr-prices',
    title: 'Cryptocurrency (24/7 Live)',
    subtitle: 'Real-time WebSocket stream for BTC, ETH, DOGE, LTC, SOL & XRP.',
    tone: 'tv-premium-card--purple',
    icon: Radio,
  },
  {
    id: 'forex-markets',
    featureId: 'fx-rates',
    title: 'Forex Markets',
    subtitle: 'EUR/USD, GBP/USD, USD/JPY, USD/INR crosses & Pip/Currency tools.',
    tone: 'tv-premium-card--teal',
    icon: Globe,
  },
  {
    id: 'metals-commodities',
    featureId: 'met-gold',
    title: 'Gold & Metals',
    subtitle: 'COMEX Gold (XAU), Silver (XAG), Platinum, Crude Oil & Copper.',
    tone: 'tv-premium-card--gold',
    icon: Coins,
  },
  {
    id: 'mutual-funds',
    featureId: 'mf-explorer',
    title: 'Mutual Funds & SIP',
    subtitle: 'Official AMFI India Daily EOD NAV, Direct vs Regular & SIP calculators.',
    tone: 'tv-premium-card--orange',
    icon: Layers,
  },
];

export const OverviewWorkspace: React.FC<InvestmentWorkspaceProps> = ({
  featureId,
  quotesMap,
  loadingQuotes,
  onRefreshQuotes,
  onOpenAsset,
  onNavigateFeature,
  watchlists,
  isWatchlisted,
  onQuickToggleWatchlist,
  onCreateWatchlist,
  onRenameWatchlist,
  onDeleteWatchlist,
  onUpdateWatchlistAssets,
  recentlyViewed,
  onClearRecentlyViewed,
  alertRules,
  alertEvents,
  onSaveAlertRule,
  onToggleAlertRule,
  onDeleteAlertRule,
  onEvaluateAlerts,
  compareAssetIds,
  onToggleCompare,
}) => {
  // Top Movers filter state
  const [moverFilter, setMoverFilter] = useState<MoverFilterId>('gainers');

  // Feature 4: Watchlist Manager State
  const [selectedWlId, setSelectedWlId] = useState<string>(() => watchlists[0]?.id || '');
  const [newWlName, setNewWlName] = useState('');
  const [renamingWlId, setRenamingWlId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [wlSearchAdd, setWlSearchAdd] = useState('');

  // Feature 5: Universal Search State
  const [searchQuery, setSearchQuery] = useState('');
  const [searchClassFilter, setSearchClassFilter] = useState('all');
  const [searchResults, setSearchResults] = useState<AssetMetadata[]>(
    INVESTMENT_ASSET_CATALOG.slice(0, 18)
  );
  const [searching, setSearching] = useState(false);

  // Feature 6: Price Alert Creator State
  const [alertAssetId, setAlertAssetId] = useState('cr-btc');
  const [alertCond, setAlertCond] = useState<InvestmentAlertRule['conditionType']>('price_above');
  const [alertVal, setAlertVal] = useState('');
  const [evalMessage, setEvalMessage] = useState<string | null>(null);

  const activeWatchlist = useMemo(
    () => watchlists.find((w) => w.id === selectedWlId) || watchlists[0],
    [watchlists, selectedWlId]
  );



  // Top Movers (Gainers, Losers, Most Active, Large Cap, Mid Cap, Small Cap) + Trending
  const { filteredMovers, trendingAssets } = useMemo(() => {
    const valid = INVESTMENT_ASSET_CATALOG.filter((a) => a.assetClass !== 'mutual_fund')
      .map((asset) => ({
        asset,
        quote: quotesMap.get(asset.id),
      }))
      .filter(
        (item) => item.quote && item.quote.price !== null && item.quote.changePercent !== null
      );

    let list = [...valid];
    if (moverFilter === 'gainers') {
      list.sort((a, b) => (b.quote!.changePercent || 0) - (a.quote!.changePercent || 0));
    } else if (moverFilter === 'losers') {
      list.sort((a, b) => (a.quote!.changePercent || 0) - (b.quote!.changePercent || 0));
    } else if (moverFilter === 'most_active') {
      list.sort((a, b) => (b.quote!.tradedValue || b.quote!.volume || 0) - (a.quote!.tradedValue || a.quote!.volume || 0));
    } else if (moverFilter === 'large_cap') {
      list = list
        .filter((x) => x.asset.marketCapTier === 'Large Cap')
        .sort((a, b) => Math.abs(b.quote!.changePercent || 0) - Math.abs(a.quote!.changePercent || 0));
    } else if (moverFilter === 'mid_cap') {
      list = list
        .filter((x) => x.asset.marketCapTier === 'Mid Cap')
        .sort((a, b) => Math.abs(b.quote!.changePercent || 0) - Math.abs(a.quote!.changePercent || 0));
    } else if (moverFilter === 'small_cap') {
      list = list
        .filter((x) => x.asset.marketCapTier === 'Small Cap')
        .sort((a, b) => Math.abs(b.quote!.changePercent || 0) - Math.abs(a.quote!.changePercent || 0));
    }

    // Trending criteria: objective composite of observed absolute % change and non-zero trading activity
    const trending = [...valid]
      .sort((a, b) => {
        const scoreA =
          Math.abs(a.quote!.changePercent || 0) * (a.quote!.tradedValue ? 1.25 : 1);
        const scoreB =
          Math.abs(b.quote!.changePercent || 0) * (b.quote!.tradedValue ? 1.25 : 1);
        return scoreB - scoreA;
      })
      .slice(0, 6);

    return {
      filteredMovers: list.slice(0, 8),
      trendingAssets: trending,
    };
  }, [quotesMap, moverFilter]);

  const handleRunSearch = async (q: string, cls: string) => {
    setSearching(true);
    try {
      const res = await marketDataService.searchAssets(q, cls);
      setSearchResults(res);
    } finally {
      setSearching(false);
    }
  };

  // ==================== FEATURE 2: GLOBAL MARKET PULSE ====================
  if (featureId === 'global-pulse') {
    const pulseAssets = PULSE_IDS.map((id) => CATALOG_BY_ID.get(id)).filter(
      Boolean
    ) as AssetMetadata[];
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
              Global Market Pulse
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Major Indian indices, US benchmarks, Precious Metals, 24/7 Live Crypto & Key FX pairs.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onRefreshQuotes(PULSE_IDS)}
            disabled={loadingQuotes}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-white/10 hover:border-[var(--accent)] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingQuotes ? 'animate-spin' : ''}`} />
            Refresh Pulse
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {pulseAssets.map((asset) => (
            <AssetCard
              key={asset.id}
              asset={asset}
              quote={quotesMap.get(asset.id)}
              isWatchlisted={isWatchlisted(asset.id)}
              isCompared={compareAssetIds.includes(asset.id)}
              onToggleWatchlist={onQuickToggleWatchlist}
              onToggleCompare={onToggleCompare}
              onSelect={onOpenAsset}
            />
          ))}
        </div>
      </div>
    );
  }

  // ==================== FEATURE 3: RECENTLY VIEWED ASSETS ====================
  if (featureId === 'recently-viewed') {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
              Recently Viewed Assets
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Your persistent cross-market inspection trail synced to your TradeVault account.
            </p>
          </div>
          {recentlyViewed.length > 0 && (
            <button
              type="button"
              onClick={onClearRecentlyViewed}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> Clear History
            </button>
          )}
        </div>

        {recentlyViewed.length === 0 ? (
          <div className="p-10 text-center rounded-xl border border-dashed border-slate-200 dark:border-white/10 text-xs text-slate-500">
            Click any stock, mutual fund, ETF, metal, forex pair, or cryptocurrency card to record it here.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {recentlyViewed.map((rv) => {
              const asset = CATALOG_BY_ID.get(rv.assetId) || {
                id: rv.assetId,
                symbol: rv.symbol,
                providerSymbol: rv.symbol,
                name: rv.name,
                assetClass: rv.assetClass,
                exchange: 'Market',
                currency: 'USD',
              };
              return (
                <AssetCard
                  key={rv.id}
                  asset={asset}
                  quote={quotesMap.get(asset.id)}
                  isWatchlisted={isWatchlisted(asset.id)}
                  isCompared={compareAssetIds.includes(asset.id)}
                  onToggleWatchlist={onQuickToggleWatchlist}
                  onToggleCompare={onToggleCompare}
                  onSelect={onOpenAsset}
                />
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // ==================== FEATURE 4: PERSONAL WATCHLISTS ====================
  if (featureId === 'watchlists') {
    const wlAssets = (activeWatchlist?.assetIds || [])
      .map((id) => CATALOG_BY_ID.get(id))
      .filter(Boolean) as AssetMetadata[];

    const addCandidates = wlSearchAdd.trim()
      ? INVESTMENT_ASSET_CATALOG.filter(
          (a) =>
            !activeWatchlist?.assetIds.includes(a.id) &&
            (a.symbol.toLowerCase().includes(wlSearchAdd.toLowerCase()) ||
              a.name.toLowerCase().includes(wlSearchAdd.toLowerCase()))
        ).slice(0, 6)
      : [];

    const moveAsset = (idx: number, dir: -1 | 1) => {
      if (!activeWatchlist) return;
      const next = [...activeWatchlist.assetIds];
      const targetIdx = idx + dir;
      if (targetIdx < 0 || targetIdx >= next.length) return;
      [next[idx], next[targetIdx]] = [next[targetIdx], next[idx]];
      onUpdateWatchlistAssets(activeWatchlist.id, next);
    };

    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
              Personal Investment Watchlists
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Create multiple watchlists, reorder tracked symbols, rename or compare across lists.
            </p>
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newWlName.trim()) return;
              await onCreateWatchlist(newWlName.trim());
              setNewWlName('');
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={newWlName}
              onChange={(e) => setNewWlName(e.target.value)}
              placeholder="New watchlist name..."
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232]"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-bold bg-[var(--accent)] text-[var(--accent-foreground)] cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" /> Create
            </button>
          </form>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {watchlists.map((wl) => {
            const isSel = wl.id === activeWatchlist?.id;
            return (
              <div
                key={wl.id}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                  isSel
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent-border)]'
                    : 'bg-white dark:bg-[#1b2232] border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300'
                }`}
              >
                {renamingWlId === wl.id ? (
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      className="w-28 px-1.5 py-0.5 text-xs rounded border border-slate-300 dark:border-white/20 bg-white dark:bg-slate-900"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        if (renameDraft.trim()) await onRenameWatchlist(wl.id, renameDraft.trim());
                        setRenamingWlId(null);
                      }}
                      className="text-emerald-600 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setSelectedWlId(wl.id)}
                      className="cursor-pointer"
                    >
                      {wl.name} ({wl.assetIds.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingWlId(wl.id);
                        setRenameDraft(wl.name);
                      }}
                      className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                      title="Rename watchlist"
                    >
                      <Edit3 className="w-3 h-3" />
                    </button>
                    {watchlists.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteWatchlist(wl.id)}
                        className="text-slate-400 hover:text-rose-500 cursor-pointer"
                        title="Delete watchlist"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>

        {activeWatchlist && (
          <div className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="relative flex-1 max-w-md">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={wlSearchAdd}
                  onChange={(e) => setWlSearchAdd(e.target.value)}
                  placeholder={`Search & add asset to "${activeWatchlist.name}"...`}
                  className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
                />
              </div>
              {wlAssets.length >= 2 && (
                <button
                  type="button"
                  onClick={() => onNavigateFeature('research', 'res-compare', wlAssets[0].id)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-[var(--accent-border)] text-[var(--accent)] bg-[var(--accent-soft)] cursor-pointer"
                >
                  <Scale className="w-3.5 h-3.5" /> Compare List Performance
                </button>
              )}
            </div>

            {addCandidates.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1">
                {addCandidates.map((cand) => (
                  <button
                    key={cand.id}
                    type="button"
                    onClick={() => {
                      onUpdateWatchlistAssets(activeWatchlist.id, [
                        ...activeWatchlist.assetIds,
                        cand.id,
                      ]);
                      setWlSearchAdd('');
                    }}
                    className="flex items-center justify-between gap-2 p-2 rounded-lg border border-slate-200 dark:border-white/10 hover:border-[var(--accent)] text-left cursor-pointer text-xs"
                  >
                    <span className="font-bold truncate">
                      {cand.symbol} · <span className="font-normal text-slate-500">{cand.name}</span>
                    </span>
                    <Plus className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                  </button>
                ))}
              </div>
            )}

            {wlAssets.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                This watchlist is empty. Search above or click the star icon on any asset card.
              </div>
            ) : (
              <div className="space-y-2">
                {wlAssets.map((asset, idx) => {
                  const q = quotesMap.get(asset.id);
                  return (
                    <div
                      key={asset.id}
                      onClick={() => onOpenAsset(asset, q)}
                      className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-white/10 hover:border-[var(--accent-border)] bg-slate-50/70 dark:bg-[#171d2b] cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <AssetLogo
                          assetId={asset.id}
                          symbol={asset.symbol}
                          name={asset.name}
                          assetClass={asset.assetClass}
                          providerLogoUrl={q?.logoUrl}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {asset.symbol} ·{' '}
                            <span className="font-normal text-slate-500">{asset.name}</span>
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {asset.exchange} · {q?.dataStatus?.toUpperCase() || 'PENDING'}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right font-mono tabular-nums">
                          <div className="text-xs font-bold text-slate-900 dark:text-white">
                            {formatAssetPrice(
                              q?.price ?? null,
                              q?.currency || asset.currency,
                              asset.assetClass
                            )}
                          </div>
                          {q?.changePercent !== null && q?.changePercent !== undefined && (
                            <div
                              className={`text-[11px] font-bold ${
                                q.changePercent >= 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {q.changePercent >= 0 ? '+' : ''}
                              {q.changePercent.toFixed(2)}%
                            </div>
                          )}
                        </div>
                        <div
                          className="flex items-center gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => moveAsset(idx, -1)}
                            disabled={idx === 0}
                            className="p-1 rounded hover:bg-slate-200 dark:hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                            title="Move up"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveAsset(idx, 1)}
                            disabled={idx === wlAssets.length - 1}
                            className="p-1 rounded hover:bg-slate-200 dark:hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                            title="Move down"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateWatchlistAssets(
                                activeWatchlist.id,
                                activeWatchlist.assetIds.filter((i) => i !== asset.id)
                              )
                            }
                            className="p-1 rounded text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                            title="Remove"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // ==================== FEATURE 5: UNIVERSAL ASSET SEARCH ====================
  if (featureId === 'universal-search') {
    const classOptions = [
      { id: 'all', label: 'All Markets' },
      { id: 'indian_equity', label: 'India Stocks' },
      { id: 'us_equity', label: 'US Stocks' },
      { id: 'us_etf', label: 'US ETFs' },
      { id: 'mutual_fund', label: 'Mutual Funds' },
      { id: 'crypto', label: 'Crypto' },
      { id: 'forex', label: 'Forex' },
      { id: 'metal', label: 'Metals' },
    ];

    return (
      <div className="space-y-5">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
            Universal Asset Search
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Search verified Indian & US stocks, ETFs, mutual funds, currency pairs, metals, and
            cryptocurrencies.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleRunSearch(searchQuery, searchClassFilter);
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                handleRunSearch(e.target.value, searchClassFilter);
              }}
              placeholder="Search ticker, company, AMFI scheme, BTC, DOGE, LTC, Gold, EUR/USD..."
              className="w-full pl-9 pr-3 py-2.5 text-xs rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232]"
            />
          </div>
          <select
            value={searchClassFilter}
            onChange={(e) => {
              setSearchClassFilter(e.target.value);
              handleRunSearch(searchQuery, e.target.value);
            }}
            className="px-3 py-2.5 text-xs rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232]"
          >
            {classOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </form>

        {searching ? (
          <div className="py-8 text-center text-xs text-slate-500">
            Searching exchanges & AMFI catalog...
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {searchResults.map((asset) => (
              <AssetCard
                key={asset.id}
                asset={asset}
                quote={quotesMap.get(asset.id)}
                isWatchlisted={isWatchlisted(asset.id)}
                isCompared={compareAssetIds.includes(asset.id)}
                onToggleWatchlist={onQuickToggleWatchlist}
                onToggleCompare={onToggleCompare}
                onSelect={onOpenAsset}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  // ==================== FEATURE 6: PRICE ALERTS & NOTIFICATIONS ====================
  if (featureId === 'price-alerts') {
    const selectedAsset = CATALOG_BY_ID.get(alertAssetId) || INVESTMENT_ASSET_CATALOG[0];

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
              Price Alerts & Notifications
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Create persistent alert rules evaluated directly against real fetched & streaming quotes.
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              const count = await onEvaluateAlerts();
              setEvalMessage(
                count > 0
                  ? `${count} alert rule(s) triggered against latest quotes!`
                  : 'Evaluated all active rules against latest quotes — no thresholds crossed.'
              );
              setTimeout(() => setEvalMessage(null), 5000);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-[var(--accent)] text-[var(--accent-foreground)] cursor-pointer"
          >
            <Bell className="w-3.5 h-3.5" /> Evaluate Rules Now
          </button>
        </div>

        {evalMessage && (
          <div className="p-3 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-xs font-semibold text-[var(--accent)]">
            {evalMessage}
          </div>
        )}

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const val = parseFloat(alertVal);
            if (!Number.isFinite(val) || val <= 0) return;
            await onSaveAlertRule({
              assetId: selectedAsset.id,
              symbol: selectedAsset.symbol,
              assetName: selectedAsset.name,
              conditionType: alertCond,
              thresholdValue: val,
              active: true,
              dataSource: quotesMap.get(selectedAsset.id)?.provider || selectedAsset.exchange,
            });
            setAlertVal('');
          }}
          className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
        >
          <div>
            <label className="block text-[11px] font-semibold mb-1">Asset</label>
            <select
              value={alertAssetId}
              onChange={(e) => setAlertAssetId(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border"
            >
              {INVESTMENT_ASSET_CATALOG.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.symbol} — {a.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold mb-1">Condition</label>
            <select
              value={alertCond}
              onChange={(e) => setAlertCond(e.target.value as any)}
              className="w-full px-3 py-2 text-xs rounded-xl border"
            >
              <option value="price_above">Price Above</option>
              <option value="price_below">Price Below</option>
              <option value="pct_move_abs">% Move Exceeds (±)</option>
              <option value="daily_high">Crosses Daily High Threshold</option>
              <option value="daily_low">Crosses Daily Low Threshold</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold mb-1">
              Threshold ({alertCond === 'pct_move_abs' ? '%' : selectedAsset.currency})
            </label>
            <input
              type="number"
              step="any"
              required
              value={alertVal}
              onChange={(e) => setAlertVal(e.target.value)}
              placeholder={
                quotesMap.get(selectedAsset.id)?.price
                  ? String(quotesMap.get(selectedAsset.id)?.price)
                  : 'Enter value'
              }
              className="w-full px-3 py-2 text-xs font-mono rounded-xl border"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl text-xs font-bold bg-[var(--accent)] text-[var(--accent-foreground)] cursor-pointer"
          >
            Add Alert Rule
          </button>
        </form>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Your Alert Rules ({alertRules.length})
            </h3>
            {alertRules.length === 0 ? (
              <p className="text-xs text-slate-500">No rules created yet.</p>
            ) : (
              <div className="space-y-2">
                {alertRules.map((r) => (
                  <div
                    key={r.id}
                    className="p-3 rounded-xl border border-slate-200 dark:border-white/10 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {r.symbol} · {r.conditionType.replace(/_/g, ' ')} {r.thresholdValue}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        Triggered {r.triggeredCount}x · Source: {r.dataSource}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleAlertRule(r.id, !r.active)}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                          r.active
                            ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                            : 'bg-slate-200 dark:bg-white/10 text-slate-500'
                        }`}
                      >
                        {r.active ? 'Active' : 'Paused'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteAlertRule(r.id)}
                        className="p-1 text-rose-500 hover:bg-rose-500/10 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Triggered Alert History ({alertEvents.length})
            </h3>
            {alertEvents.length === 0 ? (
              <p className="text-xs text-slate-500">
                No alerts triggered yet. Click "Evaluate Rules Now" to check live prices against
                your rules.
              </p>
            ) : (
              <div className="space-y-2">
                {alertEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="p-3 rounded-xl border border-amber-500/25 bg-amber-500/5 text-xs space-y-0.5"
                  >
                    <div className="font-bold text-slate-900 dark:text-white">{ev.message}</div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {formatShortTimestamp(new Date(ev.triggeredAt).toISOString())} ·{' '}
                      {ev.dataSource}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ==================== FEATURE 1: PREMIUM INVESTMENT CENTER OVERVIEW ====================
  const liveCryptoAssets = LIVE_CRYPTO_SPOTLIGHT_IDS.map((id) => CATALOG_BY_ID.get(id)).filter(
    Boolean
  ) as AssetMetadata[];

  return (
    <div className="space-y-6">
      {/* 1. Live 24/7 Cryptocurrency Streaming Strip (Genuine WebSocket Ticks) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4 text-emerald-500 animate-pulse" />
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              Live 24/7 Crypto Stream
            </h2>
            <span className="text-[11px] font-mono text-slate-500 hidden sm:inline">
              · Real-time exchange WebSocket ticks
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigateFeature('cryptocurrency', 'cr-prices')}
            className="text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer whitespace-nowrap"
          >
            All Crypto →
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {liveCryptoAssets.map((asset) => (
            <AssetCard
              key={asset.id}
              asset={asset}
              quote={quotesMap.get(asset.id)}
              isWatchlisted={isWatchlisted(asset.id)}
              isCompared={compareAssetIds.includes(asset.id)}
              onToggleWatchlist={onQuickToggleWatchlist}
              onToggleCompare={onToggleCompare}
              onSelect={onOpenAsset}
            />
          ))}
        </div>
      </section>

      {/* 3. Top Movers Today with Interactive Filter Controls */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-[var(--accent)]" />
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              Top Movers Today
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {MOVER_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setMoverFilter(f.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                  moverFilter === f.id
                    ? 'bg-[var(--accent)] text-[var(--accent-foreground)] border-transparent'
                    : 'bg-white dark:bg-[#1b2232] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:border-[var(--accent-border)]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {filteredMovers.length === 0 ? (
          <div className="p-8 text-center rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] text-xs text-slate-500">
            Loading verified exchange quotes across Indian, US, Forex, Metals & Crypto markets...
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {filteredMovers.map(({ asset, quote }) => (
              <AssetCard
                key={asset.id}
                asset={asset}
                quote={quote}
                isWatchlisted={isWatchlisted(asset.id)}
                isCompared={compareAssetIds.includes(asset.id)}
                onToggleWatchlist={onQuickToggleWatchlist}
                onToggleCompare={onToggleCompare}
                onSelect={onOpenAsset}
                compact
              />
            ))}
          </div>
        )}
      </section>

      {/* 4. Recently Viewed Compact Logo Cards */}
      {recentlyViewed.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[var(--accent)]" />
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                Recently Viewed
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateFeature('overview', 'recently-viewed')}
              className="text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer"
            >
              View History →
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
            {recentlyViewed.slice(0, 8).map((rv) => {
              const asset: AssetMetadata = CATALOG_BY_ID.get(rv.assetId) || {
                id: rv.assetId,
                symbol: rv.symbol,
                providerSymbol: rv.assetClass === 'indian_equity' ? `${rv.symbol}.NS` : rv.symbol,
                name: rv.name,
                assetClass: rv.assetClass,
                exchange: rv.assetClass === 'indian_equity' ? 'NSE' : 'Market',
                currency: rv.assetClass === 'indian_equity' || rv.assetClass === 'mutual_fund' ? 'INR' : 'USD',
              };
              const q = quotesMap.get(asset.id);
              return (
                <button
                  key={rv.id}
                  type="button"
                  onClick={() => onOpenAsset(asset, q)}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] hover:border-[var(--accent)] text-left cursor-pointer transition-colors min-w-0"
                >
                  <AssetLogo
                    assetId={asset.id}
                    symbol={asset.symbol}
                    name={asset.name}
                    assetClass={asset.assetClass}
                    providerLogoUrl={q?.logoUrl}
                    size="sm"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {asset.symbol}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
                      {formatAssetPrice(q?.price ?? null, q?.currency || asset.currency, asset.assetClass)}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 5. Trending Assets (Explicit Documented Criteria) */}
      <section className="space-y-3">
        <div>
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-amber-500" />
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              Trending Assets
            </h2>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Ranking criteria: Highest absolute session/24h percentage movement weighted by observed
            exchange trading activity across active feeds.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {trendingAssets.map(({ asset, quote }) => (
            <AssetCard
              key={asset.id}
              asset={asset}
              quote={quote}
              isWatchlisted={isWatchlisted(asset.id)}
              isCompared={compareAssetIds.includes(asset.id)}
              onToggleWatchlist={onQuickToggleWatchlist}
              onToggleCompare={onToggleCompare}
              onSelect={onOpenAsset}
              compact
            />
          ))}
        </div>
      </section>

      {/* 6. Main Asset Categories (Premium Cards) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
            Explore Asset Classes & Research Tools
          </h2>
          <button
            type="button"
            onClick={() => onNavigateFeature('calculators-planning', 'calc-sip')}
            className="text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer"
          >
            SIP & Planning Calculators →
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {MAIN_CATEGORY_CARDS.map((cat) => {
            const Icon = cat.icon;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onNavigateFeature(cat.id, cat.featureId)}
                className={`tv-premium-card tv-premium-card--glow tv-premium-card--interactive ${cat.tone} text-left`}
              >
                <div className="tv-premium-card__content p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
                      <Icon className="w-4 h-4" />
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-400" />
                  </div>
                  <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                    {cat.title}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {cat.subtitle}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};
