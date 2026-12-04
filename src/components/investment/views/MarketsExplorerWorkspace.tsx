import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, Coins, Info, RefreshCw } from 'lucide-react';
import { INVESTMENT_ASSET_CATALOG, CATALOG_BY_ID } from '@/config/investmentCatalog';
import { HistoricalBar, PerformanceAnalytics } from '@/types/investment';
import { AssetCard } from '../AssetCard';
import { AssetLogo } from '../AssetLogo';
import { InvestmentChart } from '../InvestmentChart';
import { IndianUniverseExplorer } from '../IndianUniverseExplorer';
import {
  formatAssetPrice,
  formatCompactNumber,
  getFreshnessMeta,
} from '@/lib/investmentFormat';
import { marketDataService } from '@/services/marketDataProvider';
import { InvestmentWorkspaceProps } from './workspaceTypes';

export const MarketsExplorerWorkspace: React.FC<InvestmentWorkspaceProps> = ({
  featureId,
  quotesMap,
  onOpenAsset,
  isWatchlisted,
  onQuickToggleWatchlist,
  compareAssetIds,
  onToggleCompare,
  onNavigateFeature,
}) => {
  // India Filters
  const [inCapFilter, setInCapFilter] = useState<'All' | 'Large Cap' | 'Mid Cap' | 'Small Cap'>('All');
  const [inSectorFilter, setInSectorFilter] = useState<string>('All');
  // US Filters
  const [usExchFilter, setUsExchFilter] = useState<'All' | 'NASDAQ' | 'NYSE'>('All');
  const [usSectorFilter, setUsSectorFilter] = useState<string>('All');
  // US Earnings Calendar
  const [earningsState, setEarningsState] = useState<{
    loading: boolean;
    available: boolean;
    provider: string;
    reason?: string;
    events: any[];
  }>({ loading: false, available: false, provider: '', events: [] });

  // Mutual Fund Filters & NAV History
  const [mfCatFilter, setMfCatFilter] = useState<string>('All');
  const [selectedMfId, setSelectedMfId] = useState<string>('mf-122639');
  const [mfRange, setMfRange] = useState<string>('5y');
  const [mfBars, setMfBars] = useState<HistoricalBar[]>([]);
  const [mfMetrics, setMfMetrics] = useState<PerformanceAnalytics | null>(null);
  const [loadingMf, setLoadingMf] = useState(false);

  // Commodity Summary 1W / 1M returns
  const [commodityHist, setCommodityHist] = useState<Record<string, { w1: number | null; m1: number | null }>>({});

  useEffect(() => {
    if (featureId !== 'us-earnings') return;
    let active = true;
    setEarningsState((prev) => ({ ...prev, loading: true }));
    marketDataService
      .getEarningsCalendar()
      .then((res) => {
        if (!active) return;
        setEarningsState({
          loading: false,
          available: res.available,
          provider: res.provider,
          reason: res.reason,
          events: res.events || [],
        });
      })
      .catch(() => {
        if (active) setEarningsState((p) => ({ ...p, loading: false, available: false }));
      });
    return () => {
      active = false;
    };
  }, [featureId]);

  useEffect(() => {
    if (featureId !== 'mf-nav-history') return;
    let active = true;
    setLoadingMf(true);
    marketDataService
      .getHistoricalWithMetrics(selectedMfId, mfRange)
      .then((res) => {
        if (!active) return;
        setMfBars(res.bars);
        setMfMetrics(res.metrics);
      })
      .finally(() => {
        if (active) setLoadingMf(false);
      });
    return () => {
      active = false;
    };
  }, [featureId, selectedMfId, mfRange]);

  useEffect(() => {
    if (featureId !== 'met-summary') return;
    let active = true;
    const coms = INVESTMENT_ASSET_CATALOG.filter(
      (a) => a.assetClass === 'metal' || a.assetClass === 'commodity'
    );
    Promise.all(
      coms.map(async (c) => {
        const { bars } = await marketDataService.getHistoricalWithMetrics(c.id, '3mo');
        const last = bars[bars.length - 1]?.close;
        const p5 = bars.length > 5 ? bars[bars.length - 6]?.close : null;
        const p21 = bars.length > 21 ? bars[bars.length - 22]?.close : null;
        return {
          id: c.id,
          w1: last && p5 ? Number((((last - p5) / p5) * 100).toFixed(2)) : null,
          m1: last && p21 ? Number((((last - p21) / p21) * 100).toFixed(2)) : null,
        };
      })
    ).then((rows) => {
      if (!active) return;
      const m: Record<string, { w1: number | null; m1: number | null }> = {};
      rows.forEach((r) => {
        m[r.id] = { w1: r.w1, m1: r.m1 };
      });
      setCommodityHist(m);
    });
    return () => {
      active = false;
    };
  }, [featureId]);

  const indianIndices = useMemo(
    () => INVESTMENT_ASSET_CATALOG.filter((a) => a.assetClass === 'indian_index'),
    []
  );
  const indianStocks = useMemo(
    () => INVESTMENT_ASSET_CATALOG.filter((a) => a.assetClass === 'indian_equity'),
    []
  );
  const usIndices = useMemo(
    () => INVESTMENT_ASSET_CATALOG.filter((a) => a.assetClass === 'us_index'),
    []
  );
  const usStocks = useMemo(
    () => INVESTMENT_ASSET_CATALOG.filter((a) => a.assetClass === 'us_equity'),
    []
  );
  const usEtfs = useMemo(
    () => INVESTMENT_ASSET_CATALOG.filter((a) => a.assetClass === 'us_etf' && !a.id.startsWith('sec-')),
    []
  );
  const usSectorEtfs = useMemo(
    () => INVESTMENT_ASSET_CATALOG.filter((a) => a.id.startsWith('sec-')),
    []
  );
  const cryptos = useMemo(
    () => INVESTMENT_ASSET_CATALOG.filter((a) => a.assetClass === 'crypto'),
    []
  );
  const mutualFunds = useMemo(
    () => INVESTMENT_ASSET_CATALOG.filter((a) => a.assetClass === 'mutual_fund'),
    []
  );

  // ================== INDIAN MARKETS (#7 - #12) ==================
  if (featureId === 'in-indices') {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Indian Indices Dashboard</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            NIFTY 50, BSE SENSEX, NIFTY Bank, NIFTY IT, Financial Services, Midcap 100 & Smallcap 100.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {indianIndices.map((a) => (
            <AssetCard
              key={a.id}
              asset={a}
              quote={quotesMap.get(a.id)}
              isWatchlisted={isWatchlisted(a.id)}
              isCompared={compareAssetIds.includes(a.id)}
              onToggleWatchlist={onQuickToggleWatchlist}
              onToggleCompare={onToggleCompare}
              onSelect={onOpenAsset}
            />
          ))}
        </div>
      </div>
    );
  }

  if (featureId === 'in-stocks') {
    return (
      <IndianUniverseExplorer
        onOpenAsset={onOpenAsset}
        isWatchlisted={isWatchlisted}
        onQuickToggleWatchlist={onQuickToggleWatchlist}
      />
    );
  }

  if (featureId === 'in-movers') {
    const withQ = indianStocks
      .map((a) => ({ asset: a, quote: quotesMap.get(a.id) }))
      .filter((x) => x.quote && x.quote.changePercent !== null);
    const gainers = [...withQ].sort((a, b) => (b.quote!.changePercent || 0) - (a.quote!.changePercent || 0));
    const losers = [...withQ].sort((a, b) => (a.quote!.changePercent || 0) - (b.quote!.changePercent || 0));

    return (
      <div className="space-y-5">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Indian Top Gainers & Losers</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Session % gainers and losers across tracked NSE & BSE equities.
          </p>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              Top Gainers
            </h3>
            {gainers.slice(0, 6).map(({ asset, quote }) => (
              <AssetCard
                key={asset.id}
                asset={asset}
                quote={quote}
                isWatchlisted={isWatchlisted(asset.id)}
                onToggleWatchlist={onQuickToggleWatchlist}
                onSelect={onOpenAsset}
                compact
              />
            ))}
          </div>
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
              Top Losers
            </h3>
            {losers.slice(0, 6).map(({ asset, quote }) => (
              <AssetCard
                key={asset.id}
                asset={asset}
                quote={quote}
                isWatchlisted={isWatchlisted(asset.id)}
                onToggleWatchlist={onQuickToggleWatchlist}
                onSelect={onOpenAsset}
                compact
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (featureId === 'in-active') {
    const activeSorted = [...indianStocks]
      .map((a) => ({ asset: a, quote: quotesMap.get(a.id) }))
      .sort((a, b) => (b.quote?.tradedValue || 0) - (a.quote?.tradedValue || 0));

    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Most Active Indian Stocks</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Ranked by estimated traded value (Session Volume × Price) from real exchange feeds.
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 text-left">
                <th className="p-3 align-middle">Symbol</th>
                <th className="p-3 text-center align-middle">Sector</th>
                <th className="p-3 text-center align-middle">Price</th>
                <th className="p-3 text-center align-middle">Change %</th>
                <th className="p-3 text-center align-middle">Volume</th>
                <th className="p-3 text-center align-middle">Est. Turnover</th>
              </tr>
            </thead>
            <tbody className="font-mono tabular-nums">
              {activeSorted.map(({ asset, quote }) => (
                <tr
                  key={asset.id}
                  onClick={() => onOpenAsset(asset, quote)}
                  className="border-b border-slate-100 dark:border-white/5 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
                >
                  <td className="p-3 align-middle font-sans font-bold text-slate-900 dark:text-white">{asset.symbol}</td>
                  <td className="p-3 text-center align-middle font-sans text-slate-500">{asset.sector}</td>
                  <td className="p-3 text-center align-middle">{formatAssetPrice(quote?.price ?? null, 'INR')}</td>
                  <td
                    className={`p-3 text-center align-middle font-bold ${
                      (quote?.changePercent ?? 0) >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {quote?.changePercent !== null && quote?.changePercent !== undefined
                      ? `${quote.changePercent >= 0 ? '+' : ''}${quote.changePercent.toFixed(2)}%`
                      : '—'}
                  </td>
                  <td className="p-3 text-center align-middle">{formatCompactNumber(quote?.volume)}</td>
                  <td className="p-3 text-center align-middle font-bold">{formatCompactNumber(quote?.tradedValue, '₹')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (featureId === 'in-sectors') {
    const sectorMap = new Map<string, { stocks: number; sumPct: number; leaders: string[] }>();
    indianStocks.forEach((s) => {
      const sec = s.sector || 'Other';
      const pct = quotesMap.get(s.id)?.changePercent;
      const cur = sectorMap.get(sec) || { stocks: 0, sumPct: 0, leaders: [] };
      if (pct !== null && pct !== undefined) {
        cur.stocks += 1;
        cur.sumPct += pct;
      }
      cur.leaders.push(s.symbol);
      sectorMap.set(sec, cur);
    });
    const rows = Array.from(sectorMap.entries()).map(([sector, d]) => ({
      sector,
      avgPct: d.stocks > 0 ? d.sumPct / d.stocks : null,
      leaders: d.leaders.slice(0, 4).join(', '),
    }));

    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Indian Sector Heatmap</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Equal-weighted session movement across Banking, IT, Energy, Auto, Pharma, FMCG, Metals & Infrastructure.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {rows.map((r) => (
            <div
              key={r.sector}
              className={`p-4 rounded-xl border ${
                r.avgPct === null
                  ? 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232]'
                  : r.avgPct >= 0
                    ? 'border-emerald-500/30 bg-emerald-500/5'
                    : 'border-rose-500/30 bg-rose-500/5'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-slate-900 dark:text-white">{r.sector}</span>
                <span
                  className={`text-sm font-extrabold font-mono tabular-nums ${
                    r.avgPct === null
                      ? 'text-slate-400'
                      : r.avgPct >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {r.avgPct !== null ? `${r.avgPct >= 0 ? '+' : ''}${r.avgPct.toFixed(2)}%` : '—'}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                Constituents: {r.leaders}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (featureId === 'in-52w') {
    const withRange = indianStocks
      .map((a) => {
        const q = quotesMap.get(a.id);
        const pctFromHigh =
          q?.price && q?.fiftyTwoWeekHigh ? ((q.price - q.fiftyTwoWeekHigh) / q.fiftyTwoWeekHigh) * 100 : null;
        return { asset: a, quote: q, pctFromHigh };
      })
      .sort((a, b) => (b.pctFromHigh ?? -999) - (a.pctFromHigh ?? -999));

    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">52-Week High & Low Explorer (India)</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Proximity to validated 52-week highs and lows across NSE & BSE stocks.
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 text-left">
                <th className="p-3 align-middle">Stock</th>
                <th className="p-3 text-center align-middle">Current</th>
                <th className="p-3 text-center align-middle">52W Low</th>
                <th className="p-3 text-center align-middle">52W High</th>
                <th className="p-3 text-center align-middle">From 52W High</th>
              </tr>
            </thead>
            <tbody className="font-mono tabular-nums">
              {withRange.map(({ asset, quote, pctFromHigh }) => (
                <tr
                  key={asset.id}
                  onClick={() => onOpenAsset(asset, quote)}
                  className="border-b border-slate-100 dark:border-white/5 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
                >
                  <td className="p-3 align-middle font-sans font-bold text-slate-900 dark:text-white">{asset.symbol}</td>
                  <td className="p-3 text-center align-middle">{formatAssetPrice(quote?.price ?? null, 'INR')}</td>
                  <td className="p-3 text-center align-middle text-slate-500">{formatAssetPrice(quote?.fiftyTwoWeekLow ?? null, 'INR')}</td>
                  <td className="p-3 text-center align-middle text-slate-500">{formatAssetPrice(quote?.fiftyTwoWeekHigh ?? null, 'INR')}</td>
                  <td className="p-3 text-center align-middle font-bold">
                    {pctFromHigh !== null ? `${pctFromHigh.toFixed(2)}%` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // ================== US MARKETS (#13 - #18) ==================
  if (featureId === 'us-stocks') {
    const sectors = ['All', ...Array.from(new Set(usStocks.map((s) => s.sector).filter(Boolean)))];
    const filtered = usStocks.filter(
      (s) =>
        (usExchFilter === 'All' || s.exchange === usExchFilter) &&
        (usSectorFilter === 'All' || s.sector === usSectorFilter)
    );
    return (
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">US Stocks Explorer (NASDAQ / NYSE)</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">Filter by exchange or GICS sector.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(['All', 'NASDAQ', 'NYSE'] as const).map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => setUsExchFilter(ex)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                  usExchFilter === ex
                    ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                    : 'bg-white dark:bg-[#1b2232] border border-slate-200 dark:border-white/10'
                }`}
              >
                {ex}
              </button>
            ))}
            <select
              value={usSectorFilter}
              onChange={(e) => setUsSectorFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl text-xs border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232]"
            >
              {sectors.map((sec) => (
                <option key={sec} value={sec}>{sec}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {filtered.map((a) => (
            <AssetCard
              key={a.id}
              asset={a}
              quote={quotesMap.get(a.id)}
              isWatchlisted={isWatchlisted(a.id)}
              isCompared={compareAssetIds.includes(a.id)}
              onToggleWatchlist={onQuickToggleWatchlist}
              onToggleCompare={onToggleCompare}
              onSelect={onOpenAsset}
            />
          ))}
        </div>
      </div>
    );
  }

  if (featureId === 'us-indices') {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">US Indices Dashboard</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            S&P 500, Nasdaq Composite, Dow Jones Industrial Average & Russell 2000.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {usIndices.map((a) => (
            <AssetCard
              key={a.id}
              asset={a}
              quote={quotesMap.get(a.id)}
              isWatchlisted={isWatchlisted(a.id)}
              isCompared={compareAssetIds.includes(a.id)}
              onToggleWatchlist={onQuickToggleWatchlist}
              onToggleCompare={onToggleCompare}
              onSelect={onOpenAsset}
            />
          ))}
        </div>
      </div>
    );
  }

  if (featureId === 'us-movers') {
    const sorted = [...usStocks]
      .map((a) => ({ asset: a, quote: quotesMap.get(a.id) }))
      .sort((a, b) => Math.abs(b.quote?.changePercent || 0) - Math.abs(a.quote?.changePercent || 0));
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">US Market Movers</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Ranked by magnitude of session price movement across tracked US leaders.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {sorted.map(({ asset, quote }) => (
            <AssetCard
              key={asset.id}
              asset={asset}
              quote={quote}
              isWatchlisted={isWatchlisted(asset.id)}
              onToggleWatchlist={onQuickToggleWatchlist}
              onSelect={onOpenAsset}
            />
          ))}
        </div>
      </div>
    );
  }

  if (featureId === 'us-etfs') {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">US ETF Explorer</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Broad index, commodity, and factor ETFs with expense ratios shown transparently.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {usEtfs.map((a) => (
            <div key={a.id} className="space-y-1">
              <AssetCard
                asset={a}
                quote={quotesMap.get(a.id)}
                isWatchlisted={isWatchlisted(a.id)}
                isCompared={compareAssetIds.includes(a.id)}
                onToggleWatchlist={onQuickToggleWatchlist}
                onToggleCompare={onToggleCompare}
                onSelect={onOpenAsset}
              />
              {a.expenseRatio !== undefined && (
                <div className="px-2 text-[11px] font-mono text-slate-500">
                  Expense Ratio: {a.expenseRatio}%
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (featureId === 'us-sectors') {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">US Sector Performance (11 GICS Sectors)</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Tracked accurately via the 11 SPDR Select Sector ETFs (XLK through XLC).
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {usSectorEtfs.map((a) => (
            <AssetCard
              key={a.id}
              asset={a}
              quote={quotesMap.get(a.id)}
              isWatchlisted={isWatchlisted(a.id)}
              onToggleWatchlist={onQuickToggleWatchlist}
              onSelect={onOpenAsset}
              compact
            />
          ))}
        </div>
      </div>
    );
  }

  if (featureId === 'us-earnings') {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">US Earnings & Corporate Events Calendar</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Upcoming earnings & dividend calendar sourced exclusively from verified corporate event providers.
          </p>
        </div>
        {earningsState.loading ? (
          <div className="py-10 text-center text-xs text-slate-500">Checking corporate events calendar...</div>
        ) : !earningsState.available ? (
          <div className="p-6 rounded-xl border border-amber-500/30 bg-amber-500/5 space-y-2 text-xs">
            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Calendar className="w-4 h-4 text-amber-500" />
              Corporate Calendar Provider Not Configured
            </div>
            <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
              {earningsState.reason ||
                'Set FMP_API_KEY in server environment variables to display confirmed institutional earnings & dividend dates. TradeVault refuses to display synthetic or guessed earnings dates.'}
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 text-left">
                  <th className="p-3 align-middle">Date</th>
                  <th className="p-3 text-center align-middle">Ticker</th>
                  <th className="p-3 text-center align-middle">Type</th>
                  <th className="p-3 text-center align-middle">Details</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                {earningsState.events.map((ev, i) => (
                  <tr key={i} className="border-b border-slate-100 dark:border-white/5">
                    <td className="p-3 align-middle">{ev.date}</td>
                    <td className="p-3 text-center align-middle font-bold">{ev.symbol}</td>
                    <td className="p-3 text-center align-middle font-sans">{ev.eventType}</td>
                    <td className="p-3 text-center align-middle">
                      {ev.epsEstimated ? `Est EPS: $${ev.epsEstimated}` : ev.dividend ? `Div: $${ev.dividend}` : 'Scheduled'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  // ================== METALS & COMMODITIES (#25 - #28) ==================
  if (featureId === 'met-gold-silver') {
    const gold = CATALOG_BY_ID.get('met-gold');
    const silver = CATALOG_BY_ID.get('met-silver');
    const gld = CATALOG_BY_ID.get('etf-gld');
    const slv = CATALOG_BY_ID.get('etf-slv');
    const goldPx = quotesMap.get('met-gold')?.price;
    const silverPx = quotesMap.get('met-silver')?.price;
    const ratio = goldPx && silverPx && silverPx > 0 ? goldPx / silverPx : null;

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Gold & Silver Market Dashboard</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              COMEX benchmark futures, bullion ETFs (GLD, SLV), and live Gold/Silver ratio.
            </p>
          </div>
          <div className="px-4 py-2 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs font-mono">
            <span className="text-slate-600 dark:text-slate-300">Gold / Silver Ratio: </span>
            <span className="font-extrabold text-amber-600 dark:text-amber-400">
              {ratio ? `${ratio.toFixed(2)}x` : 'Unavailable'}
            </span>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {[gold, silver, gld, slv].filter(Boolean).map((a) => (
            <AssetCard
              key={a!.id}
              asset={a!}
              quote={quotesMap.get(a!.id)}
              isWatchlisted={isWatchlisted(a!.id)}
              isCompared={compareAssetIds.includes(a!.id)}
              onToggleWatchlist={onQuickToggleWatchlist}
              onToggleCompare={onToggleCompare}
              onSelect={onOpenAsset}
            />
          ))}
        </div>
      </div>
    );
  }

  if (featureId === 'met-plat-pall') {
    const items = ['met-platinum', 'met-palladium'].map((id) => CATALOG_BY_ID.get(id)).filter(Boolean);
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Platinum & Palladium Tracker</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">Industrial precious metals NYMEX futures benchmarks.</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {items.map((a) => (
            <AssetCard
              key={a!.id}
              asset={a!}
              quote={quotesMap.get(a!.id)}
              isWatchlisted={isWatchlisted(a!.id)}
              isCompared={compareAssetIds.includes(a!.id)}
              onToggleWatchlist={onQuickToggleWatchlist}
              onToggleCompare={onToggleCompare}
              onSelect={onOpenAsset}
            />
          ))}
        </div>
      </div>
    );
  }

  if (featureId === 'met-energy') {
    const items = ['com-wti', 'com-brent', 'com-natgas', 'com-copper']
      .map((id) => CATALOG_BY_ID.get(id))
      .filter(Boolean);
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Energy & Industrial Commodity Explorer</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">WTI Crude Oil, Brent Crude, Henry Hub Natural Gas & Copper.</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {items.map((a) => (
            <AssetCard
              key={a!.id}
              asset={a!}
              quote={quotesMap.get(a!.id)}
              isWatchlisted={isWatchlisted(a!.id)}
              isCompared={compareAssetIds.includes(a!.id)}
              onToggleWatchlist={onQuickToggleWatchlist}
              onToggleCompare={onToggleCompare}
              onSelect={onOpenAsset}
            />
          ))}
        </div>
      </div>
    );
  }

  if (featureId === 'met-summary') {
    const items = INVESTMENT_ASSET_CATALOG.filter(
      (a) => a.assetClass === 'metal' || a.assetClass === 'commodity'
    );
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Commodity Market Summary</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">Daily, weekly & monthly performance comparison.</p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 text-left">
                <th className="p-3 align-middle">Commodity</th>
                <th className="p-3 text-center align-middle">Last Price</th>
                <th className="p-3 text-center align-middle">1D %</th>
                <th className="p-3 text-center align-middle">1W %</th>
                <th className="p-3 text-center align-middle">1M %</th>
              </tr>
            </thead>
            <tbody className="font-mono tabular-nums">
              {items.map((a) => {
                const q = quotesMap.get(a.id);
                const h = commodityHist[a.id];
                return (
                  <tr
                    key={a.id}
                    onClick={() => onOpenAsset(a, q)}
                    className="border-b border-slate-100 dark:border-white/5 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
                  >
                    <td className="p-3 align-middle font-sans font-bold text-slate-900 dark:text-white">{a.name}</td>
                    <td className="p-3 text-center align-middle">{formatAssetPrice(q?.price ?? null, a.currency)}</td>
                    <td className={`p-3 text-center align-middle font-bold ${(q?.changePercent ?? 0) >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {q?.changePercent !== null && q?.changePercent !== undefined ? `${q.changePercent.toFixed(2)}%` : '—'}
                    </td>
                    <td className="p-3 text-center align-middle">{h?.w1 !== null && h?.w1 !== undefined ? `${h.w1}%` : '—'}</td>
                    <td className="p-3 text-center align-middle">{h?.m1 !== null && h?.m1 !== undefined ? `${h.m1}%` : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // ================== CRYPTOCURRENCY (#31 - #35) ==================
  if (featureId === 'cr-majors') {
    const majors = cryptos.filter((c) => c.symbol === 'BTC' || c.symbol === 'ETH');
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Major Cryptocurrency Dashboard (BTC & ETH)</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            24/7 Live Binance Spot prices + CoinGecko market cap & circulating supply.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {majors.map((c) => {
            const q = quotesMap.get(c.id);
            return (
              <div key={c.id} className="space-y-2">
                <AssetCard
                  asset={c}
                  quote={q}
                  isWatchlisted={isWatchlisted(c.id)}
                  isCompared={compareAssetIds.includes(c.id)}
                  onToggleWatchlist={onQuickToggleWatchlist}
                  onToggleCompare={onToggleCompare}
                  onSelect={onOpenAsset}
                />
                <div className="grid grid-cols-3 gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#1e2638] text-[11px] font-mono tabular-nums">
                  <div>
                    <div className="text-slate-500">Market Cap</div>
                    <div className="font-bold">{formatCompactNumber(q?.marketCap, '$')}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">24h Volume</div>
                    <div className="font-bold">{formatCompactNumber(q?.volume, '$')}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Circulating</div>
                    <div className="font-bold">{formatCompactNumber(q?.circulatingSupply)}</div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (featureId === 'cr-altcoins') {
    // Explicitly highlights Dogecoin (DOGE) and Litecoin (LTC) along with SOL, XRP, BNB, ADA, AVAX
    const alts = cryptos.filter((c) => c.symbol !== 'BTC' && c.symbol !== 'ETH');
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
            Altcoin Explorer — DOGE, LTC, SOL, XRP & Layer-1 Assets
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Includes Dogecoin (DOGE) and Litecoin (LTC) live spot feeds alongside high-cap altcoins.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {alts.map((c) => (
            <AssetCard
              key={c.id}
              asset={c}
              quote={quotesMap.get(c.id)}
              isWatchlisted={isWatchlisted(c.id)}
              isCompared={compareAssetIds.includes(c.id)}
              onToggleWatchlist={onQuickToggleWatchlist}
              onToggleCompare={onToggleCompare}
              onSelect={onOpenAsset}
            />
          ))}
        </div>
      </div>
    );
  }

  if (featureId === 'cr-movers') {
    const sorted = [...cryptos]
      .map((c) => ({ asset: c, quote: quotesMap.get(c.id) }))
      .sort((a, b) => (b.quote?.changePercent ?? -999) - (a.quote?.changePercent ?? -999));
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Crypto 24h Gainers & Losers</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">Live 24-hour spot percentage change ranking.</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {sorted.map(({ asset, quote }) => (
            <AssetCard
              key={asset.id}
              asset={asset}
              quote={quote}
              isWatchlisted={isWatchlisted(asset.id)}
              onToggleWatchlist={onQuickToggleWatchlist}
              onSelect={onOpenAsset}
            />
          ))}
        </div>
      </div>
    );
  }

  if (featureId === 'cr-mcap') {
    const sorted = [...cryptos]
      .map((c) => ({ asset: c, quote: quotesMap.get(c.id) }))
      .sort((a, b) => (b.quote?.marketCap || 0) - (a.quote?.marketCap || 0));
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Crypto Market Cap Rankings</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Ranked by live CoinGecko market capitalization and 24h turnover.
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 text-left">
                <th className="p-3 text-center align-middle">#</th>
                <th className="p-3 align-middle">Coin</th>
                <th className="p-3 text-center align-middle">Spot Price</th>
                <th className="p-3 text-center align-middle">24h %</th>
                <th className="p-3 text-center align-middle">Market Cap</th>
                <th className="p-3 text-center align-middle">24h Volume</th>
              </tr>
            </thead>
            <tbody className="font-mono tabular-nums">
              {sorted.map(({ asset, quote }, idx) => (
                <tr
                  key={asset.id}
                  onClick={() => onOpenAsset(asset, quote)}
                  className="border-b border-slate-100 dark:border-white/5 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
                >
                  <td className="p-3 text-center align-middle text-slate-400">{idx + 1}</td>
                  <td className="p-3 align-middle font-sans font-bold text-slate-900 dark:text-white">
                    <div className="flex items-center gap-2">
                      <AssetLogo
                        assetId={asset.id}
                        symbol={asset.symbol}
                        name={asset.name}
                        assetClass="crypto"
                        providerLogoUrl={quote?.logoUrl}
                        size="sm"
                      />
                      <span>{asset.symbol} · {asset.name}</span>
                    </div>
                  </td>
                  <td className="p-3 text-center align-middle">{formatAssetPrice(quote?.price ?? null, 'USD', 'crypto')}</td>
                  <td className={`p-3 text-center align-middle font-bold ${(quote?.changePercent ?? 0) >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                    {quote?.changePercent !== null && quote?.changePercent !== undefined ? `${quote.changePercent.toFixed(2)}%` : '—'}
                  </td>
                  <td className="p-3 text-center align-middle">{formatCompactNumber(quote?.marketCap, '$')}</td>
                  <td className="p-3 text-center align-middle">{formatCompactNumber(quote?.volume, '$')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (featureId === 'cr-liquidity') {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Crypto Liquidity & Bid/Ask Spread Explorer</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Live top-of-book bid/ask spreads in basis points (bps) from Binance orderbook + 24h quote volume.
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 text-left">
                <th className="p-3 align-middle">Coin</th>
                <th className="p-3 text-center align-middle">Best Bid</th>
                <th className="p-3 text-center align-middle">Best Ask</th>
                <th className="p-3 text-center align-middle">Spread (bps)</th>
                <th className="p-3 text-center align-middle">24h Quote Volume</th>
              </tr>
            </thead>
            <tbody className="font-mono tabular-nums">
              {cryptos.map((c) => {
                const q = quotesMap.get(c.id);
                const spreadBps =
                  q?.bid && q?.ask && q.bid > 0 ? ((q.ask - q.bid) / ((q.ask + q.bid) / 2)) * 10000 : null;
                return (
                  <tr
                    key={c.id}
                    onClick={() => onOpenAsset(c, q)}
                    className="border-b border-slate-100 dark:border-white/5 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
                  >
                    <td className="p-3 align-middle font-sans font-bold text-slate-900 dark:text-white">{c.symbol} / USDT</td>
                    <td className="p-3 text-center align-middle">{formatAssetPrice(q?.bid ?? null, 'USD', 'crypto')}</td>
                    <td className="p-3 text-center align-middle">{formatAssetPrice(q?.ask ?? null, 'USD', 'crypto')}</td>
                    <td className="p-3 text-center align-middle font-bold text-emerald-600 dark:text-emerald-400">
                      {spreadBps !== null ? `${spreadBps.toFixed(2)} bps` : '—'}
                    </td>
                    <td className="p-3 text-center align-middle">{formatCompactNumber(q?.volume, '$')}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // ================== MUTUAL FUNDS (#37 - #38) ==================
  if (featureId === 'mf-nav-history') {
    const scheme = CATALOG_BY_ID.get(selectedMfId) || mutualFunds[0];
    const q = quotesMap.get(scheme.id);
    const freshness = getFreshnessMeta(q?.dataStatus || 'eod');

    return (
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Mutual Fund Official NAV & Performance</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Official AMFI End-of-Day NAV history via MFAPI. Mutual fund NAVs never update intraday.
            </p>
          </div>
          <select
            value={selectedMfId}
            onChange={(e) => setSelectedMfId(e.target.value)}
            className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] max-w-sm"
          >
            {mutualFunds.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
                  {formatAssetPrice(q?.price ?? null, 'INR', 'mutual_fund')}
                </span>
                <span className={`px-2 py-0.5 rounded text-[10px] font-bold font-mono border ${freshness.badgeClass}`}>
                  {freshness.label} · {q?.navDate || 'Official EOD'}
                </span>
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                {scheme.amc} · {scheme.planType} · {scheme.optionType} · Expense Ratio: {scheme.expenseRatio}% · Riskometer: {scheme.riskometer}
              </div>
            </div>
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-white/5 p-1 rounded-xl">
              {['1m', '6m', '1y', '5y'].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setMfRange(r)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold uppercase cursor-pointer ${
                    mfRange === r ? 'bg-[var(--accent)] text-[var(--accent-foreground)]' : 'text-slate-500'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          {loadingMf ? (
            <div className="h-[280px] flex items-center justify-center text-xs text-slate-500">
              Loading official AMFI NAV history...
            </div>
          ) : (
            <InvestmentChart bars={mfBars} chartType="area" height={280} />
          )}

          {mfMetrics && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#1e2638]">
                <div className="text-slate-500">Window Total Return</div>
                <div className="text-base font-bold font-mono">{mfMetrics.totalReturnPct.toFixed(2)}%</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#1e2638]">
                <div className="text-slate-500">CAGR (Annualized)</div>
                <div className="text-base font-bold font-mono text-emerald-600 dark:text-emerald-400">
                  {mfMetrics.cagrPct.toFixed(2)}%
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#1e2638]">
                <div className="text-slate-500">Max Drawdown</div>
                <div className="text-base font-bold font-mono text-rose-600 dark:text-rose-400">
                  -{mfMetrics.maxDrawdownPct.toFixed(2)}%
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#1e2638]">
                <div className="text-slate-500">NAV Window</div>
                <div className="text-xs font-bold font-mono mt-1">
                  {mfMetrics.startDate} → {mfMetrics.endDate}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // DEFAULT FEATURE 37: INDIAN MUTUAL FUND EXPLORER
  const mfCats = ['All', 'Equity', 'Index', 'Hybrid', 'ELSS', 'Debt', 'Liquid', 'Gold', 'International'];
  const filteredMfs = mutualFunds.filter(
    (m) => mfCatFilter === 'All' || m.schemeCategory === mfCatFilter
  );
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Indian Mutual Fund Explorer (AMFI)</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Official daily End-of-Day NAVs with Direct vs Regular plan transparency and SEBI Riskometer ratings.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {mfCats.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setMfCatFilter(c)}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                mfCatFilter === c
                  ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                  : 'bg-white dark:bg-[#1b2232] border border-slate-200 dark:border-white/10'
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
        {filteredMfs.map((m) => (
          <AssetCard
            key={m.id}
            asset={m}
            quote={quotesMap.get(m.id)}
            isWatchlisted={isWatchlisted(m.id)}
            isCompared={compareAssetIds.includes(m.id)}
            onToggleWatchlist={onQuickToggleWatchlist}
            onToggleCompare={onToggleCompare}
            onSelect={(asset) => {
              onOpenAsset(asset, quotesMap.get(asset.id));
            }}
          />
        ))}
      </div>
    </div>
  );
};
