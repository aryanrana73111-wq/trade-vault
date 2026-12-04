import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Bookmark, SlidersHorizontal, Trash2 } from 'lucide-react';
import { INVESTMENT_ASSET_CATALOG } from '@/config/investmentCatalog';
import { AssetMetadata, PerformanceAnalytics } from '@/types/investment';
import { marketDataService } from '@/services/marketDataProvider';
import { formatAssetPrice } from '@/lib/investmentFormat';
import { InvestmentWorkspaceProps } from './workspaceTypes';

export const ScreenersRankingsWorkspace: React.FC<InvestmentWorkspaceProps> = ({
  featureId,
  quotesMap,
  onOpenAsset,
  savedScreeners,
  onSaveScreener,
  onDeleteScreener,
}) => {
  const [groupToggle, setGroupToggle] = useState<'indian_equity' | 'us_equity'>('indian_equity');
  const [rankingData, setRankingData] = useState<{
    loading: boolean;
    items: { asset: AssetMetadata; analytics: PerformanceAnalytics }[];
    benchmarkReturn: number | null;
    benchmarkName: string;
    survivorshipNote: string;
  }>({ loading: false, items: [], benchmarkReturn: null, benchmarkName: 'Benchmark', survivorshipNote: '' });

  // Screener Filters (Features 43, 44, 47, 48)
  const [capFilter, setCapFilter] = useState<string>('All');
  const [sectorFilter, setSectorFilter] = useState<string>('All');
  const [maxVolThreshold, setMaxVolThreshold] = useState<number>(28);
  const [minVolThreshold, setMinVolThreshold] = useState<number>(35);
  const [min5yCagr, setMin5yCagr] = useState<number>(0);
  const [screenerSaveName, setScreenerSaveName] = useState('');

  // Feature 39 Mutual Fund Comparison State
  const mfList = useMemo(() => INVESTMENT_ASSET_CATALOG.filter((a) => a.assetClass === 'mutual_fund'), []);
  const [mfCompareIds, setMfCompareIds] = useState<string[]>(['mf-122639', 'mf-122640', 'mf-118989']);
  const [mfPlanFilter, setMfPlanFilter] = useState<'All' | 'Direct' | 'Regular'>('Direct');

  const targetGroup = useMemo(() => {
    if (featureId === 'met-compare' || featureId === 'met-volatility') return 'metal';
    if (featureId === 'cr-drawdown') return 'crypto';
    if (featureId === 'mf-compare' || featureId === 'mf-5y-rank') return 'mutual_fund';
    if (featureId === 'scr-india') return 'indian_equity';
    if (featureId === 'scr-us') return 'us_equity';
    return groupToggle;
  }, [featureId, groupToggle]);

  useEffect(() => {
    let active = true;
    setRankingData((p) => ({ ...p, loading: true }));
    marketDataService
      .getRankings(targetGroup)
      .then((res) => {
        if (!active) return;
        setRankingData({
          loading: false,
          items: res.items,
          benchmarkReturn: res.benchmarkReturn,
          benchmarkName: res.benchmarkName,
          survivorshipNote: res.survivorshipNote,
        });
      })
      .catch(() => {
        if (active) setRankingData((p) => ({ ...p, loading: false }));
      });
    return () => {
      active = false;
    };
  }, [targetGroup]);

  const SurvivorshipBanner = () => (
    <div className="p-3 rounded-xl border border-amber-500/25 bg-amber-500/10 text-[11px] text-amber-800 dark:text-amber-200 flex items-start gap-2">
      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
      <span>
        {rankingData.survivorshipNote ||
          'Five-year analytics are calculated strictly from real provider daily close history over active catalog securities (subject to survivorship bias). Past returns do not guarantee future performance.'}
      </span>
    </div>
  );

  // FEATURE 39: MUTUAL FUND COMPARISON
  if (featureId === 'mf-compare') {
    const selectedItems = rankingData.items.filter((it) => mfCompareIds.includes(it.asset.id));
    const uniqueCats = new Set(selectedItems.map((it) => it.asset.schemeCategory));

    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Mutual Fund Side-by-Side Comparison</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Compare AMFI schemes across 5Y CAGR, Max Drawdown, Volatility, Direct/Regular plan & Expense Ratio.
          </p>
        </div>

        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] space-y-2">
          <div className="text-xs font-bold">Select up to 4 Schemes to Compare:</div>
          <div className="flex flex-wrap gap-1.5">
            {mfList.map((m) => {
              const active = mfCompareIds.includes(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    if (active) setMfCompareIds((p) => p.filter((x) => x !== m.id));
                    else if (mfCompareIds.length < 4) setMfCompareIds((p) => [...p, m.id]);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer border ${
                    active
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent-border)]'
                      : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {m.name}
                </button>
              );
            })}
          </div>
          {uniqueCats.size > 1 && (
            <div className="text-[11px] text-amber-600 dark:text-amber-400 flex items-center gap-1.5 pt-1">
              <AlertTriangle className="w-3.5 h-3.5" />
              Category check: You are comparing funds from different categories ({Array.from(uniqueCats).join(' vs ')}). Risk profiles differ significantly.
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 text-left">
                <th className="p-3 align-middle">Scheme Name</th>
                <th className="p-3 text-center align-middle">Plan / Option</th>
                <th className="p-3 text-center align-middle">NAV</th>
                <th className="p-3 text-center align-middle">Exp. Ratio</th>
                <th className="p-3 text-center align-middle">5Y CAGR</th>
                <th className="p-3 text-center align-middle">Max Drawdown</th>
                <th className="p-3 text-center align-middle">Riskometer</th>
              </tr>
            </thead>
            <tbody className="font-mono tabular-nums">
              {selectedItems.map(({ asset, analytics }) => {
                const q = quotesMap.get(asset.id);
                return (
                  <tr
                    key={asset.id}
                    onClick={() => onOpenAsset(asset, q)}
                    className="border-b border-slate-100 dark:border-white/5 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
                  >
                    <td className="p-3 align-middle font-sans font-bold text-slate-900 dark:text-white">{asset.name}</td>
                    <td className="p-3 text-center align-middle font-sans">{asset.planType} · {asset.optionType}</td>
                    <td className="p-3 text-center align-middle">{formatAssetPrice(q?.price ?? null, 'INR', 'mutual_fund')}</td>
                    <td className="p-3 text-center align-middle">{asset.expenseRatio}%</td>
                    <td className="p-3 text-center align-middle font-bold text-emerald-600 dark:text-emerald-400">
                      {analytics.cagrPct.toFixed(2)}%
                    </td>
                    <td className="p-3 text-center align-middle text-rose-600 dark:text-rose-400">
                      -{analytics.maxDrawdownPct.toFixed(2)}%
                    </td>
                    <td className="p-3 text-center align-middle font-sans">{asset.riskometer}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // FEATURE 40: FIVE-YEAR MUTUAL FUND RANKINGS
  if (featureId === 'mf-5y-rank') {
    const filtered = rankingData.items
      .filter((it) => mfPlanFilter === 'All' || it.asset.planType === mfPlanFilter)
      .sort((a, b) => b.analytics.cagrPct - a.analytics.cagrPct);

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Five-Year Mutual Fund Performance Rankings</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Separates Direct vs Regular plans and verifies complete 5Y AMFI NAV window.
            </p>
          </div>
          <div className="flex gap-1.5">
            {(['Direct', 'Regular', 'All'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setMfPlanFilter(p)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                  mfPlanFilter === p
                    ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                    : 'bg-white dark:bg-[#1b2232] border border-slate-200 dark:border-white/10'
                }`}
              >
                {p} Plans
              </button>
            ))}
          </div>
        </div>
        <SurvivorshipBanner />

        {rankingData.loading ? (
          <div className="py-10 text-center text-xs text-slate-500">Computing 5-year AMFI NAV CAGRs & drawdowns...</div>
        ) : (
          <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 text-left">
                  <th className="p-3 align-middle">Scheme</th>
                  <th className="p-3 text-center align-middle">Category / Plan</th>
                  <th className="p-3 text-center align-middle">5Y CAGR</th>
                  <th className="p-3 text-center align-middle">Total Return</th>
                  <th className="p-3 text-center align-middle">Max Drawdown</th>
                  <th className="p-3 text-center align-middle">Date Window</th>
                </tr>
              </thead>
              <tbody className="font-mono tabular-nums">
                {filtered.map(({ asset, analytics }) => (
                  <tr
                    key={asset.id}
                    onClick={() => onOpenAsset(asset, quotesMap.get(asset.id))}
                    className="border-b border-slate-100 dark:border-white/5 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
                  >
                    <td className="p-3 align-middle font-sans font-bold text-slate-900 dark:text-white">{asset.name}</td>
                    <td className="p-3 text-center align-middle font-sans text-slate-500">
                      {asset.schemeCategory} · {asset.planType} {asset.optionType}
                    </td>
                    <td className="p-3 text-center align-middle font-bold text-emerald-600 dark:text-emerald-400">
                      {analytics.cagrPct.toFixed(2)}%
                    </td>
                    <td className="p-3 text-center align-middle">{analytics.totalReturnPct.toFixed(1)}%</td>
                    <td className="p-3 text-center align-middle text-rose-600 dark:text-rose-400">
                      -{analytics.maxDrawdownPct.toFixed(1)}%
                    </td>
                    <td className="p-3 text-center align-middle text-[11px] text-slate-500">
                      {analytics.startDate} → {analytics.endDate}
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

  // FEATURE 43 & 44: STOCK SCREENER (INDIA / US) WITH FIRESTORE SAVE
  if (featureId === 'scr-india' || featureId === 'scr-us') {
    const market = featureId === 'scr-india' ? 'india' : 'us';
    const marketSaved = savedScreeners.filter((s) => s.market === market);
    const sectors = ['All', ...Array.from(new Set(rankingData.items.map((i) => i.asset.sector).filter(Boolean)))];

    const filtered = rankingData.items.filter(({ asset, analytics }) => {
      if (capFilter !== 'All' && asset.marketCapTier !== capFilter) return false;
      if (sectorFilter !== 'All' && asset.sector !== sectorFilter) return false;
      if (analytics.cagrPct < min5yCagr) return false;
      if (analytics.annualizedVolatilityPct > maxVolThreshold) return false;
      return true;
    });

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
              {market === 'india' ? 'Indian Stock Screener' : 'US Stock Screener'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Screen by capitalization, sector, 5Y CAGR & maximum historical volatility. Save criteria to Firestore.
            </p>
          </div>
        </div>

        {/* Filter Controls */}
        <div className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block font-semibold mb-1">Market Cap Tier</label>
              <select
                value={capFilter}
                onChange={(e) => setCapFilter(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
              >
                <option value="All">All Tiers</option>
                <option value="Large Cap">Large Cap</option>
                {market === 'india' && <option value="Mid Cap">Mid Cap</option>}
                {market === 'india' && <option value="Small Cap">Small Cap</option>}
                {market === 'us' && <option value="ETF">ETF</option>}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Sector</label>
              <select
                value={sectorFilter}
                onChange={(e) => setSectorFilter(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
              >
                {sectors.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Min 5Y CAGR (%)</label>
              <input
                type="number"
                value={min5yCagr}
                onChange={(e) => setMin5yCagr(Number(e.target.value))}
                className="w-full px-3 py-2 font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Max Annual Volatility ({maxVolThreshold}%)</label>
              <input
                type="range"
                min={10}
                max={80}
                value={maxVolThreshold}
                onChange={(e) => setMaxVolThreshold(Number(e.target.value))}
                className="w-full accent-[var(--accent)] mt-2"
              />
            </div>
          </div>

          {/* Save Screener Row */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!screenerSaveName.trim()) return;
              await onSaveScreener({
                name: screenerSaveName.trim(),
                market,
                filters: { capFilter, sectorFilter, min5yCagr, maxVolThreshold },
              });
              setScreenerSaveName('');
            }}
            className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-white/5"
          >
            <input
              type="text"
              value={screenerSaveName}
              onChange={(e) => setScreenerSaveName(e.target.value)}
              placeholder="Name this screener preset..."
              className="px-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-[var(--accent)] text-[var(--accent-foreground)] cursor-pointer"
            >
              <Bookmark className="w-3.5 h-3.5" /> Save Screener
            </button>
            {marketSaved.map((sc) => (
              <div
                key={sc.id}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/10 text-xs"
              >
                <button
                  type="button"
                  onClick={() => {
                    setCapFilter(sc.filters.capFilter || 'All');
                    setSectorFilter(sc.filters.sectorFilter || 'All');
                    setMin5yCagr(sc.filters.min5yCagr ?? 0);
                    setMaxVolThreshold(sc.filters.maxVolThreshold ?? 40);
                  }}
                  className="font-semibold text-[var(--accent)] cursor-pointer"
                >
                  {sc.name}
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteScreener(sc.id)}
                  className="text-slate-400 hover:text-rose-500 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </form>
        </div>

        {/* Screener Output Table */}
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 text-left">
                <th className="p-3 align-middle">Symbol</th>
                <th className="p-3 text-center align-middle">Sector / Cap</th>
                <th className="p-3 text-center align-middle">Last Price</th>
                <th className="p-3 text-center align-middle">5Y CAGR</th>
                <th className="p-3 text-center align-middle">Ann. Volatility</th>
                <th className="p-3 text-center align-middle">Max Drawdown</th>
              </tr>
            </thead>
            <tbody className="font-mono tabular-nums">
              {filtered.map(({ asset, analytics }) => {
                const q = quotesMap.get(asset.id);
                return (
                  <tr
                    key={asset.id}
                    onClick={() => onOpenAsset(asset, q)}
                    className="border-b border-slate-100 dark:border-white/5 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
                  >
                    <td className="p-3 align-middle font-sans font-bold text-slate-900 dark:text-white">{asset.symbol}</td>
                    <td className="p-3 text-center align-middle font-sans text-slate-500">{asset.sector} · {asset.marketCapTier}</td>
                    <td className="p-3 text-center align-middle">{formatAssetPrice(q?.price ?? null, asset.currency)}</td>
                    <td className="p-3 text-center align-middle font-bold text-emerald-600 dark:text-emerald-400">
                      {analytics.cagrPct.toFixed(2)}%
                    </td>
                    <td className="p-3 text-center align-middle">{analytics.annualizedVolatilityPct.toFixed(1)}%</td>
                    <td className="p-3 text-center align-middle text-rose-600 dark:text-rose-400">-{analytics.maxDrawdownPct.toFixed(1)}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!rankingData.loading && filtered.length === 0 && (
            <div className="p-8 text-center text-xs text-slate-500">
              No stocks matched your current volatility and CAGR filters. Try loosening the sliders.
            </div>
          )}
        </div>
      </div>
    );
  }

  // GENERIC 5Y RANKINGS WORKSPACE (#29, #30, #36, #45, #46, #47, #48)
  const titleMap: Record<string, { title: string; desc: string }> = {
    'met-compare': {
      title: 'Precious & Industrial Metal Comparison (5Y)',
      desc: 'Compare Gold, Silver, Platinum & Palladium returns, annualized volatility & historical drawdowns.',
    },
    'met-volatility': {
      title: 'Commodity Volatility Scanner',
      desc: 'Ranks Metals & Energy futures by annualized volatility, ATR-14 & peak-to-trough drawdown.',
    },
    'cr-drawdown': {
      title: 'Cryptocurrency Performance & Drawdown Analysis',
      desc: 'Examines historical multi-year returns, annualized volatility & severe max drawdowns across BTC, ETH, DOGE, LTC, SOL.',
    },
    'scr-5y-top': {
      title: 'Five-Year High Performance Stocks',
      desc: 'Ranked descending by verified 5-year adjusted CAGR with benchmark comparison & completeness window.',
    },
    'scr-5y-under': {
      title: 'Five-Year Underperformers',
      desc: 'Equities with weak 5-year CAGR and relative underperformance vs regional market benchmark.',
    },
    'scr-low-vol': {
      title: 'Historically Lower-Volatility Equity Screener',
      desc: 'Identifies securities with historically lower annualized volatility and narrower drawdowns. Never "Risk-Free" or "Guaranteed Safe".',
    },
    'scr-high-vol': {
      title: 'High-Volatility Investment Screener',
      desc: 'Ranks volatile equities with annualized volatility exceeding your selected threshold.',
    },
  };

  const info = titleMap[featureId] || titleMap['scr-5y-top'];

  let sortedItems = [...rankingData.items].filter((i) => i.analytics.dataPoints >= 30);
  if (featureId === 'scr-5y-top' || featureId === 'met-compare' || featureId === 'cr-drawdown') {
    sortedItems.sort((a, b) => b.analytics.cagrPct - a.analytics.cagrPct);
  } else if (featureId === 'scr-5y-under') {
    sortedItems.sort((a, b) => a.analytics.cagrPct - b.analytics.cagrPct);
  } else if (featureId === 'scr-low-vol') {
    sortedItems.sort((a, b) => a.analytics.annualizedVolatilityPct - b.analytics.annualizedVolatilityPct);
  } else if (featureId === 'scr-high-vol' || featureId === 'met-volatility') {
    if (featureId === 'scr-high-vol') {
      sortedItems = sortedItems.filter((i) => i.analytics.annualizedVolatilityPct >= minVolThreshold);
    }
    sortedItems.sort((a, b) => b.analytics.annualizedVolatilityPct - a.analytics.annualizedVolatilityPct);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">{info.title}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">{info.desc}</p>
        </div>

        {(featureId.startsWith('scr-')) && (
          <div className="flex items-center gap-2">
            {featureId === 'scr-high-vol' && (
              <div className="flex items-center gap-2 text-xs">
                <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
                <span>Min Vol %:</span>
                <input
                  type="number"
                  value={minVolThreshold}
                  onChange={(e) => setMinVolThreshold(Number(e.target.value))}
                  className="w-16 px-2 py-1 rounded-lg border border-slate-200 dark:border-white/10 font-mono bg-white dark:bg-[#1b2232]"
                />
              </div>
            )}
            <div className="flex gap-1 bg-slate-100 dark:bg-white/5 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setGroupToggle('indian_equity')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                  groupToggle === 'indian_equity'
                    ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                    : 'text-slate-500'
                }`}
              >
                India Stocks
              </button>
              <button
                type="button"
                onClick={() => setGroupToggle('us_equity')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                  groupToggle === 'us_equity'
                    ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                    : 'text-slate-500'
                }`}
              >
                US Stocks & ETFs
              </button>
            </div>
          </div>
        )}
      </div>

      <SurvivorshipBanner />

      {rankingData.benchmarkReturn !== null && (
        <div className="text-xs font-mono text-slate-600 dark:text-slate-400">
          Benchmark Reference ({rankingData.benchmarkName} 5Y Total Return):{' '}
          <span className="font-bold text-slate-900 dark:text-white">
            {rankingData.benchmarkReturn.toFixed(1)}%
          </span>
        </div>
      )}

      {rankingData.loading ? (
        <div className="py-10 text-center text-xs text-slate-500">
          Analyzing 5 years of adjusted daily price history...
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 text-left">
                <th className="p-3 align-middle">Asset</th>
                <th className="p-3 text-center align-middle">5Y CAGR</th>
                <th className="p-3 text-center align-middle">Total Return</th>
                <th className="p-3 text-center align-middle">Ann. Volatility</th>
                <th className="p-3 text-center align-middle">Max Drawdown</th>
                <th className="p-3 text-center align-middle">Risk Profile</th>
                <th className="p-3 text-center align-middle">Window</th>
              </tr>
            </thead>
            <tbody className="font-mono tabular-nums">
              {sortedItems.map(({ asset, analytics }) => (
                <tr
                  key={asset.id}
                  onClick={() => onOpenAsset(asset, quotesMap.get(asset.id))}
                  className="border-b border-slate-100 dark:border-white/5 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
                >
                  <td className="p-3 align-middle font-sans">
                    <div className="font-bold text-slate-900 dark:text-white">{asset.symbol}</div>
                    <div className="text-[11px] text-slate-500 truncate max-w-[180px]">{asset.name}</div>
                  </td>
                  <td
                    className={`p-3 text-center align-middle font-bold ${
                      analytics.cagrPct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {analytics.cagrPct.toFixed(2)}%
                  </td>
                  <td className="p-3 text-center align-middle">{analytics.totalReturnPct.toFixed(1)}%</td>
                  <td className="p-3 text-center align-middle font-semibold">{analytics.annualizedVolatilityPct.toFixed(1)}%</td>
                  <td className="p-3 text-center align-middle text-rose-600 dark:text-rose-400">
                    -{analytics.maxDrawdownPct.toFixed(1)}%
                  </td>
                  <td className="p-3 text-center align-middle font-sans text-[11px]">{analytics.riskLabel}</td>
                  <td className="p-3 text-center align-middle text-[11px] text-slate-500">
                    {analytics.startDate} → {analytics.endDate}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
